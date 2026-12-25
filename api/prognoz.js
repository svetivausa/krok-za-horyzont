// Опитувальник «Прогнозист»: зберігає відповіді в Supabase (таблиця prognoz_responses),
// а для живого режиму ще й додає людину в групу MailerLite «Прогнозист» для листів-звірок.
// Потрібні змінні середовища на Vercel: SUPABASE_SERVICE_ROLE_KEY і MAILERLITE_API_KEY.
// Запис у базу важливіший за розсилку: якщо MailerLite впав, відповідь все одно 200.

const SUPABASE_URL = 'https://qqxcxsxmoelcmyletirl.supabase.co';
const ML = 'https://connect.mailerlite.com/api';
const ML_GROUP = 'Прогнозист';
const ML_AUTOMATION = 'Прогнозист: звірка'; // листи-звірки через 6 і 12 місяців
const ML_FIELDS = [
  { key: 'prognoz_goal', type: 'text' },
  { key: 'prognoz_date', type: 'date' },
  { key: 'prognoz_id',   type: 'text' },
];

// Кожна REPORT_EVERY-та відповідь надсилає Світлані CSV з усіма записами (через Resend).
// Потрібні змінні: RESEND_API_KEY, PROGNOZ_REPORT_EMAIL; необов'язкова RESEND_FROM.
const REPORT_EVERY = 10;

const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const str = (x, max) => (typeof x === 'string' ? x.trim().slice(0, max) : null);

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'GET' && req.query && req.query.count) return countResponses(res);
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!String(req.headers['content-type'] || '').includes('application/json') || !isObj(req.body)) {
    return res.status(400).json({ error: 'JSON body expected' });
  }

  const b = req.body;

  // Поле-пастка: людина його не бачить, бот заповнює. Мовчки «приймаємо» і нічого не робимо.
  if (typeof b.hp === 'string' && b.hp.trim() !== '') return res.status(200).json({ success: true });

  // Живий режим закрито: нових записів не приймаємо. Ті, хто вже в групі «Прогнозист»,
  // отримують свої листи-звірки з автоматизації як і раніше (тут їх ніхто не чіпає).
  if (b.mode === 'live') return res.status(410).json({ error: 'live_closed' });
  if (b.mode !== 'retro') return res.status(400).json({ error: 'Invalid mode' });
  if (!isObj(b.model)) return res.status(400).json({ error: 'Invalid model' });

  const email = str(b.email, 254);
  if (b.mode === 'live' && !(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return res.status(400).json({ error: 'Email required' });
  }

  const row = {
    version: str(b.v, 20),
    src: typeof b.src === 'string' ? b.src.replace(/[^\w-]/g, '').slice(0, 40) || null : null,
    mode: b.mode,
    sphere: str(b.sphere, 40),
    age: str(b.age, 20),
    goal: str(b.goal, 2000),
    email: b.mode === 'live' ? email : null,
    model: b.model,
    extra: isObj(b.extra) ? b.extra : null,
    answers: isObj(b.answers) ? b.answers : null,
    final: b.mode === 'retro' && isObj(b.final) ? b.final : null,
  };

  // 1. Supabase
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    console.error('prognoz: SUPABASE_SERVICE_ROLE_KEY is not set');
    return res.status(500).json({ error: 'Storage not configured' });
  }
  let id;
  try {
    const sbHeaders = { apikey: key, 'Content-Type': 'application/json', Prefer: 'return=representation' };
    // нові ключі (sb_secret_…) не є JWT, їх не можна класти в Authorization
    if (!key.startsWith('sb_')) sbHeaders.Authorization = `Bearer ${key}`;
    const r = await fetch(`${SUPABASE_URL}/rest/v1/prognoz_responses?select=id`, {
      method: 'POST', headers: sbHeaders, body: JSON.stringify(row),
    });
    const data = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(data) || !data[0]?.id) {
      console.error('prognoz: supabase insert failed', r.status, JSON.stringify(data));
      return res.status(502).json({ error: 'Storage error' });
    }
    id = data[0].id;
  } catch (e) {
    console.error('prognoz: supabase unreachable', e.message);
    return res.status(502).json({ error: 'Storage unreachable' });
  }

  // 2. MailerLite, лише для живого режиму. Будь-яка помилка тут тільки в лог.
  if (b.mode === 'live') {
    try {
      await addToMailerLite(email, {
        prognoz_goal: (row.goal || '').slice(0, 250),
        prognoz_date: new Date().toISOString().slice(0, 10),
        prognoz_id: id,
      });
    } catch (e) {
      console.error('prognoz: mailerlite failed', e.message);
    }
  }

  // 3. Звіт кожні REPORT_EVERY відповідей. Будь-яка помилка тут тільки в лог.
  try {
    await maybeSendReport(key);
  } catch (e) {
    console.error('prognoz: report failed', e.message);
  }

  return res.status(200).json({ success: true, id });
}

async function maybeSendReport(key) {
  const h = { apikey: key };
  if (!key.startsWith('sb_')) h.Authorization = `Bearer ${key}`;

  const c = await fetch(`${SUPABASE_URL}/rest/v1/prognoz_responses?select=id`, {
    headers: { ...h, Prefer: 'count=exact', Range: '0-0' },
  });
  const total = Number(String(c.headers.get('content-range') || '').split('/')[1]);
  if (!Number.isFinite(total) || total === 0 || total % REPORT_EVERY !== 0) return;

  const resendKey = process.env.RESEND_API_KEY;
  const to = process.env.PROGNOZ_REPORT_EMAIL;
  if (!resendKey || !to) throw new Error('RESEND_API_KEY or PROGNOZ_REPORT_EMAIL is not set');

  // усі записи сторінками по 1000
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/prognoz_responses?select=*&order=created_at.asc`, {
      headers: { ...h, Range: `${from}-${from + 999}` },
    });
    if (!r.ok) throw new Error(`supabase export ${r.status}`);
    const page = await r.json();
    rows.push(...page);
    if (page.length < 1000) break;
  }

  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || 'Прогнозист <onboarding@resend.dev>',
      to: [to],
      subject: `Прогнозист: уже ${total} історій`,
      text: 'Таблиця в додатку. Перешли її Claude для аналізу.',
      attachments: [{
        filename: `prognozyst-${new Date().toISOString().slice(0, 10)}-${total}.csv`,
        content: Buffer.from(toCsv(rows), 'utf8').toString('base64'),
      }],
    }),
  });
  if (!r.ok) throw new Error(`resend ${r.status} ${await r.text()}`);
}

// CSV для Excel: UTF-8 з BOM, усі колонки крім email, jsonb як JSON-рядок у клітинці
function toCsv(rows) {
  const cols = [];
  for (const row of rows) for (const k of Object.keys(row)) if (k !== 'email' && !cols.includes(k)) cols.push(k);
  const cell = v => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.join(','), ...rows.map(row => cols.map(k => cell(row[k])).join(','))];
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

// Лічильник для шапки сторінки: скільки історій уже зібрано. Кеш 5 хвилин на CDN.
async function countResponses(res) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return res.status(500).json({ error: 'Storage not configured' });
  try {
    const h = { apikey: key, Prefer: 'count=exact', Range: '0-0' };
    if (!key.startsWith('sb_')) h.Authorization = `Bearer ${key}`;
    const r = await fetch(`${SUPABASE_URL}/rest/v1/prognoz_responses?select=id`, { headers: h });
    const total = Number(String(r.headers.get('content-range') || '').split('/')[1]);
    if (!Number.isFinite(total)) return res.status(502).json({ error: 'Count unavailable' });
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    return res.status(200).json({ count: total });
  } catch (e) {
    console.error('prognoz: count failed', e.message);
    return res.status(502).json({ error: 'Count unavailable' });
  }
}

async function addToMailerLite(email, fields) {
  const apiKey = process.env.MAILERLITE_API_KEY;
  if (!apiKey) throw new Error('MAILERLITE_API_KEY is not set');
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' };
  const call = async (path, opts = {}) => {
    const r = await fetch(ML + path, { headers, ...opts });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`${opts.method || 'GET'} ${path}: ${r.status} ${JSON.stringify(data)}`);
    return data;
  };

  // поля: створюємо ті, яких ще немає
  const existing = await call('/fields?limit=100');
  const have = new Set((existing.data || []).map(f => f.key));
  for (const f of ML_FIELDS) {
    if (!have.has(f.key)) await call('/fields', { method: 'POST', body: JSON.stringify({ name: f.key, type: f.type }) });
  }

  // група: знаходимо або створюємо
  const groups = await call('/groups?limit=100');
  let group = (groups.data || []).find(g => g.name === ML_GROUP);
  if (!group) group = (await call('/groups', { method: 'POST', body: JSON.stringify({ name: ML_GROUP }) })).data;

  // підписник: створюється або оновлюється, група додається до наявних
  const sub = await call('/subscribers', { method: 'POST', body: JSON.stringify({ email, fields, groups: [group.id] }) });

  // Підстраховка: тригер «приєднався до групи» спрацьовує й від API (перевірено 2026-12-04),
  // але якщо ні, додаємо людину в увімкнені автоматизації «Прогнозист: звірка…» самі.
  // Шукаємо увімкнені автоматизації за назвою і додаємо людину за email
  // (POST /automations/{id}/add-subscribers; ті, хто вже в автоматизації, пропускаються).
  if (sub?.data?.id) {
    const autos = await call(`/automations?limit=50&filter[enabled]=true&filter[name]=${encodeURIComponent(ML_AUTOMATION)}`);
    for (const a of (autos.data || []).filter(a => a.name.startsWith(ML_AUTOMATION) && a.enabled)) {
      try {
        await call(`/automations/${a.id}/add-subscribers`, { method: 'POST', body: JSON.stringify({ emails: [email] }) });
      } catch (e) {
        console.error('prognoz: add to automation failed', a.name, e.message);
      }
    }
  }
}

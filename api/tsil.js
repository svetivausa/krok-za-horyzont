// «Одна ціль до 31 березня»: запис цілі і прогнозу (таблиця tsil_goals).
// Прогноз рахується тут один раз і назовні не віддається: у відповіді лише ціль і власна оцінка.
// Змінні Vercel: SUPABASE_SERVICE_ROLE_KEY, MAILERLITE_API_KEY, RESEND_API_KEY, PROGNOZ_REPORT_EMAIL, RESEND_FROM (необов'язкова).
import { randomBytes } from 'node:crypto';
import { parseAnswers, forecast, weeksLeft, intake, isTestGoal, noMail, mailerlite, zvirkaLink, SUPABASE_URL, sbHeaders } from './_tsil.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const REPORT_EVERY = 10;
const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);

// Тіло відповіді після запису. Окремою функцією, щоб автотест перевіряв: прогнозів тут немає.
// link: особисте посилання на звірку; mail_ok: false, якщо листи на цю адресу, схоже, не дійдуть.
export const createdBody = (row, mailOk = true) => ({ success: true, goal: row.goal, self_p: row.self_p, link: zvirkaLink(row.token), mail_ok: mailOk });

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!String(req.headers['content-type'] || '').includes('application/json') || !isObj(req.body)) {
    return res.status(400).json({ error: 'JSON body expected' });
  }
  const b = req.body;
  // поле-пастка: людина його не бачить, бот заповнює
  if (typeof b.hp === 'string' && b.hp.trim() !== '') return res.status(200).json({ success: true });

  const now = new Date();
  const p = parseAnswers(b);
  if (p.error) return res.status(400).json({ error: 'missing', field: p.error });
  const src = typeof b.src === 'string' ? b.src.replace(/[^\w-]/g, '').slice(0, 40) : '';
  // тестові: усе з ?src=test, а також цілі, що починаються зі слова «ТЕСТ»
  const test = src === 'test' || isTestGoal(p.goal);

  const when = intake(now);
  if (when === 'closed') return res.status(403).json({ error: 'closed' });
  if (when === 'soon' && !test) return res.status(403).json({ error: 'soon' });

  const email = typeof b.email === 'string' ? b.email.trim().slice(0, 254) : '';
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'email' });
  if (b.consent !== true) return res.status(400).json({ error: 'consent' });

  const row = {
    token: randomBytes(24).toString('base64url'),
    src: src || null,
    email, goal: p.goal, proof: p.proof, self_p: p.self_p, answers: p.answers,
    ...forecast(p.scores, weeksLeft(now)),
    is_test: test,
    consent_at: now.toISOString(),
  };

  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) { console.error('tsil: SUPABASE_SERVICE_ROLE_KEY is not set'); return res.status(500).json({ error: 'storage' }); }
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/tsil_goals?select=id`, {
      method: 'POST', headers: sbHeaders(key, { Prefer: 'return=representation' }), body: JSON.stringify(row),
    });
    const data = await r.json().catch(() => null);
    if (r.status === 409 || data?.code === '23505') return res.status(409).json({ error: 'exists' });
    if (!r.ok || !Array.isArray(data) || !data[0]?.id) {
      console.error('tsil: insert failed', r.status, JSON.stringify(data));
      return res.status(502).json({ error: 'storage' });
    }
  } catch (e) {
    console.error('tsil: supabase unreachable', e.message);
    return res.status(502).json({ error: 'storage' });
  }

  // MailerLite: тільки справжні цілі і не службові адреси. Помилка лише в лог.
  let mailOk = true;
  if (!test && !noMail(email)) {
    try {
      // tsil_final не надсилаємо: сегмент квітневого листа шукає «tsil_final is not set»
      const status = await mailerlite(email, { tsil_goal: row.goal, tsil_token: row.token }, { addToGroup: true });
      if (status !== 'active') { mailOk = false; console.error('tsil: mailerlite status', status); }
    } catch (e) { mailOk = false; console.error('tsil: mailerlite failed', e.message); }
  }
  // звіт на кожній 10-й справжній цілі
  if (!test) {
    try { await maybeSendReport(key); } catch (e) { console.error('tsil: report failed', e.message); }
  }
  return res.status(200).json(createdBody(row, mailOk));
}

async function maybeSendReport(key) {
  const c = await fetch(`${SUPABASE_URL}/rest/v1/tsil_goals?select=id&is_test=eq.false`, {
    headers: sbHeaders(key, { Prefer: 'count=exact', Range: '0-0' }),
  });
  const total = Number(String(c.headers.get('content-range') || '').split('/')[1]);
  if (!Number.isFinite(total) || total === 0 || total % REPORT_EVERY !== 0) return;

  const resendKey = process.env.RESEND_API_KEY, to = process.env.PROGNOZ_REPORT_EMAIL;
  if (!resendKey || !to) throw new Error('RESEND_API_KEY or PROGNOZ_REPORT_EMAIL is not set');
  // без email і token
  const cols = 'id,created_at,src,goal,proof,self_p,answers,weeks,hold,reach,formula_p,base_p,model,final_done,final_at';
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/tsil_goals?select=${cols}&is_test=eq.false&order=created_at.asc`, {
      headers: sbHeaders(key, { Range: `${from}-${from + 999}` }),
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
      subject: `Ціль до 31 березня: уже ${total} цілей`,
      text: 'Таблиця в додатку, без пошти і токенів. Перешли її Claude для аналізу.',
      attachments: [{ filename: `tsil-${new Date().toISOString().slice(0, 10)}-${total}.csv`, content: Buffer.from(toCsv(rows), 'utf8').toString('base64') }],
    }),
  });
  if (!r.ok) throw new Error(`resend ${r.status} ${await r.text()}`);
}

// CSV для Excel: UTF-8 з BOM, jsonb як JSON-рядок у клітинці
export function toCsv(rows) {
  const cols = [];
  for (const row of rows) for (const k of Object.keys(row)) if (k !== 'email' && k !== 'token' && !cols.includes(k)) cols.push(k);
  const cell = v => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + [cols.join(','), ...rows.map(row => cols.map(k => cell(row[k])).join(','))].join('\r\n') + '\r\n';
}

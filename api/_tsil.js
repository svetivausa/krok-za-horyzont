// «Одна ціль до 31 березня»: спільна логіка для api/tsil.js і api/tsil-zvirka.js.
// Файл з «_» на початку Vercel не робить окремою функцією.
// Бали і модель живуть тільки тут: сторінка знає лише номер вибраного варіанта.
// Дата («зараз») завжди приходить параметром: обробники передають new Date(),
// автотести (tools/tsil.test.mjs) підставляють свою. Іншої підміни дати немає.

export const MODEL = 'v0.5';
export const BASE_P = 0.43;
export const END = '2027-03-31';    // день звірки
export const OPEN = '2027-01-01';   // перший день прийому
export const CLOSE = '2027-01-15';  // останній день прийому (включно)
export const JAN = '2027-01-31';    // з цього дня відкривається перша звірка
export const FEB = '2027-02-28';    // з цього дня етап звірки «лютий»

// особисте посилання на звірку (те саме, що в листах)
export const SITE = 'https://www.svitlana-slipchenko.pp.ua';
export const zvirkaLink = token => `${SITE}/tsil-zvirka?t=${token}`;

// Питання 4–14: тексти дослівно (для запису в базу) і бали.
// Порядок варіантів збігається з tsil.html, це перевіряє автотест.
export const Q = {
  b:     [['Так само сильно', 10], ['Потрібен, але вже менше', 7], ['Майже не потрібен', 3], ['Тоді він мені ні до чого', 0]],
  press: [['На мене розраховують, відмовитись буде непросто', 10], ['Хтось чекає, але я можу передумати', 5], ['Це важливо лише мені', 0]],
  d_f:   [['Майже щодня', 10], ['Кілька разів на тиждень', 7], ['Було раз чи два', 4], ['Ще збираюсь почати', 2]],
  d_v:   [['Знаю кроки і вже йду ними', 9], ['Знаю перший крок, далі розберусь', 5], ['Поки читаю, дивлюсь, готуюсь', 3], ['Ще не знаю, з чого почати', 1]],
  d_q:   [['Підкаже людина, яка це вміє', 9], ['Порівняю з тими, у кого вже вийшло', 7], ['Відчую', 4], ['Ще не думаю про це', 2]],
  p:     [['«Я це вмію»', 9], ['«Я вчуся, і в мене вийде»', 7], ['«Спробую, а там побачимо»', 5], ['«Мабуть, це не для мене»', 1]],
  o:     [['Мені допомагають', 9], ['Ніхто не заважає', 6], ['Часом щось гальмує', 4], ['Майже завжди щось стає на заваді', 1]],
  m:     [['Беру і пробую', 9], ['Помічаю, але відкладаю', 5], ['Розумію вже потім, що то був шанс', 3], ['Не пригадую такого', 3]],
  st:    [['Через кілька днів', 9], ['Через кілька тижнів', 6], ['Через кілька місяців', 3], ['Зазвичай уже не повертаюсь', 1]],
  pi:    [['Такого немає', 10], ['Є, але це не завадить', 8], ['Є, і це може завадити', 5], ['Є, і через це може не вийти зовсім', 2]],
};
export const RES = ['Час', 'Сили', 'Гроші', 'Знання й навички', 'Люди, до яких можна звернутись'];

// Звірка січня і лютого
export const ZV_GOING = [['Так', true], ['Ні, ціль відпущено', false]];
export const ZV_FREQ = ['Майже щодня', 'Кілька разів на тиждень', 'Було раз чи два', 'Зовсім не роблю'];

export const LIMITS = { goal: 250, proof: 500, changed: 1000 };

// ── дати за Києвом ──
export function kyivDate(now) {
  // 'YYYY-MM-DD' календарного дня в Києві
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function weeksLeft(now) {
  const days = (Date.parse(END + 'T00:00:00Z') - Date.parse(kyivDate(now) + 'T00:00:00Z')) / 864e5;
  return days / 7;
}
// 'soon' до 1 січня, 'open' 1–15 січня, 'closed' з 16 січня
export function intake(now) {
  const d = kyivDate(now);
  return d < OPEN ? 'soon' : d <= CLOSE ? 'open' : 'closed';
}
// до 31 січня звірки ще немає: посилання показує лише ціль
export const early = now => kyivDate(now) < JAN;
// етап звірки: до 27 лютого січень, з 28 лютого лютий, з 31 березня фінал
export function stage(now) {
  const d = kyivDate(now);
  return d < FEB ? 'jan' : d < END ? 'feb' : 'final';
}

// ── тестові й службові записи ──
export const isTestGoal = goal => /^ТЕСТ(?![А-ЯІЇЄҐа-яіїєґA-Za-z])/.test(String(goal || '').trim());
const NO_MAIL = ['svetivausa@gmail.com', 'svetiva1@ukr.net'];
export const noMail = email => {
  const e = String(email || '').trim().toLowerCase();
  return NO_MAIL.includes(e) || e.includes('prognoz-test');
};

// ── модель v0.5 ──
// x: {b, press, d_f, d_v, d_q, p, o, m, res, st, pi} у балах
export function forecast(x, weeks) {
  const h = Math.max(x.b, 0.6 * x.press);
  const g = 2 ** ((5 - h) / 2) * 2 ** ((5 - x.st) / 6);
  const hold = Math.exp(-0.28 * weeks ** 0.46 * g);
  const s = (x.d_q + 1.5 * x.d_v + 1.5 * x.d_f + x.p + x.o + x.m + x.res) / 8;
  let gate = [x.d_q, x.d_v, x.d_f, x.p, x.o, x.m, x.res].reduce((a, v) => a * Math.min(1, v / 2), 1);
  if (x.p < 3) gate *= x.p / 3;
  const reach = gate / (1 + Math.exp(-(s - 4.5) * 0.7));
  const formula_p = Math.min(hold * reach, x.pi / 10, 0.95);
  return { weeks, hold, reach, formula_p, base_p: BASE_P, model: MODEL };
}

// ── розбір анкети ──
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const idx = (v, n) => (Number.isInteger(v) && v >= 0 && v < n ? v : null);

// b: тіло запиту зі сторінки. Повертає {error} або {goal, proof, self_p, answers, scores}
export function parseAnswers(b) {
  const goal = str(b.goal, LIMITS.goal), proof = str(b.proof, LIMITS.proof);
  if (!goal) return { error: 'goal' };
  if (!proof) return { error: 'proof' };
  const self_p = Number.isInteger(b.self_p) && b.self_p >= 0 && b.self_p <= 100 ? b.self_p : null;
  if (self_p === null) return { error: 'self_p' };
  const a = b.a && typeof b.a === 'object' ? b.a : {};
  const answers = {}, scores = {};
  for (const [k, opts] of Object.entries(Q)) {
    const i = idx(a[k], opts.length);
    if (i === null) return { error: k };
    answers[k] = { i, text: opts[i][0], score: opts[i][1] };
    scores[k] = opts[i][1];
  }
  const picked = Array.isArray(a.res) ? [...new Set(a.res.filter(i => idx(i, RES.length) !== null))].sort() : [];
  scores.res = Math.max(1, 2 * picked.length);
  answers.res = { i: picked, text: picked.map(i => RES[i]), score: scores.res };
  return { goal, proof, self_p, answers, scores };
}

// ── фінал: хто був найближче ──
export function verdict(g) {
  const y = g.final_done ? 1 : 0;
  const preds = [['Ти', g.self_p / 100], ['Статистика', g.base_p], ['Формула', g.formula_p]];
  const d = preds.map(([n, p]) => [n, Math.abs(p - y)]);
  const best = Math.min(...d.map(x => x[1]));
  return {
    done: g.final_done, at: g.final_at,
    you: g.self_p, stat: Math.round(g.base_p * 100), formula: Math.round(g.formula_p * 100),
    closest: d.filter(x => x[1] - best < 1e-9).map(x => x[0]),
  };
}

// Що звірка віддає назовні. Прогнози (formula_p, base_p) лише з 31 березня і лише після фінальної відповіді.
export function zvirkaView(g, checkins, now) {
  const st = stage(now);
  const view = { goal: g.goal, stage: st };
  if (st === 'final') {
    if (g.final_done === true || g.final_done === false) view.final = verdict(g);
  } else if (early(now)) {
    view.early = true;
  } else {
    view.answered = (checkins || []).some(c => c.stage === st);
  }
  return view;
}

// ── Supabase ──
export const SUPABASE_URL = 'https://qqxcxsxmoelcmyletirl.supabase.co';
export function sbHeaders(key, extra = {}) {
  const h = { apikey: key, 'Content-Type': 'application/json', ...extra };
  if (!key.startsWith('sb_')) h.Authorization = `Bearer ${key}`; // нові ключі sb_secret_… не JWT
  return h;
}

// ── MailerLite ──
export const ML_GROUP = 'Ціль 31 березня';
export const ML_FIELDS = ['tsil_goal', 'tsil_token', 'tsil_final'];
export async function mailerlite(email, fields, { addToGroup }) {
  const apiKey = process.env.MAILERLITE_API_KEY;
  if (!apiKey) throw new Error('MAILERLITE_API_KEY is not set');
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' };
  const call = async (path, opts = {}) => {
    const r = await fetch('https://connect.mailerlite.com/api' + path, { headers, ...opts });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`${opts.method || 'GET'} ${path}: ${r.status} ${JSON.stringify(data)}`);
    return data;
  };
  const have = new Set(((await call('/fields?limit=100')).data || []).map(f => f.key));
  for (const k of ML_FIELDS) if (!have.has(k)) await call('/fields', { method: 'POST', body: JSON.stringify({ name: k, type: 'text' }) });
  const body = { email, fields };
  if (addToGroup) {
    const groups = (await call(`/groups?limit=100&filter[name]=${encodeURIComponent(ML_GROUP)}`)).data || [];
    let group = groups.find(g => g.name === ML_GROUP);
    if (!group) group = (await call('/groups', { method: 'POST', body: JSON.stringify({ name: ML_GROUP }) })).data;
    body.groups = [group.id];
  }
  // повертає статус підписника: 'active', 'unsubscribed' тощо.
  // Відписаних назад не підписуємо: resubscribe не передаємо.
  const r = await call('/subscribers', { method: 'POST', body: JSON.stringify(body) });
  return r?.data?.status || null;
}

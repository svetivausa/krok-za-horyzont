// Автотести «Одна ціль до 31 березня». Запуск: node --test tools/tsil.test.mjs
// Дата підміняється ТІЛЬКИ тут (mock.timers для Date і параметр now у чистих функціях).
// У коді api/ підміни дати немає: обробники завжди беруть new Date().
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { forecast, intake, stage, weeksLeft, kyivDate, Q, RES, isTestGoal, noMail, zvirkaView } from '../api/_tsil.js';
import createHandler from '../api/tsil.js';
import zvirkaHandler from '../api/tsil-zvirka.js';

const K = ['b', 'press', 'd_f', 'd_v', 'd_q', 'p', 'o', 'm', 'res', 'st', 'pi'];
const sc = arr => Object.fromEntries(K.map((k, i) => [k, arr[i]]));

test('модель v0.5: шість автотестів', () => {
  const T = [
    [[10, 0, 10, 9, 9, 9, 9, 9, 10, 9, 10], 13, 0.87],
    [[7, 5, 7, 5, 7, 7, 6, 5, 6, 6, 8], 13, 0.50],
    [[7, 5, 7, 5, 7, 7, 6, 5, 6, 6, 8], 11, 0.52],
    [[0, 10, 7, 9, 9, 7, 6, 5, 8, 6, 10], 13, 0.50],
    [[10, 0, 7, 5, 7, 1, 6, 5, 6, 6, 10], 13, 0.09],
    [[10, 0, 10, 9, 9, 9, 9, 9, 10, 9, 2], 13, 0.20],
  ];
  for (const [a, w, e] of T) assert.equal(forecast(sc(a), w).formula_p.toFixed(2), e.toFixed(2), JSON.stringify(a) + ' ' + w);
});

// Час Києва: до 28.03.2027 UTC+2, з 28.03 літній UTC+3
const D = {
  '31.12':       '2026-12-31T12:00:00+02:00',
  '01.01 00:00': '2027-01-01T00:00:00+02:00',
  '15.01 23:59': '2027-01-15T23:59:00+02:00',
  '16.01 00:00': '2027-01-16T00:00:00+02:00',
  '31.01':       '2027-01-31T10:00:00+02:00',
  '27.02 23:59': '2027-02-27T23:59:00+02:00',
  '28.02 00:00': '2027-02-28T00:00:00+02:00',
  '30.03 23:59': '2027-03-30T23:59:00+03:00',
  '31.03 00:00': '2027-03-31T00:00:00+03:00',
  '07.04':       '2027-04-07T10:00:00+03:00',
};
const at = k => new Date(D[k]);

test('дати: прийом цілей', () => {
  assert.equal(intake(at('31.12')), 'soon');
  assert.equal(intake(at('01.01 00:00')), 'open');
  assert.equal(intake(at('15.01 23:59')), 'open');
  assert.equal(intake(at('16.01 00:00')), 'closed');
  // 15.01 23:59 у Києві це ще 21:59 UTC того ж дня, а 16.01 00:00 у Києві це 15.01 22:00 UTC
  assert.equal(kyivDate(new Date('2027-01-15T22:00:00Z')), '2027-01-16');
});

test('дати: тижні до 31.03', () => {
  assert.equal(weeksLeft(at('31.12')), 90 / 7);
  assert.equal(weeksLeft(at('01.01 00:00')), 89 / 7);
  assert.equal(weeksLeft(at('15.01 23:59')), 75 / 7);
});

test('дати: етапи звірки', () => {
  assert.equal(stage(at('31.01')), 'jan');
  assert.equal(stage(at('27.02 23:59')), 'jan');
  assert.equal(stage(at('28.02 00:00')), 'feb');
  assert.equal(stage(at('30.03 23:59')), 'feb');
  assert.equal(stage(at('31.03 00:00')), 'final');
  assert.equal(stage(at('07.04')), 'final');
});

test('тестові цілі і службові адреси', () => {
  assert.ok(isTestGoal('ТЕСТ пробіжка'));
  assert.ok(isTestGoal('ТЕСТ: англійська'));
  assert.ok(!isTestGoal('Тестування продукту'));
  assert.ok(!isTestGoal('ТЕСТУВАННЯ'));
  assert.ok(noMail('SvetivaUSA@gmail.com') && noMail('svetiva1@ukr.net') && noMail('prognoz-test+1@x.com'));
  assert.ok(!noMail('someone@example.com'));
});

test('сторінка: тексти варіантів дослівно як на сервері, без балів і назв компонентів', () => {
  const html = readFileSync(new URL('../tsil.html', import.meta.url), 'utf8');
  for (const [k, opts] of Object.entries(Q)) {
    const m = html.match(new RegExp(`\\{id:"${k}",[^\\n]*?o:(\\[[^\\]]*\\])`));
    assert.ok(m, 'немає питання ' + k);
    assert.deepEqual(JSON.parse(m[1]), opts.map(o => o[0]), k);
  }
  assert.deepEqual(JSON.parse(html.match(/\{id:"res",[^\n]*?o:(\[[^\]]*\])/)[1]), RES);
  for (const w of ['score', 'formula', 'hold', 'reach', 'base_p', 'Бажання', 'Переконання', 'Обставини', 'Можливості', 'Ресурси', 'стійкість'])
    assert.ok(!html.includes(w), 'на сторінці є «' + w + '»');
});

// ── API з підставленою датою і підробленими Supabase/MailerLite ──
function fakeRes() {
  const r = { code: 0, body: null, headers: {} };
  r.status = c => { r.code = c; return r; };
  r.json = b => { r.body = b; return r; };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  return r;
}
const goodBody = (goal, email = 'person@example.com') => ({
  goal, proof: 'Побачать відео', self_p: 60, email, consent: true, src: 'test', hp: '',
  a: { b: 0, press: 2, d_f: 0, d_v: 0, d_q: 0, p: 0, o: 0, m: 0, res: [0, 1, 2, 3, 4], st: 0, pi: 0 },
});
function stubFetch(db) {
  const calls = { inserted: [], ml: 0, patched: [] };
  globalThis.fetch = async (url, opts = {}) => {
    url = String(url);
    const ok = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-range': '0-0/1', ...headers } });
    if (url.includes('mailerlite')) { calls.ml++; return ok({ data: [] }); }
    if (url.includes('resend')) return ok({});
    if (url.includes('/tsil_goals') && opts.method === 'POST') {
      const row = JSON.parse(opts.body);
      if (db.dupe) return ok({ code: '23505' }, 409);
      calls.inserted.push(row); return ok([{ id: 'g1' }], 201);
    }
    if (url.includes('/tsil_goals') && opts.method === 'PATCH') {
      const p = JSON.parse(opts.body); calls.patched.push(p);
      if (db.goal.final_done !== null) return ok([]);
      Object.assign(db.goal, p); return ok([db.goal]);
    }
    if (url.includes('/tsil_goals')) return ok(db.goal ? [db.goal] : []);
    if (url.includes('/tsil_checkins')) return ok(null, 201);
    throw new Error('unexpected fetch ' + url);
  };
  return calls;
}
async function call(handler, now, req, db = {}) {
  mock.timers.enable({ apis: ['Date'], now: new Date(now) });
  const calls = stubFetch(db);
  try { const res = fakeRes(); await handler(req, res); return { res, calls }; }
  finally { mock.timers.reset(); }
}
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test';
process.env.MAILERLITE_API_KEY = 'ml_test';
const post = body => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body });

test('API запису: дати прийому', async () => {
  let r = await call(createHandler, D['31.12'], post(goodBody('Пробігти 5 км')));
  assert.equal(r.res.code, 403); assert.equal(r.res.body.error, 'soon');
  r = await call(createHandler, D['31.12'], post(goodBody('ТЕСТ пробігти 5 км')));
  assert.equal(r.res.code, 200);
  r = await call(createHandler, D['01.01 00:00'], post(goodBody('Пробігти 5 км')));
  assert.equal(r.res.code, 200); assert.equal(r.calls.inserted[0].weeks, 89 / 7);
  r = await call(createHandler, D['15.01 23:59'], post(goodBody('Пробігти 5 км')));
  assert.equal(r.res.code, 200); assert.equal(r.calls.inserted[0].weeks, 75 / 7);
  r = await call(createHandler, D['16.01 00:00'], post(goodBody('ТЕСТ пробігти 5 км')));
  assert.equal(r.res.code, 403); assert.equal(r.res.body.error, 'closed');
});

test('API запису: прогноз записано, але не віддано; MailerLite лише для справжніх', async () => {
  let r = await call(createHandler, D['01.01 00:00'], post(goodBody('Пробігти 5 км')));
  const row = r.calls.inserted[0];
  assert.deepEqual(Object.keys(r.res.body).sort(), ['goal', 'self_p', 'success']);
  assert.ok(!/formula|base_p|hold|reach|token/.test(JSON.stringify(r.res.body)));
  assert.equal(row.model, 'v0.5'); assert.equal(row.base_p, 0.43); assert.ok(row.formula_p > 0 && row.formula_p <= 0.95);
  assert.equal(row.answers.m.text, 'Беру і пробую'); assert.equal(row.answers.res.score, 10); assert.equal(row.is_test, false);
  assert.ok(r.calls.ml > 0, 'справжня ціль іде в MailerLite');
  r = await call(createHandler, D['01.01 00:00'], post(goodBody('ТЕСТ пробігти')));
  assert.equal(r.calls.ml, 0, 'тестова ціль не йде в MailerLite'); assert.equal(r.calls.inserted[0].is_test, true);
  r = await call(createHandler, D['01.01 00:00'], post(goodBody('Пробігти 5 км', 'svetivausa@gmail.com')));
  assert.equal(r.calls.ml, 0, 'службова адреса не йде в MailerLite');
  r = await call(createHandler, D['01.01 00:00'], post(goodBody('Пробігти 5 км')), { dupe: true });
  assert.equal(r.res.code, 409); assert.equal(r.res.body.error, 'exists');
  r = await call(createHandler, D['01.01 00:00'], post({ ...goodBody('Пробігти'), consent: false }));
  assert.equal(r.res.code, 400);
  r = await call(createHandler, D['01.01 00:00'], post({ ...goodBody('Пробігти'), self_p: undefined }));
  assert.equal(r.res.code, 400);
});

const goal = () => ({ id: 'g1', email: 'person@example.com', goal: 'Пробігти 5 км', self_p: 60, formula_p: 0.5046, base_p: 0.43,
  is_test: false, final_done: null, final_at: null, tsil_checkins: [] });
const TOKEN = 'abcdefghijklmnopqrstuvwxyz012345';
const get = { method: 'GET', query: { t: TOKEN } };
const leak = body => /formula|base_p|0\.43|0\.5046|"stat"|"you"/.test(JSON.stringify(body));

test('звірка: до 31.03 і до фінальної відповіді прогнози не віддаються', async () => {
  for (const k of ['31.01', '28.02 00:00', '30.03 23:59']) {
    const r = await call(zvirkaHandler, D[k], get, { goal: goal() });
    assert.equal(r.res.code, 200); assert.ok(!leak(r.res.body), k + ': ' + JSON.stringify(r.res.body));
    // навіть якщо в базі вже є фінал (раніше строку), до 31.03 він не відкривається
    const r2 = await call(zvirkaHandler, D[k], get, { goal: { ...goal(), final_done: true } });
    assert.ok(!leak(r2.res.body), k);
    // спроба відповісти «фінал» до 31.03
    const r3 = await call(zvirkaHandler, D[k], post({ t: TOKEN, stage: 'final', done: true }), { goal: goal() });
    assert.equal(r3.res.code, 409); assert.ok(!leak(r3.res.body)); assert.equal(r3.calls.patched.length, 0);
  }
  let r = await call(zvirkaHandler, D['31.03 00:00'], get, { goal: goal() });
  assert.equal(r.res.body.stage, 'final'); assert.ok(!leak(r.res.body), '31.03 без відповіді');
  // чисті функції теж
  assert.ok(!leak(zvirkaView({ ...goal(), final_done: false }, [], at('30.03 23:59'))));
});

test('звірка: фінальна відповідь 31.03 і пізніше відкриває три прогнози, записується один раз', async () => {
  let db = { goal: goal() };
  let r = await call(zvirkaHandler, D['31.03 00:00'], post({ t: TOKEN, stage: 'final', done: false }), db);
  assert.equal(r.res.code, 200); assert.deepEqual(r.res.body.final.closest, ['Статистика']);
  assert.equal(r.res.body.final.formula, 50); assert.equal(r.res.body.final.stat, 43); assert.equal(r.res.body.final.you, 60);
  assert.ok(db.goal.final_at, 'дата відповіді збережена'); assert.ok(r.calls.ml > 0, 'позначка в MailerLite');
  // повторне натискання з іншою відповіддю не змінює записане
  r = await call(zvirkaHandler, D['07.04'], post({ t: TOKEN, stage: 'final', done: true }), db);
  assert.equal(r.res.body.final.done, false);
  // відповідь після 31.03 (7 квітня) теж приймається
  db = { goal: goal() };
  r = await call(zvirkaHandler, D['07.04'], post({ t: TOKEN, stage: 'final', done: true }), db);
  assert.equal(r.res.code, 200); assert.equal(db.goal.final_done, true); assert.deepEqual(r.res.body.final.closest, ['Ти']);
  // GET після відповіді показує те саме
  r = await call(zvirkaHandler, D['07.04'], get, db);
  assert.equal(r.res.body.final.formula, 50);
});

test('звірка: січень/лютий записує тільки POST, GET нічого не пише', async () => {
  let r = await call(zvirkaHandler, D['31.01'], get, { goal: goal() });
  assert.equal(r.res.body.stage, 'jan'); assert.equal(r.calls.patched.length, 0);
  r = await call(zvirkaHandler, D['31.01'], post({ t: TOKEN, stage: 'jan', going: true, freq: 3, changed: '' }), { goal: goal() });
  assert.equal(r.res.code, 200);
  r = await call(zvirkaHandler, D['31.01'], post({ t: TOKEN, stage: 'jan', going: true }), { goal: goal() });
  assert.equal(r.res.code, 400, 'без частоти не записує');
  r = await call(zvirkaHandler, D['28.02 00:00'], get, { goal: { ...goal(), tsil_checkins: [{ stage: 'feb' }] } });
  assert.equal(r.res.body.stage, 'feb'); assert.equal(r.res.body.answered, true);
});

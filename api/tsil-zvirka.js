// «Одна ціль до 31 березня»: звірка за токеном з листа.
// GET лише читає (поштові сервіси самі відкривають посилання), записує тільки POST після натискання кнопки.
// Прогнози віддаються лише з 31 березня і лише після фінальної відповіді (див. zvirkaView у _tsil.js).
import { stage, early, zvirkaView, verdict, ZV_GOING, ZV_FREQ, LIMITS, isTestGoal, noMail, mailerlite, SUPABASE_URL, sbHeaders } from './_tsil.js';

const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const TOKEN_RE = /^[\w-]{20,64}$/;

async function loadGoal(key, token) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/tsil_goals?token=eq.${encodeURIComponent(token)}&select=id,email,goal,self_p,formula_p,base_p,is_test,final_done,final_at,tsil_checkins(stage)`, {
    headers: sbHeaders(key),
  });
  if (!r.ok) throw new Error(`load ${r.status} ${await r.text()}`);
  return (await r.json())[0] || null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return res.status(500).json({ error: 'storage' });
  const now = new Date();

  const token = String((req.method === 'GET' ? req.query?.t : req.body?.t) || '');
  if (!TOKEN_RE.test(token)) return res.status(404).json({ error: 'not_found' });

  let g;
  try { g = await loadGoal(key, token); } catch (e) { console.error('tsil-zvirka:', e.message); return res.status(502).json({ error: 'storage' }); }
  if (!g) return res.status(404).json({ error: 'not_found' });

  if (req.method === 'GET') return res.status(200).json(zvirkaView(g, g.tsil_checkins, now));
  if (req.method !== 'POST' || !isObj(req.body)) return res.status(405).json({ error: 'Method not allowed' });

  const b = req.body, st = stage(now);
  // сторінка передає етап, який показувала; якщо за цей час настав інший, просимо оновити
  if (b.stage !== st) return res.status(409).json({ error: 'stage_changed', stage: st });
  // до 31 січня питань ще немає
  if (st === 'jan' && early(now)) return res.status(409).json({ error: 'early' });

  try {
    if (st === 'final') {
      if (typeof b.done !== 'boolean') return res.status(400).json({ error: 'done' });
      if (g.final_done === null) {
        const at = now.toISOString();
        // умова final_done=is.null: навіть два одночасні натискання не перезапишуть відповідь
        const r = await fetch(`${SUPABASE_URL}/rest/v1/tsil_goals?id=eq.${g.id}&final_done=is.null`, {
          method: 'PATCH', headers: sbHeaders(key, { Prefer: 'return=representation' }), body: JSON.stringify({ final_done: b.done, final_at: at }),
        });
        if (!r.ok) throw new Error(`final ${r.status} ${await r.text()}`);
        const upd = (await r.json())[0];
        if (upd) {
          g.final_done = upd.final_done; g.final_at = upd.final_at;
          // позначка в MailerLite для квітневого нагадування (тільки тим, хто не відповів)
          if (!g.is_test && !isTestGoal(g.goal) && !noMail(g.email)) {
            try { await mailerlite(g.email, { tsil_final: b.done ? 'так' : 'ні' }, { addToGroup: false }); }
            catch (e) { console.error('tsil-zvirka: mailerlite failed', e.message); }
          }
        } else {
          g = await loadGoal(key, token); // хтось встиг раніше: віддаємо записане
        }
      }
      return res.status(200).json({ goal: g.goal, stage: st, final: verdict(g) });
    }

    // січень або лютий
    const going = ZV_GOING.find(([, v]) => v === b.going);
    const freq = Number.isInteger(b.freq) && b.freq >= 0 && b.freq < ZV_FREQ.length ? b.freq : null;
    if (!going) return res.status(400).json({ error: 'going' });
    if (freq === null) return res.status(400).json({ error: 'freq' });
    const answers = {
      going: { value: going[1], text: going[0] },
      freq: { i: freq, text: ZV_FREQ[freq] },
      changed: typeof b.changed === 'string' ? b.changed.trim().slice(0, LIMITS.changed) : '',
    };
    const r = await fetch(`${SUPABASE_URL}/rest/v1/tsil_checkins`, {
      method: 'POST', headers: sbHeaders(key, { Prefer: 'return=minimal' }), body: JSON.stringify({ goal_id: g.id, stage: st, answers }),
    });
    if (r.status === 409) return res.status(409).json({ error: 'answered' });
    if (!r.ok) throw new Error(`checkin ${r.status} ${await r.text()}`);
    return res.status(200).json({ success: true, stage: st });
  } catch (e) {
    console.error('tsil-zvirka:', e.message);
    return res.status(502).json({ error: 'storage' });
  }
}

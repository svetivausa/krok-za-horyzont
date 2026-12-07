// «Вежа твого часу»: підписка в групу «Вежа» в MailerLite з результатами розрахунку.
// ID групи: змінна оточення MAILERLITE_GROUP_VEZHA. Ключ API: MAILERLITE_API_KEY.
// Поля (створити в MailerLite → Subscribers → Fields): vezha_age, vezha_horizon,
// vezha_hours_day, vezha_years_free, vezha_plan,
// vezha_hours_txt, vezha_years_txt, vezha_horizon_txt (Text, для тексту листа).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKey = process.env.MAILERLITE_API_KEY;
  const groupId = process.env.MAILERLITE_GROUP_VEZHA;
  if (!apiKey || !groupId) return res.status(500).json({ error: 'Not configured' });

  const b = req.body || {};
  const email = String(b.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) return res.status(400).json({ error: 'Invalid email' });

  const num = (v, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 10) / 10)) : null;
  };
  const txt = v => String(v || '').replace(/[<>]/g, '').trim().slice(0, 40);
  const fields = {
    vezha_age: num(b.age, 0, 120),
    vezha_horizon: num(b.ageCalc, 0, 120),
    vezha_hours_day: num(b.hoursDay, 0, 24),
    vezha_years_free: num(b.yearsFree, 0, 120),
    vezha_plan: String(b.plan || '').trim().slice(0, 1000),
    // ті самі значення текстом зі словом: «4,2 години», «2,5 року», «86 років»
    vezha_hours_txt: txt(b.hoursTxt),
    vezha_years_txt: txt(b.yearsTxt),
    vezha_horizon_txt: txt(b.horizonTxt)
  };

  try {
    const r = await fetch('https://connect.mailerlite.com/api/subscribers', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ email, fields, groups: [groupId] })
    });
    if (!r.ok) {
      console.error('vezha: mailerlite', r.status, await r.text());
      return res.status(502).json({ error: 'Upstream error' });
    }
    return res.status(200).json({ success: true });
  } catch (e) {
    console.error('vezha: fetch', e);
    return res.status(500).json({ error: 'Server error' });
  }
}

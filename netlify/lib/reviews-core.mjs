/* Reviews: anyone can read and write, only the administrator can mark one as solved or delete it.
   `store` is a Netlify Blobs store, `password` is the ADMIN_PASSWORD environment variable. */
const MAX_TEXT = 1000, MAX_BODY = 8000, MAX_SHOWN = 200, MAX_STORED = 3000;
const ID = /^\d{14}-[a-z0-9]{8}$/;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const clean = (v, n) => (typeof v === 'string' ? v : '').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, n);

export async function isAdmin(req, password) {
  const given = req.headers.get('x-admin') || '';
  if (!given || !password || password.length < 10) return false; /* no password set: nobody is the administrator */
  const hash = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  let sent = given; try { sent = decodeURIComponent(given); } catch { /* not encoded */ }
  const [a, b] = await Promise.all([hash(sent.trim()), hash(password)]);
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function handle(req, store, password) {
  password = (password || '').trim();
  const admin = await isAdmin(req, password);
  if (req.method === 'GET') {
    const { blobs } = await store.list({ prefix: 'r/' });
    const keys = blobs.map(b => b.key).sort().reverse().slice(0, MAX_SHOWN);
    const items = (await Promise.all(keys.map(k => store.get(k, { type: 'json' }).catch(() => null)))).filter(Boolean);
    return json({ items, admin, ready: password.length >= 10 }); /* ready: a long enough password is set on the server */
  }
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: 'too long' }, 413);
  let body; try { body = JSON.parse(raw || '{}'); } catch { body = null; }
  if (!body || typeof body !== 'object') return json({ error: 'bad request' }, 400);

  if (req.method === 'POST') {
    if (body.website) return json({ ok: true }); /* a field people cannot see: only robots fill it in */
    const text = clean(body.text, MAX_TEXT);
    if (!text) return json({ error: 'empty' }, 400);
    if ((await store.list({ prefix: 'r/' })).blobs.length >= MAX_STORED) return json({ error: 'full' }, 503);
    const time = new Date().toISOString();
    const id = time.replace(/\D/g, '').slice(0, 14) + '-' + [...crypto.getRandomValues(new Uint8Array(8))].map(n => (n % 36).toString(36)).join('');
    const item = { id, time, text, model: clean(body.model, 20).replace(/[^a-z]/g, ''), size: clean(body.size, 40).replace(/[^\d.,× ]/g, ''), done: false };
    await store.setJSON('r/' + id, item);
    return json({ item }, 201);
  }
  if (req.method === 'PATCH' || req.method === 'DELETE') {
    if (!admin) return json({ error: 'forbidden' }, 403);
    if (!ID.test(body.id || '')) return json({ error: 'bad id' }, 400);
    const key = 'r/' + body.id;
    if (req.method === 'DELETE') { await store.delete(key); return json({ ok: true }); }
    const item = await store.get(key, { type: 'json' });
    if (!item) return json({ error: 'not found' }, 404);
    item.done = body.done === true;
    await store.setJSON(key, item);
    return json({ item });
  }
  return json({ error: 'method' }, 405);
}

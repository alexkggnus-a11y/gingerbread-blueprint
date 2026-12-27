/* Visits: every page opening adds one record, only the administrator can read them.
   No cookies and no IP addresses are stored. People are told apart within one day (UTC) by a hash
   made with a random key; the key is deleted when the next day starts, so the hash cannot be traced back.
   A record is an empty blob, everything is in its key: v/<day>/<hhmmss>_<person>_<country>_<device>_<language>_<source> */
import { isAdmin } from './reviews-core.mjs';
const DAYS = 31, MAX_ITEMS = 20000;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const only = (v, re, n) => (typeof v === 'string' ? v : '').replace(re, '').slice(0, n);
const hex = bytes => [...bytes].map(n => n.toString(16).padStart(2, '0')).join('');

async function dayKey(store, day) {
  const key = 's/' + day;
  let salt = await store.get(key, { type: 'json' });
  if (salt) return salt;
  await store.setJSON(key, hex(crypto.getRandomValues(new Uint8Array(16))), { onlyIfNew: true }); /* two first visitors at once: one key wins */
  salt = await store.get(key, { type: 'json' });
  const { blobs } = await store.list({ prefix: 's/' });
  await Promise.all(blobs.filter(b => b.key < key).map(b => store.delete(b.key)));
  return salt;
}

export async function handleVisits(req, store, password, who, now = new Date()) {
  if (req.method === 'GET') {
    if (!await isAdmin(req, (password || '').trim())) return json({ error: 'forbidden' }, 403);
    const keys = (await store.list({ prefix: 'v/' })).blobs.map(b => b.key).sort();
    const from = 'v/' + new Date(now - DAYS * 864e5).toISOString().slice(0, 10);
    const items = keys.filter(k => k >= from).slice(-MAX_ITEMS).map(k => {
      const [, day, rest] = k.split('/'), [t, person, country, device, lang, source] = rest.split('_');
      return { time: `${day}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}Z`, person, country, device, lang, source };
    });
    return json({ items, total: keys.length, since: keys.length ? keys[0].split('/')[1] : '' });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const site = req.headers.get('sec-fetch-site'), ua = req.headers.get('user-agent') || '';
  if (site && site !== 'same-origin') return json({ error: 'forbidden' }, 403);
  const raw = await req.text();
  if (raw.length > 1000) return json({ error: 'too long' }, 413);
  let body; try { body = JSON.parse(raw || '{}'); } catch { body = null; }
  if (!body || typeof body !== 'object') return json({ error: 'bad request' }, 400);
  if (!ua || /bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(ua)) return json({ ok: true }); /* robots are not people */
  const iso = now.toISOString(), day = iso.slice(0, 10), salt = await dayKey(store, day);
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode([salt, who.ip || '', ua].join('|')));
  const key = [iso.slice(11, 19).replace(/:/g, ''), hex(new Uint8Array(sum).slice(0, 6)), only(who.country, /[^A-Z]/g, 2), /mobi|android|iphone|ipad/i.test(ua) ? 'm' : 'd',
    only(body.lang, /[^a-zA-Z-]/g, 10), only(body.source, /[^a-z0-9.-]/g, 60)].join('_');
  await store.setJSON(`v/${day}/${key}`, 1);
  return json({ ok: true }, 201);
}

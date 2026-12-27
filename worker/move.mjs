/* One-time move of the records from the old Netlify site. Runs by itself, is marked as done only after it has worked,
   and never overwrites anything. Remove OLD_SITE from wrangler.jsonc to switch it off. */
const DONE = 'm/moved', WAIT = 10 * 60e3;
const tried = {};
async function once(store, name, work) {
  if (tried[name] === true || Date.now() - (tried[name] || 0) < WAIT) return; /* after a failure: try again in ten minutes */
  if (await store.get(DONE)) { tried[name] = true; return; }
  tried[name] = Date.now();
  try { await work(); await store.setJSON(DONE, new Date().toISOString()); tried[name] = true; } catch (e) { console.error('move', name, e); }
}
async function ask(url, headers = {}) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('old site answered ' + r.status);
  return r.json();
}
/* reviews are public, so the first visitor starts the move */
export const moveReviews = (store, old) => once(store, 'reviews', async () => {
  const { items } = await ask(old + '/api/reviews');
  if (!Array.isArray(items)) throw new Error('no list');
  await store.addAll(items.map(x => ['r/' + x.id, x]));
});
/* visits are for the administrator only: moved when the administrator opens the statistics, with the password they typed */
export const moveVisits = (store, old, password) => once(store, 'visits', async () => {
  const { items } = await ask(old + '/api/visits', { 'x-admin': password });
  if (!Array.isArray(items)) throw new Error('no list');
  await store.addAll(items.map(x => [`v/${x.time.slice(0, 10)}/` + [x.time.slice(11, 19).replace(/:/g, ''), x.person, x.country, x.device, x.lang, x.source].join('_'), 1]));
});

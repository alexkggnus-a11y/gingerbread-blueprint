import { handle, isAdmin } from '../netlify/lib/reviews-core.mjs';
import { handleVisits } from '../netlify/lib/visits-core.mjs';
import { makeStore } from './store.mjs';
import { handleBot } from './bot.mjs';
import { moveReviews, moveVisits } from './move.mjs';
const answer = (error, status) => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname, ip = req.headers.get('cf-connecting-ip') || '';
    try {
      if (path === '/api/reviews') {
        if (env.LIMIT_REVIEWS && !(await env.LIMIT_REVIEWS.limit({ key: ip })).success) return answer('slow down', 429);
        const store = makeStore(env.DB, 'reviews');
        if (env.OLD_SITE && req.method === 'GET') await moveReviews(store, env.OLD_SITE);
        return await handle(req, store, env.ADMIN_PASSWORD);
      }
      if (path === '/api/visits') {
        if (env.LIMIT_VISITS && !(await env.LIMIT_VISITS.limit({ key: ip })).success) return answer('slow down', 429);
        const store = makeStore(env.DB, 'visits');
        if (env.OLD_SITE && req.method === 'GET' && await isAdmin(req, (env.ADMIN_PASSWORD || '').trim())) await moveVisits(store, env.OLD_SITE, req.headers.get('x-admin'));
        return await handleVisits(req, store, env.ADMIN_PASSWORD, { ip, country: req.cf && req.cf.country });
      }
      if (path === '/api/bot' || path === '/api/bot/setup') return await handleBot(req, env);
      if (path.startsWith('/api/')) return answer('not found', 404);
      return await env.ASSETS.fetch(req);
    } catch (e) { console.error(e); return answer('server', 500); }
  },
};

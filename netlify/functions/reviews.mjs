import { getStore } from '@netlify/blobs';
import { handle } from '../lib/reviews-core.mjs';

export default async req => {
  try {
    return await handle(req, getStore({ name: 'reviews', consistency: 'strong' }), process.env.ADMIN_PASSWORD);
  } catch (e) {
    console.error(e);
    return new Response('{"error":"server"}', { status: 500, headers: { 'content-type': 'application/json' } });
  }
};
export const config = { path: '/api/reviews', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };

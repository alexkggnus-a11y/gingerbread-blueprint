import { getStore } from '@netlify/blobs';
import { handleVisits } from '../lib/visits-core.mjs';

export default async (req, context) => {
  try {
    return await handleVisits(req, getStore({ name: 'visits', consistency: 'strong' }), process.env.ADMIN_PASSWORD, { ip: context.ip, country: context.geo?.country?.code });
  } catch (e) {
    console.error(e);
    return new Response('{"error":"server"}', { status: 500, headers: { 'content-type': 'application/json' } });
  }
};
export const config = { path: '/api/visits', rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };

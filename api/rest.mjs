import { waitUntil } from '@vercel/functions';
import { randomUUID } from 'node:crypto';

const url = process.env.VITE_SUPABASE_URL;
const apikey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const slot = 'gymtrack_rest_ticket';

// Only the current opaque ticket survives in the authenticated user's metadata.
// The subscription and short-lived signature stay in memory for this request.
async function user(authorization, ticket) {
  const response = await fetch(url + '/auth/v1/user', {
    method: ticket ? 'PUT' : 'GET',
    headers: { authorization, apikey, 'Content-Type': 'application/json' },
    body: ticket ? JSON.stringify({ data: { [slot]: ticket } }) : undefined,
    signal: AbortSignal.timeout(7000), redirect: 'error',
  });
  if (!response.ok) return null;
  return (await response.json()).user_metadata?.[slot];
}

function validPush({ endpoint, signature }) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048 ||
      typeof signature !== 'string' || signature.length > 1200 ||
      !/^vapid t=[\w.-]+, k=[\w-]{87}$/.test(signature)) return false;
  return /^https:\/\/(?:([a-z0-9-]+\.)+push\.apple\.com\/|fcm\.googleapis\.com\/fcm\/send\/)[\w.:%=~-]+$/.test(endpoint);
}

async function deliver(auth, ticket, end, push) {
  await new Promise(resolve => setTimeout(resolve, Math.max(0, end - Date.now())));
  if (await user(auth) !== ticket || Date.now() > end + 15000) return;
  const response = await fetch(push.endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
    headers: { Authorization: push.signature, TTL: '20', Urgency: 'high' },
    body: new Uint8Array(0),
  });
  if (!response.ok) console.warn('Rest push HTTP', response.status);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end();
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return res.status(401).end();
  if (!url || !apikey) return res.status(503).end();
  const push = req.body;
  if (!push || !Number.isInteger(push.delay) || push.delay < 0 || push.delay > 270000 ||
      (push.delay && !validPush(push))) return res.status(400).end();
  const end = Date.now() + push.delay;
  const ticket = randomUUID();
  try {
    if (await user(auth, ticket) !== ticket) return res.status(403).end();
    if (push.delay) waitUntil(deliver(auth, ticket, end, push).catch(() => console.warn('Rest push failed')));
    return res.status(202).json({ scheduled: !!push.delay });
  } catch {
    return res.status(502).end();
  }
}

// The redirect hot path. Edge runtime = no cold starts, runs close to the visitor.
// ONE Redis round trip does everything atomically (Lua): look up the link, check the visitor's
// country, increment the right counter, and return the URL. The visitor is only redirected AFTER
// the counter is committed, so every redirect is counted exactly once.
import { pipeline, SLUG_RE } from './_lib.js';

// Pin the function next to your Redis database region for the lowest latency.
// Match this to your Upstash region (iad1 = Washington DC, fra1 = Frankfurt, sin1 = Singapore...).
export const config = { runtime: 'edge', regions: ['iad1'] };

const LUA = `
local d = redis.call('HMGET', KEYS[1], 'dest', 'custom')
if not d[1] then return false end
local isDest = redis.call('SISMEMBER', KEYS[2], ARGV[1]) == 1
local target, field
if isDest then
  target = d[1]; field = 'destClicks'
else
  target = d[2]; field = 'customClicks'
  if not target or target == '' then target = d[1] end
end
if ARGV[2] == '1' then redis.call('HINCRBY', KEYS[1], field, 1) end
return target
`;

const page = (status, text) =>
  new Response(`<!doctype html><meta charset=utf-8><title>${text}</title><body style="font:16px system-ui;display:grid;place-items:center;height:100vh;margin:0;color:#334155">${text}`, {
    status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export default async function handler(req) {
  const code = new URL(req.url).searchParams.get('code') || '';
  if (!SLUG_RE.test(code)) return page(404, 'Link not found');

  const country = (req.headers.get('x-vercel-ip-country') || 'XX').toUpperCase();

  // Don't count HEAD requests or browser prefetches/prerenders: they aren't real visits.
  const purpose = `${req.headers.get('sec-purpose') || ''} ${req.headers.get('purpose') || ''}`;
  const count = req.method === 'GET' && !/prefetch|prerender/i.test(purpose) ? '1' : '0';

  let target;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      [target] = await pipeline([['EVAL', LUA, '2', `link:${code}`, 'geo:dest', country, count]]);
      break;
    } catch {
      if (attempt === 1) return page(503, 'Temporarily unavailable. Please try again.');
    }
  }
  if (!target) return page(404, 'Link not found');

  return new Response(null, {
    status: 302,
    // 302 + no-store: the answer depends on the visitor's country, so it must never be cached.
    headers: { Location: target, 'Cache-Control': 'no-store, max-age=0' },
  });
}

// Shared helpers (underscore prefix = not exposed as a route by Vercel)
const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

/** Run several Redis commands in ONE HTTP round trip. path: 'pipeline' | 'multi-exec' (atomic). */
export async function pipeline(commands, path = 'pipeline') {
  if (!REDIS_URL || !REDIS_TOKEN) throw new Error('Redis env vars not found in this deployment. Redeploy after adding them.');
  const res = await fetch(`${REDIS_URL}/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  if (!res.ok) throw new Error(`Redis HTTP ${res.status}`);
  const out = await res.json();
  return out.map((x) => {
    if (x.error) throw new Error(x.error);
    return x.result;
  });
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });
}

/* ---------- Auth: HMAC-signed session cookie ---------- */
const enc = new TextEncoder();
const COOKIE = 'bb_session';
const MAX_AGE = 60 * 60 * 24 * 7;

async function hmac(message) {
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(process.env.SESSION_SECRET || ''),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function sessionCookie() {
  const exp = String(Date.now() + MAX_AGE * 1000);
  const token = `${exp}.${await hmac(exp)}`;
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${MAX_AGE}`;
}

export const clearCookie = `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;

export async function isAuthed(req) {
  if (!process.env.SESSION_SECRET) return false;
  const m = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return false;
  const [exp, sig] = m[1].split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac(exp));
}

export const unauthorized = () => json({ error: 'Not signed in' }, 401);

/* ---------- Validation ---------- */
export const SLUG_RE = /^[A-Za-z0-9_-]{3,32}$/;
export const RESERVED = new Set(['api', 'login', 'settings', 'index', 'admin', 'static', 'public']);

export function cleanUrl(value) {
  try {
    const u = new URL(String(value || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch { return null; }
}

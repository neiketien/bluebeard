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

/* ---------- Helpers ---------- */
const enc = new TextEncoder();
const dec = new TextDecoder();
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => new Uint8Array((hex.match(/.{2}/g) || []).map((h) => parseInt(h, 16)));

export function safeEqual(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
export const normEmail = (e) => String(e || '').trim().toLowerCase();
export const ownerEmail = () => normEmail(process.env.ADMIN_EMAIL);

/* ---------- Passwords for extra admins (PBKDF2 + per-user salt + server pepper) ---------- */
export async function hashPassword(password, saltHex) {
  const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const pepper = enc.encode(process.env.SESSION_SECRET || '');
  const full = new Uint8Array(salt.length + pepper.length);
  full.set(salt); full.set(pepper, salt.length);
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: full, iterations: 30000, hash: 'SHA-256' }, key, 256);
  return { salt: toHex(salt), hash: toHex(bits) };
}

/* ---------- Auth: HMAC-signed session cookie that carries the admin's email ---------- */
const COOKIE = 'bb_session';
const MAX_AGE = 60 * 60 * 24 * 7;

async function hmac(message) {
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(process.env.SESSION_SECRET || ''),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  return toHex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

export async function sessionCookie(email) {
  const payload = `${Date.now() + MAX_AGE * 1000}.${toHex(enc.encode(email))}`;
  return `${COOKIE}=${payload}.${await hmac(payload)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${MAX_AGE}`;
}

export const clearCookie = `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;

/** Returns { email, owner } for a valid, still-authorised session, otherwise null. */
export async function isAuthed(req) {
  if (!process.env.SESSION_SECRET) return null;
  const m = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  const [exp, emailHex, sig] = m[1].split('.');
  if (!exp || !emailHex || !sig || Number(exp) < Date.now()) return null;
  if (!safeEqual(sig, await hmac(`${exp}.${emailHex}`))) return null;
  const email = dec.decode(fromHex(emailHex));
  if (email === ownerEmail()) return { email, owner: true };
  try {
    // Removing an admin revokes their access immediately.
    const [member] = await pipeline([['SISMEMBER', 'admins:index', email]]);
    return member === 1 ? { email, owner: false } : null;
  } catch { return null; }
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

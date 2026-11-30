import { json, pipeline, isAuthed, sessionCookie, clearCookie, safeEqual, hashPassword, normEmail, ownerEmail, EMAIL_RE } from './_lib.js';
export const config = { runtime: 'edge' };

const MAX_FAILS = 10;      // wrong attempts allowed...
const WINDOW_SECONDS = 900; // ...per IP every 15 minutes

export default async function handler(req) {
  if (req.method === 'GET') {
    const me = await isAuthed(req);
    return me ? json({ ok: true, ...me }) : json({ ok: false }, 401);
  }

  if (req.method === 'DELETE') return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });

  if (req.method === 'POST') {
    if (!ownerEmail() || !process.env.ADMIN_PASSWORD || !process.env.SESSION_SECRET)
      return json({ error: 'Server is missing ADMIN_EMAIL, ADMIN_PASSWORD or SESSION_SECRET.' }, 500);

    const body = await req.json().catch(() => ({}));
    const email = normEmail(body.email);
    const password = String(body.password || '');
    const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
    const failKey = `login:fail:${ip}`;

    try {
      const [fails] = await pipeline([['GET', failKey]]);
      if (Number(fails || 0) >= MAX_FAILS) return json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);
    } catch { /* rate limiter is best-effort */ }

    let valid = false;
    if (EMAIL_RE.test(email) && password) {
      if (email === ownerEmail()) {
        valid = safeEqual(password, process.env.ADMIN_PASSWORD);
      } else {
        try {
          const [[salt, hash]] = await pipeline([['HMGET', `admin:${email}`, 'salt', 'hash']]);
          if (salt && hash) valid = safeEqual((await hashPassword(password, salt)).hash, hash);
        } catch { return json({ error: 'Could not reach the database. Try again.' }, 500); }
      }
    }

    if (!valid) {
      try { await pipeline([['INCR', failKey], ['EXPIRE', failKey, String(WINDOW_SECONDS), 'NX']]); } catch {}
      return json({ error: 'Incorrect email or password.' }, 401);
    }
    return json({ ok: true }, 200, { 'Set-Cookie': await sessionCookie(email) });
  }
  return json({ error: 'Method not allowed' }, 405);
}

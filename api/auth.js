import { json, isAuthed, sessionCookie, clearCookie, safeEqual } from './_lib.js';
export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (req.method === 'GET') return (await isAuthed(req)) ? json({ ok: true }) : json({ ok: false }, 401);

  if (req.method === 'DELETE') return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });

  if (req.method === 'POST') {
    const { password = '' } = await req.json().catch(() => ({}));
    const expected = process.env.ADMIN_PASSWORD;
    if (!expected || !process.env.SESSION_SECRET) return json({ error: 'Server is missing ADMIN_PASSWORD or SESSION_SECRET.' }, 500);
    if (!safeEqual(String(password), expected)) return json({ error: 'Incorrect password.' }, 401);
    return json({ ok: true }, 200, { 'Set-Cookie': await sessionCookie() });
  }
  return json({ error: 'Method not allowed' }, 405);
}

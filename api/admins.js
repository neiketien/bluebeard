// Manage extra admin accounts. Only the owner (ADMIN_EMAIL) can list, add or remove admins.
import { pipeline, json, isAuthed, unauthorized, hashPassword, normEmail, ownerEmail, EMAIL_RE } from './_lib.js';
export const config = { runtime: 'edge' };

export default async function handler(req) {
  const me = await isAuthed(req);
  if (!me) return unauthorized();
  if (!me.owner) return json({ error: 'Only the owner can manage admins.' }, 403);

  try {
    if (req.method === 'GET') {
      const [emails] = await pipeline([['SMEMBERS', 'admins:index']]);
      emails.sort();
      const rows = emails.length ? await pipeline(emails.map((e) => ['HGET', `admin:${e}`, 'created'])) : [];
      return json({ owner: ownerEmail(), admins: emails.map((email, i) => ({ email, created: Number(rows[i] || 0) })) });
    }

    const body = await req.json().catch(() => ({}));
    const email = normEmail(body.email);

    if (req.method === 'POST') {
      const password = String(body.password || '');
      if (!EMAIL_RE.test(email)) return json({ error: 'Enter a valid email address.' }, 400);
      if (email === ownerEmail()) return json({ error: 'That email is already the owner account.' }, 409);
      if (password.length < 8 || password.length > 128) return json({ error: 'Password must be 8 to 128 characters.' }, 400);

      const { salt, hash } = await hashPassword(password);
      const [claimed] = await pipeline([['HSETNX', `admin:${email}`, 'salt', salt]]);
      if (claimed !== 1) return json({ error: 'An admin with that email already exists.' }, 409);
      const now = Date.now();
      await pipeline([
        ['HSET', `admin:${email}`, 'hash', hash, 'created', String(now)],
        ['SADD', 'admins:index', email],
      ], 'multi-exec');
      return json({ ok: true, admin: { email, created: now } }, 201);
    }

    if (req.method === 'DELETE') {
      if (!EMAIL_RE.test(email)) return json({ error: 'Invalid email.' }, 400);
      await pipeline([['DEL', `admin:${email}`], ['SREM', 'admins:index', email]], 'multi-exec');
      return json({ ok: true });
    }
    return json({ error: 'Method not allowed' }, 405);
  } catch (e) {
    return json({ error: `Database error: ${e.message}` }, 500);
  }
}

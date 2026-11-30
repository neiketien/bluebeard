import { pipeline, json, isAuthed, unauthorized } from './_lib.js';
export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (!(await isAuthed(req))) return unauthorized();
  try {
    if (req.method === 'GET') {
      const [countries] = await pipeline([['SMEMBERS', 'geo:dest']]);
      return json({ countries: countries.sort() });
    }
    if (req.method === 'PUT') {
      const { countries } = await req.json().catch(() => ({}));
      if (!Array.isArray(countries) || countries.length > 300 || !countries.every((c) => /^[A-Z]{2}$/.test(c)))
        return json({ error: 'Invalid country list.' }, 400);
      const cmds = [['DEL', 'geo:dest']];
      if (countries.length) cmds.push(['SADD', 'geo:dest', ...countries]);
      await pipeline(cmds, 'multi-exec'); // atomic swap: redirects never see a half-written list
      return json({ ok: true, count: countries.length });
    }
    return json({ error: 'Method not allowed' }, 405);
  } catch {
    return json({ error: 'Database error. Check your Redis environment variables.' }, 500);
  }
}

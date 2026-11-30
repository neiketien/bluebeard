import { pipeline, json, isAuthed, unauthorized, cleanUrl, SLUG_RE, RESERVED } from './_lib.js';
export const config = { runtime: 'edge' };

const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
function generateCode(len = 6) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
}
const toObject = (flat) => {
  const o = {};
  for (let i = 0; i < flat.length; i += 2) o[flat[i]] = flat[i + 1];
  return o;
};

export default async function handler(req) {
  if (!(await isAuthed(req))) return unauthorized();
  try {
    /* ---- List ---- */
    if (req.method === 'GET') {
      const [codes] = await pipeline([['ZREVRANGE', 'links:index', '0', '-1']]);
      if (!codes.length) return json({ links: [] });
      const rows = await pipeline(codes.map((c) => ['HGETALL', `link:${c}`]));
      const links = rows.map((r, i) => {
        const l = toObject(r);
        return {
          code: codes[i], dest: l.dest, custom: l.custom || '', created: Number(l.created || 0),
          destClicks: Number(l.destClicks || 0), customClicks: Number(l.customClicks || 0),
        };
      }).filter((l) => l.dest);
      return json({ links });
    }

    const body = await req.json().catch(() => ({}));

    /* ---- Create ---- */
    if (req.method === 'POST') {
      const dest = cleanUrl(body.dest);
      if (!dest) return json({ error: 'Enter a valid destination URL starting with http:// or https://' }, 400);
      let custom = '';
      if (body.custom && String(body.custom).trim()) {
        custom = cleanUrl(body.custom);
        if (!custom) return json({ error: 'Enter a valid custom URL starting with http:// or https://' }, 400);
      }

      const wanted = String(body.slug || '').trim();
      if (wanted && (!SLUG_RE.test(wanted) || RESERVED.has(wanted.toLowerCase())))
        return json({ error: 'Custom ending must be 3-32 letters, numbers, - or _ (and not a reserved word).' }, 400);

      let code = null;
      for (let i = 0; i < 8 && !code; i++) {
        const candidate = wanted || generateCode();
        // HSETNX is atomic: only one request can ever claim a code.
        const [claimed] = await pipeline([['HSETNX', `link:${candidate}`, 'dest', dest]]);
        if (claimed === 1) code = candidate;
        else if (wanted) return json({ error: 'That custom ending is already taken.' }, 409);
      }
      if (!code) return json({ error: 'Could not generate a unique code. Try again.' }, 500);

      const now = Date.now();
      await pipeline([
        ['HSET', `link:${code}`, 'custom', custom, 'created', String(now), 'destClicks', '0', 'customClicks', '0'],
        ['ZADD', 'links:index', String(now), code],
      ], 'multi-exec');
      return json({ link: { code, dest, custom, created: now, destClicks: 0, customClicks: 0 } }, 201);
    }

    /* ---- Update ---- */
    if (req.method === 'PATCH') {
      if (!SLUG_RE.test(body.code || '')) return json({ error: 'Invalid link.' }, 400);
      const dest = cleanUrl(body.dest);
      if (!dest) return json({ error: 'Enter a valid destination URL.' }, 400);
      let custom = '';
      if (body.custom && String(body.custom).trim()) {
        custom = cleanUrl(body.custom);
        if (!custom) return json({ error: 'Enter a valid custom URL.' }, 400);
      }
      const [exists] = await pipeline([['EXISTS', `link:${body.code}`]]);
      if (!exists) return json({ error: 'Link not found.' }, 404);
      await pipeline([['HSET', `link:${body.code}`, 'dest', dest, 'custom', custom]]);
      return json({ ok: true });
    }

    /* ---- Delete ---- */
    if (req.method === 'DELETE') {
      if (!SLUG_RE.test(body.code || '')) return json({ error: 'Invalid link.' }, 400);
      await pipeline([['DEL', `link:${body.code}`], ['ZREM', 'links:index', body.code]], 'multi-exec');
      return json({ ok: true });
    }

    return json({ error: 'Method not allowed' }, 405);
  } catch (e) {
    return json({ error: 'Database error. Check your Redis environment variables.' }, 500);
  }
}

// The wardrobe's private part: accounts, saved figures and items, photo storage, and reading photos.
import { Buffer } from 'node:buffer';
import { look } from './look.js';

const DAY = 86400, now = () => Math.floor(Date.now() / 1000), today = () => new Date().toISOString().slice(0, 10);
const json = (d, status = 200, headers = {}) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
class No extends Error { constructor(status, message) { super(message); this.status = status; } }
const hex = b => Buffer.from(b).toString('hex'), sha = async s => hex(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? new TextEncoder().encode(s) : s));
const secret = (n = 24) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString('base64url');
// On your own computer the app runs on plain http://localhost, where some browsers refuse Secure cookies
const plain = req => /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(req.url), jar = req => (plain(req) ? 'wardrobe' : '__Host-wardrobe');
const cookie = (req, v, age) => `${jar(req)}=${v}; Path=/; HttpOnly;${plain(req) ? '' : ' Secure;'} SameSite=Strict; Max-Age=${age}`, token = req => (req.headers.get('cookie') || '').split('; ').find(c => c.startsWith(jar(req) + '='))?.split('=')[1];
const body = async (r, most) => { const n = +r.headers.get('content-length') || 0; if (n > most) throw new No(413, 'That is too large.'); const b = await r.arrayBuffer(); if (b.byteLength > most) throw new No(413, 'That is too large.'); return b; };
const read = async (r, most = 20_000) => { try { return JSON.parse(new TextDecoder().decode(await body(r, most))) || {}; } catch (e) { if (e instanceof No) throw e; throw new No(400, 'That could not be read.'); } };
const cleanName = v => { const n = String(v || '').trim().toLowerCase(); if (!/^[\p{L}\p{N}._@+-]{2,60}$/u.test(n)) throw new No(400, 'Use 2 to 60 letters or numbers for the name, without spaces.'); return n; };
const cleanKey = v => { if (!/^[0-9a-f]{64}$/.test(v)) throw new No(400, 'That could not be read.'); return v; };
const kindOf = b => { const a = new Uint8Array(b.slice(0, 12)), s = String.fromCharCode(...a); return a[0] === 0xff && a[1] === 0xd8 ? 'image/jpeg' : s.startsWith('\x89PNG') ? 'image/png' : s.startsWith('RIFF') && s.slice(8) === 'WEBP' ? 'image/webp' : null; };

// Slow down guessing: ten tries, then a wait
async function brake(db, who, most = 10) { const t = await db.prepare('INSERT INTO tries (who, n, until) VALUES (?1, 1, ?2) ON CONFLICT(who) DO UPDATE SET n = CASE WHEN until < ?3 THEN 1 ELSE n + 1 END, until = CASE WHEN until < ?3 THEN ?2 ELSE until END RETURNING n').bind(who, now() + 900, now()).first(); if (t.n > most) throw new No(429, 'Too many tries. Please wait 15 minutes.'); }
async function open(req, db, user) { const t = secret(32); await db.prepare('INSERT INTO sessions (hash, user, expires) VALUES (?, ?, ?)').bind(await sha(t), user, now() + 60 * DAY).run(); return { 'set-cookie': cookie(req, t, 60 * DAY) }; }
async function who(req, db) { const t = token(req); return t ? db.prepare('SELECT u.id, u.name, u.owner, u.rev FROM sessions s JOIN users u ON u.id = s.user WHERE s.hash = ? AND s.expires > ?').bind(await sha(t), now()).first() : null; }
async function drop(env, keys) { for (let i = 0; i < keys.length; i += 500) await env.PHOTOS.delete(keys.slice(i, i + 500)); for (let i = 0; i < keys.length; i += 50) await env.DB.batch(keys.slice(i, i + 50).map(k => env.DB.prepare('DELETE FROM photos WHERE key = ?').bind(k))); }
const left = async (env, u) => { const r = await env.DB.prepare('SELECT COALESCE(SUM(looks), 0) AS everyone, COALESCE(SUM(CASE WHEN user = ?1 THEN looks END), 0) AS mine FROM usage WHERE day = ?2').bind(u.id, today()).first(); return Math.max(0, Math.min(env.PHOTOS_PER_PERSON_PER_DAY - r.mine, env.PHOTOS_PER_DAY - r.everyone)); };
const ITEM = /^[a-z0-9-]{8,40}$/, KINDS = ['front', 'back', 'cut', 'cloth', 'print', 'wear', 'wearback', 'face'];
const FACE = 'likeness'; // the item that holds the finished face of someone's figure

const routes = {
  // An invitation link makes one account, or sets a new password for the person it was made for
  'POST join': async (req, env) => {
    const d = await read(req), db = env.DB; await brake(db, 'join:' + (req.headers.get('cf-connecting-ip') || ''), 40); const h = await sha(String(d.code || '')), inv = await db.prepare('SELECT * FROM invites WHERE hash = ? AND expires > ?').bind(h, now()).first();
    if (!inv) throw new No(403, 'This invitation has been used or has run out. Ask for a new one.'); const salt = secret(16), hash = await sha(salt + cleanKey(d.key));
    if (inv.resets) { const u = await db.prepare('SELECT id, name FROM users WHERE id = ?').bind(inv.resets).first(); if (!u || cleanName(d.name) !== u.name) throw new No(403, 'This link was made for a different name.'); const [gone] = await db.batch([db.prepare('DELETE FROM invites WHERE hash = ?').bind(h), db.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').bind(salt, hash, u.id), db.prepare('DELETE FROM sessions WHERE user = ?').bind(u.id)]); if (!gone.meta.changes) throw new No(403, 'This link has been used.'); return json({ ok: true }, 200, await open(req, db, u.id)); }
    if (d.agreed !== true) throw new No(400, 'Please agree before creating an account.'); const name = cleanName(d.name), id = crypto.randomUUID();
    if (await db.prepare('SELECT 1 FROM users WHERE name = ?').bind(name).first()) throw new No(409, 'That name is taken. Try another.');
    const gone = await db.prepare('DELETE FROM invites WHERE hash = ?').bind(h).run(); if (!gone.meta.changes) throw new No(403, 'This invitation has been used.');
    await db.prepare('INSERT INTO users (id, name, salt, hash, owner, agreed, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, name, salt, hash, inv.owner, new Date().toISOString(), new Date().toISOString()).run(); return json({ ok: true }, 200, await open(req, db, id));
  },
  'GET invite': async (req, env, u, p, url) => { await brake(env.DB, 'look:' + (req.headers.get('cf-connecting-ip') || ''), 100); const i = await env.DB.prepare('SELECT i.resets, u.name FROM invites i LEFT JOIN users u ON u.id = i.resets WHERE i.hash = ? AND i.expires > ?').bind(await sha(url.searchParams.get('code') || ''), now()).first(); return json({ ok: !!i, resets: i?.name || null }); },
  'POST login': async (req, env) => {
    const d = await read(req), name = cleanName(d.name); await brake(env.DB, 'in:' + name + ':' + (req.headers.get('cf-connecting-ip') || '')); await brake(env.DB, 'ip:' + (req.headers.get('cf-connecting-ip') || ''), 40);
    const u = await env.DB.prepare('SELECT id, salt, hash FROM users WHERE name = ?').bind(name).first(), h = await sha((u?.salt || 'x') + cleanKey(d.key)); if (!u || !crypto.subtle.timingSafeEqual(Buffer.from(h), Buffer.from(u.hash))) throw new No(403, 'That name and password do not match.');
    await env.DB.batch([env.DB.prepare('DELETE FROM tries WHERE who = ?').bind('in:' + name + ':' + (req.headers.get('cf-connecting-ip') || '')), env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now()), env.DB.prepare('DELETE FROM tries WHERE until < ?').bind(now()), env.DB.prepare('DELETE FROM invites WHERE expires < ?').bind(now())]); return json({ ok: true }, 200, await open(req, env.DB, u.id));
  },
  'POST logout': async (req, env, u) => { const t = token(req); if (t) await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(await sha(t)).run(); return json({ ok: true }, 200, { 'set-cookie': cookie(req, '', 0) }); },
  'GET me': async (req, env, u) => { if (!u) return json({ user: null }); const r = await env.DB.prepare('SELECT state FROM users WHERE id = ?').bind(u.id).first(); return json({ user: { name: u.name, owner: !!u.owner }, rev: u.rev, state: r.state ? JSON.parse(r.state) : null, left: await left(env, u) }); },
  'PUT state': async (req, env, u) => {
    need(u); const d = await read(req, 700_000), s = JSON.stringify(d.state); if (!d.state || typeof d.state !== 'object') throw new No(400, 'That could not be read.'); if ((d.state.items || []).length > +env.ITEMS_PER_PERSON + 40) throw new No(400, 'This wardrobe is full. Delete something first.');
    const r = await env.DB.prepare('UPDATE users SET state = ?, rev = rev + 1 WHERE id = ? AND rev = ?').bind(s, u.id, +d.rev || 0).run(); if (!r.meta.changes) throw new No(409, 'This wardrobe was changed on another device.');
    // photos of items that are no longer in the wardrobe go too
    const keep = new Set((d.state.items || []).map(i => i.id)); if (d.state.like) keep.add(FACE); const all = await env.DB.prepare('SELECT key, item FROM photos WHERE user = ? AND created < ?').bind(u.id, now() - 3600).all(); await drop(env, all.results.filter(p => !keep.has(p.item)).map(p => p.key)); return json({ rev: (+d.rev || 0) + 1 });
  },
  'PUT photo': async (req, env, u, [item, kind]) => {
    need(u); if (!ITEM.test(item) || !KINDS.includes(kind) || (item === FACE) !== (kind === 'face')) throw new No(404, 'Not found.'); const b = await body(req, 3_000_000), type = kindOf(b); if (!type) throw new No(415, 'That is not a photo this app can keep.'); const key = `${u.id}/${item}/${kind}`;
    const n = await env.DB.prepare('SELECT COUNT(DISTINCT item) AS n FROM photos WHERE user = ? AND item <> ?').bind(u.id, item).first(); if (n.n >= +env.ITEMS_PER_PERSON) throw new No(400, 'This wardrobe is full. Delete something first.');
    await env.DB.prepare('INSERT OR REPLACE INTO photos (key, user, item, bytes, created) VALUES (?, ?, ?, ?, ?)').bind(key, u.id, item, b.byteLength, now()).run(); await env.PHOTOS.put(key, b, { httpMetadata: { contentType: type } }); return json({ ok: true });
  },
  'GET photo': async (req, env, u, [item, kind]) => { need(u); if (!ITEM.test(item) || !KINDS.includes(kind)) throw new No(404, 'Not found.'); const o = await env.PHOTOS.get(`${u.id}/${item}/${kind}`); if (!o) throw new No(404, 'Not found.'); return new Response(o.body, { headers: { 'content-type': o.httpMetadata.contentType, 'cache-control': kind === 'face' ? 'no-store' : 'private, max-age=86400', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" } }); },
  'DELETE photo': async (req, env, u, [item, kind]) => { need(u); if (!ITEM.test(item) || (kind && !KINDS.includes(kind))) throw new No(404, 'Not found.'); await drop(env, kind ? [`${u.id}/${item}/${kind}`] : KINDS.map(k => `${u.id}/${item}/${k}`)); return json({ ok: true }); },
  'POST look': async (req, env, u) => {
    need(u); if (!(await left(env, u))) throw new No(429, 'Today’s limit for reading photos has been reached. You can fill in the details yourself, or try again tomorrow.');
    const n = +req.headers.get('content-length') || 0; if (n > 2_500_000) throw new No(413, 'That photo is too large.'); const f = await req.formData().catch(() => { throw new No(400, 'That could not be read.'); }), files = [f.get('front'), f.get('back')].filter(x => x && typeof x !== 'string'), w = +f.get('w'), h = +f.get('h'), w2 = +f.get('w2') || 0, h2 = +f.get('h2') || 0; if (!files.length || !(w > 50 && w < 2000 && h > 50 && h < 2000 && w2 >= 0 && w2 < 2000 && h2 >= 0 && h2 < 2000)) throw new No(400, 'That could not be read.');
    const bufs = await Promise.all(files.map(x => x.arrayBuffer())); if (bufs.some(b => b.byteLength > 1_200_000 || kindOf(b) !== 'image/jpeg')) throw new No(415, 'That is not a photo this app can read.');
    // counted and checked in one step, so many photos sent at once cannot slip past the limit
    const c = await env.DB.prepare('INSERT INTO usage (day, user, looks) SELECT ?1, ?2, 1 WHERE (SELECT COALESCE(SUM(looks), 0) FROM usage WHERE day = ?1) < ?3 AND (SELECT COALESCE(SUM(looks), 0) FROM usage WHERE day = ?1 AND user = ?2) < ?4 ON CONFLICT(day, user) DO UPDATE SET looks = looks + 1').bind(today(), u.id, +env.PHOTOS_PER_DAY, +env.PHOTOS_PER_PERSON_PER_DAY).run(); if (!c.meta.changes) throw new No(429, 'Today’s limit for reading photos has been reached. You can fill in the details yourself.');
    const found = await look(env, bufs.map(b => Buffer.from(b).toString('base64')), w, h, w2, h2); if (!found) throw new No(502, 'The photo could not be read just now. You can fill in the details yourself, or try again in a minute.'); return json({ found, left: await left(env, u) });
  },
  'DELETE account': async (req, env, u) => { need(u); const all = await env.DB.prepare('SELECT key FROM photos WHERE user = ?').bind(u.id).all(), stray = await env.PHOTOS.list({ prefix: u.id + '/' }); await drop(env, [...new Set([...all.results.map(p => p.key), ...stray.objects.map(o => o.key)])]); const D = q => env.DB.prepare(q).bind(u.id);
    // the owner keeps the account, so the app is not left without one
    await env.DB.batch(u.owner ? [D('UPDATE users SET state = NULL, rev = rev + 1 WHERE id = ?')] : [D('DELETE FROM sessions WHERE user = ?'), D('DELETE FROM photos WHERE user = ?'), D('DELETE FROM invites WHERE resets = ?'), D('DELETE FROM usage WHERE user = ?'), D('DELETE FROM users WHERE id = ?')]); return json({ ok: true, kept: !!u.owner }, 200, u.owner ? {} : { 'set-cookie': cookie(req, '', 0) }); },
  'GET people': async (req, env, u) => { own(u); const [p, i] = await env.DB.batch([env.DB.prepare('SELECT id, name, owner, created FROM users ORDER BY created'), env.DB.prepare('SELECT substr(hash, 1, 16) AS id, label, expires FROM invites WHERE expires > ? AND resets IS NULL ORDER BY expires').bind(now())]); return json({ people: p.results, invites: i.results }); },
  'POST invites': async (req, env, u) => { own(u); const d = await read(req), c = secret(24); if (d.resets && !(await env.DB.prepare('SELECT 1 FROM users WHERE id = ?').bind(String(d.resets)).first())) throw new No(404, 'Not found.'); await env.DB.prepare('INSERT INTO invites (hash, label, owner, resets, expires) VALUES (?, ?, 0, ?, ?)').bind(await sha(c), String(d.label || 'Invitation').slice(0, 40), d.resets ? String(d.resets) : null, now() + 14 * DAY).run(); return json({ code: c }); },
  'DELETE invites': async (req, env, u, [id]) => { own(u); if (!/^[0-9a-f]{16}$/.test(id || '')) throw new No(404, 'Not found.'); await env.DB.prepare('DELETE FROM invites WHERE substr(hash, 1, 16) = ?').bind(id).run(); return json({ ok: true }); },
};
const need = u => { if (!u) throw new No(401, 'Please sign in again.'); }, own = u => { need(u); if (!u.owner) throw new No(403, 'Only the owner can do this.'); };

export default {
  async fetch(req, env) {
    const url = new URL(req.url), [, , name, ...rest] = url.pathname.split('/'), f = routes[`${req.method} ${name}`];
    try {
      if (!f) throw new No(404, 'Not found.');
      // only this site's own pages may change anything
      if (req.method !== 'GET' && (req.headers.get('x-wardrobe') !== '1' || (req.headers.get('origin') && req.headers.get('origin') !== url.origin))) throw new No(403, 'Not allowed.');
      return await f(req, env, await who(req, env.DB), rest, url);
    } catch (e) { if (!(e instanceof No)) console.error(e.stack || e); return json({ error: e instanceof No ? e.message : 'Something went wrong. Please try again.' }, e.status && e instanceof No ? e.status : 500); }
  },
};

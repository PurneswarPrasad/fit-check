// The same app, for when its files are kept in an R2 bucket instead of being uploaded with the Worker. See "npm run deploy:stored".
import app from './index.js';
import rules from '../public/_headers';

// public/_headers, as [path pattern, [[name, value], ...]]
const HEADERS = rules.split('\n').reduce((l, line) => { if (/^\//.test(line)) l.push([line.trim(), []]); else if (line.trim()) { const i = line.indexOf(':'); l.at(-1)[1].push([line.slice(0, i).trim(), line.slice(i + 1).trim()]); } return l; }, []);
const NOT_SERVED = new Set(['_headers']);

export default {
  async fetch(req, env) {
    const path = decodeURIComponent(new URL(req.url).pathname); if (path.startsWith('/api/')) return app.fetch(req, env);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Not allowed', { status: 405 });
    const key = path === '/' ? 'index.html' : path.slice(1), h = new Headers({ 'cache-control': 'public, max-age=0, must-revalidate' });
    for (const [at, list] of HEADERS) if (at.endsWith('*') ? path.startsWith(at.slice(0, -1)) : at === path) for (const [k, v] of list) h.set(k, v);
    const o = NOT_SERVED.has(key) ? null : await env.SITE.get(key, { onlyIf: req.headers }); if (!o) { h.set('cache-control', 'no-store'); return new Response('Not found', { status: 404, headers: h }); }
    o.writeHttpMetadata(h); h.set('etag', o.httpEtag); return o.body ? new Response(req.method === 'HEAD' ? null : o.body, { headers: h }) : new Response(null, { status: 304, headers: h });
  },
};

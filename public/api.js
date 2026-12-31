// Talks to the private part of the app.
export class Problem extends Error { constructor(m, status) { super(m); this.status = status; } }
export async function api(method, path, data) {
  const form = data instanceof FormData || data instanceof Blob; let r;
  try { r = await fetch('/api/' + path, { method, headers: { ...(method !== 'GET' && { 'x-wardrobe': '1' }), ...(data && !form && { 'content-type': 'application/json' }) }, body: data && !form ? JSON.stringify(data) : data }); }
  catch { throw new Problem('No connection. Check your internet and try again.', 0); }
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Problem(d.error || 'Something went wrong. Please try again.', r.status); return d;
}
// The password never leaves this device: only a key made from it does.
export async function keyFrom(name, password) {
  const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']), b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: e.encode('my-wardrobe:' + name.trim().toLowerCase()) }, k, 256);
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

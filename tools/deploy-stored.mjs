// Puts the app online with its files in an R2 bucket. Use it where the normal "wrangler deploy" cannot upload files,
// such as behind a proxy that fills in the Cloudflare token itself. Everywhere else, use "npm run deploy".
import { execFile, execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';
import { promisify } from 'node:util';
import { root, wrangler } from './owner-link.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const files = readdirSync(root + 'public', { recursive: true, withFileTypes: true }).filter(f => f.isFile() && f.name !== '_headers').map(f => `${f.parentPath}/${f.name}`.slice(root.length + 'public/'.length)), run = promisify(execFile), left = files.slice();
const only = process.argv.slice(2); if (only.length) left.splice(0, left.length, ...files.filter(f => only.includes(f)));
const work = async () => { for (let f; (f = left.shift()); ) for (let t = 1; ; t++) try { await run(process.execPath, [wrangler, 'r2', 'object', 'put', 'fit-check-app/' + f, '--file', root + 'public/' + f, '--content-type', TYPES[extname(f)] || 'application/octet-stream', '--remote'], { cwd: root }); break; } catch (e) { if (t === 3) throw e; } };
await Promise.all(Array.from({ length: 6 }, work)); console.log('Files stored');
// the normal settings, without the file upload
const c = JSON.parse(readFileSync(root + 'wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '')); delete c.assets; c.main = 'worker/stored.js'; c.rules = [{ type: 'Text', globs: ['**/_headers'], fallthrough: true }]; c.r2_buckets.push({ binding: 'SITE', bucket_name: 'fit-check-app' });
writeFileSync(root + '.stored.json', JSON.stringify(c, null, 2)); execFileSync(process.execPath, [wrangler, 'deploy', '--config', root + '.stored.json'], { cwd: root, stdio: 'inherit' });

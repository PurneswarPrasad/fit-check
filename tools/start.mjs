// Runs the whole app on this computer. Nothing is stored in the cloud: accounts and photos stay in the .wrangler folder.
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { ownerLink, root, sql, wrangler } from './owner-link.mjs';

const port = process.env.PORT || '8787', base = `http://localhost:${port}`;
if (!existsSync(root + '.dev.vars')) copyFileSync(root + '.dev.vars.example', root + '.dev.vars');
console.log('Preparing the local database…');
execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'fit-check', '--local'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, CI: '1' } });
const has = k => new RegExp(`^${k}=["']?[^\\s"']`, 'm').test(readFileSync(root + '.dev.vars', 'utf8'));
console.log(`\nReading photos: Claude ${has('ANTHROPIC_API_KEY') ? 'on' : 'off, no key in .dev.vars'}, Gemini ${has('GEMINI_API_KEY') ? 'on' : 'off, no key in .dev.vars'}`);
const owner = sql('SELECT id FROM users WHERE owner = 1 LIMIT 1')[0];
console.log(owner ? `\nOpen ${base} and sign in.\n` : `\nFirst time here. Open this link to create your account:\n\n  ${ownerLink(base, '--local', null).link}\n`);
const w = spawn(process.execPath, [wrangler, 'dev', '--port', port, '--show-interactive-dev-session=false'], { cwd: root, stdio: 'inherit' });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => w.kill(s));
w.on('exit', c => process.exit(c ?? 0));

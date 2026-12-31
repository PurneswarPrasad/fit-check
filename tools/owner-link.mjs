// Makes the owner's sign-up link, or a new-password link if the owner already has an account.
//   npm run owner-link              for the copy on this computer
//   npm run owner-link -- --remote https://fit-check.YOUR-NAME.workers.dev   for the one online
import { createHash, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url)), root = fileURLToPath(new URL('..', import.meta.url));
export function sql(command, where = '--local') {
  const out = execFileSync(process.execPath, [wrangler, 'd1', 'execute', 'fit-check', where, '--json', '--yes', '--command', command], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  return JSON.parse(out.slice(out.indexOf('[')))[0].results;
}
export function ownerLink(base, where = '--local', owner = sql('SELECT id FROM users WHERE owner = 1 LIMIT 1', where)[0]) {
  const code = randomBytes(24).toString('base64url'), hash = createHash('sha256').update(code).digest('hex'), until = Math.floor(Date.now() / 1000) + 14 * 86400;
  sql(`INSERT INTO invites (hash, label, owner, resets, expires) VALUES ('${hash}', 'Owner', 1, ${owner ? `'${owner.id}'` : 'NULL'}, ${until})`, where);
  return { link: `${base}/#join=${code}`, reset: !!owner };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const remote = process.argv.includes('--remote'), at = process.argv.find(a => /^https?:\/\//.test(a));
  if (remote && !at) { console.error('Add the address of your app, such as https://fit-check.your-name.workers.dev'); process.exit(1); }
  const r = ownerLink((at || 'http://localhost:8787').replace(/\/+$/, ''), remote ? '--remote' : '--local');
  console.log(`\n${r.reset ? 'Open this to set a new password' : 'Open this to create your owner account'} (works once, for 14 days):\n\n  ${r.link}\n`);
}

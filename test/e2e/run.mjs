import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
let bad = 0;
for (const f of ['nomfa.mjs', 'passkeys.mjs', 'account.mjs', 'roles.mjs', 'viewpoints.mjs', 'demo.mjs', 'review.mjs', 'review2.mjs', 'editing-smoke.mjs', 'xss.mjs']) {
  console.log('\n== ' + f);
  const r = spawnSync(process.execPath, [path.join(here, f)], { stdio: 'inherit', timeout: 240000 });
  if (r.status !== 0) bad++;
}
process.exit(bad ? 1 : 0);

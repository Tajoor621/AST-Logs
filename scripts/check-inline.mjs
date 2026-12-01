// AST-Logs logo is integrated here: this check parses the app shell that shows the logo and builds branded files.
import { readFile, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const match = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!match) throw new Error('Inline app module not found in index.html');
const temp = new URL('./.inline-check.mjs', import.meta.url);
try {
  await writeFile(temp, match[1]);
  execFileSync(process.execPath, ['--check', temp.pathname], { stdio: 'inherit' });
} finally {
  await rm(temp, { force: true });
}
console.log('Inline app JavaScript syntax is valid.');

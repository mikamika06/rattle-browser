import { chromium, firefox, webkit } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm' };
const server = createServer(async (request, response) => {
  try {
    const path = join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname));
    const body = await readFile(path);
    response.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end();
  }
}).listen(0);
const port = server.address().port;
const programs = JSON.parse(await readFile(new URL('programs.json', import.meta.url), 'utf8'));
for (const [name, engine] of Object.entries({ chromium, firefox, webkit })) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  const browser = await engine.launch();
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/test/browser/index.html`);
  await page.waitForFunction(() => window.results.length > 0, null, { timeout: 120000 });
  console.log(name, JSON.stringify(await page.evaluate(() => window.results[0])));
  for (const [index, program] of programs.entries()) {
    await page.evaluate(({ code, input }) => window.runRattle(code, input), program);
    await page.waitForFunction((count) => window.results.length > count, index + 1, { timeout: 120000 });
    const result = await page.evaluate((count) => window.results[count], index + 1);
    console.log(`  ${program.name}: ${result.type} ${result.ms} ms exit ${result.exitCode} ${JSON.stringify(result.timings)}`);
    console.log(`    ${JSON.stringify(result.output ?? '').slice(0, 160)} ${JSON.stringify(result.errors ?? result.message ?? '').slice(0, 200)} ${JSON.stringify(result.stderr ?? '').slice(0, 120)}`);
  }
  await browser.close();
}
server.close();

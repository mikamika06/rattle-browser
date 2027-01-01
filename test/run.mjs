import { readFileSync } from 'node:fs';
import { createCompiler } from '../src/rattle.mjs';

const here = new URL('../assets/', import.meta.url);
const started = Date.now();
const compiler = await createCompiler({ fetchBytes: async (path) => new Uint8Array(readFileSync(new URL(path, here))) });
console.log(`load ${Date.now() - started} ms`);

for (const file of process.argv.slice(2)) {
  const [path, input = ''] = file.split('::');
  const code = readFileSync(path, 'utf8');
  const begun = Date.now();
  const result = compiler.run(code, input.replace(/\\n/g, '\n'));
  console.log(`== ${path}: exit ${result.exitCode}, ${Date.now() - begun} ms ${JSON.stringify(result.timings)}`);
  if (result.output) process.stdout.write(result.output.endsWith('\n') ? result.output : `${result.output}\n`);
  if (result.stderr) console.log(`[stderr] ${result.stderr}`);
  if (result.errors?.length) console.log(`[errors]\n${result.errors.join('\n')}`);
}

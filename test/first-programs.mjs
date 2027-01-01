import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createCompiler } from '../src/rattle.mjs';

const folder = process.argv[2];
const here = new URL('../assets/', import.meta.url);
const compiler = await createCompiler({ fetchBytes: async (path) => new Uint8Array(readFileSync(new URL(path, here))) });

let same = 0;
let total = 0;
const times = [];
for (const name of readdirSync(folder).sort()) {
  const source = join(folder, name, 'src', 'main.rt');
  if (!existsSync(source)) continue;
  total += 1;
  const files = readdirSync(join(folder, name, 'src'));
  if (files.length > 1) {
    console.log(`${name}: skipped, ${files.length} source files`);
    continue;
  }
  const expected = readFileSync(join(folder, name, 'expected.txt'), 'utf8');
  const panics = /status = PANICKED/.test(readFileSync(join(folder, name, 'BUILD.bazel'), 'utf8'));
  const started = Date.now();
  const result = compiler.run(readFileSync(source, 'utf8'));
  times.push([name, Date.now() - started, result.timings]);
  if (result.exitCode === (panics ? 132 : 0) && result.output === expected) {
    same += 1;
    console.log(`${name}: same${panics ? ', panicked as declared' : ''} (${Date.now() - started} ms, ${JSON.stringify(result.timings)})`);
  } else {
    console.log(`${name}: DIFFERENT, exit ${result.exitCode}\n${(result.errors || []).join('\n')}\n${result.stderr || ''}`.slice(0, 1500));
  }
}
console.log(`${same} of ${total} same as expected.txt`);

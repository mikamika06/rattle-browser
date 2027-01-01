import { createHost, run } from '../host/host.mjs';
import { isThreaded } from '../host/threads.mjs';

export const LIBRARY = ['core', 'os', 'access', 'global', 'alloc', 'heap', 'std'];
export const DEPENDENCIES = ['core', 'access', 'alloc', 'os', 'std'];
export const CRATE = 'main';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function joinBytes(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  return joined;
}

function makeIo(input) {
  let pending = input;
  const stdout = [];
  const stderr = [];
  const clock = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();
  const start = BigInt(Date.now()) * 1000000n - BigInt(Math.round(clock() * 1e6));
  return {
    stdout: (chunk) => stdout.push(chunk.slice()),
    stderr: (chunk) => stderr.push(chunk.slice()),
    read(limit) {
      const taken = pending.subarray(0, limit);
      pending = pending.subarray(taken.length);
      return taken.slice();
    },
    pending: () => pending.length,
    waitInput: () => true,
    realtime: () => BigInt(Date.now()) * 1000000n,
    monotonic: () => start + BigInt(Math.round(clock() * 1e6)),
    sleep(nanos) {
      const until = clock() + Math.min(Number(nanos) / 1e6, 1000);
      while (clock() < until);
    },
    random(target) {
      for (let offset = 0; offset < target.length; offset += 65536) {
        crypto.getRandomValues(target.subarray(offset, offset + 65536));
      }
    },
    size: () => null,
    text: () => ({ stdout: decoder.decode(joinBytes(stdout)), stderr: decoder.decode(joinBytes(stderr)) }),
  };
}

function runModule(module, { args, files = {}, input = new Uint8Array(0), env = {} }) {
  const io = makeIo(input);
  const host = createHost(io, { args, env, files, stdin: 'nowait' });
  const instance = new WebAssembly.Instance(module, host.imports(module));
  const outcome = run(instance, host);
  return { ...outcome, ...io.text(), files: host.files.files };
}

export class Compiler {
  constructor({ frontEnd, generator, library }) {
    this.frontEnd = frontEnd;
    this.generator = generator;
    this.library = library;
  }

  mir(code) {
    const source = `${CRATE}.rt`;
    const files = { [source]: encoder.encode(code) };
    const args = ['rattle', 'mir', '--library-crates', LIBRARY.join(','), '--crate-name', CRATE, '--output', `${CRATE}.rtm`];
    for (const name of DEPENDENCIES) {
      files[`${name}.rti`] = this.library[`${name}.rti`];
      files[`${name}.rtc`] = this.library[`${name}.rtc`];
      args.push('--interface', `${name}.rti`, '--codegen-interface', `${name}.rtc`);
    }
    args.push(source);
    const started = Date.now();
    const outcome = runModule(this.frontEnd, { args, files });
    const mir = outcome.files.get(`${CRATE}.rtm`);
    return {
      mir: outcome.status === 0 && mir ? mir : null,
      diagnostics: (outcome.stderr + outcome.stdout).trim(),
      failure: outcome.reason === 'returned' || outcome.reason === 'exit' ? null : outcome.reason,
      status: outcome.status,
      milliseconds: Date.now() - started,
    };
  }

  wasm(mir) {
    const files = { [`${CRATE}.rtm`]: mir };
    const inputs = [];
    for (const name of LIBRARY) {
      files[`${name}.rtm`] = this.library[`${name}.rtm`];
      inputs.push(`${name}.rtm`);
    }
    inputs.push(`${CRATE}.rtm`);
    const started = Date.now();
    const outcome = runModule(this.generator, {
      args: ['rattle-wasm', '--crate-name', CRATE, '--output', `${CRATE}.wasm`, ...inputs],
      files,
    });
    const wasm = outcome.files.get(`${CRATE}.wasm`);
    return {
      wasm: outcome.status === 0 && wasm ? wasm : null,
      report: (outcome.stderr + outcome.stdout).trim(),
      failure: outcome.reason === 'returned' || outcome.reason === 'exit' ? null : outcome.reason,
      status: outcome.status,
      milliseconds: Date.now() - started,
    };
  }

  compile(code) {
    const front = this.mir(code);
    if (!front.mir) {
      const errors = [front.diagnostics, front.failure && `rattle: ${front.failure}`].filter(Boolean);
      return { wasm: null, errors: errors.length ? errors : ['rattle: the compiler wrote no MIR'], timings: { mir: front.milliseconds } };
    }
    const back = this.wasm(front.mir);
    const timings = { mir: front.milliseconds, wasm: back.milliseconds };
    if (!back.wasm) {
      const errors = [back.report, back.failure && `rattle-wasm: ${back.failure}`].filter(Boolean);
      return { wasm: null, errors, timings };
    }
    return { wasm: back.wasm, errors: [], warnings: front.diagnostics, report: back.report, timings };
  }

  execute(wasm, input = '', args = []) {
    const module = new WebAssembly.Module(wasm);
    if (isThreaded(module)) {
      return {
        output: '',
        errors: ['rattle-wasm: this program starts threads, which need shared memory, and this page is not cross-origin isolated, so threads are not available here'],
        exitCode: 1,
      };
    }
    const started = Date.now();
    const outcome = runModule(module, { args: [CRATE, ...args], input: encoder.encode(input) });
    const stopped = outcome.reason === 'returned' || outcome.reason === 'exit' ? '' : `\nrattle-wasm: ${outcome.reason}`;
    return {
      output: outcome.stdout,
      stderr: outcome.stderr + stopped,
      exitCode: outcome.status,
      milliseconds: Date.now() - started,
    };
  }

  run(code, input = '', args = []) {
    const compiled = this.compile(code);
    if (!compiled.wasm) return { output: '', errors: compiled.errors, exitCode: 1, timings: compiled.timings };
    const result = this.execute(compiled.wasm, input, args);
    if (result.errors) return { ...result, timings: compiled.timings };
    return {
      output: result.output,
      stderr: result.stderr,
      errors: [],
      exitCode: result.exitCode,
      warnings: compiled.warnings,
      timings: { ...compiled.timings, run: result.milliseconds },
    };
  }
}

export const ASSETS = [
  'rattle.wasm',
  'rattle-wasm.wasm',
  ...LIBRARY.flatMap((name) => [`lib/${name}.rti`, `lib/${name}.rtc`, `lib/${name}.rtm`]),
];

export async function createCompiler({ baseUrl, fetchBytes }) {
  const load = fetchBytes ?? (async (path) => {
    const response = await fetch(new URL(path, baseUrl));
    if (!response.ok) throw new Error(`could not load ${path}: ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  });
  const [frontEndBytes, generatorBytes, ...libraryBytes] = await Promise.all(ASSETS.map((path) => load(path)));
  const library = {};
  ASSETS.slice(2).forEach((path, index) => {
    library[path.slice(4)] = libraryBytes[index];
  });
  const [frontEnd, generator] = await Promise.all([
    WebAssembly.compile(frontEndBytes),
    WebAssembly.compile(generatorBytes),
  ]);
  return new Compiler({ frontEnd, generator, library });
}

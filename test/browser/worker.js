importScripts('../../dist/rattle-wasm.global.js');
const started = performance.now();
const ready = self.rattleWasm.createCompiler({ baseUrl: new URL('../../assets/', self.location.href).href });
ready.then(() => postMessage({ type: 'ready', ms: Math.round(performance.now() - started) }), (error) => postMessage({ type: 'error', message: String(error) }));
addEventListener('message', async (event) => {
  const compiler = await ready;
  const begun = performance.now();
  try {
    const result = compiler.run(event.data.code, event.data.input || '');
    postMessage({ type: 'result', ms: Math.round(performance.now() - begun), ...result });
  } catch (error) {
    postMessage({ type: 'crash', message: String(error && error.stack || error) });
  }
});

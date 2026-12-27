import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let scripts;
let loadOpenCV;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  scripts = [];
  vi.stubGlobal('window', {});
  vi.stubGlobal('document', {
    createElement: () => ({ remove: vi.fn() }),
    head: { append: (script) => scripts.push(script) },
  });
  ({ loadOpenCV } = await import('../src/imaging/opencv.js'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('reloads the script after initialization rejects and shares the retry', async () => {
  const first = loadOpenCV();
  window.cv = Promise.reject(new Error('WASM failed'));
  scripts[0].onload();
  await expect(first).rejects.toThrow('WASM failed');

  const retry = loadOpenCV();
  expect(loadOpenCV()).toBe(retry);
  const cv = { Mat: class {} };
  window.cv = Promise.resolve(cv);
  scripts[1].onload();
  await expect(retry).resolves.toBe(cv);
  expect(window.cv).toBe(cv);
  expect(vi.getTimerCount()).toBe(0);
});

it.each(['download', 'initialization'])('times out a stalled %s and allows a retry', async (phase) => {
  const first = loadOpenCV();
  if (phase === 'initialization') {
    window.cv = new Promise(() => {});
    scripts[0].onload();
  }
  const failed = expect(first).rejects.toThrow('OpenCV non si avvia');
  await vi.advanceTimersByTimeAsync(60_000);
  await failed;
  expect(scripts[0].remove).toHaveBeenCalled();

  const retry = loadOpenCV();
  window.cv = { Mat: class {} };
  scripts[1].onload();
  await expect(retry).resolves.toBe(window.cv);
});

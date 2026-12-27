import { beforeEach, expect, it, vi } from 'vitest';

// The queue alone: jobs in memory, uploads under the test's control
const store = new Map();
const uploaded = [];
let finishFirst;

vi.mock('../src/storage/db.js', () => ({
  jobs: {
    all: async () => [...store.values()],
    update: async (id, patch) => void store.set(id, { ...store.get(id), ...patch }),
  },
}));
vi.mock('../src/core/settings.js', () => ({ settings: { get: () => false } }));
vi.mock('../src/cloud/auth.js', () => ({ getAccount: () => ({ username: 'x' }), isSignedIn: () => true }));
vi.mock('../src/cloud/destination.js', () => ({ destination: { get: () => ({}) } }));
vi.mock('../src/cloud/graph.js', () => ({
  uploadFile: async (_dest, job) => {
    if (job.id === 'first') await new Promise((resolve) => (finishFirst = resolve));
    uploaded.push(job.id);
    return { id: job.id, name: 'a.webp' };
  },
}));
const { uploadQueue } = await import('../src/cloud/upload-queue.js');

beforeEach(() => {
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
});

it('retries failed jobs when asked to during an upload', async () => {
  store.set('first', { id: 'first', status: 'pending', createdAt: 1 });
  store.set('failed', { id: 'failed', status: 'error', createdAt: 2, nextAttemptAt: Date.now() + 3_600_000 });

  const running = uploadQueue.kick();
  await vi.waitFor(() => expect(finishFirst).toBeDefined());
  uploadQueue.kick(true); // "Riprova ora"
  uploadQueue.kick(); // a later automatic run must not undo it
  finishFirst();
  await running;

  await vi.waitFor(() => expect(uploaded).toEqual(['first', 'failed']), { timeout: 3000 });
});

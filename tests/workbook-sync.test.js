import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { latestWorkbook } from '../src/core/job-status.js';
import { clearFolderCache, updateWorkbook } from '../src/cloud/graph.js';

vi.mock('../src/cloud/auth.js', () => ({ getAccessToken: async () => 'token' }));

const archive = { driveId: 'drive', itemId: 'archive' };
const notFound = () => Response.json({}, { status: 404 });
const book = (eTag) =>
  Response.json({
    id: 'book',
    name: 'Spese.xlsx',
    parentReference: { id: 'year-folder' },
    eTag,
    webUrl: 'here',
    '@microsoft.graph.downloadUrl': 'https://example.org/doc',
  });
let request;

/** Answers the requests in order, after the one that looks up the year folder. */
function answer(...responses) {
  request.mockResolvedValueOnce(Response.json({ id: 'year-folder' }));
  for (const r of responses) request.mockResolvedValueOnce(r);
}
const url = (call) => request.mock.calls[call][0];

beforeEach(() => {
  clearFolderCache();
  vi.stubGlobal('navigator', { onLine: true });
  request = vi.fn();
  vi.stubGlobal('fetch', request);
});
afterEach(() => vi.unstubAllGlobals());

it('uses the year folder and retries against the latest version on conflict', async () => {
  answer(
    notFound(),
    book('1'),
    new Response(new Uint8Array([1])),
    Response.json({}, { status: 412 }), // the file changed before the upload session
    notFound(),
    book('2'),
    new Response(new Uint8Array([2])),
    Response.json({ uploadUrl: 'https://example.org/up' }),
    Response.json({ id: 'book', webUrl: 'saved' }, { status: 200 }),
    Response.json({ id: 'marker' }),
  );
  const edit = vi.fn((bytes) => bytes);
  expect(await updateWorkbook(archive, '2026-2027', edit)).toBe('saved');
  expect(url(0)).toContain('/drives/drive/items/archive:/2026-2027?');
  expect(url(2)).toContain('/drives/drive/items/year-folder:/Spese%202026-2027.xlsx');
  expect(url(8)).toContain('/items/book/createUploadSession');
  expect(request.mock.calls[8][1].headers['If-Match']).toBe('2');
  expect(request.mock.calls[9][1].headers['Content-Range']).toBe('bytes 0-0/1');
  expect(edit.mock.calls[1][0][0]).toBe(2);
});

it('retries when the file changes during the upload itself', async () => {
  const attempt = (eTag, status) => [
    notFound(),
    book(eTag),
    new Response(new Uint8Array([1])),
    Response.json({ uploadUrl: 'https://example.org/up' }),
    Response.json({ id: 'book', webUrl: 'saved' }, { status }),
  ];
  answer(
    ...attempt('1', 412),
    new Response(null, { status: 204 }),
    ...attempt('2', 200),
    Response.json({ id: 'marker' }),
  );
  expect(await updateWorkbook(archive, '2026-2027', (bytes) => bytes)).toBe('saved');
});

const pointer = () => [
  Response.json({ size: 13, '@microsoft.graph.downloadUrl': 'https://example.org/ref' }),
  Response.json({ id: 'book' }),
];

it('finds the renamed workbook on a new device', async () => {
  answer(...pointer(), book('1'), new Response(new Uint8Array([1])));
  expect(await updateWorkbook(archive, '2026-2027', () => null)).toBe('here');
  expect(url(3)).toMatch(/\/items\/book$/);
});

it.each([notFound(), Response.json({ name: 'Other.xlsx', parentReference: { id: 'elsewhere' } })])(
  'never writes outside the year folder or recreates a missing referenced file',
  async (response) => {
    answer(...pointer(), response);
    await expect(updateWorkbook(archive, '2026-2027', vi.fn())).rejects.toThrow('Riporta');
    expect(request).toHaveBeenCalledTimes(4);
  },
);

it('creates the first workbook and shares its ID', async () => {
  answer(notFound(), notFound(), Response.json({ id: 'new', webUrl: 'new' }), Response.json({ id: 'marker' }));
  const edit = vi.fn(() => new Uint8Array([3]));
  expect(await updateWorkbook(archive, '2027-2028', edit)).toBe('new');
  expect(edit).toHaveBeenCalledWith(null);
  expect(request.mock.calls[3][1].headers['If-None-Match']).toBe('*');
  expect(url(4)).toContain('Scountrini-spese.json');
  expect(new TextDecoder().decode(request.mock.calls[4][1].body)).toBe('{"id":"new"}');
});

it('does not acknowledge an incomplete upload', async () => {
  answer(
    ...pointer(),
    book('1'),
    new Response(new Uint8Array([1])),
    Response.json({ uploadUrl: 'https://example.org/up' }),
    Response.json({ nextExpectedRanges: ['0-'] }, { status: 202 }),
    new Response(null, { status: 204 }),
  );
  await expect(updateWorkbook(archive, '2026-2027', (bytes) => bytes)).rejects.toMatchObject({ status: 202 });
});

it('only offers the latest workbook from the selected archive', () => {
  const job = { archive, year: '2025-2026', ledger: { url: 'here' } };
  const jobs = [
    job,
    { ...job, year: '2026-2027', archive: { ...archive, driveId: 'other' } },
    { ...job, year: '2026-2027', archive: { ...archive, itemId: 'other' } },
  ];
  expect(latestWorkbook(jobs, archive)).toBe(job);
  expect(latestWorkbook(jobs, { ...archive, itemId: 'new' })).toBeNull();
});

it('rejects an incomplete first upload even if a response includes a URL', async () => {
  answer(notFound(), notFound(), Response.json({ id: 'new', webUrl: 'new' }, { status: 202 }));
  await expect(updateWorkbook(archive, '2026-2027', () => new Uint8Array([3]))).rejects.toMatchObject({ status: 202 });
  expect(request).toHaveBeenCalledTimes(4);
});

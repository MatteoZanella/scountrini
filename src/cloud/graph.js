// Minimal Microsoft Graph client for OneDrive: share-link resolution, folder
// creation and file upload (simple PUT or resumable session for large files).

import { CONFIG } from '../config.js';
import { sleep } from '../core/format.js';
import { withCounter } from '../core/naming.js';
import { getAccessToken } from './auth.js';
import { AuthRequiredError, GraphError, NameTakenError, OfflineError } from './errors.js';
import { sameImage } from '../metadata/containers.js';

const GRAPH = 'https://graph.microsoft.com/v1.0';

const isBinary = (b) => b instanceof Blob || b instanceof ArrayBuffer || ArrayBuffer.isView(b);

async function request(path, { method = 'GET', body, headers = {} } = {}) {
  if (!navigator.onLine) throw new OfflineError();
  const token = await getAccessToken();
  const json = body !== undefined && !isBinary(body);
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(GRAPH + path, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(json ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
        body: json ? JSON.stringify(body) : body,
      });
    } catch {
      throw new OfflineError();
    }
    if ((res.status === 429 || res.status === 503) && attempt < 3) {
      const retryAfter = Number(res.headers.get('Retry-After')) || 2 ** attempt * 2;
      await sleep(Math.min(30, retryAfter) * 1000);
      continue;
    }
    if (res.status === 401) throw new AuthRequiredError();
    if (method === 'PUT' && res.status === 202)
      throw new GraphError(202, '', 'OneDrive non ha completato il caricamento. Riprova tra poco.');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new GraphError(res.status, err.error?.code, err.error?.message);
    }
    return res.status === 204 ? null : res.json();
  }
}

const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

/** Sharing URL → Graph share id ("u!" + unpadded base64url). */
function encodeShareUrl(url) {
  const bytes = new TextEncoder().encode(url.trim());
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return 'u!' + btoa(bin).replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');
}

/** OneDrive/SharePoint web-view URL with `?id=<server path>` → the item's direct URL. */
function directItemUrl(url) {
  try {
    const u = new URL(url.trim());
    const id = u.searchParams.get('id');
    return id?.startsWith('/') ? u.origin + encodePath(id) : null;
  } catch {
    return null;
  }
}

/**
 * Resolves a OneDrive sharing link (to a folder) into a destination.
 * `Prefer: redeemSharingLink` grants the signed-in user lasting access.
 */
export async function resolveShareLink(shareUrl) {
  const select = '$select=id,name,webUrl,folder,parentReference,shared,remoteItem';
  let item;
  try {
    item = await request(`/shares/${encodeShareUrl(shareUrl)}/driveItem?${select}`, {
      headers: { Prefer: 'redeemSharingLink' },
    });
  } catch (e) {
    // A browser address (…/onedrive.aspx?id=/personal/…) is not a sharing
    // link: retry with the folder's direct URL, built from its `id` path.
    const direct = directItemUrl(shareUrl);
    if (!direct || !(e instanceof GraphError)) throw e;
    item = await request(`/shares/${encodeShareUrl(direct)}/driveItem?${select}`);
  }
  const real = item.remoteItem || item;
  if (!item.folder && !real.folder) throw new Error('Il link non punta a una cartella');
  return {
    kind: 'share',
    shareUrl: shareUrl.trim(),
    driveId: real.parentReference?.driveId || item.parentReference?.driveId,
    itemId: real.id || item.id,
    name: item.name,
    webUrl: item.webUrl,
    owner: item.shared?.owner?.user?.displayName || '',
  };
}

/** Uses (and creates if missing) a folder in the signed-in user's own drive. */
export async function resolveOwnFolder(path) {
  const clean = path.replace(/^\/+|\/+$/g, '').trim() || 'scontrini';
  let item;
  try {
    item = await request(`/me/drive/root:/${encodePath(clean)}`);
  } catch (e) {
    if (e.status !== 404) throw e;
    const root = await request('/me/drive/root?$select=id,parentReference');
    const driveId = root.parentReference.driveId;
    let parentId = root.id;
    for (const part of clean.split('/')) parentId = await ensureFolder(driveId, parentId, part);
    item = await request(`/drives/${driveId}/items/${parentId}`);
  }
  return {
    kind: 'own',
    path: clean,
    driveId: item.parentReference.driveId,
    itemId: item.id,
    name: item.name,
    webUrl: item.webUrl,
    owner: '',
  };
}

/**
 * Checks that the destination is reachable *and writable* without leaving
 * anything behind: creating an upload session requires write permission but
 * creates no file until bytes are sent, and the session is then cancelled.
 */
export async function verifyDestination(dest) {
  const base = `/drives/${dest.driveId}/items/${dest.itemId}`;
  const item = await request(`${base}?$select=id,name,webUrl`);
  // Write check: open an upload session and cancel it, so no file is created.
  // 'rename': a leftover file with this name must not fail the check (409).
  const session = await request(`${base}:/${encodeURIComponent('.scountrini-verifica.tmp')}:/createUploadSession`, {
    method: 'POST',
    body: { item: { '@microsoft.graph.conflictBehavior': 'rename' } },
  });
  fetch(session.uploadUrl, { method: 'DELETE' }).catch(() => {});
  return { name: item.name, webUrl: item.webUrl };
}

const folderCache = new Map();
export const clearFolderCache = () => folderCache.clear();

async function ensureFolder(driveId, parentId, name) {
  const key = `${driveId}/${parentId}/${name}`;
  if (folderCache.has(key)) return folderCache.get(key);
  const lookup = () => request(`/drives/${driveId}/items/${parentId}:/${encodeURIComponent(name)}?$select=id`);
  let id;
  try {
    id = (await lookup()).id;
  } catch (e) {
    if (e.status !== 404) throw e;
    try {
      id = (
        await request(`/drives/${driveId}/items/${parentId}/children`, {
          method: 'POST',
          body: { name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' },
        })
      ).id;
    } catch (e2) {
      if (e2.status !== 409) throw e2; // created concurrently: look it up again
      id = (await lookup()).id;
    }
  }
  folderCache.set(key, id);
  return id;
}

/**
 * Uploads into <destination>/<folders...>/<fileName>, never overwriting.
 * A file already there with the same image data (metadata aside) is our own
 * earlier upload whose confirmation got lost, so it is returned as is. A
 * different image under the same name throws NameTakenError, unless
 * `allowCopy` is set: then the first free `-2`, `-3`, … name is used.
 * Resolves to the drive item (its `name` is the final file name).
 */
export async function uploadFile(destination, { folders, fileName, blob, mime }, { allowCopy = false } = {}) {
  let parent = destination.itemId;
  for (const f of folders) parent = await ensureFolder(destination.driveId, parent, f);
  const local = new Uint8Array(await blob.arrayBuffer());
  for (let n = 1, tries = 0; n <= 50 && tries < 100; n++, tries++) {
    const itemPath = `/drives/${destination.driveId}/items/${parent}:/${encodeURIComponent(withCounter(fileName, n))}`;
    const existing = await request(itemPath).catch((e) => {
      if (e.status === 404) return null;
      throw e;
    });
    if (existing) {
      const remote = await download(existing);
      if (sameImage(remote, local, mime)) return existing;
      if (n === 1 && !allowCopy) {
        const { id, name, webUrl } = existing;
        throw new NameTakenError({ id, name, webUrl, blob: new Blob([remote], { type: mime }) });
      }
      continue;
    }
    try {
      return await putFile(itemPath, blob, mime);
    } catch (e) {
      if (e.status !== 409) throw e;
      n--; // someone created this name in the meantime: look at it again
    }
  }
  throw new Error('Troppi file con lo stesso nome in questa cartella');
}

/** File content through the item's pre-authenticated, CORS-enabled download URL. */
async function download(item) {
  try {
    const res = await fetch(item['@microsoft.graph.downloadUrl'], { cache: 'no-store' });
    if (!res.ok) throw new GraphError(res.status, '', `Download non riuscito (${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  } catch (e) {
    throw e instanceof GraphError ? e : new OfflineError();
  }
}

async function putFile(itemPath, blob, mime) {
  if (blob.size <= CONFIG.simpleUploadLimit) {
    return request(`${itemPath}:/content?@microsoft.graph.conflictBehavior=fail`, {
      method: 'PUT',
      body: blob,
      headers: { 'Content-Type': mime },
    });
  }

  const session = await request(`${itemPath}:/createUploadSession`, {
    method: 'POST',
    body: { item: { '@microsoft.graph.conflictBehavior': 'fail' } },
  });
  const size = blob.size;
  for (let start = 0; start < size; start += CONFIG.uploadChunkSize) {
    const end = Math.min(size, start + CONFIG.uploadChunkSize) - 1;
    let res;
    try {
      // The upload URL is pre-authenticated: no Authorization header allowed.
      res = await fetch(session.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Range': `bytes ${start}-${end}/${size}` },
        body: blob.slice(start, end + 1),
      });
    } catch {
      throw new OfflineError();
    }
    if (!res.ok) throw new GraphError(res.status, '', `Upload interrotto (${res.status})`);
    if (res.status === 200 || res.status === 201) return res.json();
  }
  throw new Error('Upload incompleto');
}

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Replaces a file only if it is still the version we read; if it is not, fails
 * with 412. An upload session, and not a simple PUT, because it is the request
 * Microsoft documents `If-Match` for.
 */
async function replaceFile(itemUrl, eTag, bytes) {
  const session = await request(`${itemUrl}/createUploadSession`, {
    method: 'POST',
    headers: { 'If-Match': eTag },
    body: { item: { '@microsoft.graph.conflictBehavior': 'replace' } },
  });
  let res;
  try {
    // The upload URL is pre-authenticated: no Authorization header allowed.
    res = await fetch(session.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Range': `bytes 0-${bytes.length - 1}/${bytes.length}` },
      body: bytes,
    });
  } catch {
    throw new OfflineError();
  }
  if (res.status !== 200 && res.status !== 201) {
    fetch(session.uploadUrl, { method: 'DELETE' }).catch(() => {});
    throw new GraphError(res.status, '', 'OneDrive non ha completato il salvataggio delle spese. Riprova tra poco.');
  }
  return res.json();
}

const orNull = (promise) =>
  promise.catch((e) => {
    if (e.status === 404) return null;
    throw e;
  });

/** Applies `edit` to the latest version of a year's workbook, again if someone saves it meanwhile. */
export async function updateWorkbook({ driveId, itemId }, year, edit) {
  if (!/^\d{4}-\d{4}$/.test(year)) throw new Error('Anno associativo non valido.');
  const folderId = await ensureFolder(driveId, itemId, year);
  const name = `Spese ${year}.xlsx`;
  const root = '/drives/' + driveId + '/items/';
  const path = root + folderId + ':/' + encodeURIComponent(name);
  // The shared pointer prevents a second device from creating a new workbook
  // after a rename. Only follow IDs inside this year's folder.
  const pointerPath = root + folderId + ':/Scountrini-spese.json';
  const create = (url, body, type) =>
    request(url + ':/content?@microsoft.graph.conflictBehavior=fail', {
      method: 'PUT',
      body,
      headers: { 'Content-Type': type, 'If-None-Match': '*' },
    });
  const missing = () => {
    throw new Error(
      `Riporta il file delle spese nella cartella ${year} e riprova. Se è stato eliminato, ripristinalo dal cestino di OneDrive.`,
    );
  };
  for (let attempt = 0; attempt < 4; attempt++) {
    const pointer = await orNull(request(pointerPath));
    let file;
    if (pointer) {
      if (!pointer.size || pointer.size > 1024)
        throw new Error('Controlla il file Scountrini-spese.json nella cartella dell’anno.');
      const raw = new TextDecoder().decode(await download(pointer));
      let id;
      try {
        id = JSON.parse(raw)?.id;
      } catch {
        /* invalid reference */
      }
      if (typeof id !== 'string' || !/^[-a-zA-Z0-9_!]+$/.test(id))
        throw new Error('Ripristina il file Scountrini-spese.json dalla cronologia di OneDrive.');
      file = await orNull(request(root + encodeURIComponent(id)));
      if (!file || file.parentReference?.id !== folderId || !file.name?.toLowerCase().endsWith('.xlsx')) missing();
    } else file = await orNull(request(path));
    if (file && !file.eTag) throw new Error('Versione del file Excel non disponibile.');
    const bytes = edit(file ? await download(file) : null);
    try {
      const saved = !bytes
        ? file
        : file
          ? await replaceFile(root + file.id, file.eTag, bytes)
          : await create(path, bytes, XLSX);
      if (!saved?.id || !saved.webUrl)
        throw new Error('OneDrive non ha confermato il salvataggio delle spese. Riprova tra poco.');
      if (!pointer)
        await create(pointerPath, new TextEncoder().encode(JSON.stringify({ id: saved.id })), 'application/json');
      return saved.webUrl;
    } catch (e) {
      if (![409, 412].includes(e.status)) throw e;
    }
  }
  throw new Error('Il file delle spese è in uso. Riprova tra poco.');
}

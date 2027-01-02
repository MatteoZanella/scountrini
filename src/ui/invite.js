import { getAccount, isSignedIn, previousAccount } from '../cloud/auth.js';
import { destination, pendingLink, signInForFolder } from '../cloud/destination.js';
import { AuthRequiredError, describeError, isAccessDenied, OfflineError } from '../cloud/errors.js';
import { resolveShareLink, verifyDestination } from '../cloud/graph.js';
import { tenantForLink } from '../cloud/tenant.js';
import { uploadQueue } from '../cloud/upload-queue.js';
import { askLink } from './ask-link.js';
import { showAccessRequest } from './access-request.js';
import { withBusy } from './busy.js';
import { confirmDialog, toast } from './dom.js';
import { switchPreview } from './switch-preview.js';

const describe = (dest) => ({
  name: dest.name,
  detail: dest.kind === 'own' ? 'Nel mio OneDrive' : dest.owner ? `Di ${dest.owner}` : '',
});

/**
 * The folder at `link`, checked by opening and writing it: { folder }, or
 * { needsSignIn } when the account in use cannot tell, or { error }.
 */
async function checkFolder(link) {
  try {
    const tenantId = await tenantForLink(link);
    if (!isSignedIn() || getAccount().tenantId !== tenantId) return { needsSignIn: true };
    const folder = { ...(await resolveShareLink(link)), tenantId };
    if (!isSameFolder(folder, destination.get())) await verifyDestination(folder);
    return { folder };
  } catch (error) {
    console.warn('Folder not usable', error);
    return { error, needsSignIn: error instanceof AuthRequiredError };
  }
}

const isSameFolder = (a, b) => a.driveId === b.driveId && a.itemId === b.itemId;

/**
 * Offers to replace the archive in use with the folder of the pending link: it
 * is checked first, and nothing changes until the last confirmation. `asked`:
 * the user is looking for the change, so say it too when there is nothing to do.
 */
async function offerArchive({ asked = false } = {}) {
  const link = pendingLink.get();
  const current = destination.get();
  if (!link) return;
  const triedSignIn = pendingLink.triedSignIn();
  const explain = asked || triedSignIn;
  const keepCurrent = (message, type) => {
    pendingLink.clear();
    previousAccount.restore();
    if (message) toast(message, { type, timeout: 9000 });
  };
  const alreadyInUse = () => keepCurrent(explain && 'È già l’archivio che usi');

  if (current.shareUrl === link) return alreadyInUse();
  previousAccount.keep();
  const { folder, needsSignIn, error } = await withBusy('Controllo la cartella…', () => checkFolder(link));

  if (error instanceof OfflineError) {
    // An invite is offered again at the next launch
    return asked ? keepCurrent('Archivio non cambiato: serve la connessione', 'error') : undefined;
  }
  if (needsSignIn) {
    // Tried once: a cancelled sign-in must not start again by itself
    if (triedSignIn) return keepCurrent('Archivio non cambiato: accesso non completato', 'error');
    const ok = await confirmDialog({
      title: 'Cambiare archivio?',
      body: 'Accedi a Microsoft con l’indirizzo a cui è stata condivisa la cartella. Potrai poi scegliere se cambiare archivio.',
      ok: 'Accedi e controlla',
      cancel: 'Annulla',
    });
    if (!ok) return keepCurrent();
    pendingLink.markSignIn();
    try {
      return await signInForFolder(link);
    } catch (e) {
      return keepCurrent(e.message, 'error');
    }
  }
  if (isAccessDenied(error)) {
    await showAccessRequest({ shareUrl: link });
    return keepCurrent();
  }
  if (error) return keepCurrent(`Archivio non cambiato: ${describeError(error)}`, 'error');
  if (isSameFolder(folder, current)) return alreadyInUse();

  const ok = await confirmDialog({
    title: 'Cambiare archivio?',
    body: switchPreview(describe(current), describe(folder), {
      works: 'Puoi caricare file in questa cartella',
      note: 'Gli scontrini in coda andranno nella nuova cartella. Quelli già caricati resteranno nell’archivio attuale.',
    }),
    ok: 'Cambia archivio',
    cancel: 'Annulla',
  });
  if (!ok) return keepCurrent();
  destination.set(folder);
  pendingLink.clear();
  previousAccount.forget();
  toast(`Ora l’archivio è “${folder.name}”`, { type: 'success' });
  uploadQueue.kick(true);
}

/** Offers what the pending invite brings. */
export async function applyInvite(options) {
  await offerArchive(options);
}

async function useLink(question) {
  const found = await askLink(question);
  if (!found) return;
  if (found.link) pendingLink.set(found.link);
  await applyInvite({ asked: true });
}

/** For an installed app on iOS, where invite links open in Safari instead. */
export const askInvite = () =>
  useLink({
    title: 'Usa un invito',
    text: 'Incolla il link di invito che hai ricevuto:',
    ok: 'Apri',
    accepts: ({ link }) => link,
    explain: () => 'Questo non è un link di invito.',
  });

/** Moves to another OneDrive folder, from its sharing link (or an invite to it). */
export const askArchive = () =>
  useLink({
    title: 'Cambia archivio',
    text: 'Incolla il link di una cartella OneDrive a cui hai accesso in modifica.',
    ok: 'Verifica cartella',
    accepts: ({ link }) => link,
    explain: () => 'Il link deve aprire una cartella OneDrive.',
  });

import { beforeEach, describe, expect, it, vi } from 'vitest';

// Real invite logic; sign-in, Graph, the script and the dialogs are stand-ins
const account = { tenantId: 'home' };
const auth = { signedIn: true };
const login = vi.fn();
const confirmDialog = vi.fn();
const openDialog = vi.fn();
const toast = vi.fn();
const resolveShareLink = vi.fn();
const verifyDestination = vi.fn();
const showAccessRequest = vi.fn();
const previousAccount = { keep: vi.fn(), forget: vi.fn(), restore: vi.fn() };
vi.mock('../src/cloud/auth.js', () => ({
  appBaseUrl: () => 'https://example.org/',
  getAccount: () => account,
  isSignedIn: () => auth.signedIn,
  login,
  previousAccount,
}));
vi.mock('../src/cloud/graph.js', () => ({ resolveShareLink, verifyDestination, clearFolderCache: () => {} }));
vi.mock('../src/cloud/tenant.js', () => ({ tenantForLink: async () => 'home' }));
vi.mock('../src/cloud/upload-queue.js', () => ({ uploadQueue: { kick: () => {} } }));
vi.mock('../src/ui/busy.js', () => ({ withBusy: (_, fn) => fn(() => {}) }));
vi.mock('../src/ui/access-request.js', () => ({ showAccessRequest }));
vi.mock('../src/ui/dom.js', () => ({
  confirmDialog,
  openDialog,
  toast,
  h: (tag, props, ...children) => ({ tag, ...props, children }),
  icon: () => ({ classList: { add: () => {} } }),
}));

const store = new Map();
vi.stubGlobal('localStorage', {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
});
vi.stubGlobal('navigator', { onLine: true });

const { destination, pendingLink } = await import('../src/cloud/destination.js');
const { GraphError } = await import('../src/cloud/errors.js');
const { applyInvite, askArchive } = await import('../src/ui/invite.js');

const OLD = { shareUrl: 'https://1drv.ms/f/old', driveId: 'd', itemId: 'old', name: 'Vecchia' };
const NEW = { shareUrl: 'https://1drv.ms/f/new', driveId: 'd', itemId: 'new', name: 'Nuova' };
const titles = () => confirmDialog.mock.calls.map(([d]) => d.title);

beforeEach(() => {
  store.clear();
  vi.resetAllMocks();
  auth.signedIn = true;
  resolveShareLink.mockResolvedValue(NEW);
});

describe('an invite on a device already in use', () => {
  beforeEach(() => {
    destination.set(OLD);
    pendingLink.set(NEW.shareUrl);
  });

  it('asks nothing when both are already in use, even through another link', async () => {
    resolveShareLink.mockResolvedValue({ ...OLD, shareUrl: NEW.shareUrl });
    await applyInvite();
    expect(confirmDialog).not.toHaveBeenCalled();
    expect(pendingLink.get()).toBeNull();
  });

  it('keeps the current archive when the new one cannot be written', async () => {
    verifyDestination.mockRejectedValue(new GraphError(403));
    await applyInvite();
    expect(showAccessRequest).toHaveBeenCalledWith({ shareUrl: NEW.shareUrl });
    expect(confirmDialog).not.toHaveBeenCalled();
    expect(destination.get()).toEqual(OLD);
  });

  it('signs in once to switch, without starting again if that is cancelled', async () => {
    auth.signedIn = false;
    confirmDialog.mockResolvedValue(true);
    await applyInvite();
    await applyInvite(); // back from the sign-in, still signed out
    expect(login).toHaveBeenCalledTimes(1);
    expect(confirmDialog).toHaveBeenCalledTimes(1);
    expect(destination.get()).toEqual(OLD);
    expect(pendingLink.get()).toBeNull();
  });

  it('asks to confirm after the sign-in, and takes the account back on a no', async () => {
    auth.signedIn = false;
    confirmDialog.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await applyInvite();
    expect(previousAccount.restore).not.toHaveBeenCalled();
    auth.signedIn = true;
    await applyInvite();
    expect(confirmDialog).toHaveBeenCalledTimes(2);
    expect(destination.get()).toEqual(OLD);
    expect(previousAccount.restore).toHaveBeenCalledTimes(1);
  });
});

/** Types `text` in the dialog that asks for the link, then confirms it. */
const type = (text) => async (dialog) => {
  dialog.body.children.find((c) => c?.tag === 'input').value = text;
  return true;
};

describe('changing archive from the settings', () => {
  beforeEach(() => destination.set(OLD));

  it('asks for a link, checks the folder, then switches on the last confirmation', async () => {
    confirmDialog
      .mockImplementationOnce(type('non un link'))
      .mockImplementationOnce(type(NEW.shareUrl))
      .mockImplementationOnce(async () => {
        expect(verifyDestination).toHaveBeenCalledWith(expect.objectContaining(NEW));
        expect(destination.get()).toEqual(OLD);
        return true;
      });
    await askArchive();
    expect(titles()).toEqual(['Cambia archivio', 'Cambia archivio', 'Cambiare archivio?']);
    expect(destination.get()).toMatchObject(NEW);
  });

  it.each([1, 2])('leaves everything as it was when stopped at step %i', async (step) => {
    if (step === 2) confirmDialog.mockImplementationOnce(type(NEW.shareUrl));
    confirmDialog.mockResolvedValueOnce(false);
    await askArchive();
    expect(destination.get()).toEqual(OLD);
    expect(pendingLink.get()).toBeNull();
  });
});

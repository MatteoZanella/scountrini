// Microsoft sign-in with MSAL (authorization code + PKCE, redirect flow).
// Redirect (not popup) is used because popups are unreliable in installed PWAs.
//
// The MSAL cache does not outlive the browser session (its encryption key is a
// session cookie) and SPA refresh tokens expire after 24 hours. So the account
// is remembered separately, keeping the app set up, and on launch a lost or
// expired session is renewed once with a prompt=none redirect: Microsoft comes
// straight back signed in if it still knows the user, otherwise the app asks
// to sign in. No hidden iframes (ssoSilent): they need third-party cookies.
// https://learn.microsoft.com/entra/identity-platform/reference-third-party-cookies-spas

import {
  PublicClientApplication,
  InteractionRequiredAuthError,
  BrowserAuthError,
  CacheLookupPolicy,
} from '@azure/msal-browser';
import { CONFIG } from '../config.js';
import { AuthRequiredError, OfflineError } from './errors.js';
import { authorityFor } from './tenant.js';

let pca = null;
let loginError = null;

const ACCOUNT_KEY = 'scontrini.account.v1';
const PREVIOUS_ACCOUNT_KEY = 'scontrini.previousAccount.v1';
/** sessionStorage flag: the silent sign-in was tried in this session. */
const SILENT_KEY = 'scontrini.silentSignIn';

/** Last signed-in account ({ name, username, tenantId }), kept across sessions. */
const remembered = {
  get() {
    try {
      return JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null');
    } catch {
      return null;
    }
  },
  set(a) {
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a));
  },
  clear() {
    localStorage.removeItem(ACCOUNT_KEY);
  },
};

const isSame = (a, b) => a.username === b.username && a.tenantId === b.tenantId;
const describe = (a) => ({ name: a.name || a.username, username: a.username, tenantId: a.tenantId });

/** Absolute URL of the app root: must be registered as SPA redirect URI. */
export function appBaseUrl() {
  const u = new URL(import.meta.env.BASE_URL, location.href);
  u.search = '';
  u.hash = '';
  return u.href;
}

export function isAuthConfigured() {
  return Boolean(CONFIG.msal.clientId) && !CONFIG.msal.clientId.startsWith('INSERISCI');
}

export async function initAuth() {
  if (!isAuthConfigured()) return null;
  pca = new PublicClientApplication({
    auth: {
      clientId: CONFIG.msal.clientId,
      authority: authorityFor(),
      redirectUri: appBaseUrl(),
      postLogoutRedirectUri: appBaseUrl(),
    },
    cache: { cacheLocation: 'localStorage' },
  });
  await pca.initialize();
  try {
    // The app page itself takes the sign-in response, so no MSAL redirect
    // bridge page is needed (that is only for popups and hidden iframes)
    const res = await pca.handleRedirectPromise({ navigateToLoginRequestUrl: false });
    if (res?.account) pca.setActiveAccount(res.account);
  } catch (e) {
    console.warn('Login redirect failed', e);
    // A failed silent sign-in is expected: the notice asks to sign in
    if (!(e instanceof InteractionRequiredAuthError)) loginError = e;
  }
  if (!pca.getActiveAccount()) {
    const known = remembered.get();
    const account = pca.getAllAccounts().find((a) => !known || isSame(a, known));
    if (account) pca.setActiveAccount(account);
  }
  const active = pca.getActiveAccount();
  if (active) remembered.set(describe(active));
  if (!active || !(await canRenew(active))) await silentSignIn();
  return getAccount();
}

/** Cached token, renewed with the refresh token if needed; never navigates. */
const silentToken = (account) =>
  pca.acquireTokenSilent({
    scopes: CONFIG.scopes,
    account,
    authority: authorityFor(account.tenantId),
    // No hidden iframe: it needs third-party cookies (and a bridge page)
    cacheLookupPolicy: CacheLookupPolicy.AccessTokenAndRefreshToken,
  });

/** The cached tokens are valid or renewable without a redirect. */
async function canRenew(account) {
  if (!navigator.onLine) return true;
  try {
    await silentToken(account);
    return true;
  } catch (e) {
    return !(e instanceof InteractionRequiredAuthError || e instanceof BrowserAuthError);
  }
}

/** Once per session, signs the remembered account back in without any prompt. */
async function silentSignIn() {
  if (!remembered.get() || !navigator.onLine || sessionStorage.getItem(SILENT_KEY)) return;
  sessionStorage.setItem(SILENT_KEY, '1'); // no redirect loop if Microsoft says no
  try {
    await reauthenticate({ prompt: 'none' });
    await new Promise(() => {}); // leaving the page: don't render the app meanwhile
  } catch (e) {
    console.warn('Silent sign-in failed', e);
  }
}

/** The signed-in account, or the remembered one whose session has expired. */
export function getAccount() {
  const a = pca?.getActiveAccount();
  return a ? describe(a) : remembered.get();
}

/** True when there is a usable session (not just a remembered account). */
export function isSignedIn() {
  return Boolean(pca?.getActiveAccount());
}

/** The error of the sign-in just returned from, if it failed (read once). */
export function takeLoginError() {
  const e = loginError;
  loginError = null;
  return e;
}

/** Signs in through the organization `tenantId` (the one that owns the folder). */
export function login({ tenantId } = {}) {
  return pca.loginRedirect({ scopes: CONFIG.scopes, prompt: 'select_account', authority: authorityFor(tenantId) });
}

/**
 * Checking another folder can need another account: the one in use is kept
 * aside meanwhile, and comes back if the folder is not changed in the end.
 */
export const previousAccount = {
  keep() {
    const account = getAccount();
    if (account && !localStorage.getItem(PREVIOUS_ACCOUNT_KEY)) {
      localStorage.setItem(PREVIOUS_ACCOUNT_KEY, JSON.stringify(account));
    }
  },
  forget: () => localStorage.removeItem(PREVIOUS_ACCOUNT_KEY),
  restore() {
    const account = JSON.parse(localStorage.getItem(PREVIOUS_ACCOUNT_KEY) || 'null');
    previousAccount.forget();
    if (!account || isSame(account, getAccount())) return;
    // If its session is gone, the app asks to sign in again as that account
    pca.setActiveAccount(pca.getAllAccounts().find((a) => isSame(a, account)) || null);
    remembered.set(account);
  },
};

/** Signs the current (or remembered) account in again. */
export function reauthenticate({ prompt } = {}) {
  const account = getAccount();
  return pca.acquireTokenRedirect({
    scopes: CONFIG.scopes,
    account: pca.getActiveAccount() || undefined,
    loginHint: account?.username,
    prompt,
    // Tokens come from the account's organization: only it reaches its folders
    authority: authorityFor(account?.tenantId),
  });
}

export function logout() {
  remembered.clear();
  return pca.logoutRedirect({ account: pca.getActiveAccount(), postLogoutRedirectUri: appBaseUrl() });
}

/** Silent token acquisition; never triggers navigation. */
export async function getAccessToken() {
  const account = pca?.getActiveAccount();
  if (!account) throw new AuthRequiredError(remembered.get() ? undefined : 'Non hai effettuato l’accesso');
  try {
    return (await silentToken(account)).accessToken;
  } catch (e) {
    if (!navigator.onLine) throw new OfflineError();
    if (e instanceof InteractionRequiredAuthError || e instanceof BrowserAuthError) throw new AuthRequiredError();
    throw e;
  }
}

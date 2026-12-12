/*
 * Visitor sign-in against DummyJSON (learning plan, module 8; design and constraints in
 * docs/authentication.md).
 *
 * Edge Delivery serves the same cached HTML to everyone and runs no server code, so the
 * session lives in the browser: one localStorage key holds the tokens, their expiry and the
 * user's public fields. Every module that needs the session imports this one; it is the only
 * code that talks to /auth or touches the key.
 *
 * - getSession(): the stored session, synchronously (no network), or null. Safe to call on
 *   first paint (the header).
 * - signIn(username, password) / signOut()
 * - authFetch(url, options): fetch with the bearer token; refreshes once when the token is
 *   expired or the API answers 401, then retries. One refresh is shared by all callers.
 * - verifySession(): asks /auth/me whether the stored session is still valid.
 * - 'session-changed' on window whenever the session changes, in this tab or another one
 *   (the storage event), with the new session (or null) as detail.
 *
 * Tokens are readable by any script on the page (no HttpOnly cookie without a server of our
 * own): API data is only ever written with textContent, and module 10 adds a CSP.
 * DummyJSON also sets the tokens as cookies; requests use credentials: 'omit', so those
 * third-party cookies are neither stored nor sent and the header is the only credential.
 */

const API = 'https://dummyjson.com/auth';
const KEY = 'eds-ue.session.v1';
// short-lived tokens: there is no logout endpoint, a token stays valid until it expires
const TOKEN_MINUTES = 30;
// refresh slightly before the stored expiry, so a request doesn't leave with a dying token
const EXPIRY_MARGIN_MS = 30 * 1000;
const TIMEOUT_MS = 8000;

export const SESSION_EVENT = 'session-changed';

/** A failure the UI can explain: 'invalid' (wrong credentials), 'expired', or 'network'. */
export class AuthError extends Error {
  constructor(reason, message) {
    super(message || reason);
    this.name = 'AuthError';
    this.reason = reason;
  }
}

/** Only the public fields the UI needs are kept (no email or other personal data). */
function publicUser(user) {
  return {
    id: user.id,
    username: String(user.username || ''),
    firstName: String(user.firstName || ''),
    lastName: String(user.lastName || ''),
    image: String(user.image || ''),
  };
}

/** A stored value is used only if it has the expected shape. */
function isSession(value) {
  return Boolean(value
    && typeof value.accessToken === 'string'
    && typeof value.refreshToken === 'string'
    && Number.isFinite(value.expiresAt)
    && value.user && typeof value.user.username === 'string');
}

function read() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY));
    return isSession(value) ? value : null;
  } catch {
    // storage unavailable (privacy mode) or not JSON: no session
    return null;
  }
}

function announce(session) {
  window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail: session }));
}

function write(session) {
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session));
    else localStorage.removeItem(KEY);
  } catch {
    // storage full or unavailable: the session lasts for this page only
  }
  announce(session);
}

/**
 * The stored session, or null. Synchronous and offline: it may be expired or revoked;
 * verifySession() or authFetch() find out.
 * @returns {{user: object, accessToken: string, refreshToken: string, expiresAt: number}|null}
 */
export function getSession() {
  return read();
}

/** Calls the auth API: JSON in and out, no cookies, a timeout. */
async function call(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${API}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'omit',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new AuthError('network', error.message);
  }
  return response;
}

const expiry = () => Date.now() + TOKEN_MINUTES * 60 * 1000;

/**
 * Signs in and stores the session.
 * @returns {Promise<object>} the user's public fields
 * @throws {AuthError} 'invalid' for wrong credentials, 'network' otherwise
 */
export async function signIn(username, password) {
  const response = await call('/login', {
    method: 'POST',
    body: { username, password, expiresInMins: TOKEN_MINUTES },
  });
  // DummyJSON answers 400 "Invalid credentials" (and 400 when a field is missing)
  if (response.status === 400 || response.status === 401) throw new AuthError('invalid');
  if (!response.ok) throw new AuthError('network', `HTTP ${response.status}`);
  const data = await response.json();
  if (!data.accessToken || !data.refreshToken) throw new AuthError('network', 'no tokens');
  const session = {
    user: publicUser(data),
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    expiresAt: expiry(),
  };
  write(session);
  return session.user;
}

/** Forgets the session in every tab. DummyJSON has no logout: the tokens expire on their own. */
export function signOut() {
  write(null);
}

let refreshing = null;

/** New tokens from the refresh token; signs out if that fails. One refresh at a time. */
function refresh() {
  if (!refreshing) {
    refreshing = (async () => {
      const session = read();
      if (!session) throw new AuthError('expired');
      const response = await call('/refresh', {
        method: 'POST',
        body: { refreshToken: session.refreshToken, expiresInMins: TOKEN_MINUTES },
      });
      if (!response.ok) {
        // a network error keeps the session (the next request tries again); a refused
        // refresh token ends it
        if (response.status === 401 || response.status === 403) signOut();
        throw new AuthError(response.status === 401 || response.status === 403 ? 'expired' : 'network');
      }
      const data = await response.json();
      const next = {
        ...session,
        accessToken: data.accessToken,
        refreshToken: data.refreshToken || session.refreshToken,
        expiresAt: expiry(),
      };
      write(next);
      return next;
    })().finally(() => { refreshing = null; });
  }
  return refreshing;
}

/**
 * fetch() for the auth API's protected endpoints, with the bearer token. Refreshes first if
 * the stored token has expired, and once more on a 401, then retries.
 * @param {string} path a path under /auth, e.g. '/me'
 * @returns {Promise<Response>}
 * @throws {AuthError} 'expired' when there is no usable session
 */
export async function authFetch(path, options = {}) {
  let session = read();
  if (!session) throw new AuthError('expired');
  if (session.expiresAt - EXPIRY_MARGIN_MS < Date.now()) session = await refresh();
  let response = await call(path, { ...options, token: session.accessToken });
  if (response.status === 401) {
    session = await refresh();
    response = await call(path, { ...options, token: session.accessToken });
    if (response.status === 401) {
      signOut();
      throw new AuthError('expired');
    }
  }
  return response;
}

/**
 * Checks the stored session with /auth/me and updates the user's fields.
 * @returns {Promise<object|null>} the user, or null if signed out; a network error keeps the
 *   stored session and returns its user (the check runs again on the next page)
 */
export async function verifySession() {
  if (!read()) return null;
  try {
    const response = await authFetch('/me');
    if (!response.ok) return read()?.user || null;
    const user = publicUser(await response.json());
    const session = read();
    if (session && JSON.stringify(session.user) !== JSON.stringify(user)) {
      write({ ...session, user });
    }
    return user;
  } catch (error) {
    if (error instanceof AuthError && error.reason === 'expired') return null;
    return read()?.user || null;
  }
}

// another tab signed in or out: tell this tab's UI
window.addEventListener('storage', (event) => {
  if (event.key === KEY || event.key === null) announce(read());
});

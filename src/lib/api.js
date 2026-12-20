import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  withCredentials: true, // carries the httpOnly refresh cookie
  headers: { 'Content-Type': 'application/json' },
  // fetch with cache: 'no-store', so the browser never revalidates an API
  // answer from its HTTP cache. A revalidation came back as a bare 304 that
  // the page saw as a failure (the onboarding specialty list never loaded).
  adapter: 'fetch',
  fetchOptions: { cache: 'no-store' },
});

// Access token lives in memory only — never localStorage, where XSS could read it.
let accessToken = null;
let onAuthFailure = null;
// While a Super Admin is signed in as someone else, a 401 means that borrowed
// session ran out. Refreshing would quietly swap in the admin's own token under
// the other user's screens, so it ends the impersonation instead.
let onImpersonationExpired = null;

export const setAccessToken = (t) => { accessToken = t; };
export const getAccessToken = () => accessToken;
export const setAuthFailureHandler = (fn) => { onAuthFailure = fn; };
export const setImpersonationExpiredHandler = (fn) => { onImpersonationExpired = fn; };

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

// Single-flight refresh: concurrent 401s queue onto ONE refresh promise rather
// than firing N parallel refreshes that would rotate each other's tokens.
let refreshPromise = null;

/**
 * Requests that are safe to send twice. Reads, plus the two auth calls whose
 * repeat only mints another session — never a booking or a payment.
 */
const RETRY_ONCE = /\/api\/auth\/(staff\/login|refresh)$/;
const isRetrySafe = (cfg) => (cfg?.method || 'get').toLowerCase() === 'get' || RETRY_ONCE.test(cfg?.url || '');

const badResponse = (status) => {
  const e = new Error('The server is busy right now — please try again in a moment.');
  e.code = 'BAD_RESPONSE';
  e.status = status;
  return e;
};

api.interceptors.response.use(
  async (res) => {
    // Every API answer is a JSON object or array; the backend never sends an
    // empty 2xx (no 204s). A string here — a host's HTML "busy" page, or an
    // EMPTY body, which the hosting edge has been returning at random — is a
    // failed request, not data. Passed on, '' crashed screens ("t?.some is not
    // a function": ?. skips null, not '') and made a successful login read as
    // a user of undefined. Retry once where repeating is harmless.
    if (typeof res.data === 'string') {
      const cfg = res.config;
      if (cfg && !cfg._bodyRetried && isRetrySafe(cfg)) {
        cfg._bodyRetried = true;
        await new Promise((r) => { setTimeout(r, 400); });
        return api(cfg);
      }
      return Promise.reject(badResponse(res.status));
    }
    return res;
  },
  async (error) => {
    const original = error.config;
    const status = error.response?.status;

    if (status !== 401 || original?._retried || original?.url?.includes('/api/auth/')) { // list-ok: url is a string
      return Promise.reject(normalizeError(error));
    }

    if (onImpersonationExpired) {
      onImpersonationExpired();
      return Promise.reject(normalizeError(error));
    }

    original._retried = true;
    try {
      if (!refreshPromise) {
        // Plain axios, so this skips the interceptors — the empty-body check
        // is repeated here. An empty answer says nothing about the session:
        // reading it as "no token" signed valid users out.
        const once = () => axios
          .post('/api/auth/refresh', {}, { withCredentials: true, baseURL: import.meta.env.VITE_API_URL || '' })
          .then((r) => {
            if (typeof r.data === 'string') throw badResponse(r.status);
            return r.data?.data?.accessToken ?? null;
          });
        refreshPromise = once()
          .catch((e) => (e?.code === 'BAD_RESPONSE' ? once() : Promise.reject(e)))
          .finally(() => { setTimeout(() => { refreshPromise = null; }, 0); });
      }
      const fresh = await refreshPromise;
      if (!fresh) throw new Error('refresh failed');
      setAccessToken(fresh);
      original.headers.Authorization = `Bearer ${fresh}`;
      return api(original);
    } catch (e) {
      // Sign out only when the server rejected the refresh cookie. A refresh
      // that failed in transit (offline, 5xx, the host's busy page) says
      // nothing about the session, and logging out on it lost a valid one.
      const refreshStatus = e?.response?.status;
      if (refreshStatus === 401 || refreshStatus === 403 || e?.message === 'refresh failed') onAuthFailure?.();
      return Promise.reject(normalizeError(error));
    }
  },
);

// One error shape for the whole app, so components never parse two formats.
// Said when an error arrives with its body lost in transit, instead of
// axios's "Request failed with status code 401".
const STATUS_MESSAGE = {
  400: 'That request was not accepted — please check and try again.',
  401: 'Wrong phone/email or password, or your session has ended. Please sign in again.',
  403: 'You do not have access to this.',
  404: 'Not found.',
  409: 'That clashes with something that just changed — please refresh and try again.',
  422: 'Some details are not valid — please check and try again.',
  429: 'Too many attempts — please wait a moment.',
  502: 'The server is busy right now — please try again in a moment.',
  503: 'The server is busy right now — please try again in a moment.',
  504: 'The server took too long — please try again.',
};

export const normalizeError = (error) => {
  const payload = error.response?.data?.error;
  const fallback = STATUS_MESSAGE[error.response?.status] ?? (error.response ? 'Something went wrong' : error.message);
  const e = new Error(payload?.message || fallback || 'Something went wrong');
  e.code = payload?.code || 'NETWORK_ERROR';
  e.status = error.response?.status ?? 0;
  e.details = payload?.details;
  return e;
};

// The payload of an { ok, data } answer, exactly as sent — `data: null`
// included. The old `res.data?.data ?? res.data` turned a null payload into
// the whole envelope object, which then reached .map and .slots.
export const unwrap = (res) => {
  const body = res?.data;
  return body && typeof body === 'object' && !Array.isArray(body) && 'data' in body ? body.data : body;
};

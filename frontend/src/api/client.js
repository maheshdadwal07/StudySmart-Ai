let accessToken = null;

export function setAccessToken(token) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

let isRefreshing = false;
let refreshPromise = null;

const API_BASE = import.meta.env.VITE_API_URL || '';
const CLEAN_BASE = API_BASE.replace(/\/+$/, '');

export async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  const hasExplicitAuth = headers.has('Authorization');
  
  if (accessToken && !hasExplicitAuth) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  
  // By default, allow credentials to send the HttpOnly refresh cookie
  const fetchOptions = {
    ...options,
    headers,
    credentials: options.credentials || 'include',
  };

  const finalUrl = url.startsWith('http') ? url : `${CLEAN_BASE}${url}`;

  let response = await fetch(finalUrl, fetchOptions);

  // If 401 Unauthorized, and this wasn't an auth endpoint or explicit-token call
  if (response.status === 401 && !url.includes('/api/auth/') && !hasExplicitAuth) {
    if (!isRefreshing) {
      isRefreshing = true;
      const refreshUrl = `${CLEAN_BASE}/api/auth/refresh`;
      refreshPromise = fetch(refreshUrl, {
        method: 'POST',
        credentials: 'include',
      }).then(async (refreshResponse) => {
        if (refreshResponse.ok) {
          const data = await refreshResponse.json();
          setAccessToken(data.access_token);
          return data.access_token;
        } else {
          setAccessToken(null);
          return null;
        }
      }).catch((error) => {
        setAccessToken(null);
        return null;
      }).finally(() => {
        isRefreshing = false;
        refreshPromise = null;
      });
    }

    const newAccessToken = await refreshPromise;
    if (newAccessToken) {
      // Retry original request with new token
      const retryHeaders = new Headers(options.headers || {});
      retryHeaders.set('Authorization', `Bearer ${newAccessToken}`);
      const retryOptions = {
        ...options,
        headers: retryHeaders,
        credentials: options.credentials || 'include',
      };
      response = await fetch(finalUrl, retryOptions);
    }
  }

  if (
    response.status === 403 &&
    !url.includes('/api/auth/login') &&
    !url.includes('/api/admin/login') &&
    !url.includes('/api/unban-requests')
  ) {
    try {
      const cloned = response.clone();
      const errBody = await cloned.json();
      if (errBody?.detail?.error_type === 'account_banned') {
        setAccessToken(null);
        window.dispatchEvent(new CustomEvent('studysmart:account-banned', { detail: errBody.detail }));
      }
    } catch {
      // Ignore non-JSON 403 responses
    }
  }

  return response;
}

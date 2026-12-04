const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'cy_auth_token';
const GUEST_TOKEN_KEY = 'cy_guest_token';

function createUuidV4() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getOrCreateGuestToken() {
  let token = localStorage.getItem(GUEST_TOKEN_KEY);
  if (!token) {
    token = createUuidV4();
    localStorage.setItem(GUEST_TOKEN_KEY, token);
  }
  return token;
}

export function setGuestToken(token) {
  if (token) {
    localStorage.setItem(GUEST_TOKEN_KEY, token);
  }
}

function buildRequestHeaders(extraHeaders = {}, includeJsonContentType = false) {
  const reqHeaders = {
    Accept: 'application/json',
    ...extraHeaders,
  };

  if (includeJsonContentType) {
    reqHeaders['Content-Type'] = 'application/json';
  }

  const token = getAuthToken();
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }

  const guestToken = getOrCreateGuestToken();
  if (guestToken) {
    reqHeaders['X-Guest-Token'] = guestToken;
  }

  return reqHeaders;
}

async function parseApiResponse(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    const error = new Error(payload.message || `Request failed (${response.status})`);
    error.status = response.status;
    error.errors = payload.errors || {};
    throw error;
  }

  if (payload?.data?.cart?.guest_token) {
    setGuestToken(payload.data.cart.guest_token);
  }

  return payload.data;
}

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, headers = {} } = options;

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: buildRequestHeaders(headers, body !== undefined),
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  return parseApiResponse(response);
}

export async function apiUpload(path, formData) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: buildRequestHeaders(),
    body: formData,
  });

  return parseApiResponse(response);
}

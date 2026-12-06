// One place that talks to the backend. Every page imports `api` from here.
//
// - adds the JSON headers
// - adds "Authorization: Bearer <token>" when the customer is logged in
// - adds "X-Cart-Key" so a guest keeps the same cart
// - turns error responses into a thrown ApiError with the server's message

const TOKEN_KEY = 'laptopia.token';
const CUSTOMER_KEY = 'laptopia.customer';
const CART_KEY = 'laptopia.cartKey';
const GUEST_ORDERS_KEY = 'laptopia.guestOrders';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || `Request failed (${status})`);
    this.status = status;
    this.code = body?.code;
    this.details = body?.details;
  }
}

// localStorage can throw (private mode, blocked storage), so wrap it.
function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* storage unavailable: the site still works for this page view */ }
}

/* ------------------------------ Session ------------------------------ */

export function getToken() {
  return read(TOKEN_KEY);
}

export function currentCustomer() {
  try { return JSON.parse(read(CUSTOMER_KEY)); } catch { return null; }
}

export function saveSession({ token, customer }) {
  write(TOKEN_KEY, token);
  write(CUSTOMER_KEY, JSON.stringify(customer));
}

export function updateStoredCustomer(customer) {
  write(CUSTOMER_KEY, JSON.stringify(customer));
}

export function logout() {
  write(TOKEN_KEY, null);
  write(CUSTOMER_KEY, null);
}

/* ------------------------------ Guest cart ------------------------------ */

// A random id for this browser's guest cart (crypto.randomUUID is built in).
export function getCartKey() {
  let key = read(CART_KEY);
  if (!key) {
    key = crypto.randomUUID();
    write(CART_KEY, key);
  }
  return key;
}

export function resetCartKey() {
  write(CART_KEY, null);
}

/* ------------------------------ Guest orders ------------------------------ */
// A guest proves access to an order with its email. We remember it on this
// browser so the order page works without asking again.

export function rememberGuestOrder(orderId, email) {
  const map = JSON.parse(read(GUEST_ORDERS_KEY) || '{}');
  map[orderId] = email;
  write(GUEST_ORDERS_KEY, JSON.stringify(map));
}

export function guestOrderEmail(orderId) {
  try { return JSON.parse(read(GUEST_ORDERS_KEY) || '{}')[orderId] || null; } catch { return null; }
}

/* ------------------------------ The request helper ------------------------------ */

/**
 * api('/api/products?q=dell')
 * api('/api/cart/items', { method: 'POST', body: { productId: 5, quantity: 1 } })
 * api('/api/orders/7', { orderEmail: 'guest@example.com' })
 */
export async function api(path, { method = 'GET', body, orderEmail } = {}) {
  const headers = { Accept: 'application/json', 'X-Cart-Key': getCartKey() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (orderEmail) headers['X-Order-Email'] = orderEmail;

  let response;
  try {
    response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, { error: 'Cannot reach the server. Check your connection and try again.' });
  }

  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    // Expired or disabled account: forget the session so the user can log in again
    if (response.status === 401 && data?.code === 'SESSION_EXPIRED') {
      logout();
      window.dispatchEvent(new Event('auth-changed'));
    }
    throw new ApiError(response.status, data);
  }
  return data;
}

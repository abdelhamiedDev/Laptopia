// Shared by the login and register pages.
import { api, saveSession, resetCartKey } from './api.js';

// Only allow redirects to OUR pages ("/account.html"), never to another site
// ("//evil.com" or "https://evil.com") - this prevents an "open redirect".
export function safeNext(fallback = '/account.html') {
  const next = new URLSearchParams(location.search).get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : fallback;
}

// After login/register: save the token, move the guest cart into the account,
// then go where the user was going.
export async function completeLogin(session) {
  saveSession(session);
  try {
    await api('/api/cart/merge', { method: 'POST' });
    resetCartKey(); // the guest cart was merged; a new key is made when needed
  } catch { /* keep going: the user is logged in anyway */ }
  location.href = safeNext();
}

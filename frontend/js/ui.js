// Small UI helpers shared by all pages.

/**
 * SECURITY (XSS): any text that came from the database or the user MUST go
 * through escapeHtml() before we put it inside an HTML string. Otherwise a
 * product named "<script>..." would run JavaScript in other people's browsers.
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const priceFormat = new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 2 });
export const formatPrice = (n) => priceFormat.format(Number(n) || 0);

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const formatDate = (d) => (d ? dateFormat.format(new Date(d)) : '');
export const formatDateTime = (d) => (d ? dateTimeFormat.format(new Date(d)) : '');

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export const params = () => new URLSearchParams(location.search);

/* ------------------------------ Icons ------------------------------ */
// Simple line icons (inline SVG) - no image files or icon library needed.
const ICON_PATHS = {
  laptop: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
  ram: '<rect x="2" y="7" width="20" height="9" rx="1"/><path d="M6 10v3M10 10v3M14 10v3M18 10v3M5 16v2M19 16v2"/>',
  storage: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="12" cy="11" r="4"/><path d="M12 11h.01M7 18h2"/>',
  battery: '<rect x="2" y="7" width="17" height="10" rx="2"/><path d="M22 11v2M6 10v4M10 10v4"/>',
  charger: '<path d="M7 3v5M17 3v5"/><path d="M5 8h14v3a7 7 0 0 1-14 0z"/><path d="M12 18v3"/>',
  screen: '<rect x="2" y="4" width="20" height="13" rx="1.5"/><path d="M8 21h8M12 17v4"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  box: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/>',
  bag: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18"/>',
  mouse: '<rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 6v4"/>',
  fan: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="1.5"/><path d="M12 10.5C12 7 10 5 8 5.5M13.5 12c3.5 0 5.5-2 5-4M12 13.5c0 3.5 2 5.5 4 5M10.5 12c-3.5 0-5.5 2-5 4"/>',
  hub: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M10 6h4M10 10h4M10 14h4M12 18h.01"/>',
  stand: '<path d="M5 6l12 6"/><path d="M4 18h16"/><path d="M14 18l3-6"/><path d="M8 18l2-4"/>',
  webcam: '<circle cx="12" cy="10" r="6"/><circle cx="12" cy="10" r="2"/><path d="M8 20h8M12 16v4"/>',
  headset: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><rect x="2" y="14" width="5" height="7" rx="1.5"/><rect x="17" y="14" width="5" height="7" rx="1.5"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.2a2 2 0 0 0 2 1.6h8.6a2 2 0 0 0 2-1.5L22 8H6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  truck: '<path d="M1 4h14v12H1zM15 9h4l4 4v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  shield: '<path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/>',
  support: '<path d="M4 14v-3a8 8 0 0 1 16 0v3"/><rect x="2" y="14" width="5" height="6" rx="1.5"/><rect x="17" y="14" width="5" height="6" rx="1.5"/>',
};

export function icon(name, size = 22) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ICON_PATHS.box}</svg>`;
}

export function categoryIcon(categoryName = '') {
  const n = categoryName.toLowerCase();
  if (n.includes('stand')) return 'stand'; // before "laptop": "Laptop Stands"
  if (n.includes('webcam') || n.includes('camera')) return 'webcam';
  if (n.includes('laptop')) return 'laptop';
  if (n.includes('ram') || n.includes('memory')) return 'ram';
  if (n.includes('storage') || n.includes('ssd')) return 'storage';
  if (n.includes('batter')) return 'battery';
  if (n.includes('charg')) return 'charger';
  if (n.includes('screen') || n.includes('display')) return 'screen';
  if (n.includes('keyboard')) return 'keyboard';
  if (n.includes('bag') || n.includes('sleeve')) return 'bag';
  if (n.includes('mice') || n.includes('mouse')) return 'mouse';
  if (n.includes('cool')) return 'fan';
  if (n.includes('hub') || n.includes('dock')) return 'hub';
  if (n.includes('headset') || n.includes('headphone')) return 'headset';
  return 'box';
}

// Product image, or a nice placeholder with the category icon.
export function productImage(url, alt, categoryName) {
  if (url) return `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" loading="lazy">`;
  return `<div class="placeholder-img" role="img" aria-label="${escapeHtml(alt)}">${icon(categoryIcon(categoryName), 80)}</div>`;
}

export function stockLabel(stockQty) {
  if (stockQty <= 0) return '<span class="stock out">Out of stock</span>';
  if (stockQty <= 3) return `<span class="stock low">Only ${stockQty} left</span>`;
  return '<span class="stock in">In stock</span>';
}

export function stars(rating) {
  const r = Math.round(Number(rating) || 0);
  return `<span class="stars" aria-label="${r} out of 5 stars">${'★'.repeat(r)}${'☆'.repeat(5 - r)}</span>`;
}

export function productCard(p) {
  const url = `/product.html?id=${p.id}`;
  return `
    <article class="product-card">
      <a class="thumb" href="${url}" tabindex="-1" aria-hidden="true">${productImage(p.imageUrl, p.name, p.categoryName)}</a>
      <div class="body">
        <span class="brand">${escapeHtml(p.brand || p.categoryName)}</span>
        <h3><a href="${url}">${escapeHtml(p.name)}</a></h3>
        ${stockLabel(p.stockQty)}
        <div class="actions">
          <span class="price">${formatPrice(p.price)}</span>
          <button class="btn btn-sm" data-add-to-cart="${p.id}" ${p.stockQty > 0 ? '' : 'disabled'}
                  aria-label="Add ${escapeHtml(p.name)} to cart">${icon('cart', 16)} Add</button>
        </div>
      </div>
    </article>`;
}

/* ------------------------------ Feedback ------------------------------ */

export function toast(message, type = '') {
  let region = $('.toast-region');
  if (!region) {
    region = document.createElement('div');
    region.className = 'toast-region';
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    document.body.append(region);
  }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message; // textContent = always safe, never HTML
  region.append(el);
  setTimeout(() => el.remove(), 3500);
}

// Shows an error message box inside a form (and focuses it for screen readers).
export function showFormError(form, message) {
  let box = $('.form-error', form);
  if (!message) { box?.remove(); return; }
  if (!box) {
    box = document.createElement('div');
    box.className = 'form-error';
    box.setAttribute('role', 'alert');
    box.tabIndex = -1;
    form.prepend(box);
  }
  box.textContent = message;
  box.focus();
}

// Disables a button while an async action runs, so it cannot be clicked twice.
export async function withBusy(button, work) {
  const label = button.innerHTML;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    return await work();
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.innerHTML = label;
  }
}

export const spinner = () => '<div class="spinner" role="status" aria-label="Loading"></div>';

const STATUS_BADGES = {
  PROCESSING: 'badge', SHIPPED: 'badge badge-warning', DELIVERED: 'badge badge-success', CANCELLED: 'badge badge-muted',
  PAID: 'badge badge-success', AWAITING_PAYMENT: 'badge badge-warning', PAYMENT_FAILED: 'badge badge-danger', CASH_ON_DELIVERY: 'badge',
  PENDING: 'badge badge-warning', SUCCESSFUL: 'badge badge-success', FAILED: 'badge badge-danger',
  ACTIVE: 'badge badge-success', INACTIVE: 'badge badge-muted', OPEN: 'badge badge-warning', RESOLVED: 'badge badge-success',
  APPROVED: 'badge badge-success', REJECTED: 'badge badge-muted', SENT: 'badge badge-success',
};
export function statusBadge(status) {
  const text = String(status ?? '').replaceAll('_', ' ').toLowerCase();
  return `<span class="${STATUS_BADGES[status] || 'badge'}">${escapeHtml(text.charAt(0).toUpperCase() + text.slice(1))}</span>`;
}

// Reads a <form> into a plain object { fieldName: value }.
export function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

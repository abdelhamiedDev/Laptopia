// FR-09 / FR-10: manage the cart. Prices shown are always the CURRENT prices.
import { api } from '../api.js';
import { refreshCartCount } from '../layout.js';
import { $, escapeHtml, formatPrice, productImage, toast, spinner } from '../ui.js';

const root = $('#cart');
root.innerHTML = spinner();

let options;

function render(cart) {
  refreshCartCount(cart);
  if (!cart.items.length) {
    root.innerHTML = `<div class="empty-state card"><h2>Your cart is empty</h2>
      <p>Find a laptop or the right part for yours.</p><a class="btn" href="/products.html">Start shopping</a></div>`;
    return;
  }

  const maxPerItem = options?.maxQuantityPerItem ?? 10;
  const free = options?.freeStandardShippingFrom;
  const remaining = free ? free - cart.subtotal : 0;

  root.innerHTML = `
    ${cart.issues.length ? `<div class="notice notice-danger" role="alert"><strong>Please fix the items marked below before checkout.</strong></div>` : ''}
    ${cart.items.some((i) => i.priceChanged) ? `<div class="notice notice-warning">Some prices changed since you added the items. The cart shows the current prices.</div>` : ''}
    <div class="two-col">
      <section class="card" aria-label="Cart items">
        ${cart.items.map((item) => {
          const limit = Math.max(Math.min(item.stockQty, maxPerItem), item.quantity);
          return `
          <div class="cart-line">
            <a class="thumb" href="/product.html?id=${item.productId}" tabindex="-1" aria-hidden="true">${productImage(item.imageUrl, item.name, item.categoryName)}</a>
            <div>
              <a class="name" href="/product.html?id=${item.productId}">${escapeHtml(item.name)}</a>
              <div class="muted small">${formatPrice(item.unitPrice)} each</div>
              ${item.priceChanged ? `<div class="price-changed">Price changed from ${formatPrice(item.previousPrice)}</div>` : ''}
              ${item.issue ? `<div class="issue" role="alert">${escapeHtml(item.issue)}</div>` : ''}
              <div class="controls">
                <label class="visually-hidden" for="qty-${item.productId}">Quantity for ${escapeHtml(item.name)}</label>
                <select id="qty-${item.productId}" data-qty="${item.productId}" ${limit === 0 ? 'disabled' : ''}>
                  ${Array.from({ length: Math.max(limit, 1) }, (_, i) => i + 1)
                    .map((n) => `<option ${n === item.quantity ? 'selected' : ''} ${n > item.stockQty ? 'disabled' : ''}>${n}</option>`).join('')}
                </select>
                <button class="btn btn-ghost btn-sm" data-remove="${item.productId}">Remove</button>
              </div>
            </div>
            <div class="line-total">${formatPrice(item.lineTotal)}</div>
          </div>`;
        }).join('')}
      </section>
      <aside class="card summary" aria-label="Order summary">
        <h2>Summary</h2>
        <div class="summary-row"><span>Items (${cart.itemCount})</span><span>${formatPrice(cart.subtotal)}</span></div>
        <div class="summary-row"><span>Shipping</span><span class="muted">Chosen at checkout</span></div>
        <div class="summary-row total"><span>Subtotal</span><span>${formatPrice(cart.subtotal)}</span></div>
        ${free ? `<p class="small muted">${remaining > 0 ? `Add ${formatPrice(remaining)} more for free standard delivery.` : 'Your order qualifies for free standard delivery.'}</p>` : ''}
        <a class="btn btn-block btn-lg ${cart.canCheckout ? '' : 'disabled'}" href="${cart.canCheckout ? '/checkout.html' : '#'}"
           ${cart.canCheckout ? '' : 'aria-disabled="true" onclick="return false" style="opacity:.55;cursor:not-allowed"'}>Proceed to checkout</a>
        <a class="btn btn-ghost btn-block" href="/products.html" style="margin-top:6px">Continue shopping</a>
      </aside>
    </div>`;
}

async function change(request) {
  try {
    render(await request());
  } catch (err) {
    toast(err.message, 'error');
    render(await api('/api/cart'));
  }
}

root.addEventListener('change', (e) => {
  const select = e.target.closest('[data-qty]');
  if (!select) return;
  change(() => api(`/api/cart/items/${select.dataset.qty}`, { method: 'PUT', body: { quantity: Number(select.value) } }));
});

root.addEventListener('click', (e) => {
  const button = e.target.closest('[data-remove]');
  if (!button) return;
  change(() => api(`/api/cart/items/${button.dataset.remove}`, { method: 'DELETE' }));
});

try {
  [options] = await Promise.all([api('/api/checkout/options').catch(() => null)]);
  render(await api('/api/cart'));
} catch (err) {
  root.innerHTML = `<p class="notice notice-danger">${escapeHtml(err.message)}</p>`;
}

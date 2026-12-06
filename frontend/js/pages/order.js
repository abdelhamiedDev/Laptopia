// Order confirmation, order details and order tracking (FR-17).
// Also: pay again after a failed payment, and cancel while still processing.
import { api, currentCustomer, guestOrderEmail, rememberGuestOrder } from '../api.js';
import '../layout.js';
import { $, escapeHtml, formatPrice, formatDateTime, productImage, statusBadge, spinner, params, showFormError, withBusy, formData, toast } from '../ui.js';

const root = $('#order');
const id = Number(params().get('id'));
const justPlaced = params().get('placed') === '1';
const customer = currentCustomer();

const PAYMENT_TEXT = {
  PAID: 'Paid',
  CASH_ON_DELIVERY: 'Cash on delivery (pay when you receive it)',
  AWAITING_PAYMENT: 'Waiting for your card payment',
  PAYMENT_FAILED: 'Payment failed',
};

// No access yet (guest on another device, or no id): ask for order number + email
function renderTrackForm(message) {
  document.title = 'Track your order · Laptopia';
  root.innerHTML = `
    <div class="narrow card">
      <h1>Track your order</h1>
      ${message ? `<p class="notice notice-warning">${escapeHtml(message)}</p>` : ''}
      <form id="track-form" novalidate>
        <div class="field"><label for="orderId">Order number</label><input id="orderId" name="orderId" inputmode="numeric" required value="${id || ''}"></div>
        <div class="field"><label for="email">Email used for the order</label><input id="email" name="email" type="email" autocomplete="email" required></div>
        <button class="btn btn-block" type="submit">Find my order</button>
      </form>
      ${customer ? '' : '<p class="small muted" style="margin-top:12px">Have an account? <a href="/login.html?next=/account.html">Log in</a> to see all your orders.</p>'}
    </div>`;
  $('#track-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { orderId, email } = formData(e.target);
    await withBusy(e.submitter, async () => {
      try {
        await api(`/api/orders/${encodeURIComponent(orderId)}`, { orderEmail: email });
        rememberGuestOrder(orderId, email);
        location.href = `/order.html?id=${encodeURIComponent(orderId)}`;
      } catch {
        showFormError(e.target, 'We could not find an order with this number and email.');
      }
    });
  });
}

function timeline(status) {
  if (status === 'CANCELLED') return '<p class="notice notice-warning">This order was cancelled. Any reserved stock was returned.</p>';
  const steps = ['PROCESSING', 'SHIPPED', 'DELIVERED'];
  const reached = steps.indexOf(status);
  return `<ol class="timeline" aria-label="Order progress">${steps.map((s, i) => `
    <li class="${i <= reached ? 'done' : ''}" ${i === reached ? 'aria-current="step"' : ''}>${s.charAt(0) + s.slice(1).toLowerCase()}</li>`).join('')}</ol>`;
}

function render(order) {
  document.title = `Order #${order.id} · Laptopia`;
  const a = order.address;
  root.innerHTML = `
    ${justPlaced && order.paymentState !== 'PAYMENT_FAILED' ? `
      <div class="notice notice-success" role="status"><strong>Thank you! Your order #${order.id} has been placed.</strong>
      A confirmation was sent to ${escapeHtml(order.contactEmail)}.</div>` : ''}
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
      <div><h1 style="margin-bottom:4px">Order #${order.id}</h1><span class="muted">Placed ${formatDateTime(order.createdAt)}</span></div>
      <div>${statusBadge(order.status)} ${statusBadge(order.paymentState)}</div>
    </div>
    ${timeline(order.status)}

    ${order.paymentState === 'PAYMENT_FAILED' && order.canPay ? `
      <div class="notice notice-danger" role="alert"><strong>Your payment did not go through.</strong> Nothing was charged. Your items are still reserved: you can try again or choose cash on delivery.</div>` : ''}
    ${order.paymentState === 'AWAITING_PAYMENT' ? `
      <div class="notice notice-warning">We are waiting for your card payment. ${order.checkoutUrl ? 'If you closed the payment page, you can open it again.' : 'If you already paid, refresh in a moment.'}</div>` : ''}

    <div class="two-col" style="margin-top:16px">
      <section class="card" aria-label="Items">
        ${order.items.map((i) => `
          <div class="cart-line">
            <div class="thumb">${productImage(i.imageUrl, i.name)}</div>
            <div><a class="name" href="/product.html?id=${i.productId}">${escapeHtml(i.name)}</a>
              <div class="muted small">${i.quantity} × ${formatPrice(i.unitPrice)}</div></div>
            <div class="line-total">${formatPrice(i.lineTotal)}</div>
          </div>`).join('')}
      </section>
      <aside>
        <div class="card">
          <h2>Total</h2>
          <div class="summary-row"><span>Subtotal</span><span>${formatPrice(order.subtotal)}</span></div>
          <div class="summary-row"><span>Shipping (${escapeHtml(order.shippingMethod.toLowerCase())})</span><span>${order.shippingFee ? formatPrice(order.shippingFee) : 'Free'}</span></div>
          ${order.discountTotal ? `<div class="summary-row"><span>Discount</span><span>−${formatPrice(order.discountTotal)}</span></div>` : ''}
          <div class="summary-row total"><span>Total</span><span>${formatPrice(order.grandTotal)}</span></div>
          <p class="small" style="margin-top:10px"><strong>Payment:</strong> ${PAYMENT_TEXT[order.paymentState]}</p>
          <div id="actions" style="display:grid;gap:8px;margin-top:12px">
            ${order.checkoutUrl ? `<a class="btn btn-block" href="${escapeHtml(order.checkoutUrl)}">Continue to payment</a>` : ''}
            ${order.canPay && !order.checkoutUrl ? `
              <button class="btn btn-block" data-pay="CARD">Try card payment again</button>
              <button class="btn btn-secondary btn-block" data-pay="CASH_ON_DELIVERY">Switch to cash on delivery</button>` : ''}
            ${order.canCancel ? '<button class="btn btn-ghost btn-block" data-cancel>Cancel this order</button>' : ''}
          </div>
        </div>
        <div class="card">
          <h2>Delivery</h2>
          <p style="margin:0"><strong>${escapeHtml(a.recipientName)}</strong><br>${escapeHtml(a.addressLines)}<br>
          ${escapeHtml(a.city)}${a.postalCode ? ` ${escapeHtml(a.postalCode)}` : ''}<br>${escapeHtml(a.phone)}</p>
        </div>
      </aside>
    </div>`;

  root.querySelectorAll('[data-pay]').forEach((button) => button.addEventListener('click', () => withBusy(button, async () => {
    try {
      const result = await api(`/api/orders/${order.id}/pay`, { method: 'POST', body: { paymentMethod: button.dataset.pay }, orderEmail: viewerEmail });
      if (result.checkoutUrl) location.href = result.checkoutUrl;
      else { toast('Payment method changed to cash on delivery', 'success'); load(); }
    } catch (err) { toast(err.message, 'error'); }
  })));

  // Destructive action -> ask for confirmation first (SRS 3.8)
  root.querySelector('[data-cancel]')?.addEventListener('click', (e) => {
    if (!confirm(`Cancel order #${order.id}? This cannot be undone.`)) return;
    withBusy(e.currentTarget, async () => {
      try {
        render(await api(`/api/orders/${order.id}/cancel`, { method: 'POST', orderEmail: viewerEmail }));
        toast('Order cancelled', 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}

const viewerEmail = customer ? undefined : guestOrderEmail(id);

async function load() {
  if (!id) return renderTrackForm();
  if (!customer && !viewerEmail) return renderTrackForm();
  root.innerHTML = spinner();
  try {
    render(await api(`/api/orders/${id}`, { orderEmail: viewerEmail }));
  } catch (err) {
    if (err.status === 404) renderTrackForm('We could not find this order for your account. Enter the order number and the email used.');
    else root.innerHTML = `<p class="notice notice-danger">${escapeHtml(err.message)}</p>`;
  }
}

load();

// UC-01 Place an Order: FR-12 (contact, address, shipping), FR-13 (summary),
// FR-14 (create order), FR-15 (payment).
import { api, currentCustomer, rememberGuestOrder } from '../api.js';
import { refreshCartCount } from '../layout.js';
import { $, $$, escapeHtml, formatPrice, formData, showFormError, spinner, withBusy } from '../ui.js';

const root = $('#checkout');
root.innerHTML = spinner();
const customer = currentCustomer();

let summary; // the latest preview from the server (FR-13)
let addresses = [];

async function loadPreview(shippingMethod) {
  summary = await api('/api/checkout/preview', { method: 'POST', body: { shippingMethod } });
  return summary;
}

function addressFields() {
  return `
    <div class="field-row">
      <div class="field"><label for="recipientName">Recipient name</label><input id="recipientName" name="recipientName" autocomplete="name" maxlength="100" value="${escapeHtml(customer?.fullName ?? '')}"></div>
      <div class="field"><label for="addrPhone">Recipient phone</label><input id="addrPhone" name="addrPhone" type="tel" autocomplete="tel" value="${escapeHtml(customer?.phone ?? '')}"></div>
    </div>
    <div class="field"><label for="addressLines">Street address</label><input id="addressLines" name="addressLines" autocomplete="street-address" maxlength="255" placeholder="Building, street, area"></div>
    <div class="field-row">
      <div class="field"><label for="city">City</label><input id="city" name="city" autocomplete="address-level2" maxlength="100"></div>
      <div class="field"><label for="postalCode">Postal code <span class="muted">(optional)</span></label><input id="postalCode" name="postalCode" autocomplete="postal-code" maxlength="20"></div>
    </div>
    ${customer ? '<label class="checkbox"><input type="checkbox" name="saveAddress" checked> Save this address to my account</label>' : ''}`;
}

function renderSummary() {
  $('#summary').innerHTML = `
    <h2>Order summary</h2>
    <ul class="summary-items">
      ${summary.items.map((i) => `<li><span>${i.quantity} × ${escapeHtml(i.name)}</span><span>${formatPrice(i.lineTotal)}</span></li>`).join('')}
    </ul>
    <div class="summary-row"><span>Subtotal</span><span>${formatPrice(summary.subtotal)}</span></div>
    <div class="summary-row"><span>Shipping</span><span>${summary.shippingFee ? formatPrice(summary.shippingFee) : 'Free'}</span></div>
    ${summary.discountTotal ? `<div class="summary-row"><span>Discount</span><span>−${formatPrice(summary.discountTotal)}</span></div>` : ''}
    <div class="summary-row total"><span>Total</span><span>${formatPrice(summary.grandTotal)}</span></div>
    <button class="btn btn-block btn-lg" type="submit" form="checkout-form" style="margin-top:14px">Place order</button>
    <p class="small muted" style="margin-top:10px">By placing your order you agree to pay ${formatPrice(summary.grandTotal)}.</p>`;

  // shipping prices may change with the subtotal (free delivery)
  for (const option of summary.shippingOptions) {
    const el = $(`[data-ship-price="${option.code}"]`);
    if (el) el.textContent = option.fee ? formatPrice(option.fee) : 'Free';
  }
}

function render() {
  const savedOptions = addresses.map((a) => `
    <label class="option"><input type="radio" name="addressChoice" value="${a.id}" ${a.isDefault ? 'checked' : ''}>
      <span class="option-text"><strong>${escapeHtml(a.recipientName)}</strong><br>
      <span class="small muted">${escapeHtml(a.addressLines)}, ${escapeHtml(a.city)} · ${escapeHtml(a.phone)}</span></span></label>`).join('');

  root.innerHTML = `
    ${customer ? '' : `<div class="notice notice-info">Have an account? <a href="/login.html?next=/checkout.html">Log in</a> for faster checkout. Or continue as a guest.</div>`}
    <div class="two-col">
      <form id="checkout-form" class="steps" novalidate>
        <section class="card">
          <h2>Contact details</h2>
          ${customer
            ? `<p>Confirmation will be sent to <strong>${escapeHtml(customer.email)}</strong>.</p>
               <div class="field"><label for="contactPhone">Mobile for SMS updates <span class="muted">(optional)</span></label>
               <input id="contactPhone" name="contactPhone" type="tel" autocomplete="tel" value="${escapeHtml(customer.phone ?? '')}"></div>`
            : `<div class="field-row">
                 <div class="field"><label for="contactEmail">Email</label><input id="contactEmail" name="contactEmail" type="email" autocomplete="email" required></div>
                 <div class="field"><label for="contactPhone">Mobile number</label><input id="contactPhone" name="contactPhone" type="tel" autocomplete="tel" required></div>
               </div>`}
        </section>

        <section class="card">
          <h2>Delivery address</h2>
          ${savedOptions ? `${savedOptions}<label class="option"><input type="radio" name="addressChoice" value="new" ${addresses.length ? '' : 'checked'}><span class="option-text"><strong>Use a new address</strong></span></label>` : ''}
          <div id="new-address" ${addresses.length ? 'hidden' : ''}>${addressFields()}</div>
        </section>

        <section class="card">
          <h2>Shipping method</h2>
          ${summary.shippingOptions.map((o, i) => `
            <label class="option"><input type="radio" name="shippingMethod" value="${o.code}" ${i === 0 ? 'checked' : ''}>
              <span class="option-text">${escapeHtml(o.label)}</span><span class="option-price" data-ship-price="${o.code}"></span></label>`).join('')}
        </section>

        <section class="card">
          <h2>Payment</h2>
          ${summary.paymentMethods.map((p, i) => `
            <label class="option"><input type="radio" name="paymentMethod" value="${p.code}" ${i === 0 ? 'checked' : ''}>
              <span class="option-text">${escapeHtml(p.label)}
              ${p.code === 'CARD' ? '<br><span class="small muted">You will pay on the secure payment page. We never see or store your card number.</span>' : ''}
              </span></label>`).join('')}
        </section>
      </form>
      <aside class="card summary" id="summary" aria-live="polite"></aside>
    </div>`;

  renderSummary();

  // Switching between saved and new address
  $$('[name="addressChoice"]').forEach((radio) => radio.addEventListener('change', () => {
    $('#new-address').hidden = $('[name="addressChoice"]:checked').value !== 'new';
  }));

  // Changing the shipping method -> ask the server for the new totals
  $$('[name="shippingMethod"]').forEach((radio) => radio.addEventListener('change', async () => {
    await loadPreview(radio.value);
    renderSummary();
  }));

  $('#checkout-form').addEventListener('submit', placeOrder);
}

async function placeOrder(e) {
  e.preventDefault();
  const form = e.target;
  const data = formData(form);
  const choice = data.addressChoice ?? 'new';

  const body = {
    contactEmail: data.contactEmail,
    contactPhone: data.contactPhone || undefined,
    shippingMethod: data.shippingMethod,
    paymentMethod: data.paymentMethod,
    expectedTotal: summary.grandTotal, // the total the customer SAW (price-change check)
  };
  if (choice === 'new') {
    body.address = {
      recipientName: data.recipientName, phone: data.addrPhone,
      addressLines: data.addressLines, city: data.city, postalCode: data.postalCode,
    };
    body.saveAddress = data.saveAddress === 'on';
  } else {
    body.addressId = Number(choice);
  }

  const button = e.submitter ?? $('#summary button[type="submit"]');
  await withBusy(button, async () => {
    try {
      const result = await api('/api/orders', { method: 'POST', body });
      if (!customer) rememberGuestOrder(result.orderId, body.contactEmail);
      refreshCartCount();
      // Card: go to the payment page. Cash: go straight to the confirmation.
      location.href = result.checkoutUrl ?? `/order.html?id=${result.orderId}&placed=1`;
    } catch (err) {
      if (err.code === 'PRICE_CHANGED' || err.code === 'CART_ISSUES' || err.code === 'OUT_OF_STOCK') {
        // UC-01 exceptions: show the fresh summary and let the customer review it
        await loadPreview(data.shippingMethod).catch(() => {});
        if (summary.items.length) renderSummary();
        if (err.code !== 'PRICE_CHANGED') {
          showFormError(form, `${err.message} Go back to your cart to fix it.`);
          return;
        }
      }
      showFormError(form, err.message);
    }
  });
}

try {
  await loadPreview('STANDARD');
  if (!summary.items.length) {
    root.innerHTML = '<div class="empty-state card"><h2>Your cart is empty</h2><a class="btn" href="/products.html">Start shopping</a></div>';
  } else if (!summary.canCheckout) {
    location.replace('/cart.html');
  } else {
    if (customer) addresses = await api('/api/account/addresses').catch(() => []);
    render();
  }
} catch (err) {
  root.innerHTML = `<p class="notice notice-danger">${escapeHtml(err.message)}</p>`;
}

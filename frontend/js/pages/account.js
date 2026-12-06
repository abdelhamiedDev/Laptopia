// "Manage Profile & Addresses" + "View Order History" (FR-17).
import { api, currentCustomer, logout, updateStoredCustomer } from '../api.js';
import '../layout.js';
import { $, $$, escapeHtml, formatPrice, formatDate, statusBadge, spinner, formData, showFormError, withBusy, toast } from '../ui.js';

const customer = currentCustomer();
if (!customer) location.replace('/login.html?next=/account.html');

const panel = $('#panel');
$('#greeting').textContent = `Hi, ${customer?.fullName.split(' ')[0] ?? ''}`;

$('#logout').addEventListener('click', () => {
  logout();
  location.href = '/';
});

/* ------------------------------ Orders ------------------------------ */
async function showOrders() {
  const orders = await api('/api/account/orders');
  if (!orders.length) {
    panel.innerHTML = '<div class="empty-state card"><h2>No orders yet</h2><a class="btn" href="/products.html">Start shopping</a></div>';
    return;
  }
  panel.innerHTML = `
    <div class="card table-wrap">
      <table class="data">
        <thead><tr><th>Order</th><th>Date</th><th>Items</th><th>Status</th><th>Payment</th><th class="num">Total</th></tr></thead>
        <tbody>${orders.map((o) => `
          <tr>
            <td><a href="/order.html?id=${o.id}">#${o.id}</a></td>
            <td>${formatDate(o.createdAt)}</td>
            <td>${o.itemCount}</td>
            <td>${statusBadge(o.status)}</td>
            <td>${statusBadge(o.paymentStatus)} <span class="muted small">${o.paymentMethod === 'CARD' ? 'Card' : 'Cash'}</span></td>
            <td class="num">${formatPrice(o.grandTotal)}</td>
          </tr>`).join('')}</tbody>
      </table>
    </div>`;
}

/* ------------------------------ Profile ------------------------------ */
async function showProfile() {
  const me = await api('/api/account/me');
  panel.innerHTML = `
    <form class="card narrow" id="profile-form" novalidate style="margin:0">
      <div class="field"><label for="fullName">Full name</label><input id="fullName" name="fullName" maxlength="100" value="${escapeHtml(me.fullName)}" required></div>
      <div class="field"><label for="email">Email</label><input id="email" value="${escapeHtml(me.email)}" disabled>
        <div class="hint">Your email is your login and cannot be changed here.</div></div>
      <div class="field"><label for="phone">Mobile number</label><input id="phone" name="phone" type="tel" value="${escapeHtml(me.phone ?? '')}"></div>
      <p class="small muted">Member since ${formatDate(me.createdAt)}</p>
      <button class="btn" type="submit">Save changes</button>
    </form>`;
  $('#profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await withBusy(e.submitter, async () => {
      try {
        const updated = await api('/api/account/me', { method: 'PUT', body: formData(e.target) });
        updateStoredCustomer(updated);
        showFormError(e.target, null);
        toast('Profile saved', 'success');
      } catch (err) { showFormError(e.target, err.message); }
    });
  });
}

/* ------------------------------ Addresses ------------------------------ */
function addressForm(a = {}) {
  return `
    <form class="card" id="address-form" data-id="${a.id ?? ''}" novalidate>
      <h3>${a.id ? 'Edit address' : 'New address'}</h3>
      <div class="field-row">
        <div class="field"><label for="a-name">Recipient name</label><input id="a-name" name="recipientName" maxlength="100" value="${escapeHtml(a.recipientName ?? customer.fullName)}"></div>
        <div class="field"><label for="a-phone">Phone</label><input id="a-phone" name="phone" type="tel" value="${escapeHtml(a.phone ?? customer.phone ?? '')}"></div>
      </div>
      <div class="field"><label for="a-lines">Street address</label><input id="a-lines" name="addressLines" maxlength="255" value="${escapeHtml(a.addressLines ?? '')}"></div>
      <div class="field-row">
        <div class="field"><label for="a-city">City</label><input id="a-city" name="city" maxlength="100" value="${escapeHtml(a.city ?? '')}"></div>
        <div class="field"><label for="a-postal">Postal code</label><input id="a-postal" name="postalCode" maxlength="20" value="${escapeHtml(a.postalCode ?? '')}"></div>
      </div>
      <div style="display:flex;gap:8px"><button class="btn" type="submit">Save address</button>
      <button class="btn btn-secondary" type="button" data-cancel-form>Cancel</button></div>
    </form>`;
}

async function showAddresses() {
  const addresses = await api('/api/account/addresses');
  panel.innerHTML = `
    <div style="margin-bottom:14px"><button class="btn" data-new-address>+ Add address</button></div>
    <div id="address-form-slot"></div>
    <div class="address-grid">
      ${addresses.map((a) => `
        <div class="address-card ${a.isDefault ? 'is-default' : ''}">
          ${a.isDefault ? '<span class="badge" style="float:right">Default</span>' : ''}
          <strong>${escapeHtml(a.recipientName)}</strong><br>
          <span class="small">${escapeHtml(a.addressLines)}<br>${escapeHtml(a.city)} ${escapeHtml(a.postalCode ?? '')}<br>${escapeHtml(a.phone)}</span>
          <div class="actions">
            <button class="btn btn-secondary btn-sm" data-edit="${a.id}">Edit</button>
            ${a.isDefault ? '' : `<button class="btn btn-ghost btn-sm" data-default="${a.id}">Make default</button>`}
            <button class="btn btn-ghost btn-sm" data-delete="${a.id}">Delete</button>
          </div>
        </div>`).join('') || '<p class="muted">No saved addresses yet.</p>'}
    </div>`;

  const openForm = (a) => {
    $('#address-form-slot').innerHTML = addressForm(a);
    $('#a-lines').focus();
    $('#address-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = e.target.dataset.id;
      await withBusy(e.submitter, async () => {
        try {
          await api(id ? `/api/account/addresses/${id}` : '/api/account/addresses', { method: id ? 'PUT' : 'POST', body: formData(e.target) });
          toast('Address saved', 'success');
          showAddresses();
        } catch (err) { showFormError(e.target, err.message); }
      });
    });
    $('[data-cancel-form]').addEventListener('click', () => { $('#address-form-slot').innerHTML = ''; });
  };

  $('[data-new-address]').addEventListener('click', () => openForm());
  $$('[data-edit]').forEach((b) => b.addEventListener('click', () => openForm(addresses.find((a) => a.id === Number(b.dataset.edit)))));
  $$('[data-default]').forEach((b) => b.addEventListener('click', async () => {
    await api(`/api/account/addresses/${b.dataset.default}/default`, { method: 'POST' });
    showAddresses();
  }));
  $$('[data-delete]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Delete this address?')) return;
    await api(`/api/account/addresses/${b.dataset.delete}`, { method: 'DELETE' });
    toast('Address deleted');
    showAddresses();
  }));
}

/* ------------------------------ Password ------------------------------ */
function showPassword() {
  panel.innerHTML = `
    <form class="card narrow" id="password-form" novalidate style="margin:0">
      <div class="field"><label for="currentPassword">Current password</label><input id="currentPassword" name="currentPassword" type="password" autocomplete="current-password"></div>
      <div class="field"><label for="newPassword">New password</label><input id="newPassword" name="newPassword" type="password" autocomplete="new-password" aria-describedby="np-hint">
        <div class="hint" id="np-hint">At least 8 characters, with a letter and a number.</div></div>
      <button class="btn" type="submit">Change password</button>
    </form>`;
  $('#password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await withBusy(e.submitter, async () => {
      try {
        await api('/api/account/password', { method: 'PUT', body: formData(e.target) });
        e.target.reset();
        showFormError(e.target, null);
        toast('Password changed', 'success');
      } catch (err) { showFormError(e.target, err.message); }
    });
  });
}

/* ------------------------------ Tabs ------------------------------ */
const TABS = { orders: showOrders, profile: showProfile, addresses: showAddresses, password: showPassword };

async function openTab(name) {
  if (!TABS[name]) name = 'orders';
  $$('[role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
  panel.setAttribute('aria-labelledby', `tab-${name}`);
  history.replaceState(null, '', `#${name}`);
  panel.innerHTML = spinner();
  try { await TABS[name](); } catch (err) { panel.innerHTML = `<p class="notice notice-danger">${escapeHtml(err.message)}</p>`; }
}

$$('[role="tab"]').forEach((tab) => tab.addEventListener('click', () => openTab(tab.dataset.tab)));
if (customer) openTab(location.hash.slice(1));

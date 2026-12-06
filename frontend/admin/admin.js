// Laptopia staff dashboard - a small single-page app.
// The URL hash (#orders, #products...) decides which "view" is shown.
// The menu only shows what the logged-in role may use; the SERVER enforces
// the same permissions again (FR-04 / FR-22), the menu is only convenience.
import { $, $$, escapeHtml, formatPrice, formatDate, formatDateTime, statusBadge, productImage, spinner, formData, showFormError, withBusy, toast } from '/js/ui.js';

const TOKEN_KEY = 'laptopia.staffToken';
let staff = null;

/* ------------------------------ API helper ------------------------------ */
function token() {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
function setToken(value) {
  try { value ? localStorage.setItem(TOKEN_KEY, value) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}

async function api(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token()) headers.Authorization = `Bearer ${token()}`;
  const res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.status === 401) { setToken(null); showLogin(data?.error); throw new Error(data?.error || 'Please log in'); }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  return data;
}

/* ------------------------------ Modal ------------------------------ */
const modal = $('#modal');
function openModal(title, html) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = html;
  modal.showModal();
}
const closeModal = () => modal.close();
modal.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === modal) closeModal(); });

/* ------------------------------ Views ------------------------------ */
const ALL = ['ADMINISTRATOR', 'STORE_STAFF', 'CUSTOMER_SUPPORT'];
const CATALOG = ['ADMINISTRATOR', 'STORE_STAFF'];
const SUPPORT = ['ADMINISTRATOR', 'CUSTOMER_SUPPORT'];
const ADMIN = ['ADMINISTRATOR'];

const VIEWS = {
  dashboard: { title: 'Dashboard', roles: ALL, render: dashboardView },
  orders: { title: 'Orders', roles: ALL, render: ordersView },
  products: { title: 'Products & stock', roles: CATALOG, render: productsView },
  categories: { title: 'Categories', roles: CATALOG, render: categoriesView },
  reviews: { title: 'Reviews', roles: CATALOG, render: reviewsView },
  support: { title: 'Support messages', roles: SUPPORT, render: supportView },
  reports: { title: 'Sales report', roles: CATALOG, render: reportsView },
  notifications: { title: 'Notifications', roles: CATALOG, render: notificationsView },
  staff: { title: 'Staff accounts', roles: ADMIN, render: staffView },
  audit: { title: 'Audit log', roles: ADMIN, render: auditView },
};

const allowed = (name) => VIEWS[name]?.roles.includes(staff.role);
const view = $('#view');

async function route() {
  let name = location.hash.slice(1).split('?')[0] || 'dashboard';
  if (!allowed(name)) name = 'dashboard';
  $$('#menu a').forEach((a) => a.toggleAttribute('aria-current', a.dataset.view === name));
  if ($('#menu a[aria-current]')) $('#menu a[aria-current]').setAttribute('aria-current', 'page');
  $('#view-title').textContent = VIEWS[name].title;
  document.title = `${VIEWS[name].title} · Laptopia Admin`;
  $('#sidebar').classList.remove('open');
  view.innerHTML = spinner();
  try {
    await VIEWS[name].render();
  } catch (err) {
    view.innerHTML = `<p class="notice notice-danger">${escapeHtml(err.message)}</p>`;
  }
}

/* ---------- Dashboard ---------- */
async function dashboardView() {
  const [d, processing] = await Promise.all([api('/api/admin/dashboard'), api('/api/admin/orders?status=PROCESSING')]);
  const stat = (label, value, link, alert) => `
    <div class="stat ${alert ? 'alert' : ''}"><div class="label">${label}</div><div class="value">${value}</div>
    ${link && allowed(link.split('?')[0]) ? `<a href="#${link}">View →</a>` : ''}</div>`;
  view.innerHTML = `
    <div class="stat-grid">
      ${stat('Orders today', d.ordersToday, 'orders')}
      ${stat('Revenue (last 30 days)', formatPrice(d.revenue30Days), 'reports')}
      ${stat('Orders to process', d.processingOrders, 'orders', d.processingOrders > 0)}
      ${stat(`Low stock (≤ ${d.lowStockThreshold})`, d.lowStockProducts, 'products', d.lowStockProducts > 0)}
      ${stat('Reviews to moderate', d.pendingReviews, 'reviews', d.pendingReviews > 0)}
      ${stat('Open support messages', d.openMessages, 'support', d.openMessages > 0)}
      ${stat('Failed notifications', d.failedNotifications, 'notifications', d.failedNotifications > 0)}
      ${stat('Customers', d.customers)}
    </div>
    <div class="card"><h2>Orders waiting to be processed</h2>${ordersTable(processing.slice(0, 10))}</div>`;
}

/* ---------- Orders ---------- */
function ordersTable(orders) {
  if (!orders.length) return '<p class="muted">No orders.</p>';
  return `<div class="table-wrap"><table class="data">
    <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Status</th><th>Payment</th><th class="num">Total</th><th></th></tr></thead>
    <tbody>${orders.map((o) => `
      <tr><td>#${o.id}</td><td>${formatDateTime(o.createdAt)}</td>
        <td>${escapeHtml(o.customerName ?? 'Guest')}<br><span class="muted small">${escapeHtml(o.contactEmail)}</span></td>
        <td>${statusBadge(o.status)}</td>
        <td>${statusBadge(o.paymentStatus)} <span class="muted small">${o.paymentMethod === 'CARD' ? 'Card' : 'Cash'}</span></td>
        <td class="num">${formatPrice(o.grandTotal)}</td>
        <td><button class="btn btn-secondary btn-sm" data-order="${o.id}">Open</button></td></tr>`).join('')}
    </tbody></table></div>`;
}

const NEXT_STATUS = { PROCESSING: ['SHIPPED', 'CANCELLED'], SHIPPED: ['DELIVERED'], DELIVERED: [], CANCELLED: [] };

async function openOrder(id, onChange) {
  const o = await api(`/api/admin/orders/${id}`);
  const canChange = CATALOG.includes(staff.role);
  const a = o.address;
  openModal(`Order #${o.id}`, `
    <p>${statusBadge(o.status)} ${statusBadge(o.paymentState)} <span class="muted small">placed ${formatDateTime(o.createdAt)}</span></p>
    <dl class="kv">
      <dt>Customer</dt><dd>${escapeHtml(o.customerName ?? 'Guest checkout')}</dd>
      <dt>Email</dt><dd><a href="mailto:${escapeHtml(o.contactEmail)}">${escapeHtml(o.contactEmail)}</a></dd>
      <dt>Phone</dt><dd>${escapeHtml(o.contactPhone ?? '-')}</dd>
      <dt>Deliver to</dt><dd>${escapeHtml(a.recipientName)}, ${escapeHtml(a.addressLines)}, ${escapeHtml(a.city)} ${escapeHtml(a.postalCode ?? '')} · ${escapeHtml(a.phone)}</dd>
      <dt>Shipping</dt><dd>${escapeHtml(o.shippingMethod)}</dd>
    </dl>
    <table class="data" style="margin-top:14px"><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Total</th></tr></thead>
      <tbody>${o.items.map((i) => `<tr><td>${escapeHtml(i.name)}</td><td class="num">${i.quantity}</td><td class="num">${formatPrice(i.unitPrice)}</td><td class="num">${formatPrice(i.lineTotal)}</td></tr>`).join('')}
      <tr><td colspan="3">Subtotal</td><td class="num">${formatPrice(o.subtotal)}</td></tr>
      <tr><td colspan="3">Shipping</td><td class="num">${formatPrice(o.shippingFee)}</td></tr>
      <tr><td colspan="3"><strong>Total</strong></td><td class="num"><strong>${formatPrice(o.grandTotal)}</strong></td></tr></tbody></table>
    <h3 style="margin-top:16px">Payments</h3>
    <table class="data"><tbody>${o.payments.map((p) => `<tr><td>${formatDateTime(p.createdAt)}</td><td>${p.method === 'CARD' ? 'Card' : 'Cash on delivery'}</td><td>${statusBadge(p.status)}</td><td class="num">${formatPrice(p.amount)}</td></tr>`).join('')}</tbody></table>
    ${canChange && NEXT_STATUS[o.status].length ? `
      <div class="row-actions" style="justify-content:flex-start;margin-top:18px">
        ${NEXT_STATUS[o.status].map((s) => `<button class="btn ${s === 'CANCELLED' ? 'btn-danger' : ''}" data-set-status="${s}">Mark as ${s.toLowerCase()}</button>`).join('')}
      </div>
      ${o.status === 'PROCESSING' && !['PAID', 'CASH_ON_DELIVERY'].includes(o.paymentState) ? '<p class="small muted">This card order is not paid yet, so it cannot be shipped.</p>' : ''}` : ''}`);

  $$('[data-set-status]', modal).forEach((b) => b.addEventListener('click', () => {
    const status = b.dataset.setStatus;
    if (status === 'CANCELLED' && !confirm(`Cancel order #${o.id}? Stock will be returned. This cannot be undone.`)) return;
    withBusy(b, async () => {
      try {
        await api(`/api/admin/orders/${o.id}/status`, { method: 'PATCH', body: { status } });
        toast(`Order #${o.id} is now ${status.toLowerCase()}`, 'success');
        closeModal();
        onChange?.();
      } catch (err) { toast(err.message, 'error'); }
    });
  }));
}

view.addEventListener('click', (e) => {
  const b = e.target.closest('[data-order]');
  if (b) openOrder(b.dataset.order, route).catch((err) => toast(err.message, 'error'));
});

async function ordersView() {
  view.innerHTML = `
    <form class="toolbar card" id="order-filters">
      <div class="field"><label for="o-search">Search</label><input id="o-search" name="search" placeholder="Order #, email or name"></div>
      <div class="field"><label for="o-status">Status</label><select id="o-status" name="status"><option value="">All</option>
        ${Object.keys(NEXT_STATUS).map((s) => `<option>${s}</option>`).join('')}</select></div>
      <div class="field"><label for="o-from">From</label><input id="o-from" name="from" type="date"></div>
      <div class="field"><label for="o-to">To</label><input id="o-to" name="to" type="date"></div>
      <button class="btn" type="submit">Search</button>
    </form>
    <div class="card" id="orders-result">${spinner()}</div>`;
  const load = async () => {
    const q = new URLSearchParams(Object.entries(formData($('#order-filters'))).filter(([, v]) => v));
    $('#orders-result').innerHTML = ordersTable(await api(`/api/admin/orders?${q}`));
  };
  $('#order-filters').addEventListener('submit', (e) => { e.preventDefault(); load().catch((err) => toast(err.message, 'error')); });
  await load();
}

/* ---------- Products ---------- */
let categoriesCache = [];

async function productsView() {
  categoriesCache = await api('/api/admin/categories');
  view.innerHTML = `
    <form class="toolbar card" id="product-filters">
      <div class="field"><label for="p-q">Search</label><input id="p-q" name="q" placeholder="Name, SKU or brand"></div>
      <div class="field"><label for="p-cat">Category</label><select id="p-cat" name="categoryId"><option value="">All</option>
        ${categoriesCache.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="p-status">Status</label><select id="p-status" name="status"><option value="">All</option><option>ACTIVE</option><option>INACTIVE</option></select></div>
      <label class="checkbox" style="margin-bottom:10px"><input type="checkbox" name="lowStock" value="3"> Low stock only</label>
      <button class="btn" type="submit">Filter</button>
      <button class="btn btn-secondary" type="button" id="new-product" style="margin-left:auto">+ New product</button>
    </form>
    <div class="card" id="products-result">${spinner()}</div>`;

  const load = async () => {
    const q = new URLSearchParams(Object.entries(formData($('#product-filters'))).filter(([, v]) => v));
    const products = await api(`/api/admin/products?${q}`);
    $('#products-result').innerHTML = products.length ? `<div class="table-wrap"><table class="data">
      <thead><tr><th></th><th>Product</th><th>SKU</th><th>Category</th><th class="num">Price</th><th>Stock</th><th>Status</th><th></th></tr></thead>
      <tbody>${products.map((p) => `
        <tr class="${p.active ? '' : 'inactive'}">
          <td><div class="thumb-sm">${productImage(p.imageUrl, '', p.categoryName)}</div></td>
          <td><strong>${escapeHtml(p.name)}</strong><br><span class="muted small">${escapeHtml(p.brand ?? '')}</span></td>
          <td>${escapeHtml(p.sku)}</td><td>${escapeHtml(p.categoryName)}</td>
          <td class="num">${formatPrice(p.price)}</td>
          <td><form class="row-actions" data-stock="${p.id}" style="justify-content:flex-start">
            <label class="visually-hidden" for="stock-${p.id}">Stock for ${escapeHtml(p.name)}</label>
            <input id="stock-${p.id}" class="stock-input" type="number" min="0" name="stockQty" value="${p.stockQty}">
            <button class="btn btn-secondary btn-sm">Save</button></form></td>
          <td>${statusBadge(p.active ? 'ACTIVE' : 'INACTIVE')}</td>
          <td><div class="row-actions">
            <button class="btn btn-secondary btn-sm" data-edit-product="${p.id}">Edit</button>
            <button class="btn btn-ghost btn-sm" data-toggle-product="${p.id}" data-active="${p.active}">${p.active ? 'Deactivate' : 'Activate'}</button>
          </div></td>
        </tr>`).join('')}</tbody></table></div>` : '<p class="muted">No products match.</p>';
  };

  $('#product-filters').addEventListener('submit', (e) => { e.preventDefault(); load(); });
  $('#new-product').addEventListener('click', () => productForm(null, load));
  $('#products-result').addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-stock]');
    if (!form) return;
    e.preventDefault();
    try {
      await api(`/api/admin/products/${form.dataset.stock}/stock`, { method: 'PATCH', body: { stockQty: Number(form.stockQty.value) } });
      toast('Stock updated', 'success');
    } catch (err) { toast(err.message, 'error'); }
  });
  $('#products-result').addEventListener('click', async (e) => {
    const edit = e.target.closest('[data-edit-product]');
    if (edit) return productForm(await api(`/api/admin/products/${edit.dataset.editProduct}`), load);
    const toggle = e.target.closest('[data-toggle-product]');
    if (toggle) {
      const activate = toggle.dataset.active !== 'true';
      if (!activate && !confirm('Deactivate this product? Customers will no longer see or buy it.')) return;
      try {
        await api(`/api/admin/products/${toggle.dataset.toggleProduct}/status`, { method: 'PATCH', body: { active: activate } });
        toast(activate ? 'Product activated' : 'Product deactivated', 'success');
        load();
      } catch (err) { toast(err.message, 'error'); }
    }
  });
  await load();
}

function productForm(p, onSaved) {
  const isNew = !p;
  p ??= { images: [], active: true };
  openModal(isNew ? 'New product' : `Edit: ${p.name}`, `
    <form id="product-form" novalidate>
      <div class="field"><label for="pf-name">Name</label><input id="pf-name" name="name" maxlength="150" value="${escapeHtml(p.name ?? '')}"></div>
      <div class="field-row">
        <div class="field"><label for="pf-cat">Category</label><select id="pf-cat" name="categoryId">
          ${categoriesCache.map((c) => `<option value="${c.id}" ${c.id === p.categoryId ? 'selected' : ''}>${escapeHtml(c.name)}${c.status === 'INACTIVE' ? ' (inactive)' : ''}</option>`).join('')}</select></div>
        <div class="field"><label for="pf-brand">Brand</label><input id="pf-brand" name="brand" maxlength="100" value="${escapeHtml(p.brand ?? '')}"></div>
      </div>
      <div class="field-row">
        <div class="field"><label for="pf-sku">SKU</label><input id="pf-sku" name="sku" maxlength="50" value="${escapeHtml(p.sku ?? '')}"></div>
        <div class="field"><label for="pf-price">Price (EGP)</label><input id="pf-price" name="price" type="number" min="0" step="0.01" value="${p.price ?? ''}"></div>
      </div>
      ${isNew ? `<div class="field-row">
        <div class="field"><label for="pf-stock">Initial stock</label><input id="pf-stock" name="stockQty" type="number" min="0" value="0"></div>
        <div class="field"><label class="checkbox" style="margin-top:30px"><input type="checkbox" name="active" checked> Visible in the store</label></div>
      </div>` : ''}
      <div class="field"><label for="pf-desc">Description</label><textarea id="pf-desc" name="description" maxlength="4000">${escapeHtml(p.description ?? '')}</textarea></div>
      <div class="field">
        <span class="label-text">Images</span>
        <div class="image-previews" id="pf-previews" aria-live="polite"></div>
        <label class="btn btn-secondary btn-sm upload-btn" for="pf-upload">Upload photos</label>
        <input id="pf-upload" type="file" accept="image/png,image/jpeg,image/webp" multiple class="visually-hidden">
        <span class="hint" style="margin-left:8px">PNG, JPEG or WebP, max 3 MB each</span>
        <label for="pf-images" style="margin-top:12px">Image URLs <span class="muted">(one per line, the first is the main image)</span></label>
        <textarea id="pf-images" name="images" style="min-height:70px" placeholder="/images/uploads/... or https://...">${escapeHtml(p.images.join('\n'))}</textarea>
      </div>
      <button class="btn" type="submit">${isNew ? 'Create product' : 'Save changes'}</button>
    </form>`);

  // Image previews: drawn from the URL list, so typing a URL also shows it.
  const urlsBox = $('#pf-images');
  const urls = () => urlsBox.value.split('\n').map((s) => s.trim()).filter(Boolean);
  const drawPreviews = () => {
    $('#pf-previews').innerHTML = urls().map((url, i) => `
      <figure class="image-preview">
        <img src="${escapeHtml(url)}" alt="Image ${i + 1}">
        ${i === 0 ? '<span class="badge">Main</span>' : `<button type="button" class="btn btn-ghost btn-sm" data-main="${i}">Make main</button>`}
        <button type="button" class="btn btn-ghost btn-sm" data-remove-image="${i}" aria-label="Remove image ${i + 1}">Remove</button>
      </figure>`).join('') || '<p class="muted small">No images: the store shows the category icon.</p>';
  };
  const setUrls = (list) => { urlsBox.value = list.join('\n'); drawPreviews(); };
  urlsBox.addEventListener('input', drawPreviews);
  $('#pf-previews').addEventListener('click', (e) => {
    const list = urls();
    const remove = e.target.closest('[data-remove-image]');
    const main = e.target.closest('[data-main]');
    if (remove) { list.splice(Number(remove.dataset.removeImage), 1); setUrls(list); }
    if (main) { const [img] = list.splice(Number(main.dataset.main), 1); setUrls([img, ...list]); }
  });

  // Upload: send each file's bytes to the server, then add the returned URL.
  $('#pf-upload').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    for (const file of files) {
      if (file.size > 3 * 1024 * 1024) { toast(`${file.name} is larger than 3 MB`, 'error'); continue; }
      try {
        const res = await fetch('/api/admin/uploads', {
          method: 'POST',
          headers: { 'Content-Type': file.type, Authorization: `Bearer ${token()}` },
          body: file,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setUrls([...urls(), data.url]);
        toast(`${file.name} uploaded`, 'success');
      } catch (err) { toast(`${file.name}: ${err.message}`, 'error'); }
    }
  });
  drawPreviews();

  $('#product-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = formData(e.target);
    const body = {
      ...data,
      categoryId: Number(data.categoryId),
      price: data.price === '' ? undefined : Number(data.price),
      images: data.images.split('\n').map((s) => s.trim()).filter(Boolean),
      ...(isNew && { stockQty: Number(data.stockQty || 0), active: data.active === 'on' }),
    };
    await withBusy(e.submitter, async () => {
      try {
        await api(isNew ? '/api/admin/products' : `/api/admin/products/${p.id}`, { method: isNew ? 'POST' : 'PUT', body });
        toast(isNew ? 'Product created' : 'Product saved', 'success');
        closeModal();
        onSaved();
      } catch (err) { showFormError(e.target, err.message); }
    });
  });
}

/* ---------- Categories ---------- */
async function categoriesView() {
  const categories = await api('/api/admin/categories');
  view.innerHTML = `
    <div class="toolbar"><button class="btn" id="new-category">+ New category</button></div>
    <div class="card table-wrap"><table class="data">
      <thead><tr><th>Name</th><th>Description</th><th class="num">Products</th><th>Status</th><th></th></tr></thead>
      <tbody>${categories.map((c) => `
        <tr class="${c.status === 'ACTIVE' ? '' : 'inactive'}"><td><strong>${escapeHtml(c.name)}</strong></td><td class="small">${escapeHtml(c.description ?? '')}</td>
        <td class="num">${c.productCount}</td><td>${statusBadge(c.status)}</td>
        <td><button class="btn btn-secondary btn-sm" data-edit-category="${c.id}">Edit</button></td></tr>`).join('')}</tbody></table></div>`;

  const form = (c = { status: 'ACTIVE' }) => {
    openModal(c.id ? `Edit: ${c.name}` : 'New category', `
      <form id="category-form" novalidate>
        <div class="field"><label for="cf-name">Name</label><input id="cf-name" name="name" maxlength="100" value="${escapeHtml(c.name ?? '')}"></div>
        <div class="field"><label for="cf-desc">Description</label><textarea id="cf-desc" name="description">${escapeHtml(c.description ?? '')}</textarea></div>
        <div class="field"><label for="cf-status">Status</label><select id="cf-status" name="status">
          <option ${c.status === 'ACTIVE' ? 'selected' : ''}>ACTIVE</option><option ${c.status === 'INACTIVE' ? 'selected' : ''}>INACTIVE</option></select>
          <div class="hint">Inactive categories and all their products are hidden from the store.</div></div>
        <button class="btn" type="submit">Save</button>
      </form>`);
    $('#category-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = formData(e.target);
      if (c.id && c.status === 'ACTIVE' && data.status === 'INACTIVE' && !confirm('Deactivate this category? All its products will be hidden.')) return;
      try {
        await api(c.id ? `/api/admin/categories/${c.id}` : '/api/admin/categories', { method: c.id ? 'PUT' : 'POST', body: data });
        toast('Category saved', 'success');
        closeModal();
        categoriesView();
      } catch (err) { showFormError(e.target, err.message); }
    });
  };
  $('#new-category').addEventListener('click', () => form());
  $$('[data-edit-category]').forEach((b) => b.addEventListener('click', () => form(categories.find((c) => c.id === Number(b.dataset.editCategory)))));
}

/* ---------- Reviews ---------- */
async function reviewsView() {
  const status = new URLSearchParams(location.hash.split('?')[1]).get('status') ?? 'PENDING';
  const reviews = await api(`/api/admin/reviews${status === 'ALL' ? '' : `?status=${status}`}`);
  view.innerHTML = `
    <div class="tabs">${['PENDING', 'APPROVED', 'REJECTED', 'ALL'].map((s) => `<button onclick="location.hash='reviews?status=${s}'" aria-selected="${s === status}">${s.charAt(0) + s.slice(1).toLowerCase()}</button>`).join('')}</div>
    <div class="card table-wrap">${reviews.length ? `<table class="data">
      <thead><tr><th>Date</th><th>Product</th><th>Customer</th><th>Rating</th><th>Comment</th><th>Status</th><th></th></tr></thead>
      <tbody>${reviews.map((r) => `<tr><td>${formatDate(r.createdAt)}</td><td>${escapeHtml(r.productName)}</td><td>${escapeHtml(r.customerName)}</td>
        <td>${'★'.repeat(r.rating)}</td><td class="small">${escapeHtml(r.comment ?? '')}</td><td>${statusBadge(r.status)}</td>
        <td><div class="row-actions">
          ${r.status !== 'APPROVED' ? `<button class="btn btn-sm" data-moderate="${r.id}" data-to="APPROVED">Approve</button>` : ''}
          ${r.status !== 'REJECTED' ? `<button class="btn btn-ghost btn-sm" data-moderate="${r.id}" data-to="REJECTED">Reject</button>` : ''}
        </div></td></tr>`).join('')}</tbody></table>` : '<p class="muted">No reviews here.</p>'}</div>`;
  $$('[data-moderate]').forEach((b) => b.addEventListener('click', async () => {
    try {
      await api(`/api/admin/reviews/${b.dataset.moderate}`, { method: 'PATCH', body: { status: b.dataset.to } });
      toast(`Review ${b.dataset.to.toLowerCase()}`, 'success');
      reviewsView();
    } catch (err) { toast(err.message, 'error'); }
  }));
}

/* ---------- Support ---------- */
async function supportView() {
  const messages = await api('/api/admin/support');
  view.innerHTML = messages.length ? messages.map((m) => `
    <article class="card">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div><strong>${escapeHtml(m.contactName)}</strong> · <a href="mailto:${escapeHtml(m.contactEmail)}?subject=${encodeURIComponent('Re: your message to Laptopia')}">${escapeHtml(m.contactEmail)}</a>
          ${m.customerId ? '<span class="badge">Customer</span>' : '<span class="badge badge-muted">Guest</span>'}
          <div class="muted small">${formatDateTime(m.createdAt)}</div></div>
        <div>${statusBadge(m.status)}
          <button class="btn btn-sm ${m.status === 'OPEN' ? '' : 'btn-secondary'}" data-message="${m.id}" data-to="${m.status === 'OPEN' ? 'RESOLVED' : 'OPEN'}">
            ${m.status === 'OPEN' ? 'Mark resolved' : 'Reopen'}</button></div>
      </div>
      <p style="margin:12px 0 0;white-space:pre-line">${escapeHtml(m.message)}</p>
    </article>`).join('') : '<div class="card empty-state"><h2>No messages</h2></div>';
  $$('[data-message]').forEach((b) => b.addEventListener('click', async () => {
    try {
      await api(`/api/admin/support/${b.dataset.message}`, { method: 'PATCH', body: { status: b.dataset.to } });
      supportView();
    } catch (err) { toast(err.message, 'error'); }
  }));
}

/* ---------- Reports ---------- */
async function reportsView() {
  const today = new Date();
  const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const monthAgo = new Date(today.getTime() - 29 * 86400000);
  view.innerHTML = `
    <form class="toolbar card" id="report-form">
      <div class="field"><label for="r-from">From</label><input id="r-from" name="from" type="date" value="${iso(monthAgo)}"></div>
      <div class="field"><label for="r-to">To</label><input id="r-to" name="to" type="date" value="${iso(today)}"></div>
      <button class="btn" type="submit">Show report</button>
      <button class="btn btn-secondary" type="button" id="export-csv">Export CSV</button>
    </form>
    <div id="report">${spinner()}</div>`;

  const range = () => new URLSearchParams(formData($('#report-form')));
  const load = async () => {
    const r = await api(`/api/admin/reports/sales?${range()}`);
    const max = Math.max(...r.byDay.map((d) => d.revenue), 1);
    $('#report').innerHTML = `
      <div class="stat-grid">
        <div class="stat"><div class="label">Revenue</div><div class="value">${formatPrice(r.totals.revenue)}</div></div>
        <div class="stat"><div class="label">Orders (not cancelled)</div><div class="value">${r.totals.orderCount}</div></div>
        <div class="stat"><div class="label">Average order</div><div class="value">${formatPrice(r.totals.averageOrder)}</div></div>
        <div class="stat"><div class="label">Shipping collected</div><div class="value">${formatPrice(r.totals.shipping)}</div></div>
      </div>
      <div class="two-col" style="grid-template-columns:1fr 1fr">
        <div class="card"><h2>Revenue per day</h2>${r.byDay.length ? `<table class="data"><tbody>${r.byDay.map((d) => `
          <tr><td>${formatDate(d.day)}</td><td class="bar-cell"><div class="bar" style="width:${(d.revenue / max) * 100}%"></div></td>
          <td class="num">${d.orders}</td><td class="num">${formatPrice(d.revenue)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No sales in this period.</p>'}</div>
        <div class="card"><h2>Best sellers</h2>${r.topProducts.length ? `<table class="data"><thead><tr><th>Product</th><th class="num">Units</th><th class="num">Revenue</th></tr></thead><tbody>${r.topProducts.map((p) => `
          <tr><td>${escapeHtml(p.name)}</td><td class="num">${p.unitsSold}</td><td class="num">${formatPrice(p.revenue)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No sales in this period.</p>'}
          <h3 style="margin-top:16px">Orders by status</h3>
          <p>${r.byStatus.map((s) => `${statusBadge(s.status)} ${s.orders}`).join(' &nbsp; ') || '<span class="muted">None</span>'}</p></div>
      </div>`;
  };

  $('#report-form').addEventListener('submit', (e) => { e.preventDefault(); load().catch((err) => toast(err.message, 'error')); });
  // The CSV needs the Authorization header, so we fetch it and save the file ourselves.
  $('#export-csv').addEventListener('click', (e) => withBusy(e.currentTarget, async () => {
    const res = await fetch(`/api/admin/reports/sales.csv?${range()}`, { headers: { Authorization: `Bearer ${token()}` } });
    if (!res.ok) return toast((await res.json()).error, 'error');
    const url = URL.createObjectURL(await res.blob());
    const link = Object.assign(document.createElement('a'), { href: url, download: `laptopia-sales-${range().get('from')}-to-${range().get('to')}.csv` });
    link.click();
    URL.revokeObjectURL(url);
  }));
  await load();
}

/* ---------- Notifications ---------- */
async function notificationsView() {
  const list = await api('/api/admin/notifications');
  view.innerHTML = `<div class="card table-wrap">${list.length ? `<table class="data">
    <thead><tr><th>Date</th><th>Order</th><th>Channel</th><th>Event</th><th>Status</th><th>Failure reason</th><th></th></tr></thead>
    <tbody>${list.map((n) => `<tr><td>${formatDateTime(n.createdAt)}</td><td><button class="btn btn-ghost btn-sm" data-order="${n.orderId}">#${n.orderId}</button></td>
      <td>${n.channel}</td><td>${escapeHtml(n.eventType)}</td><td>${statusBadge(n.deliveryStatus)}</td><td class="small">${escapeHtml(n.failureReason ?? '')}</td>
      <td>${n.deliveryStatus === 'FAILED' ? `<button class="btn btn-secondary btn-sm" data-retry="${n.id}">Retry</button>` : ''}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted">No notifications yet.</p>'}</div>
    <p class="small muted">Development mode: messages are written to backend/logs/outbox.log instead of being really sent. Emails ending in @fail.test simulate a delivery failure.</p>`;
  $$('[data-retry]').forEach((b) => b.addEventListener('click', () => withBusy(b, async () => {
    try {
      const n = await api(`/api/admin/notifications/${b.dataset.retry}/retry`, { method: 'POST' });
      toast(n.deliveryStatus === 'SENT' ? 'Sent' : 'Still failing', n.deliveryStatus === 'SENT' ? 'success' : 'error');
      notificationsView();
    } catch (err) { toast(err.message, 'error'); }
  })));
}

/* ---------- Staff ---------- */
async function staffView() {
  const list = await api('/api/admin/staff');
  view.innerHTML = `
    <div class="toolbar"><button class="btn" id="new-staff">+ New staff account</button></div>
    <div class="card table-wrap"><table class="data">
      <thead><tr><th>Username</th><th>Role</th><th>Status</th><th></th></tr></thead>
      <tbody>${list.map((s) => `<tr class="${s.status === 'ACTIVE' ? '' : 'inactive'}"><td><strong>${escapeHtml(s.username)}</strong>${s.id === staff.id ? ' <span class="badge">You</span>' : ''}</td>
        <td><select data-role="${s.id}" ${s.id === staff.id ? 'disabled' : ''} aria-label="Role of ${escapeHtml(s.username)}">
          ${ALL.map((r) => `<option ${r === s.role ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
        <td>${statusBadge(s.status)}</td>
        <td>${s.id === staff.id ? '' : `<button class="btn btn-ghost btn-sm" data-staff-status="${s.id}" data-to="${s.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'}">${s.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</button>`}</td></tr>`).join('')}</tbody></table></div>`;

  const update = async (id, body) => {
    try { await api(`/api/admin/staff/${id}`, { method: 'PATCH', body }); toast('Saved', 'success'); } catch (err) { toast(err.message, 'error'); }
    staffView();
  };
  $$('[data-role]').forEach((s) => s.addEventListener('change', () => update(s.dataset.role, { role: s.value })));
  $$('[data-staff-status]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.to === 'INACTIVE' && !confirm('Deactivate this account? They will be logged out immediately.')) return;
    update(b.dataset.staffStatus, { status: b.dataset.to });
  }));
  $('#new-staff').addEventListener('click', () => {
    openModal('New staff account', `
      <form id="staff-form" novalidate>
        <div class="field"><label for="sf-user">Username</label><input id="sf-user" name="username" autocomplete="off"></div>
        <div class="field"><label for="sf-pass">Temporary password</label><input id="sf-pass" name="password" type="password" autocomplete="new-password">
          <div class="hint">At least 8 characters, with a letter and a number.</div></div>
        <div class="field"><label for="sf-role">Role</label><select id="sf-role" name="role">${ALL.map((r) => `<option>${r}</option>`).join('')}</select></div>
        <button class="btn" type="submit">Create account</button>
      </form>`);
    $('#staff-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/admin/staff', { method: 'POST', body: formData(e.target) });
        toast('Account created', 'success');
        closeModal();
        staffView();
      } catch (err) { showFormError(e.target, err.message); }
    });
  });
}

/* ---------- Audit log ---------- */
async function auditView() {
  const log = await api('/api/admin/audit-log');
  view.innerHTML = `<div class="card table-wrap"><table class="data">
    <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th></tr></thead>
    <tbody>${log.map((a) => `<tr><td>${formatDateTime(a.createdAt)}</td><td>${escapeHtml(a.username)} <span class="muted small">${escapeHtml(a.role)}</span></td>
      <td><code>${escapeHtml(a.action)}</code></td><td>${escapeHtml(a.affectedRecord ?? '')}</td></tr>`).join('')}</tbody></table></div>`;
}

/* ------------------------------ Login / start ------------------------------ */
function showLogin(message) {
  $('#app').hidden = true;
  $('#login-screen').hidden = false;
  const form = $('#login-form');
  if (message) showFormError(form, message);
  $('#username').focus();
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await withBusy(e.submitter, async () => {
    try {
      const result = await api('/api/admin/auth/login', { method: 'POST', body: formData(e.target) });
      setToken(result.token);
      start();
    } catch (err) { showFormError(e.target, err.message); }
  });
});

async function start() {
  if (!token()) return showLogin();
  try { staff = await api('/api/admin/me'); } catch { return undefined; }

  $('#login-screen').hidden = true;
  $('#app').hidden = false;
  $('#menu').innerHTML = Object.entries(VIEWS).filter(([name]) => allowed(name))
    .map(([name, v]) => `<li><a href="#${name}" data-view="${name}">${v.title}</a></li>`).join('');
  $('#admin-user').innerHTML = `<strong>${escapeHtml(staff.username)}</strong>${escapeHtml(staff.role.replace('_', ' ').toLowerCase())}
    <br><button class="btn btn-secondary btn-sm" id="logout">Log out</button>`;
  $('#logout').addEventListener('click', () => { setToken(null); location.hash = ''; showLogin(); });
  route();
}

$('#menu-toggle').addEventListener('click', () => {
  const open = $('#sidebar').classList.toggle('open');
  $('#menu-toggle').setAttribute('aria-expanded', String(open));
});
window.addEventListener('hashchange', () => staff && route());
start();

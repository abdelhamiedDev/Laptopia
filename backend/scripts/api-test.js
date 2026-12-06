// End-to-end API test for Laptopia: walks through every requirement over HTTP.
// Start the server first (npm run dev), then in another terminal: npm run test:api
const BASE = 'http://localhost:3000';
let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ', name); }
  else { fail++; console.log('  FAIL', name, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); }
}
async function api(method, path, { body, token, cartKey, email } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cartKey) headers['X-Cart-Key'] = cartKey;
  if (email) headers['X-Order-Email'] = email;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(BASE + '/api/health'); break; } catch { await sleep(500); } }
  const stamp = Date.now();

  console.log('Catalog');
  const products = (await api('GET', '/api/products?pageSize=50')).data.items;
  const find = async (q) => (await api('GET', `/api/products?q=${encodeURIComponent(q)}`)).data.items[0];
  const ram = await find('Kingston FURY Impact 8GB');
  const ssd = await find('Samsung 980');
  const charger = await find('Dell 65W');
  check('products listed', products.length >= 22 && products.some((p) => p.categoryName === 'Mice'), products.length);
  const cat = (await api('GET', `/api/categories/${ram.categoryId}`));
  check('category by id', cat.status === 200 && cat.data.name === 'Memory (RAM)', cat.data);
  check('category 404', (await api('GET', '/api/categories/999999')).status === 404);

  console.log('Auth');
  const email = `test${stamp}@example.com`;
  const weak = await api('POST', '/api/auth/register', { body: { fullName: 'Test', email, password: 'short' } });
  check('weak password rejected', weak.status === 400, weak.data);
  const reg = await api('POST', '/api/auth/register', { body: { fullName: 'Sara Ahmed', email, password: 'Secret123', phone: '01012345678' } });
  check('register', reg.status === 201 && reg.data.token && !reg.data.customer.passwordHash, reg.data);
  check('duplicate email', (await api('POST', '/api/auth/register', { body: { fullName: 'X', email, password: 'Secret123' } })).status === 409);
  check('wrong password', (await api('POST', '/api/auth/login', { body: { email, password: 'Wrong1234' } })).status === 401);
  const login = await api('POST', '/api/auth/login', { body: { email: email.toUpperCase(), password: 'Secret123' } });
  check('login (email case-insensitive)', login.status === 200, login.data);
  const token = login.data.token;
  check('me requires login', (await api('GET', '/api/account/me')).status === 401);
  check('bad token', (await api('GET', '/api/account/me', { token: 'abc' })).status === 401);
  check('me', (await api('GET', '/api/account/me', { token })).data.email === email);

  console.log('Password reset');
  const fp = await api('POST', '/api/auth/forgot-password', { body: { email } });
  check('forgot password gives dev link', fp.status === 200 && fp.data.devResetLink, fp.data);
  const resetToken = new URL(fp.data.devResetLink).searchParams.get('token');
  check('reset password', (await api('POST', '/api/auth/reset-password', { body: { token: resetToken, password: 'NewSecret123' } })).status === 200);
  check('reset link single use', (await api('POST', '/api/auth/reset-password', { body: { token: resetToken, password: 'Other12345' } })).status === 400);
  check('login with new password', (await api('POST', '/api/auth/login', { body: { email, password: 'NewSecret123' } })).status === 200);
  const unknown = await api('POST', '/api/auth/forgot-password', { body: { email: 'nobody@example.com' } });
  check('unknown email same answer', unknown.status === 200 && !unknown.data.devResetLink);

  console.log('Addresses');
  const a1 = await api('POST', '/api/account/addresses', { token, body: { recipientName: 'Sara Ahmed', phone: '01012345678', addressLines: '12 Tahrir St', city: 'Cairo' } });
  check('first address is default', a1.status === 201 && a1.data.isDefault === true, a1.data);
  const a2 = await api('POST', '/api/account/addresses', { token, body: { recipientName: 'Sara', phone: '01012345678', addressLines: '5 Nile St', city: 'Giza', isDefault: true } });
  const list = (await api('GET', '/api/account/addresses', { token })).data;
  check('only one default', list.filter((a) => a.isDefault).length === 1 && list.find((a) => a.isDefault).id === a2.data.id, list);
  await api('POST', `/api/account/addresses/${a1.data.id}/default`, { token });
  const list2 = (await api('GET', '/api/account/addresses', { token })).data;
  check('set default', list2.find((a) => a.isDefault).id === a1.data.id);

  console.log('Guest cart + merge');
  const guestKey = crypto.randomUUID();
  check('empty cart', (await api('GET', '/api/cart', { cartKey: guestKey })).data.items.length === 0);
  let c = await api('POST', '/api/cart/items', { cartKey: guestKey, body: { productId: ram.id, quantity: 2 } });
  check('guest add', c.status === 200 && c.data.itemCount === 2, c.data);
  c = await api('POST', '/api/cart/items', { cartKey: guestKey, body: { productId: charger.id, quantity: 5 } });
  check('stock limit (charger has 2)', c.status === 409, c.data);
  c = await api('POST', '/api/cart/items', { cartKey: guestKey, body: { productId: ram.id, quantity: 9 } });
  check('max 10 per item', c.status === 409, c.data);
  check('bad cart key', (await api('GET', '/api/cart', { cartKey: 'hack' })).status === 400);
  await api('POST', '/api/cart/items', { token, body: { productId: ram.id, quantity: 1 } });
  const merged = await api('POST', '/api/cart/merge', { token, cartKey: guestKey });
  check('merge adds quantities', merged.data.items.find((i) => i.productId === ram.id)?.quantity === 3, merged.data);
  check('guest cart gone', (await api('GET', '/api/cart', { cartKey: guestKey })).data.items.length === 0);
  c = await api('PUT', `/api/cart/items/${ram.id}`, { token, body: { quantity: 2 } });
  check('set quantity', c.data.items[0].quantity === 2, c.data);
  c = await api('POST', '/api/cart/items', { token, body: { productId: ssd.id, quantity: 1 } });
  check('subtotal', c.data.subtotal === 1350 * 2 + 2650, c.data.subtotal);

  console.log('Checkout (COD, customer)');
  const pv = await api('POST', '/api/checkout/preview', { token, body: { shippingMethod: 'STANDARD' } });
  check('preview totals', pv.data.grandTotal === 5350 + 60 && pv.data.shippingFee === 60, pv.data);
  const changed = await api('POST', '/api/orders', { token, body: { addressId: a1.data.id, shippingMethod: 'STANDARD', paymentMethod: 'CASH_ON_DELIVERY', expectedTotal: 1 } });
  check('price changed detected', changed.status === 409 && changed.data.code === 'PRICE_CHANGED', changed.data);
  check('cart kept after failed order', (await api('GET', '/api/cart', { token })).data.items.length === 2);
  const stockBefore = (await api('GET', `/api/products/${ram.id}`)).data.stockQty;
  const o1 = await api('POST', '/api/orders', { token, body: { addressId: a1.data.id, shippingMethod: 'STANDARD', paymentMethod: 'CASH_ON_DELIVERY', expectedTotal: 5410 } });
  check('place order', o1.status === 201 && o1.data.orderId && !o1.data.checkoutUrl, o1.data);
  check('stock reduced', (await api('GET', `/api/products/${ram.id}`)).data.stockQty === stockBefore - 2);
  check('cart emptied', (await api('GET', '/api/cart', { token })).data.items.length === 0);
  const od = await api('GET', `/api/orders/${o1.data.orderId}`, { token });
  check('order details', od.data.grandTotal === 5410 && od.data.paymentState === 'CASH_ON_DELIVERY' && od.data.address.city === 'Cairo', od.data);
  check('other people cannot see it', (await api('GET', `/api/orders/${o1.data.orderId}`, { email: 'x@y.com' })).status === 404);
  check('order history', (await api('GET', '/api/account/orders', { token })).data.length === 1);

  console.log('Staff');
  const sl = await api('POST', '/api/admin/auth/login', { body: { username: 'staff', password: 'Staff@2026' } });
  const support = (await api('POST', '/api/admin/auth/login', { body: { username: 'support', password: 'Support@2026' } })).data.token;
  const admin = (await api('POST', '/api/admin/auth/login', { body: { username: 'admin', password: 'Admin@2026' } })).data.token;
  check('staff login', sl.status === 200, sl.data);
  const staff = sl.data.token;
  check('customer token rejected by admin', (await api('GET', '/api/admin/dashboard', { token })).status === 403);
  check('support cannot change status', (await api('PATCH', `/api/admin/orders/${o1.data.orderId}/status`, { token: support, body: { status: 'SHIPPED' } })).status === 403);
  check('support can look up orders', (await api('GET', `/api/admin/orders?search=${encodeURIComponent(email)}`, { token: support })).data.length === 1);
  check('support cannot edit products', (await api('GET', '/api/admin/products', { token: support })).status === 403);
  check('staff cannot see audit log', (await api('GET', '/api/admin/audit-log', { token: staff })).status === 403);
  check('invalid transition', (await api('PATCH', `/api/admin/orders/${o1.data.orderId}/status`, { token: staff, body: { status: 'DELIVERED' } })).status === 409);
  check('ship', (await api('PATCH', `/api/admin/orders/${o1.data.orderId}/status`, { token: staff, body: { status: 'SHIPPED' } })).data.status === 'SHIPPED');
  check('customer cannot cancel shipped', (await api('POST', `/api/orders/${o1.data.orderId}/cancel`, { token })).status === 409);
  const del = await api('PATCH', `/api/admin/orders/${o1.data.orderId}/status`, { token: staff, body: { status: 'DELIVERED' } });
  check('deliver marks COD paid', del.data.status === 'DELIVERED' && del.data.paymentState === 'PAID', del.data);

  console.log('Reviews');
  const el = await api('GET', `/api/products/${ram.id}/reviews/eligibility`, { token });
  check('eligible after delivery', el.data.canReview === true, el.data);
  check('not eligible for unbought product', (await api('POST', `/api/products/${charger.id}/reviews`, { token, body: { rating: 5 } })).status === 403);
  check('review created', (await api('POST', `/api/products/${ram.id}/reviews`, { token, body: { rating: 5, comment: `Great RAM, works perfectly ${stamp}` } })).status === 201);
  check('only once', (await api('POST', `/api/products/${ram.id}/reviews`, { token, body: { rating: 4 } })).status === 409);
  check('pending not public', !(await api('GET', `/api/products/${ram.id}/reviews`)).data.some((r) => r.comment?.includes(String(stamp))));
  const pending = (await api('GET', '/api/admin/reviews?status=PENDING', { token: staff })).data.find((r) => r.comment?.includes(String(stamp)));
  await api('PATCH', `/api/admin/reviews/${pending.id}`, { token: staff, body: { status: 'APPROVED' } });
  const pub = (await api('GET', `/api/products/${ram.id}/reviews`)).data;
  const mine = pub.find((r) => r.comment?.includes(String(stamp)));
  check('approved is public, first name only', mine?.reviewerName === 'Sara', pub);
  check('rating on product', (await api('GET', `/api/products/${ram.id}`)).data.rating.count >= 1);

  console.log('Guest checkout with CARD');
  const g = crypto.randomUUID();
  await api('POST', '/api/cart/items', { cartKey: g, body: { productId: ssd.id, quantity: 1 } });
  const gAddress = { recipientName: 'Omar Guest', phone: '01198765432', addressLines: '3 Corniche', city: 'Alexandria' };
  check('guest needs email', (await api('POST', '/api/orders', { cartKey: g, body: { contactPhone: '01198765432', address: gAddress, shippingMethod: 'EXPRESS', paymentMethod: 'CARD' } })).status === 400);
  const gEmail = `guest${stamp}@example.com`;
  const o2 = await api('POST', '/api/orders', { cartKey: g, body: { contactEmail: gEmail, contactPhone: '01198765432', address: gAddress, shippingMethod: 'EXPRESS', paymentMethod: 'CARD', expectedTotal: 2800 } });
  check('guest card order', o2.status === 201 && o2.data.checkoutUrl?.startsWith('/mock-gateway.html'), o2.data);
  const ref = new URLSearchParams(o2.data.checkoutUrl.split('?')[1]).get('ref');
  let g2 = await api('GET', `/api/orders/${o2.data.orderId}`, { email: gEmail });
  check('awaiting payment', g2.data.paymentState === 'AWAITING_PAYMENT' && g2.data.checkoutUrl, g2.data);
  check('cannot ship unpaid', (await api('PATCH', `/api/admin/orders/${o2.data.orderId}/status`, { token: staff, body: { status: 'SHIPPED' } })).status === 409);
  check('fake webhook rejected', (await api('POST', '/api/payments/webhook', { body: { reference: ref, status: 'SUCCESSFUL' } })).status === 401);
  await api('POST', `/mock-gateway/api/sessions/${encodeURIComponent(ref)}/complete`, { body: { outcome: 'decline' } });
  g2 = await api('GET', `/api/orders/${o2.data.orderId}`, { email: gEmail });
  check('declined -> PAYMENT_FAILED, can pay again', g2.data.paymentState === 'PAYMENT_FAILED' && g2.data.canPay, g2.data);
  const retry = await api('POST', `/api/orders/${o2.data.orderId}/pay`, { email: gEmail, body: { paymentMethod: 'CARD' } });
  check('retry gives new checkout', retry.data.checkoutUrl && !retry.data.checkoutUrl.includes(ref), retry.data);
  const ref2 = new URLSearchParams(retry.data.checkoutUrl.split('?')[1]).get('ref');
  const done = await api('POST', `/mock-gateway/api/sessions/${encodeURIComponent(ref2)}/complete`, { body: { outcome: 'success' } });
  check('gateway success', done.data.status === 'SUCCESSFUL', done.data);
  g2 = await api('GET', `/api/orders/${o2.data.orderId}`, { email: gEmail });
  check('order PAID', g2.data.paymentState === 'PAID' && !g2.data.canPay, g2.data);
  check('replayed session rejected', (await api('POST', `/mock-gateway/api/sessions/${encodeURIComponent(ref2)}/complete`, { body: { outcome: 'success' } })).status === 409);
  check('no double pay', (await api('POST', `/api/orders/${o2.data.orderId}/pay`, { email: gEmail, body: { paymentMethod: 'CARD' } })).status === 409);

  console.log('Cancel + restock');
  const g3 = crypto.randomUUID();
  await api('POST', '/api/cart/items', { cartKey: g3, body: { productId: charger.id, quantity: 2 } });
  const chargerStock = (await api('GET', `/api/products/${charger.id}`)).data.stockQty;
  const o3 = await api('POST', '/api/orders', { cartKey: g3, body: { contactEmail: gEmail, contactPhone: '01198765432', address: gAddress, shippingMethod: 'STANDARD', paymentMethod: 'CARD' } });
  check('order last chargers', o3.status === 201, o3.data);
  check('now out of stock', (await api('GET', `/api/products/${charger.id}`)).data.inStock === false);
  const ref3 = new URLSearchParams(o3.data.checkoutUrl.split('?')[1]).get('ref');
  const cancelled = await api('POST', `/api/orders/${o3.data.orderId}/cancel`, { email: gEmail });
  check('guest cancel', cancelled.data.status === 'CANCELLED', cancelled.data);
  check('stock restored', (await api('GET', `/api/products/${charger.id}`)).data.stockQty === chargerStock);
  check('old checkout closed after cancel', (await api('POST', `/mock-gateway/api/sessions/${encodeURIComponent(ref3)}/complete`, { body: { outcome: 'success' } })).status === 409);

  console.log('Oversell protection');
  const k1 = crypto.randomUUID(), k2 = crypto.randomUUID();
  await api('POST', '/api/cart/items', { cartKey: k1, body: { productId: charger.id, quantity: 2 } });
  await api('POST', '/api/cart/items', { cartKey: k2, body: { productId: charger.id, quantity: 2 } });
  const order = (k) => api('POST', '/api/orders', { cartKey: k, body: { contactEmail: gEmail, contactPhone: '01198765432', address: gAddress, shippingMethod: 'STANDARD', paymentMethod: 'CASH_ON_DELIVERY' } });
  const [r1, r2] = await Promise.all([order(k1), order(k2)]);
  check('only one of two simultaneous orders wins', [r1.status, r2.status].sort().join() === '201,409', [r1.status, r2.status, r1.data, r2.data]);
  const winner = r1.status === 201 ? r1 : r2;
  await api('PATCH', `/api/admin/orders/${winner.data.orderId}/status`, { token: staff, body: { status: 'CANCELLED' } });
  check('staff cancel restocks', (await api('GET', `/api/products/${charger.id}`)).data.stockQty === chargerStock);

  console.log('Admin catalog');
  const cats = (await api('GET', '/api/admin/categories', { token: staff })).data;
  const sku = `TEST-${stamp}`;
  const np = await api('POST', '/api/admin/products', { token: staff, body: { categoryId: cats[0].id, name: 'Test Product', brand: 'Test', price: 100, sku, stockQty: 5, images: ['https://example.com/a.jpg'] } });
  check('create product', np.status === 201 && np.data.images.length === 1, np.data);
  check('duplicate sku', (await api('POST', '/api/admin/products', { token: staff, body: { categoryId: cats[0].id, name: 'Dup', price: 1, sku } })).status === 409);
  check('bad image url', (await api('POST', '/api/admin/products', { token: staff, body: { categoryId: cats[0].id, name: 'X', price: 1, sku: sku + 'X', images: ['javascript:alert(1)'] } })).status === 400);
  const up = await api('PUT', `/api/admin/products/${np.data.id}`, { token: staff, body: { categoryId: cats[0].id, name: 'Test Product 2', price: 150, sku, images: [] } });
  check('update price', up.data.price === 150, up.data);
  check('stock', (await api('PATCH', `/api/admin/products/${np.data.id}/stock`, { token: staff, body: { stockQty: 9 } })).data.stockQty === 9);
  await api('PATCH', `/api/admin/products/${np.data.id}/status`, { token: staff, body: { active: false } });
  check('deactivated hidden from store', (await api('GET', `/api/products/${np.data.id}`)).status === 404);
  const tk = crypto.randomUUID();
  check('deactivated cannot be added', (await api('POST', '/api/cart/items', { cartKey: tk, body: { productId: np.data.id } })).status === 404);

  console.log('Images');
  const upload = (tok, type, bytes) => fetch(`${BASE}/api/admin/uploads`, { method: 'POST', headers: { 'Content-Type': type, Authorization: `Bearer ${tok}` }, body: bytes });
  // smallest valid PNG (1x1 pixel)
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  const upRes = await upload(staff, 'image/png', png);
  const upData = await upRes.json();
  check('upload png', upRes.status === 201 && upData.url?.startsWith('/images/uploads/') && upData.url.endsWith('.png'), upData);
  check('uploaded file is served', (await fetch(BASE + upData.url)).status === 200);
  check('fake png rejected', (await upload(staff, 'image/png', Buffer.from('<script>alert(1)</script>'))).status === 400);
  check('svg rejected', (await upload(staff, 'image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).status === 400);
  check('support cannot upload', (await upload(support, 'image/png', png)).status === 403);
  check('too large rejected', (await upload(staff, 'image/png', Buffer.concat([png, Buffer.alloc(3.5 * 1024 * 1024)]))).status === 413);
  const seeded = products.find((p) => p.name.includes('Kingston'));
  check('seed products have images', seeded.imageUrl?.endsWith('.jpg') && (await fetch(BASE + seeded.imageUrl)).status === 200, seeded.imageUrl);

  console.log('Reports, support, audit, notifications');
  const rep = await api('GET', '/api/admin/reports/sales', { token: staff });
  check('sales report', rep.status === 200 && rep.data.totals.orderCount >= 2, rep.data);
  const csv = await fetch(`${BASE}/api/admin/reports/sales.csv`, { headers: { Authorization: `Bearer ${staff}` } });
  const csvText = await csv.text();
  check('csv export', csv.headers.get('content-type').includes('text/csv') && csvText.includes('orderId,createdAt'), csvText.slice(0, 200));
  check('support message', (await api('POST', '/api/support', { body: { contactName: 'Ali', contactEmail: 'ali@example.com', message: 'Is the HP battery original?' } })).status === 201);
  const msgs = (await api('GET', '/api/admin/support?status=OPEN', { token: support })).data;
  check('support resolves', (await api('PATCH', `/api/admin/support/${msgs[0].id}`, { token: support, body: { status: 'RESOLVED' } })).data.status === 'RESOLVED');
  const audit = (await api('GET', '/api/admin/audit-log', { token: admin })).data;
  check('audit log has entries', audit.some((a) => a.action === 'PRODUCT_PRICE_CHANGED'), audit.slice(0, 3));
  const dash = await api('GET', '/api/admin/dashboard', { token: support });
  check('dashboard', dash.status === 200 && dash.data.customers >= 1, dash.data);
  await sleep(500);
  const notes = (await api('GET', '/api/admin/notifications', { token: staff })).data;
  check('notifications sent', notes.some((n) => n.eventType === 'ORDER_CONFIRMATION' && n.deliveryStatus === 'SENT'), notes.slice(0, 3));

  console.log('Failed notification is logged, order intact');
  const kf = crypto.randomUUID();
  await api('POST', '/api/cart/items', { cartKey: kf, body: { productId: ssd.id, quantity: 1 } });
  const of = await api('POST', '/api/orders', { cartKey: kf, body: { contactEmail: 'someone@fail.test', address: gAddress, contactPhone: '01198765432', shippingMethod: 'STANDARD', paymentMethod: 'CASH_ON_DELIVERY' } });
  check('order created', of.status === 201, of.data);
  await sleep(500);
  const failed = (await api('GET', '/api/admin/notifications?status=FAILED', { token: staff })).data;
  check('failure logged with reason', failed.some((n) => n.orderId === of.data.orderId && n.failureReason), failed.slice(0, 2));

  console.log('Staff management');
  const ns = await api('POST', '/api/admin/staff', { token: admin, body: { username: `temp${stamp}`, password: 'Temp12345', role: 'STORE_STAFF' } });
  check('admin creates staff', ns.status === 201, ns.data);
  check('admin cannot lock self out', (await api('PATCH', `/api/admin/staff/${(await api('GET', '/api/admin/me', { token: admin })).data.id}`, { token: admin, body: { status: 'INACTIVE' } })).status === 400);
  const tempToken = (await api('POST', '/api/admin/auth/login', { body: { username: `temp${stamp}`, password: 'Temp12345' } })).data.token;
  await api('PATCH', `/api/admin/staff/${ns.data.id}`, { token: admin, body: { status: 'INACTIVE' } });
  check('deactivated staff loses access immediately', (await api('GET', '/api/admin/dashboard', { token: tempToken })).status === 401);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

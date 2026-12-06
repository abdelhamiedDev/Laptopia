// Fills the store with realistic DEMO activity so the dashboard, sales report,
// order lists and product reviews have something to show:
//   - 12 customers (password Customer@2026) with addresses
//   - about 50 orders over the last 5 months, in every status
//     (+ a few guest orders), with their payments and notifications
//   - reviews on delivered products (mostly approved, some waiting for moderation)
//   - a few support messages
//
//   npm run seed:demo        (run 03_seed.sql first: orders use those products)
//
// It runs once: if the demo customers already exist, it stops without changes.
// Everything is written in ONE transaction, so a failure leaves no half data.
// The "random" choices come from a fixed seed, so every run gives the same data.
//
// Why raw SQL here instead of the services? The services always use "now" as
// the order date and send real notifications; demo history needs past dates.
const crypto = require('node:crypto');
const authService = require('../src/services/auth.service');
const settings = require('../src/config/settings');
const { sql, getPool, request, withTransaction } = require('../src/config/db');

const DOMAIN = 'demo.laptopia.test';
const PASSWORD = 'Customer@2026'; // DEMO PASSWORD FOR LOCAL DEVELOPMENT ONLY

// ---------- deterministic random (mulberry32) ----------
let seed = 20261201;
function rand() {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (list) => list[Math.floor(rand() * list.length)];
const chance = (p) => rand() < p;
const between = (min, max) => min + Math.floor(rand() * (max - min + 1));
function daysAgo(days, hour = between(9, 22)) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, between(0, 59), between(0, 59), 0);
  return d;
}
const addDays = (date, days) => new Date(date.getTime() + days * 86400000);

// ---------- demo people ----------
const CUSTOMERS = [
  ['Ahmed Hassan', 'Cairo', '14 Abbas El Akkad St, Nasr City'],
  ['Mariam Adel', 'Giza', '22 Mohandeseen, Gameat El Dewal St'],
  ['Omar Khaled', 'Alexandria', '7 Fouad St, Raml Station'],
  ['Nour El-Sayed', 'Cairo', '3 Road 9, Maadi'],
  ['Youssef Mahmoud', 'Mansoura', '18 El Gomhoria St'],
  ['Salma Tarek', 'Cairo', '45 El Merghany St, Heliopolis'],
  ['Mostafa Ibrahim', 'Tanta', '9 El Bahr St'],
  ['Habiba Mohamed', 'Giza', '11 Hadayek El Ahram, Gate 4'],
  ['Karim Fathy', 'Assiut', '30 Gamal Abdel Nasser St'],
  ['Farida Samir', 'Alexandria', '5 Syria St, Roushdy'],
  ['Ali Mansour', 'Ismailia', '12 El Thalatheny St'],
  ['Laila Ashraf', 'Zagazig', '27 El Galaa St'],
];
const GUESTS = [['Hassan Reda', 'Cairo', '6 Shubra St'], ['Dina Wael', 'Giza', '19 Faisal St']];

const COMMENTS = {
  5: ['Excellent, exactly as described. Fast delivery too.', 'Great quality for the price, highly recommended!',
      'Works perfectly. Packaging was very good.', 'Original product, I checked the serial number. Thank you Laptopia.',
      'Arrived in 2 days to my city. Very happy with it.'],
  4: ['Very good, but delivery took a bit longer than expected.', 'Good product. The staff helped me choose the right model.',
      'Does the job well. Would buy again.', 'Nice quality, only the box was slightly damaged.'],
  3: ['OK for the price, nothing special.', 'Works, but I expected a bit more.'],
  2: ['Had to contact support because it did not fit my model at first. They exchanged it.'],
};
const SUPPORT = [
  ['Ahmed Hassan', 'Does the Kingston 16GB DDR4 fit a Dell Inspiron 15 3511?', 'RESOLVED'],
  ['Mariam Adel', 'Can I pay cash on delivery for a laptop above 50,000 EGP?', 'RESOLVED'],
  ['Karim Fathy', 'Do you deliver to Assiut and how many days does it take?', 'RESOLVED'],
  ['Sara Nabil', 'Is the HP 250 G7 keyboard the same for HP 255 G7?', 'OPEN'],
  ['Mohamed Galal', 'My order shows SHIPPED for 4 days. When will it arrive?', 'OPEN'],
  ['Laila Ashraf', 'Can you install the SSD for me if I buy it from you?', 'OPEN'],
];

const emailOf = (name) => `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@${DOMAIN}`;
const phone = () => `01${pick(['0', '1', '2', '5'])}${String(between(10000000, 99999999))}`;

// ---------- small insert helpers (all inside the transaction) ----------
async function insert(tx, query, params) {
  const req = await request(tx);
  for (const [name, [type, value]] of Object.entries(params)) req.input(name, type, value);
  const r = await req.query(query);
  return r.recordset?.[0]?.id;
}

(async () => {
  const pool = await getPool();
  const existing = await pool.request().query(`SELECT COUNT(*) AS n FROM customers.customer WHERE email LIKE '%@${DOMAIN}'`);
  if (existing.recordset[0].n > 0) {
    console.log('Demo data already exists - nothing to do.');
    return pool.close();
  }

  const products = (await pool.request().query(
    `SELECT p.product_id AS id, p.name, p.price, p.sku, c.name AS category
     FROM catalog.product p JOIN catalog.category c ON c.category_id = p.category_id
     WHERE p.active_status = 1 AND p.sku NOT LIKE 'TEST%'`)).recordset;
  if (products.length < 30) throw new Error('Run database/03_seed.sql first (it adds the products).');
  const laptops = products.filter((p) => p.category === 'Laptops');
  const others = products.filter((p) => p.category !== 'Laptops');

  const passwordHash = await authService.hashPassword(PASSWORD);
  const counts = { customers: 0, orders: 0, reviews: 0, messages: 0 };

  await withTransaction(async (tx) => {
    // 1. customers + their default address
    const people = [];
    for (const [i, [name, city, street]] of CUSTOMERS.entries()) {
      const p = { name, city, street, phone: phone(), email: emailOf(name) };
      p.id = await insert(tx,
        `INSERT INTO customers.customer (full_name, email, password_hash, phone, created_at)
         OUTPUT INSERTED.customer_id AS id VALUES (@name, @email, @hash, @phone, @created)`,
        { name: [sql.NVarChar(100), name], email: [sql.VarChar(255), p.email], hash: [sql.VarChar(255), passwordHash],
          phone: [sql.VarChar(20), p.phone], created: [sql.DateTime2, daysAgo(200 - i * 4)] });
      await insert(tx,
        `INSERT INTO customers.address (customer_id, recipient_name, phone, address_lines, city, is_default)
         VALUES (@id, @name, @phone, @street, @city, 1)`,
        { id: [sql.Int, p.id], name: [sql.NVarChar(100), name], phone: [sql.VarChar(20), p.phone],
          street: [sql.NVarChar(255), street], city: [sql.NVarChar(100), city] });
      people.push(p);
      counts.customers++;
    }
    for (const [name, city, street] of GUESTS) people.push({ name, city, street, phone: phone(), email: emailOf(name), guest: true });

    // 2. orders, oldest first
    const reviewed = new Set();
    const ORDER_COUNT = 52;
    for (let n = 0; n < ORDER_COUNT; n++) {
      const age = Math.round(150 - (n * 150) / ORDER_COUNT) + between(0, 2); // days ago
      const placed = daysAgo(age);
      const person = n % 13 === 5 ? pick(people.filter((x) => x.guest)) : pick(people.filter((x) => !x.guest));

      // what was bought: a laptop sometimes, parts/accessories most of the time
      const lines = new Map();
      if (chance(0.3)) lines.set(pick(laptops).id, 1);
      for (let k = between(1, 3) - (lines.size ? 1 : 0); k > 0; k--) {
        const p = pick(others);
        lines.set(p.id, Math.min((lines.get(p.id) ?? 0) + (chance(0.15) ? 2 : 1), 3));
      }
      if (lines.size === 0) lines.set(pick(others).id, 1);
      const items = [...lines].map(([id, qty]) => ({ ...products.find((p) => p.id === id), qty }));
      const subtotal = items.reduce((s, it) => s + Math.round(it.price * 100) * it.qty, 0) / 100;
      const method = chance(0.2) ? 'EXPRESS' : 'STANDARD';
      const fee = method === 'STANDARD' && subtotal >= settings.freeStandardShippingFrom ? 0 : settings.shippingMethods[method].fee;
      const total = Math.round((subtotal + fee) * 100) / 100;

      // status depends on how old the order is
      let status;
      if (age > 12) status = chance(0.1) ? 'CANCELLED' : 'DELIVERED';
      else if (age > 4) status = pick(['DELIVERED', 'DELIVERED', 'SHIPPED']);
      else status = pick(['PROCESSING', 'PROCESSING', 'SHIPPED']);
      const payBy = chance(0.55) ? 'CASH_ON_DELIVERY' : 'CARD';

      const orderId = await insert(tx,
        `INSERT INTO sales.orders (customer_id, address_snapshot, order_status, subtotal, shipping_fee, discount_total,
                                   grand_total, created_at, contact_phone, contact_email, shipping_method)
         OUTPUT INSERTED.order_id AS id
         VALUES (@customerId, @address, @status, @subtotal, @fee, 0, @total, @placed, @phone, @email, @method)`,
        { customerId: [sql.Int, person.guest ? null : person.id],
          address: [sql.NVarChar(sql.MAX), JSON.stringify({ recipientName: person.name, phone: person.phone, addressLines: person.street, city: person.city, postalCode: null })],
          status: [sql.VarChar(20), status], subtotal: [sql.Decimal(10, 2), subtotal], fee: [sql.Decimal(10, 2), fee],
          total: [sql.Decimal(10, 2), total], placed: [sql.DateTime2, placed], phone: [sql.VarChar(20), person.phone],
          email: [sql.VarChar(255), person.email], method: [sql.VarChar(30), method] });
      for (const it of items) {
        await insert(tx,
          `INSERT INTO sales.order_item (order_id, product_id, product_name_snapshot, quantity, unit_price)
           VALUES (@orderId, @productId, @name, @qty, @price)`,
          { orderId: [sql.Int, orderId], productId: [sql.Int, it.id], name: [sql.NVarChar(150), it.name],
            qty: [sql.Int, it.qty], price: [sql.Decimal(10, 2), it.price] });
      }

      // payments: card is paid at checkout (sometimes after a declined first try);
      // cash on delivery becomes SUCCESSFUL when delivered; cancelling fails open payments
      const payments = [];
      if (payBy === 'CARD') {
        if (status === 'CANCELLED') payments.push('FAILED');
        else { if (chance(0.15)) payments.push('FAILED'); payments.push('SUCCESSFUL'); }
      } else {
        payments.push(status === 'DELIVERED' ? 'SUCCESSFUL' : status === 'CANCELLED' ? 'FAILED' : 'PENDING');
      }
      for (const [k, payStatus] of payments.entries()) {
        await insert(tx,
          `INSERT INTO sales.payment (order_id, provider_reference, amount, payment_method, payment_status, created_at)
           VALUES (@orderId, @ref, @amount, @method, @status, @at)`,
          { orderId: [sql.Int, orderId], ref: [sql.VarChar(100), payBy === 'CARD' ? `SEED-${crypto.randomUUID()}` : null],
            amount: [sql.Decimal(10, 2), total], method: [sql.VarChar(30), payBy], status: [sql.VarChar(20), payStatus],
            at: [sql.DateTime2, new Date(placed.getTime() + k * 600000)] });
      }

      // notifications that were "sent" for this order
      const events = [['ORDER_CONFIRMATION', placed]];
      if (status === 'SHIPPED' || status === 'DELIVERED') events.push(['ORDER_SHIPPED', addDays(placed, 1)]);
      if (status === 'DELIVERED') events.push(['ORDER_DELIVERED', addDays(placed, between(2, 4))]);
      if (status === 'CANCELLED') events.push(['ORDER_CANCELLED', addDays(placed, 1)]);
      for (const [event, at] of events) {
        const failed = n === 17 && event === 'ORDER_SHIPPED'; // one failed email, to show FR-19 failure logging
        await insert(tx,
          `INSERT INTO sales.notification (order_id, channel, event_type, delivery_status, created_at, failure_reason)
           VALUES (@orderId, 'EMAIL', @event, @status, @at, @reason)`,
          { orderId: [sql.Int, orderId], event: [sql.VarChar(30), event], status: [sql.VarChar(20), failed ? 'FAILED' : 'SENT'],
            at: [sql.DateTime2, at], reason: [sql.NVarChar(255), failed ? 'Mailbox unavailable (demo)' : null] });
      }

      // reviews: only customers whose order was DELIVERED (FR-24), once per product
      if (status === 'DELIVERED' && !person.guest) {
        for (const it of items) {
          const key = `${person.id}:${it.id}`;
          if (reviewed.has(key) || !chance(0.6)) continue;
          reviewed.add(key);
          const rating = pick([5, 5, 5, 5, 4, 4, 4, 3, 2]);
          const moderation = age < 20 ? 'PENDING' : chance(0.06) ? 'REJECTED' : 'APPROVED';
          await insert(tx,
            `INSERT INTO sales.review (customer_id, product_id, rating, comment, moderation_status, created_at)
             VALUES (@customerId, @productId, @rating, @comment, @moderation, @at)`,
            { customerId: [sql.Int, person.id], productId: [sql.Int, it.id], rating: [sql.TinyInt, rating],
              comment: [sql.NVarChar(sql.MAX), pick(COMMENTS[rating])], moderation: [sql.VarChar(20), moderation],
              at: [sql.DateTime2, addDays(placed, between(5, 9))] });
          counts.reviews++;
        }
      }
      counts.orders++;
    }

    // 3. support messages
    for (const [i, [name, message, status]] of SUPPORT.entries()) {
      await insert(tx,
        `INSERT INTO customers.support_message (contact_name, contact_email, message, created_at, status)
         VALUES (@name, @email, @message, @at, @status)`,
        { name: [sql.NVarChar(100), name], email: [sql.VarChar(255), emailOf(name)], message: [sql.NVarChar(sql.MAX), message],
          at: [sql.DateTime2, daysAgo(40 - i * 7)], status: [sql.VarChar(20), status] });
      counts.messages++;
    }
  });

  console.log(`Demo data added: ${counts.customers} customers, ${counts.orders} orders, ${counts.reviews} reviews, ${counts.messages} support messages.`);
  console.log(`Customers log in with <first>.<last>@${DOMAIN} / ${PASSWORD}  (e.g. ahmed.hassan@${DOMAIN})`);
  await pool.close();
})().catch(async (err) => {
  console.error(err.message);
  process.exit(1);
});

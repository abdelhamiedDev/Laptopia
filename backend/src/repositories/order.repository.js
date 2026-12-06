const { sql, request } = require('../config/db');
const { toCents } = require('../utils/money');

const ORDER_COLUMNS = `
  o.order_id AS id, o.customer_id AS customerId, o.order_status AS status,
  o.subtotal, o.shipping_fee AS shippingFee, o.discount_total AS discountTotal, o.grand_total AS grandTotal,
  o.created_at AS createdAt, o.contact_phone AS contactPhone, o.contact_email AS contactEmail,
  o.shipping_method AS shippingMethod, o.address_snapshot AS addressSnapshot`;

async function create(o, tx) {
  const r = await (await request(tx))
    .input('customerId', sql.Int, o.customerId ?? null)
    .input('address', sql.NVarChar(sql.MAX), o.addressSnapshot)
    .input('subtotal', sql.Decimal(10, 2), o.subtotal)
    .input('shippingFee', sql.Decimal(10, 2), o.shippingFee)
    .input('discount', sql.Decimal(10, 2), o.discountTotal)
    .input('grandTotal', sql.Decimal(10, 2), o.grandTotal)
    .input('phone', sql.VarChar(20), o.contactPhone ?? null)
    .input('email', sql.VarChar(255), o.contactEmail)
    .input('shippingMethod', sql.VarChar(30), o.shippingMethod)
    .query(`INSERT INTO sales.orders (customer_id, address_snapshot, subtotal, shipping_fee, discount_total,
                                      grand_total, contact_phone, contact_email, shipping_method)
            OUTPUT INSERTED.order_id AS id
            VALUES (@customerId, @address, @subtotal, @shippingFee, @discount, @grandTotal, @phone, @email, @shippingMethod)`);
  return r.recordset[0].id;
}

async function addItem(orderId, item, tx) {
  await (await request(tx))
    .input('orderId', sql.Int, orderId)
    .input('productId', sql.Int, item.productId)
    .input('name', sql.NVarChar(150), item.name)
    .input('quantity', sql.Int, item.quantity)
    .input('unitPrice', sql.Decimal(10, 2), item.unitPrice)
    .query(`INSERT INTO sales.order_item (order_id, product_id, product_name_snapshot, quantity, unit_price)
            VALUES (@orderId, @productId, @name, @quantity, @unitPrice)`);
}

// One order with its items and payments (3 SELECTs = 3 recordsets).
async function findById(id, tx) {
  const r = await (await request(tx))
    .input('id', sql.Int, id)
    .query(`
      SELECT ${ORDER_COLUMNS}, cu.full_name AS customerName
      FROM sales.orders o LEFT JOIN customers.customer cu ON cu.customer_id = o.customer_id
      WHERE o.order_id = @id;

      SELECT oi.product_id AS productId, oi.product_name_snapshot AS name, oi.quantity, oi.unit_price AS unitPrice,
             (SELECT TOP 1 i.image_url FROM catalog.product_image i
               WHERE i.product_id = oi.product_id ORDER BY i.is_primary DESC, i.sort_order) AS imageUrl
      FROM sales.order_item oi WHERE oi.order_id = @id ORDER BY oi.order_item_id;

      SELECT payment_id AS id, provider_reference AS reference, amount, payment_method AS method,
             payment_status AS status, created_at AS createdAt
      FROM sales.payment WHERE order_id = @id ORDER BY payment_id;`);

  const [orders, items, payments] = r.recordsets;
  if (!orders.length) return null;
  const order = orders[0];
  return {
    ...order,
    address: JSON.parse(order.addressSnapshot),
    addressSnapshot: undefined,
    items: items.map((i) => ({ ...i, lineTotal: (toCents(i.unitPrice) * i.quantity) / 100 })),
    payments,
  };
}

async function listByCustomer(customerId) {
  const r = await (await request())
    .input('customerId', sql.Int, customerId)
    .query(`
      SELECT o.order_id AS id, o.order_status AS status, o.grand_total AS grandTotal, o.created_at AS createdAt,
             (SELECT SUM(quantity) FROM sales.order_item WHERE order_id = o.order_id) AS itemCount,
             (SELECT TOP 1 payment_status FROM sales.payment WHERE order_id = o.order_id ORDER BY payment_id DESC) AS paymentStatus,
             (SELECT TOP 1 payment_method FROM sales.payment WHERE order_id = o.order_id ORDER BY payment_id DESC) AS paymentMethod
      FROM sales.orders o
      WHERE o.customer_id = @customerId
      ORDER BY o.order_id DESC`);
  return r.recordset;
}

// Staff list with filters. "search" matches the order number, email or customer name.
async function adminList({ status, search, from, to }) {
  const id = /^\d+$/.test(search ?? '') ? Number(search) : null;
  const r = await (await request())
    .input('status', sql.VarChar(20), status ?? null)
    .input('id', sql.Int, id)
    .input('search', sql.NVarChar(260), search ? `%${search.replace(/[%_[]/g, '[$&]')}%` : null)
    .input('from', sql.Date, from ?? null)
    .input('to', sql.Date, to ?? null)
    .query(`
      SELECT TOP 200 o.order_id AS id, o.order_status AS status, o.grand_total AS grandTotal,
             o.created_at AS createdAt, o.contact_email AS contactEmail, cu.full_name AS customerName,
             o.shipping_method AS shippingMethod,
             (SELECT TOP 1 payment_status FROM sales.payment WHERE order_id = o.order_id ORDER BY payment_id DESC) AS paymentStatus,
             (SELECT TOP 1 payment_method FROM sales.payment WHERE order_id = o.order_id ORDER BY payment_id DESC) AS paymentMethod
      FROM sales.orders o LEFT JOIN customers.customer cu ON cu.customer_id = o.customer_id
      WHERE (@status IS NULL OR o.order_status = @status)
        AND (@search IS NULL OR o.order_id = @id OR o.contact_email LIKE @search OR cu.full_name LIKE @search)
        AND (@from IS NULL OR o.created_at >= @from)
        AND (@to IS NULL OR o.created_at < DATEADD(DAY, 1, @to))
      ORDER BY o.order_id DESC`);
  return r.recordset;
}

/**
 * Changes the status only if the order is currently in one of `fromStatuses`.
 * Returns true if it changed. Doing the check inside the UPDATE avoids a
 * race where two staff members change the same order at the same time.
 */
async function changeStatus(orderId, fromStatuses, toStatus, tx) {
  const req = (await request(tx)).input('id', sql.Int, orderId).input('to', sql.VarChar(20), toStatus);
  const names = fromStatuses.map((s, i) => {
    req.input(`from${i}`, sql.VarChar(20), s);
    return `@from${i}`;
  });
  const r = await req.query(`UPDATE sales.orders SET order_status = @to
                             WHERE order_id = @id AND order_status IN (${names.join(', ')})`);
  return r.rowsAffected[0] > 0;
}

// FR-21 cancellation rule: give the items back to stock.
async function restock(orderId, tx) {
  await (await request(tx))
    .input('id', sql.Int, orderId)
    .query(`UPDATE p SET p.stock_qty = p.stock_qty + oi.quantity
            FROM catalog.product p JOIN sales.order_item oi ON oi.product_id = p.product_id
            WHERE oi.order_id = @id`);
}

// FR-24: "only for a product that the customer has purchased" (delivered).
async function hasDeliveredProduct(customerId, productId) {
  const r = await (await request())
    .input('customerId', sql.Int, customerId)
    .input('productId', sql.Int, productId)
    .query(`SELECT CASE WHEN EXISTS (
              SELECT 1 FROM sales.orders o JOIN sales.order_item oi ON oi.order_id = o.order_id
              WHERE o.customer_id = @customerId AND oi.product_id = @productId AND o.order_status = 'DELIVERED'
            ) THEN 1 ELSE 0 END AS ok`);
  return r.recordset[0].ok === 1;
}

module.exports = { create, addItem, findById, listByCustomer, adminList, changeStatus, restock, hasDeliveredProduct };

// FR-23: orders and sales report for a date range. Cancelled orders are not sales.
const { sql, request } = require('../config/db');
const settings = require('../config/settings');

// [from, to] are dates (YYYY-MM-DD); "to" includes the whole day.
const RANGE = `o.created_at >= @from AND o.created_at < DATEADD(DAY, 1, @to)`;

async function sales(from, to) {
  const r = await (await request())
    .input('from', sql.Date, from)
    .input('to', sql.Date, to)
    .query(`
      -- 1) totals
      SELECT COUNT(*) AS orderCount,
             ISNULL(SUM(o.subtotal), 0) AS subtotal,
             ISNULL(SUM(o.shipping_fee), 0) AS shipping,
             ISNULL(SUM(o.discount_total), 0) AS discounts,
             ISNULL(SUM(o.grand_total), 0) AS revenue,
             ISNULL(AVG(o.grand_total), 0) AS averageOrder
      FROM sales.orders o WHERE ${RANGE} AND o.order_status <> 'CANCELLED';

      -- 2) orders per status (including cancelled)
      SELECT o.order_status AS status, COUNT(*) AS orders
      FROM sales.orders o WHERE ${RANGE} GROUP BY o.order_status;

      -- 3) revenue per day
      SELECT CAST(o.created_at AS DATE) AS day, COUNT(*) AS orders, SUM(o.grand_total) AS revenue
      FROM sales.orders o WHERE ${RANGE} AND o.order_status <> 'CANCELLED'
      GROUP BY CAST(o.created_at AS DATE) ORDER BY day;

      -- 4) best sellers
      SELECT TOP 10 oi.product_id AS productId, MAX(oi.product_name_snapshot) AS name,
             SUM(oi.quantity) AS unitsSold, SUM(oi.quantity * oi.unit_price) AS revenue
      FROM sales.order_item oi JOIN sales.orders o ON o.order_id = oi.order_id
      WHERE ${RANGE} AND o.order_status <> 'CANCELLED'
      GROUP BY oi.product_id ORDER BY unitsSold DESC, revenue DESC;`);

  const [[totals], byStatus, byDay, topProducts] = r.recordsets;
  return { from, to, currency: settings.currency, totals, byStatus, byDay, topProducts };
}

async function ordersForExport(from, to) {
  const r = await (await request())
    .input('from', sql.Date, from)
    .input('to', sql.Date, to)
    .query(`
      SELECT o.order_id AS orderId, o.created_at AS createdAt, o.order_status AS status,
             o.contact_email AS email, o.shipping_method AS shippingMethod,
             (SELECT SUM(quantity) FROM sales.order_item WHERE order_id = o.order_id) AS items,
             o.subtotal, o.shipping_fee AS shippingFee, o.discount_total AS discount, o.grand_total AS grandTotal,
             (SELECT TOP 1 payment_method FROM sales.payment WHERE order_id = o.order_id ORDER BY payment_id DESC) AS paymentMethod,
             (SELECT TOP 1 payment_status FROM sales.payment WHERE order_id = o.order_id ORDER BY payment_id DESC) AS paymentStatus
      FROM sales.orders o WHERE ${RANGE}
      ORDER BY o.order_id`);
  return r.recordset;
}

// Numbers for the admin home page.
async function dashboard() {
  const r = await (await request())
    .input('low', sql.Int, settings.lowStockThreshold)
    .query(`
      SELECT
        (SELECT COUNT(*) FROM sales.orders WHERE CAST(created_at AS DATE) = CAST(SYSDATETIME() AS DATE)) AS ordersToday,
        (SELECT ISNULL(SUM(grand_total), 0) FROM sales.orders
          WHERE order_status <> 'CANCELLED' AND created_at >= DATEADD(DAY, -30, SYSDATETIME())) AS revenue30Days,
        (SELECT COUNT(*) FROM sales.orders WHERE order_status = 'PROCESSING') AS processingOrders,
        (SELECT COUNT(*) FROM catalog.product WHERE active_status = 1 AND stock_qty <= @low) AS lowStockProducts,
        (SELECT COUNT(*) FROM sales.review WHERE moderation_status = 'PENDING') AS pendingReviews,
        (SELECT COUNT(*) FROM customers.support_message WHERE status = 'OPEN') AS openMessages,
        (SELECT COUNT(*) FROM sales.notification WHERE delivery_status = 'FAILED') AS failedNotifications,
        (SELECT COUNT(*) FROM customers.customer) AS customers;`);
  return { ...r.recordset[0], lowStockThreshold: settings.lowStockThreshold };
}

module.exports = { sales, ordersForExport, dashboard };

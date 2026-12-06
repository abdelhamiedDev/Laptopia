const { sql, request } = require('../config/db');

async function create({ orderId, amount, method }, tx) {
  const r = await (await request(tx))
    .input('orderId', sql.Int, orderId)
    .input('amount', sql.Decimal(10, 2), amount)
    .input('method', sql.VarChar(30), method)
    .query(`INSERT INTO sales.payment (order_id, amount, payment_method)
            OUTPUT INSERTED.payment_id AS id
            VALUES (@orderId, @amount, @method)`);
  return r.recordset[0].id;
}

async function setReference(paymentId, reference) {
  await (await request())
    .input('id', sql.Int, paymentId)
    .input('ref', sql.VarChar(100), reference)
    .query(`UPDATE sales.payment SET provider_reference = @ref WHERE payment_id = @id`);
}

async function findByReference(reference) {
  const r = await (await request())
    .input('ref', sql.VarChar(100), reference)
    .query(`SELECT payment_id AS id, order_id AS orderId, amount, payment_method AS method,
                   payment_status AS status FROM sales.payment WHERE provider_reference = @ref`);
  return r.recordset[0] || null;
}

/**
 * Records the gateway's result - but ONLY if the payment is still PENDING.
 * If the gateway sends the same webhook twice, the second one changes nothing
 * (this is called being IDEMPOTENT). Returns true if this call changed it.
 */
async function recordResult(paymentId, status, tx) {
  const r = await (await request(tx))
    .input('id', sql.Int, paymentId)
    .input('status', sql.VarChar(20), status)
    .query(`UPDATE sales.payment SET payment_status = @status
            WHERE payment_id = @id AND payment_status = 'PENDING'`);
  return r.rowsAffected[0] > 0;
}

// Used when an order is cancelled, or the customer switches payment method.
async function failPending(orderId, tx) {
  await (await request(tx))
    .input('orderId', sql.Int, orderId)
    .query(`UPDATE sales.payment SET payment_status = 'FAILED'
            WHERE order_id = @orderId AND payment_status = 'PENDING'`);
}

module.exports = { create, setReference, findByReference, recordResult, failPending };

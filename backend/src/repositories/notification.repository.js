const { sql, request } = require('../config/db');

async function create({ orderId, channel, eventType }) {
  const r = await (await request())
    .input('orderId', sql.Int, orderId)
    .input('channel', sql.VarChar(10), channel)
    .input('eventType', sql.VarChar(30), eventType)
    .query(`INSERT INTO sales.notification (order_id, channel, event_type)
            OUTPUT INSERTED.notification_id AS id
            VALUES (@orderId, @channel, @eventType)`);
  return r.recordset[0].id;
}

async function setResult(id, status, failureReason) {
  await (await request())
    .input('id', sql.Int, id)
    .input('status', sql.VarChar(20), status)
    .input('reason', sql.NVarChar(255), failureReason ? String(failureReason).slice(0, 255) : null)
    .query(`UPDATE sales.notification SET delivery_status = @status, failure_reason = @reason
            WHERE notification_id = @id`);
}

async function findById(id) {
  const r = await (await request())
    .input('id', sql.Int, id)
    .query(`SELECT notification_id AS id, order_id AS orderId, channel, event_type AS eventType,
                   delivery_status AS deliveryStatus FROM sales.notification WHERE notification_id = @id`);
  return r.recordset[0] || null;
}

async function list({ status }) {
  const r = await (await request())
    .input('status', sql.VarChar(20), status ?? null)
    .query(`SELECT TOP 200 notification_id AS id, order_id AS orderId, channel, event_type AS eventType,
                   delivery_status AS deliveryStatus, failure_reason AS failureReason, created_at AS createdAt
            FROM sales.notification
            WHERE @status IS NULL OR delivery_status = @status
            ORDER BY notification_id DESC`);
  return r.recordset;
}

module.exports = { create, setResult, findById, list };

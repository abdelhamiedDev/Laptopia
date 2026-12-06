const { sql, request } = require('../config/db');

async function create({ customerId, contactName, contactEmail, message }) {
  const r = await (await request())
    .input('customerId', sql.Int, customerId ?? null)
    .input('name', sql.NVarChar(100), contactName)
    .input('email', sql.VarChar(255), contactEmail)
    .input('message', sql.NVarChar(sql.MAX), message)
    .query(`INSERT INTO customers.support_message (customer_id, contact_name, contact_email, message)
            OUTPUT INSERTED.message_id AS id
            VALUES (@customerId, @name, @email, @message)`);
  return r.recordset[0].id;
}

async function list(status) {
  const r = await (await request())
    .input('status', sql.VarChar(20), status ?? null)
    .query(`SELECT TOP 200 message_id AS id, customer_id AS customerId, contact_name AS contactName,
                   contact_email AS contactEmail, message, created_at AS createdAt, status
            FROM customers.support_message
            WHERE @status IS NULL OR status = @status
            ORDER BY CASE status WHEN 'OPEN' THEN 0 ELSE 1 END, message_id DESC`);
  return r.recordset;
}

async function setStatus(id, status, tx) {
  const r = await (await request(tx))
    .input('id', sql.Int, id)
    .input('status', sql.VarChar(20), status)
    .query(`UPDATE customers.support_message SET status = @status WHERE message_id = @id`);
  return r.rowsAffected[0] > 0;
}

module.exports = { create, list, setStatus };

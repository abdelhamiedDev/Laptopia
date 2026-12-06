const { sql, request } = require('../config/db');

// Columns that are safe to send to the browser (never password_hash!)
const PUBLIC_COLUMNS = `
  customer_id AS id, full_name AS fullName, email, phone, created_at AS createdAt, status`;

async function findById(id) {
  const r = await (await request())
    .input('id', sql.Int, id)
    .query(`SELECT ${PUBLIC_COLUMNS} FROM customers.customer WHERE customer_id = @id`);
  return r.recordset[0] || null;
}

// Used only by login: includes the password hash.
async function findByEmailWithPassword(email) {
  const r = await (await request())
    .input('email', sql.VarChar(255), email)
    .query(`SELECT ${PUBLIC_COLUMNS}, password_hash AS passwordHash
            FROM customers.customer WHERE email = @email`);
  return r.recordset[0] || null;
}

async function create({ fullName, email, passwordHash, phone }) {
  // OUTPUT INSERTED.* returns the new row (with its IDENTITY id) in the same query
  const r = await (await request())
    .input('fullName', sql.NVarChar(100), fullName)
    .input('email', sql.VarChar(255), email)
    .input('passwordHash', sql.VarChar(255), passwordHash)
    .input('phone', sql.VarChar(20), phone ?? null)
    .query(`INSERT INTO customers.customer (full_name, email, password_hash, phone)
            OUTPUT INSERTED.customer_id AS id, INSERTED.full_name AS fullName, INSERTED.email,
                   INSERTED.phone, INSERTED.created_at AS createdAt, INSERTED.status
            VALUES (@fullName, @email, @passwordHash, @phone)`);
  return r.recordset[0];
}

async function updateProfile(id, { fullName, phone }) {
  await (await request())
    .input('id', sql.Int, id)
    .input('fullName', sql.NVarChar(100), fullName)
    .input('phone', sql.VarChar(20), phone ?? null)
    .query(`UPDATE customers.customer SET full_name = @fullName, phone = @phone WHERE customer_id = @id`);
  return findById(id);
}

async function findPasswordHash(id) {
  const r = await (await request())
    .input('id', sql.Int, id)
    .query(`SELECT password_hash AS passwordHash FROM customers.customer WHERE customer_id = @id`);
  return r.recordset[0]?.passwordHash;
}

async function updatePassword(id, passwordHash, tx) {
  await (await request(tx))
    .input('id', sql.Int, id)
    .input('hash', sql.VarChar(255), passwordHash)
    .query(`UPDATE customers.customer SET password_hash = @hash WHERE customer_id = @id`);
}

module.exports = { findById, findByEmailWithPassword, create, updateProfile, findPasswordHash, updatePassword };

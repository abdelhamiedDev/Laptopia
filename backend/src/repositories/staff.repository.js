const { sql, request } = require('../config/db');

const PUBLIC_COLUMNS = `admin_user_id AS id, username, role, status`;

async function findById(id) {
  const r = await (await request())
    .input('id', sql.Int, id)
    .query(`SELECT ${PUBLIC_COLUMNS} FROM admin.admin_user WHERE admin_user_id = @id`);
  return r.recordset[0] || null;
}

async function findByUsernameWithPassword(username) {
  const r = await (await request())
    .input('username', sql.VarChar(50), username)
    .query(`SELECT ${PUBLIC_COLUMNS}, password_hash AS passwordHash
            FROM admin.admin_user WHERE username = @username`);
  return r.recordset[0] || null;
}

async function list() {
  const r = await (await request()).query(`SELECT ${PUBLIC_COLUMNS} FROM admin.admin_user ORDER BY username`);
  return r.recordset;
}

async function create({ username, passwordHash, role }) {
  const r = await (await request())
    .input('username', sql.VarChar(50), username)
    .input('hash', sql.VarChar(255), passwordHash)
    .input('role', sql.VarChar(30), role)
    .query(`INSERT INTO admin.admin_user (username, password_hash, role)
            OUTPUT INSERTED.admin_user_id AS id, INSERTED.username, INSERTED.role, INSERTED.status
            VALUES (@username, @hash, @role)`);
  return r.recordset[0];
}

// Used by the seed script: create, or reset the password if the user exists.
async function upsert({ username, passwordHash, role }) {
  await (await request())
    .input('username', sql.VarChar(50), username)
    .input('hash', sql.VarChar(255), passwordHash)
    .input('role', sql.VarChar(30), role)
    .query(`IF EXISTS (SELECT 1 FROM admin.admin_user WHERE username = @username)
              UPDATE admin.admin_user SET password_hash = @hash, role = @role, status = 'ACTIVE'
              WHERE username = @username
            ELSE
              INSERT INTO admin.admin_user (username, password_hash, role) VALUES (@username, @hash, @role)`);
}

async function update(id, { role, status }) {
  await (await request())
    .input('id', sql.Int, id)
    .input('role', sql.VarChar(30), role ?? null)
    .input('status', sql.VarChar(20), status ?? null)
    .query(`UPDATE admin.admin_user
            SET role = COALESCE(@role, role), status = COALESCE(@status, status)
            WHERE admin_user_id = @id`);
  return findById(id);
}

module.exports = { findById, findByUsernameWithPassword, list, create, upsert, update };

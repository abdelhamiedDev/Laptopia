// REPOSITORY = the only layer that writes SQL.
// Controllers/services call these functions and never see SQL themselves (NFR-09).
const { sql, request } = require('../config/db');

// FR-06: list active categories, with how many active products each one has.
async function findAllActive() {
  const r = await (await request()).query(`
    SELECT c.category_id AS id,
           c.name,
           c.description,
           COUNT(p.product_id) AS productCount
    FROM catalog.category c
    LEFT JOIN catalog.product p
           ON p.category_id = c.category_id AND p.active_status = 1
    WHERE c.status = 'ACTIVE'
    GROUP BY c.category_id, c.name, c.description
    ORDER BY c.name;
  `);
  return r.recordset;
}

async function findActiveById(id) {
  const r = await (await request())
    .input('id', sql.Int, id)
    .query(`SELECT category_id AS id, name, description
            FROM catalog.category WHERE category_id = @id AND status = 'ACTIVE'`);
  return r.recordset[0] || null;
}

/* ------------------------- Admin (staff) functions ------------------------- */

async function adminList() {
  const r = await (await request()).query(`
    SELECT c.category_id AS id, c.name, c.description, c.status,
           COUNT(p.product_id) AS productCount
    FROM catalog.category c LEFT JOIN catalog.product p ON p.category_id = c.category_id
    GROUP BY c.category_id, c.name, c.description, c.status
    ORDER BY c.name`);
  return r.recordset;
}

async function exists(id) {
  const r = await (await request())
    .input('id', sql.Int, id)
    .query(`SELECT 1 AS ok FROM catalog.category WHERE category_id = @id`);
  return r.recordset.length > 0;
}

async function create({ name, description, status }) {
  const r = await (await request())
    .input('name', sql.NVarChar(100), name)
    .input('description', sql.NVarChar(sql.MAX), description ?? null)
    .input('status', sql.VarChar(20), status)
    .query(`INSERT INTO catalog.category (name, description, status)
            OUTPUT INSERTED.category_id AS id VALUES (@name, @description, @status)`);
  return r.recordset[0].id;
}

async function update(id, { name, description, status }) {
  const r = await (await request())
    .input('id', sql.Int, id)
    .input('name', sql.NVarChar(100), name)
    .input('description', sql.NVarChar(sql.MAX), description ?? null)
    .input('status', sql.VarChar(20), status)
    .query(`UPDATE catalog.category SET name = @name, description = @description, status = @status
            WHERE category_id = @id`);
  return r.rowsAffected[0] > 0;
}

module.exports = { findAllActive, findActiveById, adminList, exists, create, update };

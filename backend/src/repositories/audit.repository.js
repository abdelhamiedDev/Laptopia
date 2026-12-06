// NFR-10: record security-relevant admin actions (actor, time, action, record)
// without sensitive data (never passwords or tokens).
const { sql, request } = require('../config/db');

async function record(adminUserId, action, affectedRecord, tx) {
  await (await request(tx))
    .input('adminId', sql.Int, adminUserId)
    .input('action', sql.VarChar(100), action.slice(0, 100))
    .input('affected', sql.VarChar(100), affectedRecord ? String(affectedRecord).slice(0, 100) : null)
    .query(`INSERT INTO admin.audit_log (admin_user_id, action, affected_record)
            VALUES (@adminId, @action, @affected)`);
}

async function list({ limit = 200 } = {}) {
  const r = await (await request())
    .input('limit', sql.Int, limit)
    .query(`SELECT TOP (@limit) a.audit_id AS id, u.username, u.role, a.action,
                   a.affected_record AS affectedRecord, a.created_at AS createdAt
            FROM admin.audit_log a JOIN admin.admin_user u ON u.admin_user_id = a.admin_user_id
            ORDER BY a.audit_id DESC`);
  return r.recordset;
}

module.exports = { record, list };

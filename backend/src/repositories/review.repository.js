const { sql, request } = require('../config/db');

// Only APPROVED reviews are public. We show the reviewer's first name only (privacy).
async function listApproved(productId) {
  const r = await (await request())
    .input('productId', sql.Int, productId)
    .query(`SELECT r.review_id AS id, r.rating, r.comment, r.created_at AS createdAt,
                   LEFT(c.full_name, CHARINDEX(' ', c.full_name + ' ') - 1) AS reviewerName
            FROM sales.review r JOIN customers.customer c ON c.customer_id = r.customer_id
            WHERE r.product_id = @productId AND r.moderation_status = 'APPROVED'
            ORDER BY r.review_id DESC`);
  return r.recordset;
}

async function findByCustomerAndProduct(customerId, productId) {
  const r = await (await request())
    .input('customerId', sql.Int, customerId)
    .input('productId', sql.Int, productId)
    .query(`SELECT review_id AS id, rating, comment, moderation_status AS status
            FROM sales.review WHERE customer_id = @customerId AND product_id = @productId`);
  return r.recordset[0] || null;
}

async function create({ customerId, productId, rating, comment }) {
  await (await request())
    .input('customerId', sql.Int, customerId)
    .input('productId', sql.Int, productId)
    .input('rating', sql.TinyInt, rating)
    .input('comment', sql.NVarChar(sql.MAX), comment ?? null)
    .query(`INSERT INTO sales.review (customer_id, product_id, rating, comment)
            VALUES (@customerId, @productId, @rating, @comment)`);
}

async function adminList(status) {
  const r = await (await request())
    .input('status', sql.VarChar(20), status ?? null)
    .query(`SELECT TOP 200 r.review_id AS id, r.rating, r.comment, r.moderation_status AS status,
                   r.created_at AS createdAt, c.full_name AS customerName, p.product_id AS productId,
                   p.name AS productName
            FROM sales.review r
            JOIN customers.customer c ON c.customer_id = r.customer_id
            JOIN catalog.product p ON p.product_id = r.product_id
            WHERE @status IS NULL OR r.moderation_status = @status
            ORDER BY r.review_id DESC`);
  return r.recordset;
}

async function setStatus(id, status, tx) {
  const r = await (await request(tx))
    .input('id', sql.Int, id)
    .input('status', sql.VarChar(20), status)
    .query(`UPDATE sales.review SET moderation_status = @status WHERE review_id = @id`);
  return r.rowsAffected[0] > 0;
}

module.exports = { listApproved, findByCustomerAndProduct, create, adminList, setStatus };

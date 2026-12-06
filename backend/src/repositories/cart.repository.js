const { sql, request } = require('../config/db');

// A cart belongs EITHER to a customer (customerId) OR to a guest browser
// (sessionKey) - see CK_cart_owner in the schema.
function ownerFilter(req, owner) {
  if (owner.customerId) {
    req.input('customerId', sql.Int, owner.customerId);
    return 'customer_id = @customerId';
  }
  req.input('sessionKey', sql.VarChar(100), owner.sessionKey);
  return 'session_key = @sessionKey AND customer_id IS NULL';
}

async function findCartId(owner, tx) {
  const req = await request(tx);
  const where = ownerFilter(req, owner);
  const r = await req.query(`SELECT cart_id AS id FROM shopping.cart WHERE ${where}`);
  return r.recordset[0]?.id ?? null;
}

async function createCart(owner, tx) {
  const r = await (await request(tx))
    .input('customerId', sql.Int, owner.customerId ?? null)
    .input('sessionKey', sql.VarChar(100), owner.customerId ? null : owner.sessionKey)
    .query(`INSERT INTO shopping.cart (customer_id, session_key)
            OUTPUT INSERTED.cart_id AS id VALUES (@customerId, @sessionKey)`);
  return r.recordset[0].id;
}

async function findOrCreateCartId(owner, tx) {
  return (await findCartId(owner, tx)) ?? createCart(owner, tx);
}

// Cart lines joined with the CURRENT product data (price, stock, active).
async function getItems(cartId, tx) {
  const r = await (await request(tx))
    .input('cartId', sql.Int, cartId)
    .query(`
      SELECT ci.product_id AS productId,
             ci.quantity,
             ci.captured_unit_price AS capturedUnitPrice,
             p.name, p.brand, p.sku, p.price, p.stock_qty AS stockQty,
             c.name AS categoryName,
             CAST(CASE WHEN p.active_status = 1 AND c.status = 'ACTIVE' THEN 1 ELSE 0 END AS BIT) AS purchasable,
             (SELECT TOP 1 i.image_url FROM catalog.product_image i
               WHERE i.product_id = p.product_id ORDER BY i.is_primary DESC, i.sort_order) AS imageUrl
      FROM shopping.cart_item ci
      JOIN catalog.product p ON p.product_id = ci.product_id
      JOIN catalog.category c ON c.category_id = p.category_id
      WHERE ci.cart_id = @cartId
      ORDER BY ci.cart_item_id`);
  return r.recordset;
}

async function getQuantity(cartId, productId) {
  const r = await (await request())
    .input('cartId', sql.Int, cartId)
    .input('productId', sql.Int, productId)
    .query(`SELECT quantity FROM shopping.cart_item WHERE cart_id = @cartId AND product_id = @productId`);
  return r.recordset[0]?.quantity ?? 0;
}

// Insert the line, or update it if the product is already in the cart.
// The price is "captured" now, so we can tell the customer later if it changed.
async function setItem(cartId, productId, quantity, unitPrice, tx) {
  await (await request(tx))
    .input('cartId', sql.Int, cartId)
    .input('productId', sql.Int, productId)
    .input('quantity', sql.Int, quantity)
    .input('price', sql.Decimal(10, 2), unitPrice)
    .query(`
      UPDATE shopping.cart_item SET quantity = @quantity, captured_unit_price = @price
      WHERE cart_id = @cartId AND product_id = @productId;

      IF @@ROWCOUNT = 0
        INSERT INTO shopping.cart_item (cart_id, product_id, quantity, captured_unit_price)
        VALUES (@cartId, @productId, @quantity, @price);

      UPDATE shopping.cart SET updated_at = SYSDATETIME() WHERE cart_id = @cartId;`);
}

async function removeItem(cartId, productId) {
  const r = await (await request())
    .input('cartId', sql.Int, cartId)
    .input('productId', sql.Int, productId)
    .query(`DELETE FROM shopping.cart_item WHERE cart_id = @cartId AND product_id = @productId`);
  return r.rowsAffected[0] > 0;
}

async function clear(cartId, tx) {
  await (await request(tx))
    .input('cartId', sql.Int, cartId)
    .query(`DELETE FROM shopping.cart_item WHERE cart_id = @cartId`);
}

// cart_item rows are removed automatically: FK ... ON DELETE CASCADE
async function deleteCart(cartId, tx) {
  await (await request(tx))
    .input('cartId', sql.Int, cartId)
    .query(`DELETE FROM shopping.cart WHERE cart_id = @cartId`);
}

module.exports = { findCartId, findOrCreateCartId, getItems, getQuantity, setItem, removeItem, clear, deleteCart };

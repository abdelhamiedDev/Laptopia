const { sql, getPool, request } = require('../config/db');

// A product is visible in the store only if BOTH the product and its
// category are active (FR-05, FR-08). We reuse this condition everywhere.
const VISIBLE = `p.active_status = 1 AND c.status = 'ACTIVE'`;

// ORDER BY cannot be a SQL parameter, so we NEVER put user input in it.
// Instead the user picks a key, and we look the SQL up in this whitelist.
// Each sort ends with a unique column (product_id) as a tie-breaker, so the
// order is always stable and pagination never shows a product twice.
const SORTS = {
  newest: 'p.product_id DESC',
  price_asc: 'p.price ASC, p.product_id DESC',
  price_desc: 'p.price DESC, p.product_id DESC',
  name: 'p.name ASC, p.product_id DESC',
};

// In LIKE, the characters % _ [ are wildcards. Wrapping them in [ ]
// makes them literal, so searching "100%" really searches for "100%".
function escapeLike(text) {
  return text.replace(/[%_[]/g, '[$&]');
}

/**
 * FR-05 / FR-06 / FR-07: search, filter, sort and paginate products.
 * Every value from the user goes through request.input(...) = a PARAMETER.
 * SQL Server receives the value separately from the SQL text, so it can
 * never be executed as SQL. This is what prevents SQL Injection.
 */
async function search({ q, categoryId, brand, minPrice, maxPrice, sort = 'newest', page = 1, pageSize = 12 }) {
  const pool = await getPool();
  const request = pool.request()
    .input('q', sql.NVarChar(102), q ? `%${escapeLike(q)}%` : null)
    .input('categoryId', sql.Int, categoryId ?? null)
    .input('brand', sql.NVarChar(100), brand ?? null)
    .input('minPrice', sql.Decimal(10, 2), minPrice ?? null)
    .input('maxPrice', sql.Decimal(10, 2), maxPrice ?? null)
    .input('offset', sql.Int, (page - 1) * pageSize)
    .input('pageSize', sql.Int, pageSize);

  // "@x IS NULL OR ..." = the filter is applied only if the user sent it.
  // COUNT(*) OVER() returns the total number of matches on every row,
  // so we get the page AND the total for pagination in one query.
  const result = await request.query(`
    SELECT p.product_id  AS id,
           p.name,
           p.brand,
           p.price,
           p.stock_qty   AS stockQty,
           c.category_id AS categoryId,
           c.name        AS categoryName,
           (SELECT TOP 1 i.image_url
              FROM catalog.product_image i
             WHERE i.product_id = p.product_id
             ORDER BY i.is_primary DESC, i.sort_order) AS imageUrl,
           COUNT(*) OVER () AS totalCount
    FROM catalog.product p
    JOIN catalog.category c ON c.category_id = p.category_id
    WHERE ${VISIBLE}
      AND (@q IS NULL OR p.name LIKE @q OR p.brand LIKE @q OR p.description LIKE @q)
      AND (@categoryId IS NULL OR p.category_id = @categoryId)
      AND (@brand IS NULL OR p.brand = @brand)
      AND (@minPrice IS NULL OR p.price >= @minPrice)
      AND (@maxPrice IS NULL OR p.price <= @maxPrice)
    ORDER BY ${SORTS[sort]}
    OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY;
  `);

  const rows = result.recordset;
  const total = rows.length ? rows[0].totalCount : 0;
  return {
    items: rows.map(({ totalCount, ...product }) => ({ ...product, inStock: product.stockQty > 0 })),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  };
}

// Distinct brands of visible products, for the "Brand" filter dropdown.
async function findBrands() {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT DISTINCT p.brand
    FROM catalog.product p
    JOIN catalog.category c ON c.category_id = p.category_id
    WHERE ${VISIBLE} AND p.brand IS NOT NULL
    ORDER BY p.brand;
  `);
  return result.recordset.map((row) => row.brand);
}

// FR-05 / FR-08: one visible product with its images and approved-review rating.
// Returns null if it does not exist or is inactive.
async function findVisibleById(id) {
  const pool = await getPool();
  // One request can run several SELECTs; we get one recordset per SELECT.
  const result = await pool.request()
    .input('id', sql.Int, id)
    .query(`
      SELECT p.product_id  AS id,
             p.name,
             p.brand,
             p.description,
             p.price,
             p.sku,
             p.stock_qty   AS stockQty,
             c.category_id AS categoryId,
             c.name        AS categoryName
      FROM catalog.product p
      JOIN catalog.category c ON c.category_id = p.category_id
      WHERE p.product_id = @id AND ${VISIBLE};

      SELECT image_url AS url, is_primary AS isPrimary
      FROM catalog.product_image
      WHERE product_id = @id
      ORDER BY is_primary DESC, sort_order;

      SELECT COUNT(*) AS reviewCount,
             CAST(AVG(CAST(rating AS DECIMAL(3,2))) AS DECIMAL(3,2)) AS averageRating
      FROM sales.review
      WHERE product_id = @id AND moderation_status = 'APPROVED';
    `);

  const [products, images, [rating]] = result.recordsets;
  if (products.length === 0) return null;

  const product = products[0];
  return {
    ...product,
    inStock: product.stockQty > 0,
    images,
    rating: { average: rating.averageRating, count: rating.reviewCount },
  };
}

// FR-08: a product can be added to the cart only if it is visible.
async function findPurchasable(id) {
  const r = await (await request())
    .input('id', sql.Int, id)
    .query(`SELECT p.product_id AS id, p.name, p.price, p.stock_qty AS stockQty
            FROM catalog.product p JOIN catalog.category c ON c.category_id = p.category_id
            WHERE p.product_id = @id AND ${VISIBLE}`);
  return r.recordset[0] || null;
}

/**
 * FR-11 / FR-21 + SRS risk R-02 (overselling): take `quantity` out of stock
 * ATOMICALLY. The WHERE stock_qty >= @qty check and the subtraction happen in
 * ONE statement, so two customers buying the last laptop at the same moment
 * cannot both succeed. Returns the product's CURRENT name and price (used for
 * the order), or null if there is not enough stock or it became inactive.
 */
async function reserveStock(productId, quantity, tx) {
  const r = await (await request(tx))
    .input('id', sql.Int, productId)
    .input('qty', sql.Int, quantity)
    .query(`
      UPDATE p SET p.stock_qty = p.stock_qty - @qty
      OUTPUT INSERTED.name, INSERTED.price
      FROM catalog.product p
      JOIN catalog.category c ON c.category_id = p.category_id
      WHERE p.product_id = @id AND p.stock_qty >= @qty AND ${VISIBLE}`);
  return r.recordset[0] || null;
}

/* ------------------------- Admin (staff) functions ------------------------- */

// All products, including inactive ones.
async function adminList({ q, categoryId, status, lowStock }) {
  const r = await (await request())
    .input('q', sql.NVarChar(102), q ? `%${escapeLike(q)}%` : null)
    .input('categoryId', sql.Int, categoryId ?? null)
    .input('active', sql.Bit, status === undefined ? null : status === 'ACTIVE')
    .input('lowStock', sql.Int, lowStock ?? null)
    .query(`
      SELECT p.product_id AS id, p.name, p.brand, p.sku, p.price, p.stock_qty AS stockQty,
             p.active_status AS active, p.description, c.category_id AS categoryId, c.name AS categoryName,
             (SELECT TOP 1 i.image_url FROM catalog.product_image i
               WHERE i.product_id = p.product_id ORDER BY i.is_primary DESC, i.sort_order) AS imageUrl
      FROM catalog.product p JOIN catalog.category c ON c.category_id = p.category_id
      WHERE (@q IS NULL OR p.name LIKE @q OR p.sku LIKE @q OR p.brand LIKE @q)
        AND (@categoryId IS NULL OR p.category_id = @categoryId)
        AND (@active IS NULL OR p.active_status = @active)
        AND (@lowStock IS NULL OR p.stock_qty <= @lowStock)
      ORDER BY p.product_id DESC`);
  return r.recordset;
}

async function adminFindById(id) {
  const r = await (await request())
    .input('id', sql.Int, id)
    .query(`
      SELECT p.product_id AS id, p.name, p.brand, p.sku, p.price, p.stock_qty AS stockQty,
             p.active_status AS active, p.description, p.category_id AS categoryId
      FROM catalog.product p WHERE p.product_id = @id;

      SELECT image_url AS url FROM catalog.product_image WHERE product_id = @id
      ORDER BY is_primary DESC, sort_order;`);
  const product = r.recordsets[0][0];
  if (!product) return null;
  return { ...product, images: r.recordsets[1].map((i) => i.url) };
}

function productInputs(req, p) {
  return req
    .input('categoryId', sql.Int, p.categoryId)
    .input('name', sql.NVarChar(150), p.name)
    .input('brand', sql.NVarChar(100), p.brand ?? null)
    .input('description', sql.NVarChar(sql.MAX), p.description ?? null)
    .input('price', sql.Decimal(10, 2), p.price)
    .input('sku', sql.VarChar(50), p.sku);
}

async function create(p, tx) {
  const r = await productInputs(await request(tx), p)
    .input('stockQty', sql.Int, p.stockQty)
    .input('active', sql.Bit, p.active)
    .query(`INSERT INTO catalog.product (category_id, name, brand, description, price, sku, stock_qty, active_status)
            OUTPUT INSERTED.product_id AS id
            VALUES (@categoryId, @name, @brand, @description, @price, @sku, @stockQty, @active)`);
  return r.recordset[0].id;
}

async function update(id, p, tx) {
  const r = await productInputs(await request(tx), p)
    .input('id', sql.Int, id)
    .query(`UPDATE catalog.product
            SET category_id = @categoryId, name = @name, brand = @brand, description = @description,
                price = @price, sku = @sku
            WHERE product_id = @id`);
  return r.rowsAffected[0] > 0;
}

async function setActive(id, active) {
  const r = await (await request())
    .input('id', sql.Int, id)
    .input('active', sql.Bit, active)
    .query(`UPDATE catalog.product SET active_status = @active WHERE product_id = @id`);
  return r.rowsAffected[0] > 0;
}

async function setStock(id, stockQty) {
  const r = await (await request())
    .input('id', sql.Int, id)
    .input('stockQty', sql.Int, stockQty)
    .query(`UPDATE catalog.product SET stock_qty = @stockQty WHERE product_id = @id`);
  return r.rowsAffected[0] > 0;
}

// Replace the whole image list. The first URL becomes the primary image.
async function replaceImages(productId, urls, tx) {
  await (await request(tx))
    .input('id', sql.Int, productId)
    .query(`DELETE FROM catalog.product_image WHERE product_id = @id`);
  for (let i = 0; i < urls.length; i++) {
    await (await request(tx))
      .input('id', sql.Int, productId)
      .input('url', sql.VarChar(500), urls[i])
      .input('sort', sql.Int, i + 1)
      .input('primary', sql.Bit, i === 0)
      .query(`INSERT INTO catalog.product_image (product_id, image_url, sort_order, is_primary)
              VALUES (@id, @url, @sort, @primary)`);
  }
}

module.exports = {
  SORTS,
  search,
  findBrands,
  findVisibleById,
  findPurchasable,
  reserveStock,
  adminList,
  adminFindById,
  create,
  update,
  setActive,
  setStock,
  replaceImages,
};

// FR-20 / FR-21 / FR-22: staff manage products, categories and stock.
// Every change is written to the audit log (NFR-10).
const { withTransaction } = require('../../config/db');
const productRepository = require('../../repositories/product.repository');
const categoryRepository = require('../../repositories/category.repository');
const auditRepository = require('../../repositories/audit.repository');
const HttpError = require('../../utils/httpError');
const { toInt, toNumber, toText, toEnum, toBool, toUrl } = require('../../utils/validate');

const idParam = (req) => toInt(req.params.id, 'id', { min: 1, required: true });

/* -------------------------------- Products -------------------------------- */

// GET /api/admin/products?q=&categoryId=&status=ACTIVE|INACTIVE&lowStock=3
async function listProducts(req, res) {
  res.json(
    await productRepository.adminList({
      q: toText(req.query.q, 'q', { maxLength: 100 }),
      categoryId: toInt(req.query.categoryId, 'categoryId', { min: 1 }),
      status: toEnum(req.query.status, 'status', ['ACTIVE', 'INACTIVE'], { required: false }),
      lowStock: toInt(req.query.lowStock, 'lowStock', { min: 0 }),
    }),
  );
}

async function getProduct(req, res) {
  const product = await productRepository.adminFindById(idParam(req));
  if (!product) throw new HttpError(404, 'Product not found');
  res.json(product);
}

async function readProduct(body = {}) {
  const product = {
    categoryId: toInt(body.categoryId, 'Category', { min: 1, required: true }),
    name: toText(body.name, 'Name', { maxLength: 150, required: true }),
    brand: toText(body.brand, 'Brand', { maxLength: 100 }),
    description: toText(body.description, 'Description', { maxLength: 4000 }),
    price: toNumber(body.price, 'Price', { min: 0, max: 99999999, required: true }),
    sku: toText(body.sku, 'SKU', { maxLength: 50, required: true }).toUpperCase(),
    images: (Array.isArray(body.images) ? body.images : []).filter(Boolean).slice(0, 8).map((u, i) => toUrl(u, `Image ${i + 1}`)),
  };
  if (!(await categoryRepository.exists(product.categoryId))) throw new HttpError(400, 'Category does not exist');
  return product;
}

// POST /api/admin/products
async function createProduct(req, res) {
  const product = await readProduct(req.body);
  product.stockQty = toInt(req.body?.stockQty, 'Stock', { min: 0, max: 100000 }) ?? 0;
  product.active = toBool(req.body?.active, 'active', { required: false }) ?? true;

  const id = await withTransaction(async (tx) => {
    const newId = await productRepository.create(product, tx);
    await productRepository.replaceImages(newId, product.images, tx);
    await auditRepository.record(req.staff.id, 'PRODUCT_CREATED', `product #${newId} ${product.sku}`, tx);
    return newId;
  });
  res.status(201).json(await productRepository.adminFindById(id));
}

// PUT /api/admin/products/:id   (details + price + images; stock has its own route)
async function updateProduct(req, res) {
  const id = idParam(req);
  const before = await productRepository.adminFindById(id);
  if (!before) throw new HttpError(404, 'Product not found');
  const product = await readProduct(req.body);

  await withTransaction(async (tx) => {
    await productRepository.update(id, product, tx);
    await productRepository.replaceImages(id, product.images, tx);
    // A price change is security-relevant (risk R-04): log the old and new value.
    const action = before.price !== product.price ? 'PRODUCT_PRICE_CHANGED' : 'PRODUCT_UPDATED';
    const detail = before.price !== product.price ? ` ${before.price} -> ${product.price}` : '';
    await auditRepository.record(req.staff.id, action, `product #${id}${detail}`, tx);
  });
  res.json(await productRepository.adminFindById(id));
}

// PATCH /api/admin/products/:id/status  { active }   (deactivate instead of delete:
// old orders still point to the product, so we never DELETE it)
async function setProductStatus(req, res) {
  const id = idParam(req);
  const active = toBool(req.body?.active, 'active');
  if (!(await productRepository.setActive(id, active))) throw new HttpError(404, 'Product not found');
  await auditRepository.record(req.staff.id, active ? 'PRODUCT_ACTIVATED' : 'PRODUCT_DEACTIVATED', `product #${id}`);
  res.json(await productRepository.adminFindById(id));
}

// PATCH /api/admin/products/:id/stock  { stockQty }   (FR-21 Manage Inventory)
async function setStock(req, res) {
  const id = idParam(req);
  const before = await productRepository.adminFindById(id);
  if (!before) throw new HttpError(404, 'Product not found');
  const stockQty = toInt(req.body?.stockQty, 'Stock', { min: 0, max: 100000, required: true });
  await productRepository.setStock(id, stockQty);
  await auditRepository.record(req.staff.id, 'STOCK_UPDATED', `product #${id} ${before.stockQty} -> ${stockQty}`);
  res.json(await productRepository.adminFindById(id));
}

/* ------------------------------- Categories ------------------------------- */

async function listCategories(req, res) {
  res.json(await categoryRepository.adminList());
}

function readCategory(body = {}) {
  return {
    name: toText(body.name, 'Name', { maxLength: 100, required: true }),
    description: toText(body.description, 'Description', { maxLength: 2000 }),
    status: toEnum(body.status, 'status', ['ACTIVE', 'INACTIVE'], { required: false }) ?? 'ACTIVE',
  };
}

async function createCategory(req, res) {
  const category = readCategory(req.body);
  const id = await categoryRepository.create(category);
  await auditRepository.record(req.staff.id, 'CATEGORY_CREATED', `category #${id} ${category.name}`);
  res.status(201).json({ id, ...category });
}

async function updateCategory(req, res) {
  const id = idParam(req);
  const category = readCategory(req.body);
  if (!(await categoryRepository.update(id, category))) throw new HttpError(404, 'Category not found');
  await auditRepository.record(req.staff.id, 'CATEGORY_UPDATED', `category #${id} ${category.status}`);
  res.json({ id, ...category });
}

module.exports = {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  setProductStatus,
  setStock,
  listCategories,
  createCategory,
  updateCategory,
};

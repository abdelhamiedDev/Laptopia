const productRepository = require('../repositories/product.repository');
const HttpError = require('../utils/httpError');
const { toInt, toNumber, toText } = require('../utils/validate');

// GET /api/products?q=dell&categoryId=1&brand=HP&minPrice=1000&maxPrice=5000&sort=price_asc&page=1
async function list(req, res) {
  const query = req.query;

  const sort = query.sort || 'newest';
  if (!productRepository.SORTS[sort]) {
    throw new HttpError(400, `sort must be one of: ${Object.keys(productRepository.SORTS).join(', ')}`);
  }

  const filters = {
    q: toText(query.q, 'q', { maxLength: 100 }),
    categoryId: toInt(query.categoryId, 'categoryId', { min: 1 }),
    brand: toText(query.brand, 'brand', { maxLength: 100 }),
    minPrice: toNumber(query.minPrice, 'minPrice', { min: 0 }),
    maxPrice: toNumber(query.maxPrice, 'maxPrice', { min: 0 }),
    sort,
    page: toInt(query.page, 'page', { min: 1 }) ?? 1,
    pageSize: toInt(query.pageSize, 'pageSize', { min: 1, max: 50 }) ?? 12,
  };

  if (filters.minPrice !== undefined && filters.maxPrice !== undefined && filters.minPrice > filters.maxPrice) {
    throw new HttpError(400, 'minPrice cannot be greater than maxPrice');
  }

  res.json(await productRepository.search(filters));
}

// GET /api/products/brands
async function brands(req, res) {
  res.json(await productRepository.findBrands());
}

// GET /api/products/:id
async function getById(req, res) {
  const id = toInt(req.params.id, 'id', { min: 1, required: true });
  const product = await productRepository.findVisibleById(id);
  if (!product) throw new HttpError(404, 'Product not found');
  res.json(product);
}

module.exports = { list, brands, getById };

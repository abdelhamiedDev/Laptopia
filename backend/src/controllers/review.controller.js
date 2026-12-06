// FR-24: product ratings and reviews.
const productRepository = require('../repositories/product.repository');
const reviewRepository = require('../repositories/review.repository');
const orderRepository = require('../repositories/order.repository');
const HttpError = require('../utils/httpError');
const { toInt, toText } = require('../utils/validate');

const productId = (req) => toInt(req.params.id, 'product id', { min: 1, required: true });

// GET /api/products/:id/reviews
async function list(req, res) {
  res.json(await reviewRepository.listApproved(productId(req)));
}

// GET /api/products/:id/reviews/eligibility  (requireCustomer)
// "Verify Purchase Eligibility" use case: tells the page whether to show the form.
async function eligibility(req, res) {
  const id = productId(req);
  const existing = await reviewRepository.findByCustomerAndProduct(req.customer.id, id);
  if (existing) return res.json({ canReview: false, reason: 'You already reviewed this product', review: existing });
  const purchased = await orderRepository.hasDeliveredProduct(req.customer.id, id);
  res.json({
    canReview: purchased,
    reason: purchased ? null : 'You can review a product after it has been delivered to you',
  });
}

// POST /api/products/:id/reviews  { rating, comment }  (requireCustomer)
async function create(req, res) {
  const id = productId(req);
  const rating = toInt(req.body?.rating, 'Rating', { min: 1, max: 5, required: true });
  const comment = toText(req.body?.comment, 'Comment', { maxLength: 2000 });

  if (!(await productRepository.findVisibleById(id))) throw new HttpError(404, 'Product not found');
  if (!(await orderRepository.hasDeliveredProduct(req.customer.id, id))) {
    throw new HttpError(403, 'You can only review products that were delivered to you');
  }
  if (await reviewRepository.findByCustomerAndProduct(req.customer.id, id)) {
    throw new HttpError(409, 'You already reviewed this product');
  }
  await reviewRepository.create({ customerId: req.customer.id, productId: id, rating, comment });
  // Moderation rule: the review is PENDING until staff approve it.
  res.status(201).json({ message: 'Thank you! Your review will appear after moderation.' });
}

module.exports = { list, eligibility, create };

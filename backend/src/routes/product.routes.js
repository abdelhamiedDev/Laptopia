const { Router } = require('express');
const controller = require('../controllers/product.controller');
const reviews = require('../controllers/review.controller');
const { requireCustomer } = require('../middleware/auth');

const router = Router();

router.get('/', controller.list); // GET /api/products
router.get('/brands', controller.brands); // GET /api/products/brands
// ORDER MATTERS: '/:id' matches ANY word, so if it came before '/brands',
// a request to /brands would be treated as a product with id "brands".
router.get('/:id', controller.getById); // GET /api/products/5

router.get('/:id/reviews', reviews.list);
router.get('/:id/reviews/eligibility', requireCustomer, reviews.eligibility);
router.post('/:id/reviews', requireCustomer, reviews.create);

module.exports = router;

// ROUTES = map a URL + HTTP method to a controller function.
// This router is mounted at /api/categories in app.js.
const { Router } = require('express');
const controller = require('../controllers/category.controller');

const router = Router();

router.get('/', controller.list); // GET /api/categories
router.get('/:id', controller.getById); // GET /api/categories/3

module.exports = router;

// Staff routes, mounted at /api/admin.
// requireStaff(...ROLES.X) = FR-04 / FR-22 role-based permissions.
//
// | Role             | What it can do                                              |
// |------------------|-------------------------------------------------------------|
// | ADMINISTRATOR    | everything                                                  |
// | STORE_STAFF      | catalog, stock, prices, order status, reports, reviews      |
// | CUSTOMER_SUPPORT | read orders (look-up), support messages                     |
const express = require('express');
const { Router } = express;
const auth = require('../controllers/auth.controller');
const uploads = require('../controllers/admin/upload.controller');
const catalog = require('../controllers/admin/catalog.controller');
const ops = require('../controllers/admin/operations.controller');
const staff = require('../controllers/admin/staff.controller');
const { requireStaff, ROLES } = require('../middleware/auth');

const router = Router();
const any = requireStaff(...ROLES.ALL_STAFF);
const catalogRoles = requireStaff(...ROLES.CATALOG);
const supportRoles = requireStaff(...ROLES.SUPPORT);
const adminOnly = requireStaff(...ROLES.ADMIN_ONLY);

router.post('/auth/login', auth.staffLogin);
router.get('/me', any, staff.me);
router.get('/dashboard', any, ops.dashboard);

// Catalog & inventory
router.get('/products', catalogRoles, catalog.listProducts);
router.get('/products/:id', catalogRoles, catalog.getProduct);
router.post('/products', catalogRoles, catalog.createProduct);
router.put('/products/:id', catalogRoles, catalog.updateProduct);
router.patch('/products/:id/status', catalogRoles, catalog.setProductStatus);
router.patch('/products/:id/stock', catalogRoles, catalog.setStock);
// Image upload: express.raw() gives the file bytes as a Buffer in req.body.
// The permission check runs FIRST, so strangers cannot even send 3 MB to us.
router.post(
  '/uploads',
  catalogRoles,
  express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: '3mb' }),
  uploads.uploadImage,
);
router.get('/categories', catalogRoles, catalog.listCategories);
router.post('/categories', catalogRoles, catalog.createCategory);
router.put('/categories/:id', catalogRoles, catalog.updateCategory);

// Orders: everyone can look up, only catalog roles change the status
router.get('/orders', any, ops.listOrders);
router.get('/orders/:id', any, ops.getOrder);
router.patch('/orders/:id/status', catalogRoles, ops.setOrderStatus);

// Reports
router.get('/reports/sales', catalogRoles, ops.salesReport);
router.get('/reports/sales.csv', catalogRoles, ops.salesReportCsv);

// Reviews moderation
router.get('/reviews', catalogRoles, ops.listReviews);
router.patch('/reviews/:id', catalogRoles, ops.moderateReview);

// Support messages
router.get('/support', supportRoles, ops.listMessages);
router.patch('/support/:id', supportRoles, ops.setMessageStatus);

// Notifications (delivery failures, retry)
router.get('/notifications', catalogRoles, ops.listNotifications);
router.post('/notifications/:id/retry', catalogRoles, ops.retryNotification);

// Staff accounts & audit log
router.get('/staff', adminOnly, staff.list);
router.post('/staff', adminOnly, staff.create);
router.patch('/staff/:id', adminOnly, staff.update);
router.get('/audit-log', adminOnly, staff.auditLog);

module.exports = router;

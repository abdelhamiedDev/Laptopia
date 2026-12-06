// Customer-facing routes: auth, account, cart, checkout, orders, support.
// The middleware in each line runs BEFORE the controller:
//   requireCustomer  -> must be logged in
//   optionalCustomer -> guest or customer (sets req.customer if logged in)
const { Router } = require('express');
const auth = require('../controllers/auth.controller');
const account = require('../controllers/account.controller');
const cart = require('../controllers/cart.controller');
const orders = require('../controllers/order.controller');
const support = require('../controllers/support.controller');
const { requireCustomer, optionalCustomer } = require('../middleware/auth');

const router = Router();

// Auth (FR-01, FR-02, FR-03)
router.post('/auth/register', auth.register);
router.post('/auth/login', auth.login);
router.post('/auth/forgot-password', auth.forgotPassword);
router.post('/auth/reset-password', auth.resetPassword);

// Account: profile, password, addresses, order history
router.get('/account/me', requireCustomer, account.getProfile);
router.put('/account/me', requireCustomer, account.updateProfile);
router.put('/account/password', requireCustomer, account.changePassword);
router.get('/account/addresses', requireCustomer, account.listAddresses);
router.post('/account/addresses', requireCustomer, account.createAddress);
router.put('/account/addresses/:id', requireCustomer, account.updateAddress);
router.delete('/account/addresses/:id', requireCustomer, account.deleteAddress);
router.post('/account/addresses/:id/default', requireCustomer, account.setDefaultAddress);
router.get('/account/orders', requireCustomer, orders.listMine);

// Cart (FR-09, FR-10)
router.get('/cart', optionalCustomer, cart.get);
router.post('/cart/items', optionalCustomer, cart.addItem);
router.put('/cart/items/:productId', optionalCustomer, cart.setQuantity);
router.delete('/cart/items/:productId', optionalCustomer, cart.removeItem);
router.post('/cart/merge', requireCustomer, cart.merge);

// Checkout & orders (FR-11 ... FR-17)
router.get('/checkout/options', orders.options);
router.post('/checkout/preview', optionalCustomer, orders.preview);
router.post('/orders', optionalCustomer, orders.place);
router.get('/orders/:id', optionalCustomer, orders.get);
router.post('/orders/:id/cancel', optionalCustomer, orders.cancel);
router.post('/orders/:id/pay', optionalCustomer, orders.pay);

// Payment gateway callback (FR-15, FR-16) - no login: it is verified by signature
router.post('/payments/webhook', orders.webhook);

// Support (FR-25)
router.post('/support', optionalCustomer, support.create);

module.exports = router;

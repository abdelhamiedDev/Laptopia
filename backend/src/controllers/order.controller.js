const settings = require('../config/settings');
const orderService = require('../services/order.service');
const cartService = require('../services/cart.service');
const paymentService = require('../services/payment.service');
const orderRepository = require('../repositories/order.repository');
const { readAddress } = require('./account.controller');
const { toInt, toNumber, toEmail, toPhone, toEnum, toBool } = require('../utils/validate');

const SHIPPING = Object.keys(settings.shippingMethods);
const PAYMENT = Object.keys(settings.paymentMethods);

// POST /api/checkout/preview  { shippingMethod }        (FR-10, FR-13)
async function preview(req, res) {
  const method = toEnum(req.body?.shippingMethod, 'shippingMethod', SHIPPING, { required: false }) ?? 'STANDARD';
  res.json(await orderService.preview(cartService.ownerFrom(req), method));
}

// POST /api/orders                                       (FR-12, FR-14)
async function place(req, res) {
  const body = req.body ?? {};
  const addressId = toInt(body.addressId, 'addressId', { min: 1 });
  const input = {
    // a logged-in customer's email comes from the account; a guest must type it
    contactEmail: req.customer ? req.customer.email : toEmail(body.contactEmail, 'Email'),
    contactPhone: toPhone(body.contactPhone, 'Phone', { required: !req.customer }) ?? req.customer?.phone,
    addressId,
    address: addressId ? undefined : readAddress(body.address),
    saveAddress: toBool(body.saveAddress, 'saveAddress', { required: false }) ?? false,
    shippingMethod: toEnum(body.shippingMethod, 'shippingMethod', SHIPPING),
    paymentMethod: toEnum(body.paymentMethod, 'paymentMethod', PAYMENT),
    expectedTotal: toNumber(body.expectedTotal, 'expectedTotal', { min: 0 }),
  };
  const result = await orderService.placeOrder({ owner: cartService.ownerFrom(req), customer: req.customer, input });
  res.status(201).json(result);
}

// Guests prove access with the order's email, sent in the X-Order-Email header.
// (A header, not ?email=..., because URLs end up in browser history and server
// logs - personal data should not, NFR-05.)
const viewer = (req) => ({
  customer: req.customer,
  email: toEmail(req.headers['x-order-email'], 'email', { required: false }),
});
const orderId = (req) => toInt(req.params.id, 'order id', { min: 1, required: true });

// GET /api/orders/:id                                    (FR-17)
async function get(req, res) {
  res.json(await orderService.getForViewer(orderId(req), viewer(req)));
}

// POST /api/orders/:id/cancel
async function cancel(req, res) {
  res.json(await orderService.cancelByViewer(orderId(req), viewer(req)));
}

// POST /api/orders/:id/pay  { paymentMethod }            (retry after a failed payment)
async function pay(req, res) {
  const method = toEnum(req.body?.paymentMethod, 'paymentMethod', PAYMENT);
  res.json(await orderService.payAgain(orderId(req), viewer(req), method));
}

// GET /api/account/orders                                (FR-17)
async function listMine(req, res) {
  res.json(await orderRepository.listByCustomer(req.customer.id));
}

// POST /api/payments/webhook   - called by the payment gateway
async function webhook(req, res) {
  await paymentService.handleWebhook(req.rawBody?.toString('utf8'), req.headers['x-signature']);
  res.json({ received: true });
}

// GET /api/checkout/options - shipping & payment choices for the checkout page
async function options(req, res) {
  res.json({
    shippingMethods: SHIPPING.map((code) => ({ code, ...settings.shippingMethods[code] })),
    freeStandardShippingFrom: settings.freeStandardShippingFrom,
    paymentMethods: PAYMENT.map((code) => ({ code, label: settings.paymentMethods[code] })),
    currency: settings.currency,
    maxQuantityPerItem: settings.maxQuantityPerItem,
  });
}

module.exports = { preview, place, get, cancel, pay, listMine, webhook, options };

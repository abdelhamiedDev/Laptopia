const settings = require('../config/settings');
const cartService = require('../services/cart.service');
const { toInt } = require('../utils/validate');

const readQuantity = (value, min) =>
  toInt(value, 'quantity', { min, max: settings.maxQuantityPerItem, required: true });

// GET /api/cart
async function get(req, res) {
  res.json(await cartService.getCart(cartService.ownerFrom(req)));
}

// POST /api/cart/items  { productId, quantity }
async function addItem(req, res) {
  const productId = toInt(req.body?.productId, 'productId', { min: 1, required: true });
  const quantity = req.body?.quantity === undefined ? 1 : readQuantity(req.body.quantity, 1);
  res.json(await cartService.addItem(cartService.ownerFrom(req), productId, quantity));
}

// PUT /api/cart/items/:productId  { quantity }   (0 removes the line)
async function setQuantity(req, res) {
  const productId = toInt(req.params.productId, 'productId', { min: 1, required: true });
  res.json(await cartService.setQuantity(cartService.ownerFrom(req), productId, readQuantity(req.body?.quantity, 0)));
}

// DELETE /api/cart/items/:productId
async function removeItem(req, res) {
  const productId = toInt(req.params.productId, 'productId', { min: 1, required: true });
  res.json(await cartService.removeItem(cartService.ownerFrom(req), productId));
}

// POST /api/cart/merge   (requireCustomer + X-Cart-Key of the guest cart)
// Called right after login so the guest's items are not lost.
async function merge(req, res) {
  // read the guest key as if there were no customer (also validates its format)
  const guest = cartService.ownerFrom({ headers: req.headers });
  if (!guest) return res.json(await cartService.getCart({ customerId: req.customer.id }));
  res.json(await cartService.mergeGuestCart(req.customer.id, guest.sessionKey));
}

module.exports = { get, addItem, setQuantity, removeItem, merge };

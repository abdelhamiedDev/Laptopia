// FR-09 / FR-10 / FR-11: the shopping cart.
//
// Who owns the cart?
// - logged-in customer  -> the cart is linked to customer_id
// - guest               -> the browser makes a random id (UUID), keeps it in
//                          localStorage and sends it in the "X-Cart-Key" header
const settings = require('../config/settings');
const { withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { toCents, fromCents } = require('../utils/money');
const cartRepository = require('../repositories/cart.repository');
const productRepository = require('../repositories/product.repository');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Returns { customerId } or { sessionKey } or null (guest without a key yet).
function ownerFrom(req) {
  if (req.customer) return { customerId: req.customer.id };
  const key = req.headers['x-cart-key'];
  if (!key) return null;
  if (!UUID.test(key)) throw new HttpError(400, 'Invalid X-Cart-Key header');
  return { sessionKey: key.toLowerCase() };
}

/**
 * Builds what the customer sees: lines with CURRENT prices (FR-10), the
 * subtotal, and a list of problems that block checkout (FR-08, FR-11).
 */
function buildView(rows) {
  let subtotalCents = 0;
  const issues = [];

  const items = rows.map((row) => {
    const lineCents = toCents(row.price) * row.quantity;
    subtotalCents += lineCents;

    let issue = null;
    if (!row.purchasable) issue = 'This product is no longer available. Please remove it.';
    else if (row.stockQty === 0) issue = 'Out of stock. Please remove it.';
    else if (row.quantity > row.stockQty) issue = `Only ${row.stockQty} left in stock. Please lower the quantity.`;
    if (issue) issues.push({ productId: row.productId, name: row.name, message: issue });

    return {
      productId: row.productId,
      name: row.name,
      brand: row.brand,
      sku: row.sku,
      categoryName: row.categoryName,
      imageUrl: row.imageUrl,
      quantity: row.quantity,
      unitPrice: row.price,
      lineTotal: fromCents(lineCents),
      stockQty: row.stockQty,
      // the price is different from when the customer added it
      priceChanged: toCents(row.capturedUnitPrice) !== toCents(row.price),
      previousPrice: row.capturedUnitPrice,
      issue,
    };
  });

  return {
    items,
    itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal: fromCents(subtotalCents),
    subtotalCents,
    issues,
    canCheckout: items.length > 0 && issues.length === 0,
  };
}

function emptyView() {
  return buildView([]);
}

async function getCart(owner) {
  if (!owner) return emptyView();
  const cartId = await cartRepository.findCartId(owner);
  if (!cartId) return emptyView();
  return buildView(await cartRepository.getItems(cartId));
}

// Checks the product and the requested total quantity. Returns the product.
async function checkAvailability(productId, quantity) {
  const product = await productRepository.findPurchasable(productId);
  if (!product) throw new HttpError(404, 'This product is not available');
  if (quantity > settings.maxQuantityPerItem) {
    throw new HttpError(409, `You can buy at most ${settings.maxQuantityPerItem} of each product`);
  }
  if (quantity > product.stockQty) {
    throw new HttpError(
      409,
      product.stockQty === 0 ? 'Sorry, this product is out of stock' : `Only ${product.stockQty} left in stock`,
    );
  }
  return product;
}

function requireOwner(owner) {
  if (!owner) throw new HttpError(400, 'Missing cart: send the X-Cart-Key header or log in');
  return owner;
}

// Adds `quantity` to what is already in the cart.
async function addItem(owner, productId, quantity) {
  requireOwner(owner);
  const cartId = await cartRepository.findOrCreateCartId(owner);
  const newQuantity = (await cartRepository.getQuantity(cartId, productId)) + quantity;
  const product = await checkAvailability(productId, newQuantity);
  await cartRepository.setItem(cartId, productId, newQuantity, product.price);
  return getCart(owner);
}

// Sets the exact quantity (0 = remove).
async function setQuantity(owner, productId, quantity) {
  requireOwner(owner);
  const cartId = await cartRepository.findCartId(owner);
  if (!cartId || !(await cartRepository.getQuantity(cartId, productId))) {
    throw new HttpError(404, 'This product is not in your cart');
  }
  if (quantity === 0) {
    await cartRepository.removeItem(cartId, productId);
  } else {
    const product = await checkAvailability(productId, quantity);
    await cartRepository.setItem(cartId, productId, quantity, product.price);
  }
  return getCart(owner);
}

async function removeItem(owner, productId) {
  requireOwner(owner);
  const cartId = await cartRepository.findCartId(owner);
  if (cartId) await cartRepository.removeItem(cartId, productId);
  return getCart(owner);
}

/**
 * After login: move the guest cart's items into the customer's cart.
 * Quantities are added together, but never above stock or the limit.
 */
async function mergeGuestCart(customerId, sessionKey) {
  const guestOwner = { sessionKey: sessionKey.toLowerCase() };
  const customerOwner = { customerId };

  const guestCartId = await cartRepository.findCartId(guestOwner);
  if (guestCartId) {
    await withTransaction(async (tx) => {
      const guestItems = await cartRepository.getItems(guestCartId, tx);
      const customerCartId = await cartRepository.findOrCreateCartId(customerOwner, tx);
      const existing = new Map(
        (await cartRepository.getItems(customerCartId, tx)).map((i) => [i.productId, i.quantity]),
      );
      for (const item of guestItems) {
        if (!item.purchasable) continue;
        const wanted = (existing.get(item.productId) ?? 0) + item.quantity;
        const quantity = Math.min(wanted, item.stockQty, settings.maxQuantityPerItem);
        if (quantity > 0) await cartRepository.setItem(customerCartId, item.productId, quantity, item.price, tx);
      }
      await cartRepository.deleteCart(guestCartId, tx);
    });
  }
  return getCart(customerOwner);
}

module.exports = { ownerFrom, buildView, getCart, addItem, setQuantity, removeItem, mergeGuestCart };

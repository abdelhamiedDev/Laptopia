// UC-01 "Place an Order" and the order lifecycle (FR-10 ... FR-18, FR-21).
const settings = require('../config/settings');
const { withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { toCents, fromCents } = require('../utils/money');
const cartService = require('./cart.service');
const paymentService = require('./payment.service');
const notificationService = require('./notification.service');
const cartRepository = require('../repositories/cart.repository');
const productRepository = require('../repositories/product.repository');
const orderRepository = require('../repositories/order.repository');
const paymentRepository = require('../repositories/payment.repository');
const addressRepository = require('../repositories/address.repository');
const auditRepository = require('../repositories/audit.repository');

/* ------------------------------ Totals (FR-10, FR-13) ------------------------------ */

function shippingFeeCents(method, subtotalCents) {
  if (method === 'STANDARD' && subtotalCents >= toCents(settings.freeStandardShippingFrom)) return 0;
  return toCents(settings.shippingMethods[method].fee);
}

function shippingOptions(subtotalCents) {
  return Object.entries(settings.shippingMethods).map(([code, m]) => ({
    code,
    label: m.label,
    fee: fromCents(shippingFeeCents(code, subtotalCents)),
  }));
}

function computeTotals(subtotalCents, shippingMethod) {
  const shippingCents = shippingFeeCents(shippingMethod, subtotalCents);
  const discountCents = 0; // no coupons in the first release
  const grandCents = subtotalCents + shippingCents - discountCents;
  return {
    subtotal: fromCents(subtotalCents),
    shippingFee: fromCents(shippingCents),
    discountTotal: fromCents(discountCents),
    grandTotal: fromCents(grandCents),
    grandTotalCents: grandCents,
  };
}

// FR-13: the summary shown before the customer confirms.
async function preview(owner, shippingMethod) {
  const cart = await cartService.getCart(owner);
  const { grandTotalCents, ...totals } = computeTotals(cart.subtotalCents, shippingMethod);
  return {
    ...cart,
    ...totals,
    shippingMethod,
    shippingOptions: shippingOptions(cart.subtotalCents),
    freeStandardShippingFrom: settings.freeStandardShippingFrom,
    paymentMethods: Object.entries(settings.paymentMethods).map(([code, label]) => ({ code, label })),
  };
}

/* ------------------------------ Place order (UC-01) ------------------------------ */

/**
 * input = { contactEmail, contactPhone, address | addressId, saveAddress,
 *           shippingMethod, paymentMethod, expectedTotal }
 *
 * Everything that changes data happens in ONE TRANSACTION:
 *   take stock for every item -> create order -> order items -> payment -> empty cart
 * If any step fails (e.g. the last unit was just sold), NOTHING is saved.
 */
async function placeOrder({ owner, customer, input }) {
  if (!owner) throw new HttpError(409, 'Your cart is empty');

  // 1. Delivery address -> snapshot (a copy, so later edits don't change old orders)
  let address = input.address;
  if (input.addressId) {
    if (!customer) throw new HttpError(400, 'Log in to use a saved address');
    const saved = await addressRepository.findForCustomer(customer.id, input.addressId);
    if (!saved) throw new HttpError(404, 'Address not found');
    const { id, isDefault, ...copy } = saved;
    address = copy;
  }

  const cartId = await cartRepository.findCartId(owner);
  if (!cartId) throw new HttpError(409, 'Your cart is empty');

  const placed = await withTransaction(async (tx) => {
    const rows = await cartRepository.getItems(cartId, tx);
    if (rows.length === 0) throw new HttpError(409, 'Your cart is empty');

    // 2. Exceptions "item out of stock / unavailable" -> customer must fix the cart
    const cart = cartService.buildView(rows);
    if (!cart.canCheckout) {
      throw new HttpError(409, 'Some items in your cart need your attention', cart.issues, 'CART_ISSUES');
    }

    // 3. Reserve stock atomically and take the CURRENT price for each line
    const lines = [];
    let subtotalCents = 0;
    for (const row of rows) {
      const product = await productRepository.reserveStock(row.productId, row.quantity, tx);
      if (!product) {
        throw new HttpError(409, `Sorry, "${row.name}" no longer has enough stock. Please update your cart.`, undefined, 'OUT_OF_STOCK');
      }
      subtotalCents += toCents(product.price) * row.quantity;
      lines.push({ productId: row.productId, name: product.name, quantity: row.quantity, unitPrice: product.price });
    }

    // 4. Exception "price or shipping fee changed" -> show the new summary again
    const totals = computeTotals(subtotalCents, input.shippingMethod);
    if (input.expectedTotal !== undefined && toCents(input.expectedTotal) !== totals.grandTotalCents) {
      throw new HttpError(
        409,
        `The total changed to ${totals.grandTotal} ${settings.currency}. Please review your order again.`,
        { grandTotal: totals.grandTotal },
        'PRICE_CHANGED',
      );
    }

    // 5. Create the order, its items and its payment
    const orderId = await orderRepository.create(
      {
        customerId: customer?.id,
        addressSnapshot: JSON.stringify(address),
        subtotal: totals.subtotal,
        shippingFee: totals.shippingFee,
        discountTotal: totals.discountTotal,
        grandTotal: totals.grandTotal,
        contactEmail: input.contactEmail,
        contactPhone: input.contactPhone,
        shippingMethod: input.shippingMethod,
      },
      tx,
    );
    for (const line of lines) await orderRepository.addItem(orderId, line, tx);
    const paymentId = await paymentRepository.create(
      { orderId, amount: totals.grandTotal, method: input.paymentMethod },
      tx,
    );

    // 6. Empty the cart
    await cartRepository.clear(cartId, tx);
    return { orderId, paymentId, grandTotal: totals.grandTotal };
  });

  // ---- After COMMIT: things that must not undo the order if they fail ----
  if (customer && input.saveAddress && !input.addressId) {
    await addressRepository.create(customer.id, address, false).catch(() => {});
  }

  let checkoutUrl = null;
  if (input.paymentMethod === 'CARD') {
    checkoutUrl = await paymentService.openCardSession(placed.paymentId, placed.orderId, placed.grandTotal);
  }

  // FR-19 (not awaited: the customer should not wait for the email)
  notificationService.notifyOrder(
    { id: placed.orderId, contactEmail: input.contactEmail, contactPhone: input.contactPhone, grandTotal: placed.grandTotal },
    'ORDER_CONFIRMATION',
  );

  return { orderId: placed.orderId, checkoutUrl };
}

/* ------------------------------ Viewing orders (FR-17) ------------------------------ */

// Adds what the page needs to know about payment and the allowed actions.
function describe(order) {
  const paid = order.payments.some((p) => p.status === 'SUCCESSFUL');
  const latest = order.payments[order.payments.length - 1];
  let paymentState = 'PAYMENT_FAILED';
  if (paid) paymentState = 'PAID';
  else if (latest?.method === 'CASH_ON_DELIVERY' && latest.status === 'PENDING') paymentState = 'CASH_ON_DELIVERY';
  else if (latest?.status === 'PENDING') paymentState = 'AWAITING_PAYMENT';

  const open = order.status === 'PROCESSING';
  return {
    ...order,
    payments: order.payments.map(({ reference, ...p }) => p), // gateway refs stay on the server
    paymentState,
    checkoutUrl: open && paymentState === 'AWAITING_PAYMENT' ? paymentService.pendingCheckoutUrl(order) : null,
    canCancel: open,
    canPay: open && (paymentState === 'PAYMENT_FAILED' || paymentState === 'AWAITING_PAYMENT'),
  };
}

/**
 * Who may see an order? Its customer, or a guest who knows the order's email.
 * For anyone else we answer 404 - not 403 - so nobody can discover which
 * order numbers exist (NFR-05 privacy).
 */
async function getForViewer(orderId, { customer, email }) {
  let order = await orderRepository.findById(orderId);
  const allowed =
    order &&
    ((customer && order.customerId === customer.id) ||
      (email && order.contactEmail.toLowerCase() === email.toLowerCase()));
  if (!allowed) throw new HttpError(404, 'Order not found');

  if (await paymentService.reconcile(order)) order = await orderRepository.findById(orderId);
  return describe(order);
}

async function getForStaff(orderId) {
  let order = await orderRepository.findById(orderId);
  if (!order) throw new HttpError(404, 'Order not found');
  if (await paymentService.reconcile(order)) order = await orderRepository.findById(orderId);
  return describe(order);
}

/* ------------------------------ Status changes (FR-18, FR-21) ------------------------------ */

// Cancel = status CANCELLED + give the stock back + close open payments, in one transaction.
async function cancelOrder(order, fromStatuses) {
  await withTransaction(async (tx) => {
    const changed = await orderRepository.changeStatus(order.id, fromStatuses, 'CANCELLED', tx);
    if (!changed) throw new HttpError(409, 'This order can no longer be cancelled');
    await orderRepository.restock(order.id, tx);
    await paymentService.closeOpenPayments(order, tx);
  });
  notificationService.notifyOrder(order, 'ORDER_CANCELLED');
}

// The customer may cancel only while the order is still PROCESSING.
async function cancelByViewer(orderId, viewer) {
  await getForViewer(orderId, viewer); // access check + payment reconciliation
  const raw = await orderRepository.findById(orderId); // includes gateway references
  await cancelOrder(raw, ['PROCESSING']);
  return getForViewer(orderId, viewer);
}

async function payAgain(orderId, viewer, method) {
  const order = await getForViewer(orderId, viewer);
  const raw = await orderRepository.findById(orderId); // with gateway references
  return paymentService.retry({ ...order, payments: raw.payments }, method);
}

// Allowed status changes. Anything else is rejected.
const TRANSITIONS = {
  PROCESSING: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};
const EVENT_FOR = { SHIPPED: 'ORDER_SHIPPED', DELIVERED: 'ORDER_DELIVERED', CANCELLED: 'ORDER_CANCELLED' };

async function changeStatusByStaff(orderId, newStatus, staff) {
  const order = await getForStaff(orderId);
  if (!TRANSITIONS[order.status].includes(newStatus)) {
    throw new HttpError(409, `An order that is ${order.status} cannot become ${newStatus}`);
  }
  // Business rule: never ship a card order that is not paid yet.
  if (newStatus === 'SHIPPED' && !['PAID', 'CASH_ON_DELIVERY'].includes(order.paymentState)) {
    throw new HttpError(409, 'This order is not paid yet, so it cannot be shipped');
  }

  if (newStatus === 'CANCELLED') {
    const raw = await orderRepository.findById(orderId);
    await withTransaction(async (tx) => {
      if (!(await orderRepository.changeStatus(orderId, [order.status], 'CANCELLED', tx))) {
        throw new HttpError(409, 'The order was changed by someone else. Please reload.');
      }
      await orderRepository.restock(orderId, tx);
      await paymentService.closeOpenPayments(raw, tx);
      await auditRepository.record(staff.id, 'ORDER_STATUS_CANCELLED', `order #${orderId}`, tx);
    });
  } else {
    await withTransaction(async (tx) => {
      if (!(await orderRepository.changeStatus(orderId, [order.status], newStatus, tx))) {
        throw new HttpError(409, 'The order was changed by someone else. Please reload.');
      }
      // Cash on delivery: the money is collected when the order is delivered.
      if (newStatus === 'DELIVERED') {
        const cod = order.payments.find((p) => p.method === 'CASH_ON_DELIVERY' && p.status === 'PENDING');
        if (cod) await paymentRepository.recordResult(cod.id, 'SUCCESSFUL', tx);
      }
      await auditRepository.record(staff.id, `ORDER_STATUS_${newStatus}`, `order #${orderId}`, tx);
    });
  }

  notificationService.notifyOrder(order, EVENT_FOR[newStatus]);
  return getForStaff(orderId);
}

module.exports = {
  preview,
  placeOrder,
  getForViewer,
  getForStaff,
  cancelByViewer,
  payAgain,
  changeStatusByStaff,
  ORDER_STATUSES: Object.keys(TRANSITIONS),
};

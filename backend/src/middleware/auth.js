// Authentication (who are you?) and authorization (what may you do?).
//
// After login the server gives the browser a JWT (JSON Web Token): a signed
// string containing { sub: id, type: 'customer' | 'staff' }. The browser
// sends it back on every request in the header:
//     Authorization: Bearer <token>
// Nobody can change the token without breaking the signature (JWT_SECRET).
const jwt = require('jsonwebtoken');
const settings = require('../config/settings');
const HttpError = require('../utils/httpError');
const customerRepository = require('../repositories/customer.repository');
const staffRepository = require('../repositories/staff.repository');

function signToken(payload, expiresIn) {
  return jwt.sign(payload, settings.jwtSecret, { expiresIn });
}

// Reads and verifies the token. Returns null if there is no token.
function readToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  try {
    return jwt.verify(header.slice(7), settings.jwtSecret);
  } catch {
    throw new HttpError(401, 'Your session has expired. Please log in again.', undefined, 'SESSION_EXPIRED');
  }
}

// We re-check the database on each request, so an account that an admin
// deactivates loses access immediately - not only when its token expires.
async function loadCustomer(req) {
  const payload = readToken(req);
  if (!payload) return null;
  if (payload.type !== 'customer') throw new HttpError(403, 'This is not a customer account');
  const customer = await customerRepository.findById(payload.sub);
  if (!customer || customer.status !== 'ACTIVE') {
    throw new HttpError(401, 'Your account is not active. Please log in again.', undefined, 'SESSION_EXPIRED');
  }
  return customer;
}

// Guest OR customer allowed (cart, checkout, contact form).
async function optionalCustomer(req, res, next) {
  req.customer = await loadCustomer(req);
  next();
}

// FR-02: customer must be logged in.
async function requireCustomer(req, res, next) {
  req.customer = await loadCustomer(req);
  if (!req.customer) throw new HttpError(401, 'Please log in first');
  next();
}

/**
 * FR-04 / FR-22: role-based permissions for staff.
 *   router.patch('/orders/:id/status', requireStaff('ADMINISTRATOR', 'STORE_STAFF'), ...)
 * With no roles given, any active staff member is allowed.
 */
function requireStaff(...allowedRoles) {
  return async (req, res, next) => {
    const payload = readToken(req);
    if (!payload) throw new HttpError(401, 'Please log in first');
    if (payload.type !== 'staff') throw new HttpError(403, 'Staff only');

    const staff = await staffRepository.findById(payload.sub);
    if (!staff || staff.status !== 'ACTIVE') {
      throw new HttpError(401, 'Your account is not active', undefined, 'SESSION_EXPIRED');
    }
    if (allowedRoles.length && !allowedRoles.includes(staff.role)) {
      throw new HttpError(403, 'You do not have permission to do this');
    }
    req.staff = staff;
    next();
  };
}

// Role groups used by the admin routes (one place to change permissions)
const ROLES = {
  ALL_STAFF: [],
  CATALOG: ['ADMINISTRATOR', 'STORE_STAFF'], // products, categories, stock, prices, order status, reports
  SUPPORT: ['ADMINISTRATOR', 'CUSTOMER_SUPPORT'], // support messages
  ADMIN_ONLY: ['ADMINISTRATOR'], // staff accounts, audit log
};

module.exports = { signToken, optionalCustomer, requireCustomer, requireStaff, ROLES };

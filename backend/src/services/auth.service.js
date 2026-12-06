// SERVICE = business logic. It uses repositories for data and knows nothing
// about HTTP (no req/res), so the same logic could be reused anywhere.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const settings = require('../config/settings');
const { withTransaction } = require('../config/db');
const HttpError = require('../utils/httpError');
const { signToken } = require('../middleware/auth');
const customerRepository = require('../repositories/customer.repository');
const staffRepository = require('../repositories/staff.repository');
const passwordResetRepository = require('../repositories/passwordReset.repository');
const notificationService = require('./notification.service');

// bcrypt = slow, salted hashing (NFR-03). 12 rounds = ~250ms per hash:
// fast enough for login, very slow for an attacker guessing millions of passwords.
const BCRYPT_ROUNDS = 12;
const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

// Used when the account does not exist, so a wrong email takes as long as a
// wrong password (an attacker cannot tell which emails are registered).
const DUMMY_HASH = bcrypt.hashSync('dummy-password-1', BCRYPT_ROUNDS);

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

function customerSession(customer) {
  const token = signToken({ sub: customer.id, type: 'customer' }, settings.customerTokenLifetime);
  return { token, customer };
}

// FR-01
async function register({ fullName, email, password, phone }) {
  const existing = await customerRepository.findByEmailWithPassword(email);
  if (existing) throw new HttpError(409, 'An account with this email already exists');

  const passwordHash = await hashPassword(password);
  const customer = await customerRepository.create({ fullName, email, passwordHash, phone });
  return customerSession(customer);
}

// FR-02
async function login(email, password) {
  const customer = await customerRepository.findByEmailWithPassword(email);
  const ok = await bcrypt.compare(password, customer?.passwordHash ?? DUMMY_HASH);
  // Same message for "no such email" and "wrong password" (don't leak which one)
  if (!customer || !ok) throw new HttpError(401, 'Incorrect email or password');
  if (customer.status !== 'ACTIVE') throw new HttpError(403, 'This account is disabled. Please contact support.');

  const { passwordHash, ...publicCustomer } = customer;
  return customerSession(publicCustomer);
}

async function changePassword(customerId, currentPassword, newPassword) {
  const hash = await customerRepository.findPasswordHash(customerId);
  if (!(await bcrypt.compare(currentPassword, hash))) {
    throw new HttpError(400, 'Current password is incorrect');
  }
  await customerRepository.updatePassword(customerId, await hashPassword(newPassword));
}

// FR-03: always answers the same way, whether the email exists or not.
async function requestPasswordReset(email) {
  const customer = await customerRepository.findByEmailWithPassword(email);
  if (!customer || customer.status !== 'ACTIVE') return {};

  const token = crypto.randomBytes(32).toString('hex'); // sent to the user
  await passwordResetRepository.create(customer.id, sha256(token), settings.passwordResetMinutes); // only the hash is stored

  const link = `${settings.appUrl}/reset-password.html?token=${token}`;
  await notificationService.sendAccountEmail(
    customer.email,
    'Reset your Laptopia password',
    `Hi ${customer.fullName},\nOpen this link within ${settings.passwordResetMinutes} minutes to choose a new password:\n${link}`,
  );
  return settings.devShowResetLink ? { devResetLink: link } : {};
}

async function resetPassword(token, newPassword) {
  const passwordHash = await hashPassword(newPassword);
  await withTransaction(async (tx) => {
    const customerId = await passwordResetRepository.consume(sha256(token), tx);
    if (!customerId) throw new HttpError(400, 'This reset link is invalid or has expired. Please request a new one.');
    await customerRepository.updatePassword(customerId, passwordHash, tx);
  });
}

// FR-02 (staff) - separate login, separate token type
async function staffLogin(username, password) {
  const staff = await staffRepository.findByUsernameWithPassword(username);
  const ok = await bcrypt.compare(password, staff?.passwordHash ?? DUMMY_HASH);
  if (!staff || !ok) throw new HttpError(401, 'Incorrect username or password');
  if (staff.status !== 'ACTIVE') throw new HttpError(403, 'This staff account is disabled');

  const { passwordHash, ...publicStaff } = staff;
  const token = signToken({ sub: staff.id, type: 'staff' }, settings.staffTokenLifetime);
  return { token, staff: publicStaff };
}

module.exports = {
  hashPassword,
  register,
  login,
  changePassword,
  requestPasswordReset,
  resetPassword,
  staffLogin,
};

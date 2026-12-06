const authService = require('../services/auth.service');
const { toText, toEmail, toPhone, toPassword } = require('../utils/validate');

// POST /api/auth/register  { fullName, email, password, phone? }
async function register(req, res) {
  const body = req.body ?? {};
  const result = await authService.register({
    fullName: toText(body.fullName, 'Full name', { maxLength: 100, required: true }),
    email: toEmail(body.email),
    password: toPassword(body.password),
    phone: toPhone(body.phone),
  });
  res.status(201).json(result);
}

// POST /api/auth/login  { email, password }
async function login(req, res) {
  const body = req.body ?? {};
  const email = toEmail(body.email);
  const password = toText(body.password, 'Password', { maxLength: 100, required: true });
  res.json(await authService.login(email, password));
}

// POST /api/auth/forgot-password  { email }
async function forgotPassword(req, res) {
  const result = await authService.requestPasswordReset(toEmail(req.body?.email));
  res.json({
    message: 'If an account exists for this email, we have sent a password reset link.',
    ...result,
  });
}

// POST /api/auth/reset-password  { token, password }
async function resetPassword(req, res) {
  const token = toText(req.body?.token, 'token', { maxLength: 100, required: true });
  await authService.resetPassword(token, toPassword(req.body?.password));
  res.json({ message: 'Your password has been changed. You can now log in.' });
}

// POST /api/admin/auth/login  { username, password }
async function staffLogin(req, res) {
  const username = toText(req.body?.username, 'Username', { maxLength: 50, required: true });
  const password = toText(req.body?.password, 'Password', { maxLength: 100, required: true });
  res.json(await authService.staffLogin(username, password));
}

module.exports = { register, login, forgotPassword, resetPassword, staffLogin };

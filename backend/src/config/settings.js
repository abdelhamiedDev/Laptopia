// All business settings in ONE place. The SRS (9.2) says shipping fees and
// rules are decisions the business makes, so they must be easy to change.

function required(name) {
  const value = process.env[name];
  if (!value || value === 'change-me') {
    throw new Error(`Missing environment variable ${name} (see backend/.env.example)`);
  }
  return value;
}

module.exports = {
  appUrl: process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`,

  jwtSecret: required('JWT_SECRET'),
  customerTokenLifetime: '7d',
  staffTokenLifetime: '8h', // staff sessions are shorter (least privilege, NFR-03)

  paymentWebhookSecret: required('PAYMENT_WEBHOOK_SECRET'),
  devShowResetLink: process.env.DEV_SHOW_RESET_LINK === 'true',
  passwordResetMinutes: 30,

  currency: 'EGP',
  maxQuantityPerItem: 10, // FR-11 "quantity limits"
  lowStockThreshold: 3,

  // FR-10 / FR-12: shipping methods and fees
  shippingMethods: {
    STANDARD: { label: 'Standard delivery (3-5 days)', fee: 60 },
    EXPRESS: { label: 'Express delivery (1-2 days)', fee: 150 },
  },
  freeStandardShippingFrom: 20000, // standard delivery is free above this subtotal

  paymentMethods: {
    CASH_ON_DELIVERY: 'Cash on delivery',
    CARD: 'Credit / debit card',
  },
};

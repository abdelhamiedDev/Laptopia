// Creates (or resets) the demo staff accounts - one per role.
// Passwords must be hashed with bcrypt, which is why this is a Node script
// and not plain SQL.
//
//   npm run seed:staff
//
// DEMO PASSWORDS FOR LOCAL DEVELOPMENT ONLY. Change them before any real use.
const authService = require('../src/services/auth.service');
const staffRepository = require('../src/repositories/staff.repository');
const { getPool } = require('../src/config/db');

const ACCOUNTS = [
  { username: 'admin', password: 'Admin@2026', role: 'ADMINISTRATOR' },
  { username: 'staff', password: 'Staff@2026', role: 'STORE_STAFF' },
  { username: 'support', password: 'Support@2026', role: 'CUSTOMER_SUPPORT' },
];

(async () => {
  for (const account of ACCOUNTS) {
    const passwordHash = await authService.hashPassword(account.password);
    await staffRepository.upsert({ username: account.username, passwordHash, role: account.role });
    console.log(`  ${account.role.padEnd(17)} ${account.username} / ${account.password}`);
  }
  await (await getPool()).close();
  console.log('Staff accounts ready.');
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

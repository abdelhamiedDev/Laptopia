const { sql, request } = require('../config/db');

// We store only a HASH of the reset token (like a password). If someone
// reads the database, they still cannot use the links.
// The expiry is computed by SQL Server itself (DATEADD on SYSDATETIME), so it
// uses the SAME clock as the check in consume() - no time-zone mix-ups
// between JavaScript (UTC) and SQL Server (local time).
async function create(customerId, tokenHash, minutesValid) {
  await (await request())
    .input('customerId', sql.Int, customerId)
    .input('tokenHash', sql.VarChar(255), tokenHash)
    .input('minutes', sql.Int, minutesValid)
    .query(`
      -- a new link cancels older unused links
      UPDATE customers.password_reset_token SET used_at = SYSDATETIME()
      WHERE customer_id = @customerId AND used_at IS NULL;

      INSERT INTO customers.password_reset_token (customer_id, token_hash, expires_at)
      VALUES (@customerId, @tokenHash, DATEADD(MINUTE, @minutes, SYSDATETIME()));`);
}

// Marks the token as used and returns its customer id - in ONE statement,
// so the same link can never be used twice, even by two requests at once.
async function consume(tokenHash, tx) {
  const r = await (await request(tx))
    .input('tokenHash', sql.VarChar(255), tokenHash)
    .query(`
      UPDATE customers.password_reset_token
      SET used_at = SYSDATETIME()
      OUTPUT INSERTED.customer_id AS customerId
      WHERE token_hash = @tokenHash AND used_at IS NULL AND expires_at > SYSDATETIME()`);
  return r.recordset[0]?.customerId ?? null;
}

module.exports = { create, consume };

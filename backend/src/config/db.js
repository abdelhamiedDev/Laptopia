// Database connection (data-access layer setup).
//
// We use "mssql" with the "msnodesqlv8" driver, which lets Node log in to
// SQL Server with Windows Authentication - the same way SSMS does.
const sql = require('mssql/msnodesqlv8');

// A CONNECTION POOL keeps a few connections open and reuses them.
// Opening a new connection for every request would be slow.
// We create the pool once (lazily) and every repository shares it.
let poolPromise;

function getPool() {
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool({
      connectionString: process.env.DB_CONNECTION_STRING,
      pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
      // The schema stores times with SYSDATETIME() = the server's LOCAL time.
      // useUTC: false tells the driver to read them as local time too;
      // otherwise every date would appear 2 hours off in Egypt (UTC+2).
      options: { useUTC: false },
    })
      .connect()
      .catch((err) => {
        poolPromise = undefined; // allow a retry on the next call
        throw err;
      });
  }
  return poolPromise;
}

// Returns a new Request. If a transaction is given, the query runs INSIDE it.
// Every repository function takes an optional `tx` so a service can combine
// several of them into one all-or-nothing transaction.
async function request(tx) {
  return tx ? new sql.Request(tx) : (await getPool()).request();
}

/**
 * Runs `work(tx)` inside a transaction.
 * - if `work` finishes  -> COMMIT  (all changes are saved)
 * - if `work` throws    -> ROLLBACK (no change is saved at all)
 * Note: queries on the same transaction must run one after another (await each).
 */
async function withTransaction(work) {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const result = await work(tx);
    await tx.commit();
    return result;
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // the transaction may already be rolled back by SQL Server
    }
    throw err;
  }
}

module.exports = { sql, getPool, request, withTransaction };

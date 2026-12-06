// Entry point: check the database, then start the HTTP server.
const app = require('./app');
const { getPool } = require('./config/db');

const PORT = process.env.PORT || 3000;

async function start() {
  try {
    await getPool(); // fail fast: no point running the API without a database
    console.log('Connected to SQL Server');
  } catch (err) {
    console.error('Could not connect to SQL Server:', err.message);
    console.error('Check DB_CONNECTION_STRING in backend/.env');
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`Laptopia running at http://localhost:${PORT}`);
  });
}

start();

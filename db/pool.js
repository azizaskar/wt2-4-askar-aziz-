require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL idle client error:', err.message);
});

function query(text, params) {
  return pool.query(text, params);
}

let closingPromise = null;
function closePool() {
  if (!closingPromise) {
    closingPromise = pool.end();
  }
  return closingPromise;
}

module.exports = {
  pool,
  query,
  closePool
};

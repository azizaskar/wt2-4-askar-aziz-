require('dotenv').config();
const app = require('./app');
const { closePool } = require('./db/pool');

const PORT = Number(process.env.PORT) || 3000;

const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

async function shutdown(signal) {
  console.log(`\nReceived ${signal}. Closing HTTP server and PostgreSQL pool...`);
  server.close(async () => {
    try {
      await closePool();
      console.log('PostgreSQL pool closed cleanly.');
      process.exit(0);
    } catch (err) {
      console.error('Error closing PostgreSQL pool:', err.message);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

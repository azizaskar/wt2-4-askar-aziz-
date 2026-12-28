require('dotenv').config();
const fs = require('node:fs/promises');
const path = require('node:path');
const { Client } = require('pg');

async function ensureDatabaseExists(connectionString) {
  const targetUrl = new URL(connectionString);
  const dbName = targetUrl.pathname.replace(/^\//, '');
  if (!dbName) {
    throw new Error('DATABASE_URL must include a database name.');
  }

  const testClient = new Client({ connectionString });
  try {
    await testClient.connect();
    await testClient.end();
    return;
  } catch (err) {
    if (err.code !== '3D000') {
      throw err;
    }
  }

  // Database does not exist yet -> connect to default 'postgres' DB and create it
  const adminUrl = new URL(connectionString);
  adminUrl.pathname = '/postgres';
  const adminClient = new Client({ connectionString: adminUrl.toString() });
  await adminClient.connect();
  try {
    const safeIdent = `"${dbName.replace(/"/g, '""')}"`;
    await adminClient.query(`CREATE DATABASE ${safeIdent}`);
    console.log(`Created PostgreSQL database: ${dbName}`);
  } finally {
    await adminClient.end();
  }
}

async function runSetup() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('Missing DATABASE_URL in .env file. Copy .env.example to .env and configure it.');
    process.exit(1);
  }

  await ensureDatabaseExists(connectionString);

  const schemaSql = await fs.readFile(path.join(__dirname, 'schema.sql'), 'utf8');
  const seedSql = await fs.readFile(path.join(__dirname, 'seed.sql'), 'utf8');

  const client = new Client({ connectionString });
  await client.connect();

  try {
    await client.query(schemaSql);
    console.log('Applied db/schema.sql');

    await client.query(seedSql);
    console.log('Applied db/seed.sql');

    const counts = await client.query(`
      SELECT 'accounts' AS table_name, COUNT(*)::int AS row_count FROM accounts
      UNION ALL
      SELECT 'categories', COUNT(*)::int FROM categories
      UNION ALL
      SELECT 'transactions', COUNT(*)::int FROM transactions
      UNION ALL
      SELECT 'budgets', COUNT(*)::int FROM budgets
    `);

    console.log('Database setup complete:');
    for (const row of counts.rows) {
      console.log(`  - ${row.table_name}: ${row.row_count} rows`);
    }
  } finally {
    await client.end();
  }
}

runSetup().catch((err) => {
  console.error('Database setup failed:', err.message);
  process.exit(1);
});

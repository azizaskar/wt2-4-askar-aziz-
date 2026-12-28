const { query } = require('../db/pool');

function mapCategoryRow(row) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at
  };
}

async function findAll() {
  const { rows } = await query(
    `SELECT id, name, kind, created_at
     FROM categories
     ORDER BY name ASC`
  );
  return rows.map(mapCategoryRow);
}

async function findById(id) {
  const { rows } = await query(
    `SELECT id, name, kind, created_at
     FROM categories
     WHERE id = $1`,
    [id]
  );
  return rows[0] ? mapCategoryRow(rows[0]) : null;
}

async function findByName(name) {
  const { rows } = await query(
    `SELECT id, name, kind, created_at
     FROM categories
     WHERE lower(name) = lower($1)`,
    [name]
  );
  return rows[0] ? mapCategoryRow(rows[0]) : null;
}

module.exports = {
  findAll,
  findById,
  findByName
};

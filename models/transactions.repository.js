const fsp = require('node:fs/promises');
const path = require('node:path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'transactions.json');

let writeQueue = Promise.resolve();

async function readAll() {
  try {
    const raw = await fsp.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error('transactions.json must contain a JSON array');
    }
    return parsed;
  } catch (err) {
    if (err.code === 'ENOENT') {
      return [];
    }
    throw err;
  }
}

async function findAll() {
  return readAll();
}

async function findById(id) {
  const items = await readAll();
  return items.find((item) => item.id === id) || null;
}

function create(record) {
  const task = writeQueue.then(async () => {
    const items = await readAll();
    items.unshift(record);
    await fsp.mkdir(DATA_DIR, { recursive: true });
    await fsp.writeFile(DATA_FILE, JSON.stringify(items, null, 2), 'utf8');
    return record;
  });
  writeQueue = task.catch(() => {});
  return task;
}

function update(id, patch) {
  const task = writeQueue.then(async () => {
    const items = await readAll();
    const index = items.findIndex((item) => item.id === id);
    if (index === -1) return null;
    items[index] = { ...items[index], ...patch };
    await fsp.writeFile(DATA_FILE, JSON.stringify(items, null, 2), 'utf8');
    return items[index];
  });
  writeQueue = task.catch(() => {});
  return task;
}

function remove(id) {
  const task = writeQueue.then(async () => {
    const items = await readAll();
    const index = items.findIndex((item) => item.id === id);
    if (index === -1) return false;
    items.splice(index, 1);
    await fsp.writeFile(DATA_FILE, JSON.stringify(items, null, 2), 'utf8');
    return true;
  });
  writeQueue = task.catch(() => {});
  return task;
}

module.exports = { findAll, findById, create, update, remove };

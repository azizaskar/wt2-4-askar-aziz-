const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');

let writeQueue = Promise.resolve();

async function getHistory() {
  try {
    const raw = await fsp.readFile(HISTORY_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error('History file must contain a JSON array');
    }
    return parsed;
  } catch (err) {
    if (err.code === 'ENOENT') {
      return [];
    }
    throw err;
  }
}

function saveCalculation(input, result) {
  const entry = {
    id: crypto.randomUUID(),
    input,
    result,
    createdAt: new Date().toISOString()
  };

  const task = writeQueue.then(async () => {
    await fsp.mkdir(DATA_DIR, { recursive: true });
    const history = await getHistory();
    history.unshift(entry);
    await fsp.writeFile(HISTORY_FILE, JSON.stringify(history, null, 2), 'utf8');
    return entry;
  });

  writeQueue = task.catch(() => {});
  return task;
}

function clearHistory() {
  const task = writeQueue.then(async () => {
    await fsp.mkdir(DATA_DIR, { recursive: true });
    await fsp.writeFile(HISTORY_FILE, '[]', 'utf8');
  });

  writeQueue = task.catch(() => {});
  return task;
}

module.exports = { getHistory, saveCalculation, clearHistory };
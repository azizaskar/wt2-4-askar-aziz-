const { query } = require('../db/pool');

const DEFAULT_BASE_URL = 'https://open.er-api.com/v6/latest';
const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_CACHE_TTL_MS = 10 * 60 * 1_000; // 10 minutes
const CURRENCY_RE = /^[A-Z]{3}$/;

// In-memory fallback cache (used if PostgreSQL cache is disabled or unavailable)
const memoryCache = new Map();

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function makeHttpError(status, name, message, details) {
  const err = new Error(message);
  err.name = name;
  err.status = status;
  if (details) err.details = details;
  return err;
}

function getConfig() {
  return {
    baseUrl: (process.env.EXCHANGE_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ''),
    timeoutMs: Number(process.env.EXCHANGE_API_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
    ttlMs: Number(process.env.EXCHANGE_CACHE_TTL_MS) || DEFAULT_CACHE_TTL_MS
  };
}

async function readCache(cacheKey, useDbCache) {
  if (useDbCache) {
    try {
      const { rows } = await query(
        `SELECT payload
         FROM api_cache
         WHERE cache_key = $1 AND expires_at > now()`,
        [cacheKey]
      );
      if (rows[0]) {
        return rows[0].payload;
      }
    } catch {
      // Fall back to in-memory cache if DB cache table is unreachable
    }
  }

  const mem = memoryCache.get(cacheKey);
  if (mem && mem.expiresAt > Date.now()) {
    return mem.payload;
  }
  if (mem) {
    memoryCache.delete(cacheKey);
  }
  return null;
}

async function writeCache(cacheKey, payload, ttlMs, useDbCache) {
  const expiresAt = Date.now() + ttlMs;
  memoryCache.set(cacheKey, { payload, expiresAt });

  if (useDbCache) {
    try {
      await query(
        `INSERT INTO api_cache (cache_key, payload, fetched_at, expires_at)
         VALUES ($1, $2::jsonb, now(), to_timestamp($3 / 1000.0))
         ON CONFLICT (cache_key) DO UPDATE
           SET payload = EXCLUDED.payload,
               fetched_at = EXCLUDED.fetched_at,
               expires_at = EXCLUDED.expires_at`,
        [cacheKey, JSON.stringify(payload), expiresAt]
      );
    } catch {
      // Keep working using in-memory cache even if DB write fails
    }
  }
}

async function fetchRatesForBase(base, options = {}) {
  const cfg = getConfig();
  const baseUrl = (options.baseUrl || cfg.baseUrl).replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs || cfg.timeoutMs;
  const ttlMs = options.ttlMs || cfg.ttlMs;
  const fetchImpl = options.fetchImpl || global.fetch;
  const useDbCache = options.useDbCache !== false;

  const cacheKey = `exchange_rates:${base}`;
  if (!options.bypassCache) {
    const cachedPayload = await readCache(cacheKey, useDbCache);
    if (cachedPayload) {
      return { ...cachedPayload, cached: true };
    }
  }

  const url = `${baseUrl}/${encodeURIComponent(base)}`;
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw makeHttpError(
        504,
        'ExternalApiTimeout',
        `ExchangeRate-API timed out after ${timeoutMs}ms.`
      );
    }
    throw makeHttpError(
      502,
      'ExternalApiError',
      'Failed to reach ExchangeRate-API upstream service.'
    );
  }

  if (response.status === 404) {
    throw makeHttpError(404, 'NotFound', `Base currency "${base}" was not found by ExchangeRate-API.`);
  }
  if (!response.ok) {
    throw makeHttpError(
      502,
      'ExternalApiError',
      `ExchangeRate-API returned upstream status ${response.status}.`
    );
  }

  let raw;
  try {
    raw = await response.json();
  } catch {
    throw makeHttpError(502, 'ExternalApiError', 'ExchangeRate-API returned invalid JSON.');
  }

  if (!raw || raw.result !== 'success' || !raw.rates || typeof raw.rates !== 'object') {
    if (raw && raw['error-type'] === 'unsupported-code') {
      throw makeHttpError(404, 'NotFound', `Unsupported base currency "${base}".`);
    }
    throw makeHttpError(502, 'ExternalApiError', 'Unexpected payload format from ExchangeRate-API.');
  }

  const cleaned = {
    base: String(raw.base_code || base).toUpperCase(),
    updatedAtUtc: raw.time_last_update_utc || new Date().toISOString(),
    rates: raw.rates
  };

  await writeCache(cacheKey, cleaned, ttlMs, useDbCache);
  return { ...cleaned, cached: false };
}

/**
 * Public cleaned ExchangeRate-API response (8 fields, <= 10 fields requirement).
 */
async function getExchangeRate({ base = 'USD', target = 'KZT', amount = 1 } = {}, options = {}) {
  const cleanBase = String(base || '').trim().toUpperCase();
  const cleanTarget = String(target || '').trim().toUpperCase();
  const numAmount = amount === undefined || amount === '' ? 1 : Number(amount);

  const details = {};
  if (!CURRENCY_RE.test(cleanBase)) {
    details.base = 'base must be a 3-letter ISO currency code (e.g. USD, KZT).';
  }
  if (!CURRENCY_RE.test(cleanTarget)) {
    details.target = 'target must be a 3-letter ISO currency code (e.g. KZT, EUR).';
  }
  if (!Number.isFinite(numAmount) || numAmount <= 0 || numAmount > 1_000_000_000) {
    details.amount = 'amount must be a positive number up to 1,000,000,000.';
  }
  if (Object.keys(details).length > 0) {
    throw makeHttpError(400, 'ValidationError', 'Invalid exchange rate query parameters.', details);
  }

  if (cleanBase === cleanTarget) {
    return {
      provider: 'ExchangeRate-API',
      base: cleanBase,
      target: cleanTarget,
      rate: 1,
      amount: numAmount,
      convertedAmount: round2(numAmount),
      updatedAtUtc: new Date().toISOString(),
      cached: true
    };
  }

  const data = await fetchRatesForBase(cleanBase, options);
  const rate = data.rates[cleanTarget];
  if (typeof rate !== 'number' || !Number.isFinite(rate)) {
    throw makeHttpError(
      404,
      'NotFound',
      `Target currency "${cleanTarget}" is not supported by ExchangeRate-API.`
    );
  }

  return {
    provider: 'ExchangeRate-API',
    base: data.base,
    target: cleanTarget,
    rate,
    amount: numAmount,
    convertedAmount: round2(numAmount * rate),
    updatedAtUtc: data.updatedAtUtc,
    cached: data.cached
  };
}

async function convertAmount(amount, fromCurrency, toCurrency, options = {}) {
  const from = String(fromCurrency || 'KZT').trim().toUpperCase();
  const to = String(toCurrency || 'KZT').trim().toUpperCase();
  if (from === to) {
    return {
      convertedAmount: round2(amount),
      rate: 1,
      cached: true,
      updatedAtUtc: new Date().toISOString(),
      provider: 'native'
    };
  }
  const result = await getExchangeRate({ base: from, target: to, amount }, options);
  return {
    convertedAmount: result.convertedAmount,
    rate: result.rate,
    cached: result.cached,
    updatedAtUtc: result.updatedAtUtc,
    provider: result.provider
  };
}

function clearMemoryCache() {
  memoryCache.clear();
}

module.exports = {
  getExchangeRate,
  convertAmount,
  clearMemoryCache
};

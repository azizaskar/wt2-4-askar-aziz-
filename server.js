const http = require('node:http');
const fsp = require('node:fs/promises');
const path = require('node:path');

const { calculateDeposit } = require('./lib/calculator');
const { validateDepositInput } = require('./lib/validate');
const { getHistory, saveCalculation, clearHistory } = require('./lib/storage');
const { sendHtml, sendJson, parseUrl, readFormBody } = require('./lib/http-utils');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const STUDENT_INFO = {
  name: 'Askar Aziz',
  studentId: '250208',
  variant: 4,
  domain: 'Personal Finance Tracker'
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderLayout(title, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} · ${STUDENT_INFO.domain}</title>
  <link rel="stylesheet" href="/style.css" />
</head>
<body>
  <div class="container">
    <nav class="nav">
      <a href="/">Calculator</a>
      <a href="/about">About</a>
    </nav>
    ${bodyHtml}
    <footer>
      ${escapeHtml(STUDENT_INFO.name)} · Student ID: ${escapeHtml(STUDENT_INFO.studentId)} · Variant ${STUDENT_INFO.variant}
    </footer>
  </div>
</body>
</html>`;
}

function renderFormWithErrors(raw, errors) {
  const errList = Object.values(errors)
    .map((msg) => `<li>${escapeHtml(msg)}</li>`)
    .join('');

  return renderLayout(
    'Validation Error',
    `<div class="card">
      <h1>Deposit Calculator</h1>
      <div class="error-box">
        <strong>Please fix the following errors:</strong>
        <ul>${errList}</ul>
      </div>
      <form action="/calculate" method="POST">
        <label for="initialAmount">Initial Amount (KZT)</label>
        <input id="initialAmount" name="initialAmount" type="number" min="0" max="1000000000" step="any" value="${escapeHtml(raw.initialAmount)}" required />

        <label for="monthlyTopUp">Monthly Top-Up (KZT)</label>
        <input id="monthlyTopUp" name="monthlyTopUp" type="number" min="0" max="100000000" step="any" value="${escapeHtml(raw.monthlyTopUp)}" required />

        <label for="annualRate">Annual Rate (%)</label>
        <input id="annualRate" name="annualRate" type="number" min="0" max="100" step="any" value="${escapeHtml(raw.annualRate)}" required />

        <label for="months">Term (Months)</label>
        <input id="months" name="months" type="number" min="1" max="360" step="1" value="${escapeHtml(raw.months)}" required />

        <label for="capitalization">Capitalization</label>
        <select id="capitalization" name="capitalization" required>
          <option value="monthly" ${raw.capitalization === 'monthly' ? 'selected' : ''}>Monthly capitalization (Compound)</option>
          <option value="none" ${raw.capitalization === 'none' ? 'selected' : ''}>No capitalization (Simple)</option>
        </select>

        <button type="submit">Calculate Deposit</button>
      </form>
    </div>`
  );
}

function renderResultPage(input, result, recentHistory) {
  const isCompound = result.category === 'compound';
  const badgeClass = isCompound ? 'badge-compound' : 'badge-simple';
  const badgeLabel = isCompound ? 'Compound (Monthly)' : 'Simple (No Capitalization)';

  const scheduleRows = result.schedule
    .map(
      (row) => `<tr>
        <td>${row.month}</td>
        <td>${row.contributed.toLocaleString()} KZT</td>
        <td>${row.interest.toLocaleString()} KZT</td>
        <td><strong>${row.balance.toLocaleString()} KZT</strong></td>
      </tr>`
    )
    .join('');

  const historyRows = recentHistory
    .slice(0, 10)
    .map(
      (item) => `<li>
        <strong>${item.result.finalBalance.toLocaleString()} KZT</strong>
        (${item.input.months} mo @ ${item.input.annualRate}%, ${escapeHtml(item.result.category)})
        — <small>${escapeHtml(item.createdAt)}</small>
      </li>`
    )
    .join('');

  return renderLayout(
    'Calculation Result',
    `<div class="card">
      <h1>Deposit Result</h1>
      <p><span class="badge ${badgeClass}">${badgeLabel}</span></p>
      <p><strong>Initial:</strong> ${input.initialAmount.toLocaleString()} KZT ·
         <strong>Monthly Top-Up:</strong> ${input.monthlyTopUp.toLocaleString()} KZT ·
         <strong>Rate:</strong> ${input.annualRate}% ·
         <strong>Term:</strong> ${input.months} months</p>
      <p><strong>Total Contributed:</strong> ${result.totalContributed.toLocaleString()} KZT</p>
      <p><strong>Interest Earned:</strong> ${result.interestEarned.toLocaleString()} KZT</p>
      <p><strong>Final Balance:</strong> <span style="font-size:20px;color:#0284c7;">${result.finalBalance.toLocaleString()} KZT</span></p>
      <p><a href="/">← Calculate again</a></p>
    </div>

    <div class="card">
      <h3>Month-by-Month Schedule</h3>
      <table>
        <thead>
          <tr><th>Month</th><th>Contributed</th><th>Interest</th><th>Balance</th></tr>
        </thead>
        <tbody>${scheduleRows}</tbody>
      </table>
    </div>

    <div class="card">
      <h3>Last 10 Calculations</h3>
      <ul>${historyRows || '<li>No calculations yet.</li>'}</ul>
    </div>`
  );
}

// Route table (Bonus: Map of "METHOD /path" -> handler)
const routes = new Map();

routes.set('GET /', async (req, res) => {
  const html = await fsp.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  return sendHtml(res, 200, html);
});

routes.set('GET /style.css', async (req, res) => {
  const css = await fsp.readFile(path.join(PUBLIC_DIR, 'style.css'), 'utf8');
  res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
  res.end(css);
});

routes.set('GET /about', async (req, res) => {
  const html = renderLayout(
    'About',
    `<div class="card">
      <h1>About This Project</h1>
      <p><strong>Student:</strong> ${escapeHtml(STUDENT_INFO.name)}</p>
      <p><strong>Student ID:</strong> ${escapeHtml(STUDENT_INFO.studentId)}</p>
      <p><strong>Variant:</strong> ${STUDENT_INFO.variant} — ${escapeHtml(STUDENT_INFO.domain)}</p>
      <p>Built with pure Node.js (<code>node:http</code>, <code>node:fs/promises</code>, <code>node:test</code>) for WT2 Assignment 1.</p>
    </div>`
  );
  return sendHtml(res, 200, html);
});

routes.set('POST /calculate', async (req, res) => {
  const raw = await readFormBody(req);
  const check = validateDepositInput(raw);
  if (!check.ok) {
    return sendHtml(res, 400, renderFormWithErrors(raw, check.errors));
  }
  const result = calculateDeposit(check.values);
  await saveCalculation(check.values, result);
  const history = await getHistory();
  return sendHtml(res, 200, renderResultPage(check.values, result, history));
});

routes.set('GET /api/calculate', async (req, res, { query }) => {
  const check = validateDepositInput(query);
  if (!check.ok) {
    return sendJson(res, 400, { error: 'ValidationError', details: check.errors });
  }
  const result = calculateDeposit(check.values);
  const saved = await saveCalculation(check.values, result);
  return sendJson(res, 200, {
    input: saved.input,
    result: saved.result,
    calculatedAt: saved.createdAt
  });
});

routes.set('GET /api/history', async (req, res, { query }) => {
  let limit = 20;
  if (query.limit !== undefined) {
    if (query.limit.trim() === '') {
      return sendJson(res, 400, { error: 'ValidationError', details: { limit: 'Limit must be an integer between 1 and 100.' } });
    }
    const parsed = Number(query.limit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      return sendJson(res, 400, { error: 'ValidationError', details: { limit: 'Limit must be an integer between 1 and 100.' } });
    }
    limit = parsed;
  }
  const history = await getHistory();
  return sendJson(res, 200, history.slice(0, limit));
});

routes.set('DELETE /api/history', async (req, res) => {
  await clearHistory();
  res.writeHead(204);
  res.end();
});

// Bonus: CSV export (+0.5)
routes.set('GET /api/history.csv', async (req, res) => {
  const history = await getHistory();
  const header = 'id,initialAmount,monthlyTopUp,annualRate,months,capitalization,finalBalance,interestEarned,category,createdAt';
  const rows = history.map((h) =>
    [
      h.id,
      h.input.initialAmount,
      h.input.monthlyTopUp,
      h.input.annualRate,
      h.input.months,
      h.input.capitalization,
      h.result.finalBalance,
      h.result.interestEarned,
      h.result.category,
      h.createdAt
    ].join(',')
  );
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="history.csv"'
  });
  res.end([header, ...rows].join('\n'));
});

function getAllowedMethods(pathname) {
  const methods = [];
  for (const key of routes.keys()) {
    const [m, p] = key.split(' ');
    if (p === pathname) methods.push(m);
  }
  return methods;
}

const server = http.createServer(async (req, res) => {
  const start = process.hrtime.bigint();
  const parsed = parseUrl(req);

  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    console.log(`${new Date().toISOString()} ${req.method} ${parsed.pathname} ${res.statusCode} ${ms.toFixed(1)}ms`);
  });

  try {
    const handler = routes.get(`${req.method} ${parsed.pathname}`);
    if (handler) {
      return await handler(req, res, parsed);
    }

    const allowed = getAllowedMethods(parsed.pathname);
    if (allowed.length > 0) {
      const allowHeader = allowed.join(', ');
      if (parsed.pathname.startsWith('/api/')) {
        return sendJson(res, 405, { error: 'Method Not Allowed' }, { Allow: allowHeader });
      }
      return sendHtml(res, 405, renderLayout('405 Method Not Allowed', '<div class="card"><h1>405 Method Not Allowed</h1><a href="/">Go Home</a></div>'), { Allow: allowHeader });
    }

    if (parsed.pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'Not Found' });
    }
    return sendHtml(res, 404, renderLayout('404 Not Found', '<div class="card"><h1>404 Page Not Found</h1><a href="/">Go Home</a></div>'));
  } catch (err) {
    if (err.status === 413) {
      return sendHtml(res, 413, renderLayout('413 Payload Too Large', '<div class="card"><h1>413 Payload Too Large</h1><p>Request body must not exceed 10 KB.</p><a href="/">Go Home</a></div>'));
    }
    console.error(err);
    if (parsed.pathname.startsWith('/api/')) {
      return sendJson(res, 500, { error: 'Internal Server Error' });
    }
    return sendHtml(res, 500, renderLayout('500 Server Error', '<div class="card"><h1>500 Internal Server Error</h1><p>Something went wrong.</p></div>'));
  }
});

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
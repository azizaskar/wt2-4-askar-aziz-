# WT2 Assignment 2 — Personal Finance Tracker (Variant 4)

**Student:** Askar Aziz  
**Student ID:** 250208  
**Variant:** 4 — Personal Finance Tracker (`Transaction` + Deposit Calculator)

## How to Install and Run

```bash
npm install
npm test
npm start
```

Open `http://localhost:3000` in your browser (or `npm run dev` for watch mode).

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP server listening port |

## Page Routes (EJS)

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/` | Home page with overview and links |
| `GET` | `/transactions` | Paginated list with search (`?q=`), filter (`?type=`, `?category=`), sort (`?sort=&order=`) |
| `GET` | `/transactions/new` | Empty create form |
| `POST` | `/transactions` | Create transaction (`303` redirect on success, `400`/`409` form on error) |
| `GET` | `/transactions/:id` | Transaction details (`404` if missing) |
| `GET` | `/transactions/:id/edit` | Pre-filled edit form |
| `POST` | `/transactions/:id` | Update transaction (`303` redirect on success) |
| `POST` | `/transactions/:id/delete` | Delete transaction (`303` redirect to `/transactions`) |
| `GET` | `/calculator` | Deposit calculator (A1 feature integrated into Express + EJS) |
| `GET` | `/about` | Student, variant, and business rules info |

## JSON API Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/transactions` | JSON array supporting `?q=`, `?type=`, `?category=`, `?sort=`, `?order=` (`400` on invalid query) |
| `GET` | `/api/transactions/:id` | Single transaction JSON (`404` JSON if missing) |
| `GET` | `/api/calculate` | Deposit calculator JSON (`400` JSON on invalid query) |

## Business Rules

1. **No Future Dates (`400`):** A transaction `date` cannot be greater than today's date.
2. **Duplicate Guard (`409 Conflict`):** Creating or updating a transaction with the exact same `date`, `type`, `category`, `amount`, `currency`, and `note` is rejected with `409 Conflict`.

## Decisions

1. **Layered MVC + Service + Repository:** Routes only mount middleware/controllers; controllers only handle `req`/`res`; `transactions.service.js` holds business rules and filtering/sorting; `transactions.repository.js` is the only file touching `fs/promises`.
2. **Reusable Schema Validation:** `middlewares/validate.js` is a factory used by both `POST /transactions` and `POST /transactions/:id` so validation rules are never duplicated.
3. **app.js / server.js Split:** `app.js` exports the configured Express app without calling `listen()`, allowing tests to import `app` cleanly.
4. **Post/Redirect/Get (`303`):** Successful `POST` mutations redirect with `303 See Other` so refreshing the browser never submits a duplicate transaction.

## Screenshots (A2)

- `screenshots/a2-list.png` — Transactions list with search/filter/sort & pagination
- `screenshots/a2-form-error.png` — Create form with `400` validation errors and preserved values
- `screenshots/a2-details.png` — Transaction details page
- `screenshots/a2-404.png` — 404 Not Found page
- `screenshots/a2-xss-test.png` — `<script>alert(1)</script>` safely escaped as text (`<%= %>`)

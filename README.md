# WT2 Assignment 1 — Personal Finance Tracker (Variant 4)

**Student:** Askar Aziz  
**Student ID:** 250208  
**Variant:** 4 — Personal Finance Tracker (Deposit Calculator with Monthly Top-Ups)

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

## Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/` | Deposit calculator HTML form |
| `GET` | `/style.css` | Stylesheet |
| `GET` | `/about` | Student & variant info page |
| `POST` | `/calculate` | Validates form body (≤10 KB), calculates, saves history, returns HTML |
| `GET` | `/api/calculate` | Calculates from query string, returns JSON (or `400 ValidationError`) |
| `GET` | `/api/history` | Returns saved calculations (`?limit=1..100`, default `20`) |
| `DELETE` | `/api/history` | Clears history (`204 No Content`) |
| `GET` | `/api/history.csv` | Exports history as downloadable CSV |

## Decisions

1. `lib/calculator.js` was kept as a pure function with zero I/O so it can be unit-tested directly with `node:test` and reused in Assignment 2.
2. `lib/validate.js` checks for empty or missing strings before calling `Number()` so empty fields are never silently coerced to `0`.
3. `lib/storage.js` uses `node:fs/promises` with a sequential promise queue (`writeQueue`) so concurrent requests never overwrite `data/history.json`.
4. `server.js` uses a `Map` route table (`"METHOD /path"`) so `404` and `405` (with `Allow` header) are handled consistently in one place.

## Screenshots

- `screenshots/form.png` — Main form
- `screenshots/result.png` — Result page with schedule & last 10 calculations
- `screenshots/error400.png` — Validation error (`400`) keeping entered values
- `screenshots/postman.png` — `GET /api/calculate` JSON response in Postman
# Operating ReshmeTrack
Everything needed to run, maintain and change ReshmeTrack. For what it is and why, see the [README](../README.md). Paths below are from the project folder.

## Run (Windows PowerShell)
Requires Python 3.11+ and Node 20+.

After the first setup below, just double-click `Start ReshmeTrack.bat`: it starts what is not running, waits for the CSB check and the backup, and opens the site. Close its two minimized windows to stop.

Terminal 1:
```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env   # skip if .env exists
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```
Terminal 2:
```powershell
cd frontend
npm ci
npm run dev
```
Open http://localhost:4731. API docs: http://127.0.0.1:8000/docs.

## Staff accounts
Staff sign in at http://localhost:4731/admin. Create the first super admin on this computer:
```powershell
cd backend
.\.venv\Scripts\python.exe manage.py create-super-admin
```
`reset-password`, `disable` and `list` work the same way.

| | Super admin | Admin | Staff |
|---|---|---|---|
| Add prices, edit any price | Yes | Yes | Yes |
| Delete or move any entry | Yes | Yes | Own only |
| Add, reset, disable, sign out staff | Yes | Yes | No |
| Create, edit, delete admins; set anyone's role and access | Yes | No | No |
| Hide CSB figures, delete farmers' alerts, account history | Yes | No | No |

The super admin can switch each person's access on or off; the server enforces it on every request. Super admins are managed only on this computer. Deleted user IDs are never reused. Passwords are hashed with scrypt; five wrong tries lock a user ID for 15 minutes; sessions end after 30 idle minutes or 12 hours. Price and account history is append-only: the database refuses edits and deletions.

The session cookie is always `Secure`: sign-in works on http://localhost and over HTTPS, nowhere else. When hosting, serve `index.html` for `/admin`, and send `X-Frame-Options: DENY`.

### Try it on a phone
Double-click `Open on phone.bat` and follow what it shows: the phone must be on the same Wi-Fi, and the computer on. Close its window to stop sharing.

By hand: with the backend running, run `npm run phone` in `frontend`, then open `http://<this computer's Wi-Fi address>:4732` on a phone on the same Wi-Fi (`ipconfig` shows the address). Anyone on that Wi-Fi can open it, so use a network you trust and stop it with Ctrl+C afterwards. Staff actions are blocked there.

### The app
The built site is an installable app (PWA): it opens without internet, showing the last prices with the time they were saved. `Start ReshmeTrack.bat` serves it; `npm run dev` is for development and has no offline support. Installing needs `http://localhost` or HTTPS. Staff pages, sign-in and alerts are never cached. `src/sw.js` is the service worker; the build fills in its version and file list.

## Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest
```
Parser tests use tables saved from the real CSB pages on 2026-12-01.

## Data
- **Sources:** the CSB [Karnataka bulletin](https://csb.gov.in/statistics/silk-bulletin/reeling-cocoons-prices) (Rs/kg) and [silk prices](https://csb.gov.in/Statistics/silk-prices) page, read at startup and every two hours from 8:30 to 22:30 IST. Both show only their current figures, so history accumulates while the app runs; a check missed during sleep runs on waking.
- **Units:** the silk prices page does not state units. Prices are read as Rs/kg, consistent with the bulletin. Quantity is not imported unless `CSB_QUANTITY_IS_MT=true`.
- **Precedence** for the same auction: manual, then CSB. If both CSB pages report the same auction, the silk prices page wins.
- **Demo data:** rolling 30 days of synthetic prices, only for series with no real data. Never mixed with real data, and never triggers alerts.
- **Alerts:** match auctions newer than those known when the alert was created and at most 7 days old. CSB and manual entries both count. Correcting a price can undo a match. Alerts expire after 90 days. No SMS or email. Tokens are kept in the browser.
- **Change** compares the previous available auction of the same data class.

- **Exact record:** `csb_records` keeps every row CSB publishes as printed, for all products and markets, including rows the app rejects; corrections are added beside the original. `csb_pages` keeps the whole page (gzip) whenever a figure changes. The database refuses edits and deletions in both.
- **Backups:** after every check, `backups/daily/` beside the database gets a verified copy for the day (30 days, then one a month for two years). It holds password hashes: keep copies private. To restore, stop the backend and replace `reshme.db` with a copy, removing any `reshme.db-wal` and `reshme.db-shm`.

## API
- GET /api/v1/rates/latest?market=Ramanagara
- GET /api/v1/rates/history?days=30&variety=BV&market=Ramanagara
- GET /api/v1/status
- /api/v1/admin/... (signed-in staff only; see `admin_api.py`)
- POST /api/v1/alerts (10 per hour per IP)
- GET /api/v1/alerts/{id} (X-Alert-Token)

## Before public deployment
Confirm CSB reuse permission and quantity units. Use a same-origin HTTPS reverse proxy with rate limiting: the built-in limit is per process and sees the proxy's IP unless uvicorn's proxy headers are configured. Run a single worker, since the scheduler is in-process. Add off-site backups and monitoring, have Kannada speakers review the wording, and test on low-end Android phones.

## Frontend notes
Kannada is the default language. Demo rows are never shown to farmers; a series with no real data says so. The 3D life cycle (`cocoonScene.js`, `lifecycle.js`) loads only when about to be seen, and falls back to `src/assets/stage-*.webp` for reduced motion, data saver, slow networks, low memory or no WebGL. `scripts/bake-*.js` regenerate its textures. After changing the scene, re-render the stills with `mountLifecycle(canvas, { still: true })` and `setPhase(0..4)`.

Opening reveal (`reveal.js`, gated in `index.html`): computers only (phones and tablets are a later feature), 2 seconds, once per browser session, skipped by any tap, key or scroll, and off for reduced motion, data saver, slow networks and deep links. To see it again, close the tab or run `sessionStorage.clear()` and reload.

## Demo
`backend/export_demo.py` writes `frontend/public/demo.json`: CSB prices only, never accounts, staff entries or alerts. `npm run build:demo` builds the site to `dist-demo/` for GitHub Pages, without a backend or service worker; `DEMO_BASE` sets its folder (default `/ReshmeTrack/`). `.github/workflows/demo.yml` publishes it when the repository is public.

## Brand
`ReshmeTrack-logo-kit/` is the source. After changing it, run `node scripts/import-logo.mjs` in `frontend/`, which regenerates `src/logo.js`. App icons in `public/` come from `scripts/bake-icons.js`, because the kit's PNG icons have a white cocoon instead of gold.

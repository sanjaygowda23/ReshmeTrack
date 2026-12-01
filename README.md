# ReshmeTrack | ರೇಷ್ಮೆ ಟ್ರ್ಯಾಕ್
Bilingual (English/Kannada) cocoon market dashboard for Ramanagara, Siddlaghatta, Kollegal and Kolar. Runnable locally; not a certified production deployment.

## Run (Windows PowerShell)
Requires Python 3.11+ and Node 20+. Run from this folder.

Terminal 1:
```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env   # skip if .env exists; then set ADMIN_KEY
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```
Terminal 2:
```powershell
cd frontend
npm ci
npm run dev
```
Open http://localhost:5173. API docs: http://127.0.0.1:8000/docs.

Admin endpoints stay disabled until `ADMIN_KEY` is at least 16 characters and not a placeholder.

## Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest
```
Parser tests use tables saved from the real CSB pages on 2026-12-01.

## Data
- **Sources:** the CSB [Karnataka bulletin](https://csb.gov.in/statistics/silk-bulletin/reeling-cocoons-prices) (Rs/kg) and [silk prices](https://csb.gov.in/Statistics/silk-prices) page, read at startup and at 14:30 and 18:30 IST. Both show only their current figures, so history accumulates while the app runs.
- **Units:** the silk prices page does not state units. Prices are read as Rs/kg, consistent with the bulletin. Quantity is not imported unless `CSB_QUANTITY_IS_MT=true`.
- **Precedence** for the same auction: manual, then CSB. If both CSB pages report the same auction, the silk prices page wins.
- **Demo data:** rolling 30 days of synthetic prices, only for series with no real data. Never mixed with real data, and never triggers alerts.
- **Alerts:** match auctions newer than those known when the alert was created and at most 7 days old. CSB and manual entries both count. Correcting a price can undo a match. Alerts expire after 90 days. No SMS or email. Tokens are kept in the browser.
- **Change** compares the previous available auction of the same data class.

## API
- GET /api/v1/rates/latest?market=Ramanagara
- GET /api/v1/rates/history?days=30&variety=BV&market=Ramanagara
- GET /api/v1/status
- POST /api/v1/scrape/trigger (X-Admin-Key)
- POST /api/v1/rates/manual (X-Admin-Key)
- POST /api/v1/alerts (10 per hour per IP)
- GET /api/v1/alerts/{id} (X-Alert-Token)

## Before public deployment
Confirm CSB reuse permission and quantity units. Use a same-origin HTTPS reverse proxy with rate limiting: the built-in limit is per process and sees the proxy's IP unless uvicorn's proxy headers are configured. Run a single worker, since the scheduler is in-process. Add backups, monitoring, and admin accounts with audit logs. Have Kannada speakers review the copy, and test on low-end Android.

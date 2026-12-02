# ReshmeTrack · ರೇಷ್ಮೆ ಟ್ರ್ಯಾಕ್

**Cocoon prices for silk farmers in Karnataka, in Kannada first.** ReshmeTrack collects the official auction prices from the Central Silk Board (CSB), keeps an exact day-by-day record of them, and turns them into what a farmer needs before selling: today's price, what a batch would earn, and which market pays more.

**[Live demo →](https://sanjaygowda23.github.io/ReshmeTrack/)** real CSB prices from a recorded snapshot; it does not update.

![Prices, earnings and the silk life cycle](docs/screenshots/prices.png)

## Why

Sericulture farmers around Ramanagara, which calls itself Asia's largest cocoon market, sell to auctions where prices move every day. The official figures exist, but on government pages in English, with no history, no comparison and nothing that answers "what will I get for 60 kg?". ReshmeTrack is built for a farmer on a cheap Android phone, reading Kannada.

## What it does

| For farmers | For market staff | Under the hood |
|---|---|---|
| Latest price for bivoltine and cross breed, with the change since the last auction | Sign in with super admin, admin and staff roles | Collects both CSB pages every two hours, and cross-checks them |
| Earnings: weight × price, minus fees, from lowest to highest bid | Per-person access switches, enforced by the server | Keeps every figure CSB publishes, word for word, which the database refuses to rewrite |
| Market comparison, only between auctions of the same day | Add, correct, move and delete prices, with append-only history of who did what | Never shows an old price as today's, online or offline |
| 7/30/90-day trend | Hide a wrong CSB figure without losing it | Verified database backup after every check |
| Price alerts, share on WhatsApp | Day-by-day report of what was recorded and what is missing | Installable app that opens without internet |

<p>
  <img src="docs/screenshots/phone-kannada.png" alt="The app on a phone, in Kannada" width="260">
  <img src="docs/screenshots/reveal.png" alt="Opening reveal: the logo" width="520">
</p>

![The silk life cycle in 3D: eggs, silkworm, spinning, cocoon, moth](docs/screenshots/life-cycle.png)

## Decisions worth explaining

**Honest data over a full-looking screen.** CSB sometimes publishes impossible rows (a minimum above the average). The scraper rejects them, records them anyway, and stays quiet only when the other CSB page has the same auction correctly. A market with no price says "No price reported by CSB" instead of showing a placeholder. Prices saved for offline use always show when they were saved.

**Accountability for prices that affect people's income.** Every change by staff is stored with who, when, and the values before and after. Database triggers make the history and the CSB record append-only. Staff can correct anyone's price but delete only their own, because moving or deleting someone else's entry would erase their work.

**Security sized to the risk.** Passwords are hashed with scrypt; five wrong tries lock a user ID for 15 minutes, counted before checking so parallel guesses cannot get round it. Sessions are `HttpOnly`, `Secure`, `SameSite=Strict` cookies, and every change needs a custom header, so another site, even another project on `localhost`, cannot act through a signed-in browser. Super admins are created and recovered only on the computer itself, so a stolen session can never lock the owner out.

**Fast on cheap phones.** The 3D scene and the chart library are downloaded only when they are about to be seen. Phones, reduced-motion settings, data saver and slow networks get still images instead of 3D. The opening reveal is under two seconds, plays once per session, and only on computers.

**Kannada first.** Kannada is the default; English is one tap away. Choices are large buttons rather than dropdowns, and every tap target is at least 44 px.

## Built with

**Backend:** Python, FastAPI, SQLite, APScheduler, BeautifulSoup · **Frontend:** React, Vite, Three.js (3D), Recharts, a hand-written service worker · **Tests:** pytest, 162 tests, including parsers run against real CSB pages

```mermaid
flowchart LR
  CSB[CSB price pages] -->|every 2 hours| S[scraper.py]
  S --> R[(csb_records<br/>exact, append-only)]
  S --> P[(rates<br/>what farmers see)]
  Staff[Staff panel] -->|signed in| A[admin_api.py]
  A --> P
  A --> H[(history<br/>append-only)]
  P --> API[FastAPI]
  API --> App[React app<br/>installable, offline]
  App --> F[Farmers]
```

| Folder | What is there |
|---|---|
| `backend/` | `scraper.py` and `archive.py` collect and record; `store.py` is the data layer; `auth.py` and `admin_api.py` handle accounts; `tests/` |
| `frontend/src/` | `App.jsx` and `components/` for farmers; `admin/` for staff; `lifecycle.js` and `cocoonScene.js` for the 3D; `sw.js` for offline |
| `docs/OPERATIONS.md` | Running, accounts, data rules, backups and the API in detail |

## Run it

Needs Python 3.11+ and Node 20+.

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\python.exe -m uvicorn main:app --port 8000
```
```powershell
cd frontend
npm ci
npm run dev        # http://localhost:4731
```

On Windows, after the first setup, `Start ReshmeTrack.bat` does all of this, waits for the first CSB check and opens the site. `Open on phone.bat` shares it with phones on the same Wi-Fi. Staff accounts start with `python manage.py create-super-admin`. Details are in [docs/OPERATIONS.md](docs/OPERATIONS.md).

The demo is built with `npm run build:demo` after exporting a snapshot with `python export_demo.py ../frontend/public/demo.json`. It contains CSB prices only: no accounts, staff entries or alerts.

## Status and limits

A personal project, run on one computer. It records prices only while that computer is on, and CSB shows only its latest auctions, so a missed day cannot be recovered later. The Kannada wording has not yet been reviewed by farmers, and it has not been tested on a range of real phones. The staff sign-in has not had an independent security review.

**Next:** a farmer's own sales notebook (weight, deductions, money received), built from real auction slips.

## Data source

Prices come from the Central Silk Board, Government of India ([Karnataka bulletin](https://csb.gov.in/statistics/silk-bulletin/reeling-cocoons-prices), [silk prices](https://csb.gov.in/Statistics/silk-prices)). ReshmeTrack is independent and not affiliated with CSB or the Government of Karnataka. Always confirm prices with the market before selling.

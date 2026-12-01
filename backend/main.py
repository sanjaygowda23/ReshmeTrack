import logging
import time
from collections import deque
from contextlib import asynccontextmanager

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import Depends, FastAPI, Header, HTTPException, Path, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import admin_api
import auth
import config
import store
from models import Alert, Market, Variety
from scraper import scrape

log = logging.getLogger('uvicorn.error')


@asynccontextmanager
async def lifespan(app):
    store.init()
    if not auth.has_super():
        log.warning('No super admin yet. Run: python manage.py create-super-admin')
    store.seed()
    scheduler = BackgroundScheduler(timezone=config.TZ)
    if config.ENABLE_SCHEDULER:
        scheduler.add_job(scrape, 'cron', hour='14,18', minute=30, coalesce=True, misfire_grace_time=3600)
        scheduler.add_job(store.seed, 'cron', hour=0, minute=1, misfire_grace_time=3600)
        scheduler.add_job(scrape, misfire_grace_time=None)  # Catch up on anything missed while stopped.
        scheduler.start()
    yield
    if scheduler.running:
        scheduler.shutdown(wait=False)


app = FastAPI(title='ReshmeTrack', lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=['GET', 'POST'],
                   allow_headers=['Content-Type', 'X-Alert-Token'])


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    # Do not echo input: NaN and Infinity cannot be serialized as JSON.
    return JSONResponse({'detail': [{'loc': e['loc'], 'msg': e['msg'], 'type': e['type']} for e in exc.errors()]}, 422)


_recent: dict[str, deque] = {}


def alert_limit(request: Request):
    """Per-process, per-IP limit. Multi-worker deployments also need a limit at the proxy."""
    ip, t = request.client.host if request.client else '', time.monotonic()
    for k, q in list(_recent.items()):
        if q[-1] < t - 3600:
            _recent.pop(k, None)
    q = _recent.get(ip, deque())
    while q and q[0] < t - 3600:
        q.popleft()
    if len(q) >= config.ALERTS_PER_HOUR:
        raise HTTPException(429, 'Too many alerts created; try again later')
    q.append(t)
    _recent[ip] = q


@app.get('/api/v1/rates/latest')
def latest(market: Market = 'Ramanagara'):
    return {'today': str(config.today()), 'rates': store.latest(market)}


@app.get('/api/v1/rates/history')
def history(days: int = Query(30, ge=1, le=90), variety: Variety | None = None, market: Market = 'Ramanagara'):
    return store.history(market, days, variety)


@app.get('/api/v1/status')
def status():
    return store.last_scrape()


app.include_router(admin_api.router)


@app.post('/api/v1/alerts', status_code=201, dependencies=[Depends(alert_limit)])
def alert(a: Alert):
    created = store.create_alert(a)
    if not created:
        raise HTTPException(503, 'Alert capacity reached')
    return created


@app.get('/api/v1/alerts/{id}')
def alert_status(id: int = Path(ge=1, le=2**63 - 1), x_alert_token: str = Header(default='')):
    r = store.get_alert(id, x_alert_token)
    if not r:
        raise HTTPException(404, 'Alert not found')
    return r

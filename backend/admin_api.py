"""The /api/v1/admin routes. Every one needs a signed-in account except login."""
import datetime
import sqlite3
import time
from collections import deque
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from pydantic import BaseModel, Field

import archive
import auth
import store
from models import Market, Rate, RateEdit, Variety
from scraper import scrape

COOKIE = 'reshme_session'
PATH = '/api/v1/admin'


def no_store(response: Response):
    response.headers['Cache-Control'] = 'no-store'


def same_site(request: Request):
    # Browsers cannot add this header from another site without a preflight, which CORS refuses. Cookies ignore
    # ports, so SameSite alone would not separate this from another project on localhost.
    if request.method != 'GET' and request.headers.get('x-requested-with') != 'ReshmeTrack':
        raise HTTPException(403, 'Missing request header')


router = APIRouter(prefix=PATH, dependencies=[Depends(no_store), Depends(same_site)])


def signed_in(request: Request):
    u = auth.session_user(request.cookies.get(COOKIE))
    if not u:
        raise HTTPException(401, 'setup' if not auth.has_super() else 'signin')
    return u


def user(u=Depends(signed_in)):
    if u['must_change']:
        raise HTTPException(403, 'must_change')
    return u


def super_admin(u=Depends(user)):
    if u['role'] != 'super':
        raise HTTPException(403, 'super_only')
    return u


def needs(perm):
    def check(u=Depends(user)):
        if not store.allowed(u, perm):
            raise HTTPException(403, 'no_access')
        return u
    return check


def set_cookie(response, token):
    # Always Secure. Browsers still accept it on http://localhost, and nowhere else without HTTPS. Do not relax this
    # by looking at the Host header: behind a proxy every request can look local.
    response.set_cookie(COOKIE, token, httponly=True, samesite='strict', secure=True, path=PATH, max_age=auth.ABSOLUTE)


_logins: deque = deque()


def login_limit():
    """Per process, all accounts together: bounds guessing spread over many user IDs."""
    t = time.monotonic()
    while _logins and _logins[0] < t - 900:
        _logins.popleft()
    if len(_logins) >= 60:
        raise HTTPException(429, 'locked')
    _logins.append(t)


class Login(BaseModel):
    username: str = Field(max_length=60)
    password: str = Field(max_length=128)


class NewPassword(BaseModel):
    current: str = Field(max_length=128)
    new: str = Field(max_length=128)


class NewUser(BaseModel):
    username: str = Field(max_length=30)
    name: str = Field(min_length=1, max_length=60)
    role: Literal['admin', 'staff'] = 'staff'


class EditUser(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    role: Literal['admin', 'staff']
    perms: list[Literal[auth.PERMS]]


class Hide(BaseModel):
    auction_date: datetime.date
    market: Market
    variety: Variety
    hidden: bool


class Active(BaseModel):
    active: bool


def guarded(action, *args):
    try:
        return action(*args)
    except auth.Denied:
        raise HTTPException(400, 'wrong') from None  # Not 401: the page reads that as "signed out".
    except auth.Locked:
        raise HTTPException(429, 'locked') from None
    except auth.Busy:
        raise HTTPException(503, 'busy') from None
    except auth.Weak:
        raise HTTPException(422, 'weak') from None


def checked(action, *args):
    try:
        return action(*args)
    except store.Missing:
        raise HTTPException(404, 'No such manual entry') from None
    except store.Conflict:
        raise HTTPException(409, 'The entry changed, or that auction already has one') from None
    except store.Forbidden:
        raise HTTPException(403, 'not_yours') from None


@router.post('/login', dependencies=[Depends(login_limit)])
def login(b: Login, response: Response):
    token, u = guarded(auth.login, b.username, b.password)
    set_cookie(response, token)
    return u


@router.get('/me')
def me(u=Depends(signed_in)):
    return u


@router.post('/logout')
def logout(request: Request, response: Response, u=Depends(signed_in)):
    auth.logout(request.cookies[COOKIE], u)
    response.delete_cookie(COOKIE, path=PATH)
    return {'ok': True}


@router.post('/password')
def password(b: NewPassword, response: Response, u=Depends(signed_in)):
    set_cookie(response, guarded(auth.change_password, u, b.current, b.new))
    return u | {'must_change': 0}


@router.get('/rates')
def rates(u=Depends(user)):
    return [r | {'mine': store.may_remove(u, r['created_by']), 'editable': store.may_edit(u, r['created_by'])}
            for r in store.manual_rates()]


@router.post('/rates', status_code=201)
def add(rate: Rate, u=Depends(needs('add'))):
    checked(store.add_manual, rate, u)
    return {'saved': True}


@router.put('/rates')
def edit(e: RateEdit, u=Depends(user)):
    checked(store.edit_manual, (str(e.auction_date), e.market, e.variety), e.updated_at, e.rate, u)
    return {'saved': True}


@router.delete('/rates')
def delete(auction_date: datetime.date, market: Market, variety: Variety, updated_at: str, u=Depends(user)):
    restored = checked(store.delete_manual, (str(auction_date), market, variety), updated_at, u)
    return {'deleted': True, 'restored': restored is not None}


@router.post('/scrape')
def fetch(u=Depends(needs('fetch'))):
    with store.db() as c:
        auth.event(c, u['username'], 'fetch-csb')
    return scrape()


@router.get('/csb')
def csb(u=Depends(super_admin)):
    return store.csb_list()


@router.post('/csb')
def hide(h: Hide, u=Depends(super_admin)):
    checked(store.set_hidden, (str(h.auction_date), h.market, h.variety), h.hidden, u)
    return {'ok': True}


@router.get('/alerts')
def alerts(u=Depends(super_admin)):
    return store.alert_list()


@router.delete('/alerts/{id}')
def remove_alert(id: int = Path(ge=1, le=2 ** 63 - 1), u=Depends(super_admin)):
    if not store.delete_alert(id):
        raise HTTPException(404, 'No such alert')
    with store.db() as c:
        auth.event(c, u['username'], 'alert-delete', f'#{id}')
    return {'ok': True}


@router.get('/history')
def history(before: int = Query(2 ** 62, ge=1, le=2 ** 62), u=Depends(needs('history'))):
    return store.price_history(before)


@router.get('/records')
def records(u=Depends(needs('history'))):
    return archive.report()


@router.get('/records/csb')
def csb_records(before: int = Query(2 ** 62, ge=1, le=2 ** 62), u=Depends(needs('history'))):
    return archive.records(before)


@router.get('/events')
def events(before: int = Query(2 ** 62, ge=1, le=2 ** 62), u=Depends(super_admin)):
    return store.account_events(before)


accounts = needs('accounts')
UserId = Annotated[int, Path(ge=1, le=2 ** 63 - 1)]


def found(ok):
    if not ok:
        raise HTTPException(404, 'No such account')
    return {'ok': True}


@router.get('/users')
def users(u=Depends(accounts)):
    return auth.users(u)


@router.post('/users', status_code=201)
def add_user(b: NewUser, u=Depends(accounts)):
    if b.role != 'staff' and u['role'] != 'super':
        raise HTTPException(403, 'super_only')
    temporary = auth.temporary_password()
    try:
        created = guarded(auth.create_user, b.username.strip().lower(), b.name.strip(), temporary, b.role, u['username'], True)
    except ValueError:
        raise HTTPException(422, 'username') from None
    except sqlite3.IntegrityError:
        raise HTTPException(409, 'username_taken') from None
    return {'user': created, 'temporary': temporary}


@router.put('/users/{id}')
def edit_user(id: UserId, b: EditUser, u=Depends(super_admin)):
    return found(auth.update_user(id, b.name.strip(), b.role, b.perms, u))


@router.delete('/users/{id}')
def delete_user(id: UserId, u=Depends(super_admin)):
    return found(auth.delete_user(id, u))


@router.post('/users/{id}/active')
def active(id: UserId, b: Active, u=Depends(accounts)):
    return found(auth.set_active(id, b.active, u))


@router.post('/users/{id}/signout')
def sign_out(id: UserId, u=Depends(accounts)):
    return found(auth.sign_out(id, u))


@router.post('/users/{id}/reset')
def reset(id: UserId, u=Depends(accounts)):
    temporary = auth.temporary_password()
    found(guarded(auth.reset_password, id, temporary, u))
    return {'temporary': temporary}

import sqlite3
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

import auth
import config
import main
import manage
import store
from test_admin import A, TODAY, add, change, first, other, remove
from test_app import HEAD, PW, RATES, client, csb, kolar, make_alert, put, signin  # noqa: F401

ALL = list(auth.PERMS)


def user(name):
    return next(u for u in auth.users({'role': 'super'}) if u['username'] == name)


def give(c, who, role='staff', perms=None, **kw):
    u = user(who)
    body = {'name': u['name'], 'role': role, 'perms': u['perms'] if perms is None else perms} | kw
    return c.put(f"{A}/users/{u['id']}", headers=HEAD, json=body).status_code


def act(c, m, name, what='', body=None):
    id = user(name)['id'] if isinstance(name, str) else name
    return c.request(m, f'{A}/users/{id}{what}', headers=HEAD, json=body).status_code


EVERY_ACTION = [('post', '/active', {'active': False}), ('post', '/reset', None), ('post', '/signout', None),
                ('put', '', {'name': 'X', 'role': 'staff', 'perms': []}), ('delete', '', None)]


def test_super_admin_creates_admins_and_staff(client):
    for role in ('admin', 'staff'):
        r = client.post(A + '/users', headers=HEAD, json={'username': 'a' + role, 'name': 'N', 'role': role})
        assert r.status_code == 201 and r.json()['user']['role'] == role and r.json()['user']['must_change'] == 1


def test_no_super_admin_can_be_made_from_the_web(client):
    assert client.post(A + '/users', headers=HEAD, json={'username': 'eve', 'name': 'E', 'role': 'super'}).status_code == 422
    other(client)
    assert give(client, 'asha', role='super') == 422
    assert [u['role'] for u in auth.users({'role': 'super'})] == ['super', 'staff']


@pytest.mark.parametrize('m,what,body', EVERY_ACTION)
def test_super_admin_may_do_everything_to_admins_and_staff(client, m, what, body):
    other(client, 'ravi', role='admin'), other(client)
    assert act(client, m, 'ravi', what, body) == 200 and act(client, m, 'asha', what, body) == 200


@pytest.mark.parametrize('m,what,body', EVERY_ACTION)
def test_nobody_manages_a_super_admin_or_themselves_from_the_web(client, m, what, body):
    other(client, 'second', role='super')
    ravi = other(client, 'ravi', role='admin')
    for who, name in ((client, 'second'), (client, 'boss'), (ravi, 'boss'), (ravi, 'ravi')):
        assert act(who, m, name, what, body) in (403, 404), (name, what)
    assert client.get(A + '/me').status_code == 200


def test_admin_manages_staff_but_not_admins_roles_access_or_deletion(client):
    ravi = other(client, 'ravi', role='admin')
    other(client, 'uma', role='admin'), other(client)
    assert [u['username'] for u in ravi.get(A + '/users').json()] == ['asha']
    assert ravi.post(A + '/users', headers=HEAD, json={'username': 'new1', 'name': 'N'}).status_code == 201
    assert ravi.post(A + '/users', headers=HEAD, json={'username': 'new2', 'name': 'N', 'role': 'admin'}).status_code == 403
    for m, what, body in EVERY_ACTION[:3]:
        assert act(ravi, m, 'asha', what, body) == 200 and act(ravi, m, 'uma', what, body) == 404
    for m, what, body in EVERY_ACTION[3:]:
        assert act(ravi, m, 'asha', what, body) == 403
    assert give(ravi, 'ravi', role='admin', perms=ALL) == 403


@pytest.mark.parametrize('path', ['/events', '/csb', '/alerts'])
def test_super_only_pages(client, path):
    assert client.get(A + path).status_code == 200
    assert other(client, 'ravi', role='admin').get(A + path).status_code == 403
    assert other(client).get(A + path).status_code == 403


@pytest.mark.parametrize('m,path,body', [('post', '/csb', {'auction_date': '2026-11-30', 'market': 'Kolar', 'variety': 'BV', 'hidden': True}), ('delete', '/alerts/1', None)])
def test_super_only_actions(client, m, path, body):
    assert other(client, 'ravi', role='admin').request(m, A + path, headers=HEAD, json=body).status_code == 403


def test_each_access_switch_is_enforced_at_once(client):
    asha = other(client)
    add(client)
    give(client, 'asha', perms=[])
    assert add(asha, market='Kollegal') == 403
    assert change(asha, first(asha), avg_price=650) == 403 and remove(asha, first(asha)) == 403
    assert asha.post(A + '/scrape', headers=HEAD).status_code == 403 and asha.get(A + '/history').status_code == 403
    give(client, 'asha', perms=['add'])
    assert add(asha, market='Kollegal') == 201
    give(client, 'asha', perms=['edit_any'])
    e = next(x for x in asha.get(RATES).json() if x['created_by'] == 'boss')
    assert change(asha, e, avg_price=650) == 200
    give(client, 'asha', perms=['delete_any'])
    e = next(x for x in asha.get(RATES).json() if x['created_by'] == 'boss')
    assert change(asha, e, avg_price=660) == 403 and remove(asha, e) == 200
    give(client, 'asha', perms=['history'])
    assert asha.get(A + '/history').status_code == 200


def test_losing_add_access_freezes_own_entries_too(client):
    asha = other(client)
    add(asha)
    give(client, 'asha', perms=[])
    assert change(asha, first(asha), avg_price=650) == 403 and remove(asha, first(asha)) == 403


def test_delete_access_alone_does_not_allow_moving(client):
    asha = other(client)
    add(client)
    give(client, 'asha', perms=['delete_any'])
    assert change(asha, first(asha), market='Kollegal') == 403
    give(client, 'asha', perms=['edit_any'])
    assert change(asha, first(asha), market='Kollegal') == 403
    give(client, 'asha', perms=['edit_any', 'delete_any'])
    assert change(asha, first(asha), market='Kollegal') == 200


def test_staff_can_never_hold_account_access(client):
    asha = other(client)
    assert give(client, 'asha', perms=ALL) == 200
    assert 'accounts' not in user('asha')['perms'] and asha.get(A + '/users').status_code == 403
    with store.db() as c:
        c.execute("UPDATE users SET perms='add,accounts' WHERE username='asha'")
    assert asha.get(A + '/users').status_code == 403


def test_admin_without_account_access_cannot_manage_staff(client):
    ravi = other(client, 'ravi', role='admin')
    give(client, 'ravi', role='admin', perms=['add'])
    assert ravi.get(A + '/users').status_code == 403


def test_unknown_access_refused(client):
    other(client)
    assert give(client, 'asha', perms=['everything']) == 422


def test_role_change_signs_out_and_takes_effect(client):
    ravi = other(client, 'ravi', role='admin')
    assert give(client, 'ravi', role='staff', perms=ALL) == 200
    assert ravi.get(A + '/me').status_code == 401
    signin(ravi, 'ravi')
    assert ravi.get(A + '/users').status_code == 403


def test_access_change_alone_keeps_the_session(client):
    asha = other(client)
    give(client, 'asha', perms=['add'])
    assert asha.get(A + '/me').json()['perms'] == ['add']


def test_sign_out_everywhere(client):
    asha = other(client)
    act(client, 'post', 'asha', '/signout')
    assert asha.get(A + '/me').status_code == 401 and signin(asha, 'asha').status_code == 200


def test_deleted_account(client):
    asha = other(client)
    id = user('asha')['id']
    add(asha)
    assert act(client, 'delete', id) == 200
    assert asha.get(A + '/me').status_code == 401
    assert signin(asha, 'asha').status_code == 400 and signin(asha, 'asha', '').status_code == 400
    assert 'asha' not in client.get(A + '/users').text
    assert client.post(A + '/users', headers=HEAD, json={'username': 'asha', 'name': 'Other'}).status_code == 409  # Never reused.
    assert client.get(A + '/history').json()[0]['actor'] == 'asha' and first(client)['created_by'] == 'asha'
    for m, what, body in EVERY_ACTION:
        assert act(client, m, id, what, body) == 404
    with store.db() as c:
        assert c.execute('SELECT password FROM users WHERE id=?', (id,)).fetchone()[0] == ''
    assert auth.local_reset('asha', PW) is False


def test_account_changes_are_recorded_in_detail(client):
    other(client)
    give(client, 'asha', role='admin', perms=ALL, name='Asha R')
    act(client, 'delete', 'asha')
    e = client.get(A + '/events').json()
    assert (e[0]['action'], e[0]['target']) == ('user-delete', 'asha')
    assert e[1]['action'] == 'user-edit' and 'staff > admin' in e[1]['target'] and '+delete_any' in e[1]['target'] and 'Asha R' in e[1]['target']


def hide(c, hidden=True, **kw):
    key = {'auction_date': str(config.today()), 'market': 'Kolar', 'variety': 'BV'}
    return c.post(A + '/csb', headers=HEAD, json=key | {'hidden': hidden} | kw).status_code


def test_hidden_csb_price_leaves_the_site_and_stays_hidden_after_fetching(client):
    csb(config.today() - timedelta(days=1))
    csb(config.today(), top=9000)
    assert hide(client) == 200
    assert kolar(client)['auction_date'] == str(config.today() - timedelta(days=1))
    assert str(config.today()) not in [r['auction_date'] for r in client.get('/api/v1/rates/history?market=Kolar&variety=BV').json()]
    csb(config.today(), top=9000)
    assert kolar(client)['auction_date'] == str(config.today() - timedelta(days=1))
    assert hide(client, False) == 200 and kolar(client)['max_price'] == 9000
    assert [h['action'] for h in client.get(A + '/history').json()] == ['unhide', 'hide']


def test_hiding_cancels_the_alert_it_triggered(client):
    matched = make_alert(client)
    csb(config.today(), top=900)
    assert matched()
    hide(client)
    assert matched() is None
    hide(client, False)
    assert matched()


def test_hiding_leaves_a_manual_price_alone_and_delete_does_not_revive_it(client):
    csb(config.today())
    put(client)
    assert hide(client) == 200 and kolar(client)['source'] == 'manual'
    assert remove(client, first(client)) == 200
    assert kolar(client) is None or kolar(client)['source'] != 'csb'


def test_a_hidden_price_can_be_replaced_by_hand(client):
    csb(config.today())
    hide(client)
    assert add(client) == 201 and kolar(client)['source'] == 'manual'


def test_hide_refuses_unknown_and_repeats(client):
    assert hide(client) == 404
    csb(config.today())
    assert [hide(client), hide(client), hide(client, False), hide(client, False)] == [200, 409, 200, 409]


def test_csb_list_shows_state(client):
    csb(config.today())
    put(client)
    hide(client)
    r = client.get(A + '/csb').json()[0]
    assert (r['hidden'], r['overridden'], r['avg_price']) == (1, 1, 500)


def test_alerts_listed_without_tokens_and_deleted(client):
    matched = make_alert(client)
    text = client.get(A + '/alerts')
    assert 'token' not in text.text and text.json()[0]['threshold'] == 850
    assert [client.delete(A + '/alerts/1', headers=HEAD).status_code for _ in range(2)] == [200, 404]
    with pytest.raises(KeyError):
        matched()
    assert client.get(A + '/events').json()[0]['action'] == 'alert-delete'


def test_huge_ids_are_refused(client):
    for path in ('/users/99999999999999999999', '/alerts/99999999999999999999'):
        assert client.delete(A + path, headers=HEAD).status_code == 422


def test_old_owner_accounts_become_super_admins(tmp_path, monkeypatch):
    monkeypatch.setattr(config, 'DB', str(tmp_path / 'old.db'))
    monkeypatch.setattr(auth, 'N', 2 ** 4)
    pw = auth.hash_password(PW)
    with store.db() as c:
        c.execute("""CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
            password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('owner','staff')), active INTEGER NOT NULL, must_change INTEGER NOT NULL, created_at TEXT)""")
        c.executemany('INSERT INTO users VALUES(?,?,?,?,?,1,0,NULL)', [(3, 'boss', 'Boss', pw, 'owner'), (7, 'asha', 'Asha', pw, 'staff')])
    store.init()
    store.init()
    got = {u['username']: (u['id'], u['role'], u['perms']) for u in auth.users({'role': 'super'})}
    assert got == {'boss': (3, 'super', ALL), 'asha': (7, 'staff', list(auth.DEFAULTS['staff']))}
    assert auth.login('boss', PW)[1]['role'] == 'super'
    with pytest.raises(sqlite3.IntegrityError):
        auth.create_user('boss', 'x', PW, 'staff', 't', False)


def test_manage_disable_protects_the_last_super_admin(client, monkeypatch):
    monkeypatch.setattr('builtins.input', lambda _: 'boss')
    with pytest.raises(SystemExit, match='only super admin'):
        manage.main('disable')
    auth.create_user('second', 'S', PW, 'super', 't', False)
    manage.main('disable')
    assert client.get(A + '/me').status_code == 401 and auth.has_super()


def test_second_browser_sees_changes_made_by_the_first(client):
    asha = other(client)
    assert TestClient(main.app, base_url='https://localhost').get(RATES).status_code == 401
    add(client)
    assert first(asha)['created_by'] == 'boss' and (first(asha)['editable'], first(asha)['mine']) == (True, False)
    assert TODAY['market'] == first(asha)['market']

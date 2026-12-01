import sqlite3
import threading
import time

import pytest
from fastapi.testclient import TestClient

import admin_api
import auth
import config
import main
import manage
import store
from test_app import HEAD, PW, RATES, client, signin  # noqa: F401

A = '/api/v1/admin'
TODAY = {'market': 'Kolar', 'variety': 'BV', 'min_price': 500, 'avg_price': 600, 'max_price': 900}


def other(c, name='asha', must_change=False, role='staff'):
    """A second browser, signed in as someone else."""
    auth.create_user(name, name.title(), PW, role, 'test', must_change)
    o = TestClient(main.app, base_url='https://localhost', raise_server_exceptions=False)
    assert signin(o, name).status_code == 200
    return o


def add(c, **kw):
    return c.post(RATES, headers=HEAD, json=TODAY | {'auction_date': str(config.today())} | kw).status_code


def first(c):
    return c.get(RATES).json()[0]


def change(c, e, **kw):
    key = {k: e[k] for k in ('auction_date', 'market', 'variety', 'updated_at')}
    rate = {k: e[k] for k in ('auction_date', 'market', 'variety', 'min_price', 'avg_price', 'max_price', 'arrival_mt')} | kw
    return c.put(RATES, headers=HEAD, json=key | {'rate': rate}).status_code


def remove(c, e):
    return c.delete(RATES, headers=HEAD, params={k: e[k] for k in ('auction_date', 'market', 'variety', 'updated_at')}).status_code


def age(field, seconds):
    with store.db() as c:
        c.execute(f'UPDATE sessions SET {field}={field}-?', (seconds,))


def routes():
    """Every admin route, read from the app's own schema so that a new one cannot be forgotten."""
    for path, methods in main.app.openapi()['paths'].items():
        if path.startswith(A):
            for m in methods:
                yield m, path.replace('{id}', '1')


def test_every_admin_route_needs_sign_in(client):
    client.cookies.clear()
    found = list(routes())
    assert len(found) >= 14
    for m, path in found:
        if path != A + '/login':
            assert client.request(m, path, headers=HEAD).status_code == 401, (m, path)


def test_every_change_needs_the_request_header(client):
    for m, path in routes():
        if m != 'get':
            assert client.request(m, path).status_code == 403, (m, path)


def test_staff_cannot_use_owner_routes(client):
    asha = other(client)
    for m, path, body in [('get', '/users', None), ('post', '/users', {'username': 'eve', 'name': 'Eve'}), ('get', '/events', None),
                          ('post', '/users/1/active', {'active': False}), ('post', '/users/1/reset', None)]:
        assert asha.request(m, A + path, headers=HEAD, json=body).status_code == 403, path
    assert [u['username'] for u in auth.users({'role': 'super'})] == ['boss', 'asha']


def test_shared_key_is_gone(client):
    client.cookies.clear()
    for path in ('/api/v1/rates/manual', '/api/v1/scrape/trigger'):
        assert client.post(path, headers=HEAD | {'X-Admin-Key': 'x' * 43}).status_code == 404
    assert not hasattr(config, 'ADMIN_KEY')


def test_wrong_unknown_and_disabled_look_the_same(client):
    other(client)
    auth.set_active(2, False, {'role': 'super', 'username': 'boss'})
    replies = [signin(client, n, p) for n, p in (('boss', 'nope nope 1'), ('nobody', PW), ('asha', PW))]
    assert {(r.status_code, r.text) for r in replies} == {(400, '{"detail":"wrong"}')}


def test_user_id_ignores_case_and_spaces(client):
    assert signin(client, '  BOSS ').status_code == 200


@pytest.mark.parametrize('name', ['boss', 'nobody'])
def test_lockout_even_with_the_right_password_and_for_unknown_ids(client, name):
    assert [signin(client, name, 'wrong wrong 1').status_code for _ in range(5)] == [400] * 5
    assert signin(client, name).status_code == 429
    with store.db() as c:
        c.execute('UPDATE login_tries SET since=since-?', (auth.LOCK + 1,))
    assert signin(client, name).status_code == (200 if name == 'boss' else 400)


def test_success_clears_failed_tries(client):
    for _ in range(3):
        assert [signin(client, 'boss', 'wrong wrong 1').status_code for _ in range(4)] == [400] * 4
        assert signin(client, 'boss').status_code == 200


def test_parallel_guesses_cannot_beat_the_lockout(client, monkeypatch):
    checked = []
    real = auth.verify
    monkeypatch.setattr(auth, 'verify', lambda p, s: (checked.append(p), time.sleep(0.02), real(p, s))[2])

    def guess(i):
        try:
            auth.login('boss', f'guess number {i}')
        except (auth.Denied, auth.Locked):
            pass
    threads = [threading.Thread(target=guess, args=(i,)) for i in range(25)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert len(checked) == auth.TRIES


def test_login_flood_is_limited(client):
    codes = [signin(client, f'user{i}').status_code for i in range(62)]
    assert codes[-1] == 429


def test_password_change_attempts_are_limited_too(client):
    codes = [client.post(A + '/password', headers=HEAD, json={'current': 'bad', 'new': 'another good 1'}).status_code for _ in range(6)]
    assert codes == [400] * 5 + [429]


def test_cookie_flags(client):
    h = signin(client, 'boss').headers['set-cookie'].lower()
    assert 'httponly' in h and 'samesite=strict' in h and f'path={A}' in h and '; secure' in h
    plain = TestClient(main.app, base_url='http://127.0.0.1:8000')
    assert '; secure' in signin(plain, 'boss').headers['set-cookie'].lower()


def test_admin_replies_are_never_cached(client):
    assert client.get(A + '/me').headers['cache-control'] == 'no-store'


@pytest.mark.parametrize('field,seconds', [('seen', auth.IDLE + 1), ('created', auth.ABSOLUTE + 1)])
def test_sessions_expire(client, field, seconds):
    assert client.get(A + '/me').status_code == 200
    age(field, seconds)
    assert client.get(A + '/me').status_code == 401


def test_activity_keeps_a_session_alive(client):
    for _ in range(3):
        age('seen', auth.IDLE - 60)
        assert client.get(A + '/me').status_code == 200


def test_logout_ends_the_session_on_the_server(client):
    token = client.cookies.get(admin_api.COOKIE)
    client.post(A + '/logout', headers=HEAD)
    assert auth.session_user(token) is None


def test_nothing_secret_is_stored_or_returned_in_plain(client):
    created = client.post(A + '/users', headers=HEAD, json={'username': 'asha', 'name': 'Asha'}).json()
    token = client.cookies.get(admin_api.COOKIE)
    with store.db() as c:
        dump = '\n'.join(c.iterdump())
    assert PW not in dump and created['temporary'] not in dump and token not in dump
    assert 'scrypt$' in dump and 'scrypt$' not in client.get(A + '/users').text


def test_new_staff_must_change_the_temporary_password_first(client):
    temporary = client.post(A + '/users', headers=HEAD, json={'username': 'Asha', 'name': 'Asha'}).json()['temporary']
    asha = TestClient(main.app, base_url='https://localhost')
    assert signin(asha, 'asha', temporary).json()['must_change'] == 1
    for m, path in (('get', '/rates'), ('get', '/history'), ('post', '/scrape')):
        assert asha.request(m, A + path, headers=HEAD).status_code == 403
    r = asha.post(A + '/password', headers=HEAD, json={'current': temporary, 'new': 'my own words 7'})
    assert r.status_code == 200 and asha.get(RATES).status_code == 200
    assert signin(client, 'asha', temporary).status_code == 400


@pytest.mark.parametrize('new', ['short1', 'aaaaaaaaaaaa', 'password123', 'iamboss12345', PW])
def test_weak_or_unchanged_passwords_refused(client, new):
    assert client.post(A + '/password', headers=HEAD, json={'current': PW, 'new': new}).status_code == 422
    assert signin(client, 'boss').status_code == 200


def test_password_change_signs_out_other_devices_only(client):
    second = TestClient(main.app, base_url='https://localhost')
    signin(second, 'boss')
    assert client.post(A + '/password', headers=HEAD, json={'current': PW, 'new': 'brand new one 5'}).status_code == 200
    assert client.get(A + '/me').status_code == 200 and second.get(A + '/me').status_code == 401


def test_disabling_staff_is_immediate_and_reversible(client):
    asha = other(client)
    assert asha.get(RATES).status_code == 200
    assert client.post(A + '/users/2/active', headers=HEAD, json={'active': False}).status_code == 200
    assert asha.get(RATES).status_code == 401 and signin(asha, 'asha').status_code == 400
    client.post(A + '/users/2/active', headers=HEAD, json={'active': True})
    assert asha.get(RATES).status_code == 401  # The old session stays dead.
    assert signin(asha, 'asha').status_code == 200


def test_reset_signs_staff_out(client):
    asha = other(client)
    temporary = client.post(A + '/users/2/reset', headers=HEAD).json()['temporary']
    assert asha.get(A + '/me').status_code == 401
    assert signin(asha, 'asha').status_code == 400 and signin(asha, 'asha', temporary).json()['must_change'] == 1


def test_account_disabled_during_the_password_check_cannot_sign_in(client, monkeypatch):
    other(client)
    real = auth.verify
    monkeypatch.setattr(auth, 'verify', lambda p, s: (real(p, s), auth.set_active(2, False, {'role': 'super', 'username': 'boss'}))[0])
    assert signin(client, 'asha').status_code == 400


def test_owners_cannot_be_disabled_or_reset_from_the_web(client):
    other(client, 'second', role='super')
    for id in (1, 2, 99):
        assert client.post(f'{A}/users/{id}/active', headers=HEAD, json={'active': False}).status_code == 404
        assert client.post(f'{A}/users/{id}/reset', headers=HEAD).status_code == 404


@pytest.mark.parametrize('name,code', [('Boss', 409), ('ab', 422), ('9lives', 422), ('a b c', 422), ("x'; drop", 422), ('ಆಶಾ', 422), ('asha', 201)])
def test_user_ids(client, name, code):
    assert client.post(A + '/users', headers=HEAD, json={'username': name, 'name': 'X'}).status_code == code


def test_the_web_can_create_staff_only(client):
    client.post(A + '/users', headers=HEAD, json={'username': 'asha', 'name': 'A', 'active': 1, 'must_change': 0, 'perms': ['accounts']})
    assert [(u['role'], u['must_change']) for u in auth.users({'role': 'super'})] == [('super', 0), ('staff', 1)]


def test_staff_edit_any_price_but_delete_and_move_only_their_own(client):
    asha, ravi = other(client), other(client, 'ravi')
    assert add(asha) == 201
    e = first(ravi)
    assert (e['created_by'], e['mine'], first(asha)['mine'], first(client)['mine']) == ('asha', False, True, True)
    assert remove(ravi, e) == 403
    assert change(ravi, e, market='Kollegal') == 403
    assert change(ravi, e, auction_date='2026-11-30') == 403
    assert change(ravi, e, variety='CB') == 403
    assert change(ravi, e, avg_price=650) == 200
    e = first(ravi)
    assert (e['created_by'], e['avg_price']) == ('asha', 650)  # Correcting a price does not take it over.
    assert remove(ravi, e) == 403
    assert remove(asha, first(asha)) == 200


def test_owner_may_move_and_delete_anything_and_the_creator_is_kept(client):
    asha = other(client)
    add(asha)
    assert change(client, first(client), market='Kollegal') == 200
    e = first(asha)
    assert (e['market'], e['created_by'], e['mine']) == ('Kollegal', 'asha', True)
    assert remove(client, e) == 200


def test_adding_over_an_existing_entry_is_refused(client):
    asha, ravi = other(client), other(client, 'ravi')
    add(asha)
    assert add(ravi, avg_price=700) == 409
    assert first(asha)['avg_price'] == 600 and first(asha)['created_by'] == 'asha'


def test_ownership_does_not_outlive_the_entry(client):
    asha, ravi = other(client), other(client, 'ravi')
    add(asha)
    remove(asha, first(asha))
    add(ravi)
    assert remove(asha, first(asha)) == 403


def test_entries_from_before_accounts_can_be_deleted_only_by_the_owner(client):
    asha = other(client)
    with store.db() as c:
        store.save(c, main.store.Rate(auction_date=config.today(), **TODAY), 'manual')
    assert remove(asha, first(asha)) == 403 and remove(client, first(client)) == 200


def test_history_names_who_did_what(client):
    asha, ravi = other(client), other(client, 'ravi')
    add(asha)
    change(ravi, first(ravi), avg_price=650)
    remove(client, first(client))
    rows = asha.get(A + '/history').json()
    assert [(r['actor'], r['action']) for r in rows] == [('boss', 'delete'), ('ravi', 'edit'), ('asha', 'add')]
    assert rows[1]['before']['avg_price'] == 600 and rows[1]['after']['avg_price'] == 650
    assert asha.get(A + '/history', params={'before': rows[1]['id']}).json() == rows[2:]


def test_refused_actions_leave_no_history(client):
    asha, ravi = other(client), other(client, 'ravi')
    add(asha)
    remove(ravi, first(ravi))
    change(ravi, first(ravi), market='Kollegal')
    assert len(asha.get(A + '/history').json()) == 1


def test_account_events_are_recorded(client):
    client.post(A + '/users', headers=HEAD, json={'username': 'asha', 'name': 'A'})
    client.post(A + '/users/2/reset', headers=HEAD)
    client.post(A + '/users/2/active', headers=HEAD, json={'active': False})
    got = [(e['actor'], e['action'], e['target']) for e in client.get(A + '/events').json()]
    assert got[:3] == [('boss', 'user-disable', 'asha'), ('boss', 'password-reset', 'asha'), ('boss', 'user-add', 'asha (staff)')]


@pytest.mark.parametrize('table', ['rate_changes', 'admin_events'])
@pytest.mark.parametrize('sql', ['UPDATE {} SET actor="x"', 'DELETE FROM {}'])
def test_history_cannot_be_rewritten(client, table, sql):
    add(client)
    with pytest.raises(sqlite3.IntegrityError), store.db() as c:
        c.execute(sql.format(table))


def test_setup_hint_only_before_the_first_owner(client):
    client.cookies.clear()
    assert client.get(A + '/me').json()['detail'] == 'signin'
    with store.db() as c:
        c.execute('DELETE FROM users')
    assert client.get(A + '/me').json()['detail'] == 'setup'


def test_manage_commands(client, monkeypatch, capsys):
    answers, secrets_ = iter(['sanjay', 'Sanjay', 'boss', 'sanjay', 'X']), iter(['weak', 'long enough 12', 'long enough 12', 'fresh words 99', 'typo', 'fresh words 99', 'fresh words 99'])
    monkeypatch.setattr('builtins.input', lambda _: next(answers))
    monkeypatch.setattr('getpass.getpass', lambda _: next(secrets_))
    manage.main('create-super-admin')
    assert signin(client, 'sanjay', 'long enough 12').json()['role'] == 'super'
    for _ in range(5):
        signin(client, 'boss', 'wrong wrong 1')
    manage.main('reset-password')
    assert signin(client, 'boss', 'fresh words 99').status_code == 200
    monkeypatch.setattr('getpass.getpass', lambda _: 'long enough 12')
    with pytest.raises(sqlite3.IntegrityError):
        manage.main('create-super-admin')
    manage.main('list')
    assert 'long enough' not in capsys.readouterr().out

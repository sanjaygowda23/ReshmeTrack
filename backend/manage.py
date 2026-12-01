"""Account setup, on this computer only.

    python manage.py create-super-admin     first-time setup, or another super admin
    python manage.py reset-password         for anyone who is locked out, super admins included
    python manage.py disable                for a super admin who should no longer have access
    python manage.py list
"""
import getpass
import sqlite3
import sys

import auth
import store


def ask_password(username):
    while True:
        p = getpass.getpass('Password (at least 10 characters; nothing appears as you type): ')
        try:
            auth.check_strength(p, username)
        except auth.Weak:
            print('Too weak: use 10 or more varied characters, without your user ID or a common password.')
            continue
        if getpass.getpass('Type it again: ') == p:
            return p
        print('The two did not match.')


def everyone():
    return auth.users({'role': 'super'})


def main(command):
    store.init()
    if command in ('create-super-admin', 'create-owner'):
        username = input('User ID (small letters, e.g. sanjay): ').strip().lower()
        auth.check_username(username)
        name = input('Your name: ').strip() or username
        auth.create_user(username, name, ask_password(username), 'super', 'this-computer', False)
        print(f'Super admin "{username}" created. Sign in at http://localhost:4731/admin')
    elif command == 'reset-password':
        username = input('User ID: ').strip().lower()
        if not any(u['username'] == username for u in everyone()):
            sys.exit('No such user ID.')
        auth.local_reset(username, ask_password(username))
        print('Password changed, and any lock removed. Signed out everywhere.')
    elif command == 'disable':
        username = input('User ID of the super admin: ').strip().lower()
        supers = [u for u in everyone() if u['role'] == 'super' and u['active']]
        if username not in [u['username'] for u in supers]:
            sys.exit('No active super admin has that user ID.')
        if len(supers) == 1:
            sys.exit('That is the only super admin. Create another one first.')
        with store.db() as c:
            c.execute('UPDATE users SET active=0 WHERE username=?', (username,))
            c.execute('DELETE FROM sessions WHERE user_id=(SELECT id FROM users WHERE username=?)', (username,))
            auth.event(c, 'this-computer', 'user-disable', username)
        print('Disabled and signed out.')
    elif command == 'list':
        for u in everyone():
            print(f"{u['username']:20} {u['role']:6} {'active' if u['active'] else 'disabled'}  {u['name']}")
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    try:
        main(sys.argv[1] if len(sys.argv) > 1 else '')
    except sqlite3.IntegrityError:
        sys.exit('That user ID is already taken.')
    except ValueError as e:
        sys.exit(str(e))
    except (KeyboardInterrupt, EOFError):
        sys.exit('\nCancelled. Nothing was changed.')

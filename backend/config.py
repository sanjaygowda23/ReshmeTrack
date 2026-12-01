import os
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

load_dotenv(Path(__file__).with_name('.env'))

TZ = ZoneInfo('Asia/Kolkata')
DB = os.getenv('DB_PATH') or str(Path(__file__).with_name('reshme.db'))
MARKETS = ('Ramanagara', 'Siddlaghatta', 'Kollegal', 'Kolar')
VARIETIES = ('BV', 'CB')
ADMIN_KEY = os.getenv('ADMIN_KEY', '').strip()
PLACEHOLDER_KEYS = {'replace-with-a-long-random-secret'}
ENABLE_SCHEDULER = os.getenv('ENABLE_SCHEDULER', 'true').lower() == 'true'
# CSB publishes quantities without a unit. Only enable once the unit is confirmed as MT.
CSB_QUANTITY_IS_MT = os.getenv('CSB_QUANTITY_IS_MT', 'false').lower() == 'true'
CORS_ORIGINS = [o.strip() for o in os.getenv('CORS_ORIGINS', 'http://localhost:4731').split(',') if o.strip()]
ALERT_TTL_DAYS = 90
ALERT_MAX_TOTAL = 10_000
ALERTS_PER_HOUR = 10


def now():
    return datetime.now(TZ)


def today():
    return now().date()


def admin_key_ok():
    return len(ADMIN_KEY) >= 16 and ADMIN_KEY not in PLACEHOLDER_KEYS

"""
Shared pytest setup for backend_update.

Two kinds of tests live here:
  * offline (default) — the formatting and package-weight rules, no network.
  * live (--live)     — checks the real data in Supabase (through its API,
                        with the pipeline's SUPABASE_URL / SUPABASE_SECRET_KEY)
                        and compares it with the USDA MARS API (USDA_API_KEY).
                        Keys come from backend_update/.env or the environment.

    python -m pytest backend_update/tests                 # offline only
    python -m pytest backend_update/tests --live          # + live data checks
    python -m pytest backend_update/tests --live --days 90
"""

import os
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))


def pytest_addoption(parser):
    parser.addoption("--live", action="store_true",
                     help="also run checks against the live Supabase database and USDA API")
    parser.addoption("--days", type=int, default=30,
                     help="how many recent days of data the live checks read (default 30)")


def pytest_configure(config):
    config.addinivalue_line("markers", "live: reads live Supabase / USDA data; run with --live")


def pytest_collection_modifyitems(config, items):
    if config.getoption("--live"):
        return
    skip = pytest.mark.skip(reason="live data check; run with --live")
    for item in items:
        if "live" in item.keywords:
            item.add_marker(skip)


def _env():
    """backend_update/.env, overridden by real environment variables."""
    from dotenv import dotenv_values
    values = dict(dotenv_values(BACKEND_DIR / ".env"))
    for key in ("USDA_API_KEY", "SUPABASE_URL", "SUPABASE_SECRET_KEY"):
        if os.environ.get(key):
            values[key] = os.environ[key]
    return values


@pytest.fixture(scope="session")
def env():
    return _env()


@pytest.fixture(scope="session")
def window_days(request):
    return request.config.getoption("--days")


@pytest.fixture(scope="session")
def supabase(env):
    """Supabase client with the service key (read-only use here)."""
    url, key = env.get("SUPABASE_URL"), env.get("SUPABASE_SECRET_KEY")
    if not url or not key:
        pytest.skip("SUPABASE_URL / SUPABASE_SECRET_KEY are not set in backend_update/.env")
    from supabase import create_client
    return create_client(url, key)


ROW_COLUMNS = (
    "id,report_date,slug_id,market_type,category,commodity,variety,package,district,origin,"
    "organic,item_size,market_location_name,properties,low_price,high_price,mostly_low_price,"
    "mostly_high_price,wtd_avg_price,price_avg,weight_lbs,units,price_per_lb,price_per_unit,"
    "reporter_comment,commodity_comments,offerings_comments"
)


def fetch_rows(client, start, end, columns=ROW_COLUMNS, **eq):
    """UnifiedCropPrice rows with start <= report_date < end ('YYYY-MM-DD'),
    paged by id so no page is slow. eq: extra column == value filters."""
    rows, last_id = [], 0
    while True:
        q = (client.table("UnifiedCropPrice").select(columns)
             .gte("report_date", start).lt("report_date", end).gt("id", last_id))
        for col, val in eq.items():
            q = q.eq(col, val)
        page = q.order("id").limit(1000).execute().data
        rows.extend(page)
        if len(page) < 1000:
            return rows
        last_id = page[-1]["id"]


@pytest.fixture(scope="session")
def window(window_days):
    """(start, end) dates of the live checks' recent window; end is tomorrow."""
    from datetime import date, timedelta
    end = date.today() + timedelta(days=1)
    return (end - timedelta(days=window_days + 1)).isoformat(), end.isoformat()


@pytest.fixture(scope="session")
def recent_rows(supabase, window):
    rows = fetch_rows(supabase, *window)
    assert rows, f"no UnifiedCropPrice rows dated {window[0]} – {window[1]}"
    return rows

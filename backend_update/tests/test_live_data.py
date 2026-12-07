"""
Live checks on the data in Supabase (run with --live).

  * every recent row is internally consistent (prices, $/lb, $/each, labels)
  * no report stored twice
  * the newest data is recent (the daily pipeline is running)
  * no month in the last two years is missing a market
  * the monthly rollup equals the raw rows it summarizes
  * Supabase holds exactly what the USDA MARS API publishes (recent window)

Failures print up to 10 example rows so they can be looked up directly.
"""

import math
from collections import Counter, defaultdict
from datetime import date, timedelta

import pytest

from conftest import fetch_rows

pytestmark = pytest.mark.live

MARKETS = {"terminal": "%terminal%", "shipping": "%shipping%", "retail": "%retail%"}
CATEGORIES = {"Vegetables", "Fruits", "Nuts", "Potatoes & Onions", "Other"}
PRICE_FIELDS = ("low_price", "high_price", "mostly_low_price", "mostly_high_price", "wtd_avg_price")
CENT = 0.011  # prices are stored rounded to the cent (as float4)


def _num(v):
    return None if v is None or (isinstance(v, float) and math.isnan(v)) else float(v)


def _report(problems, what):
    """Fail with a count and the first examples."""
    if problems:
        lines = "\n".join(f"  {p}" for p in problems[:10])
        pytest.fail(f"{len(problems)} {what}:\n{lines}")


def _row_label(r):
    return (f"id={r['id']} {r['report_date'][:10]} slug {r['slug_id']} {r['market_type']} | "
            f"{r['commodity']} / {r['variety']} / {r['package']}")


# ── Row consistency ──────────────────────────────────────────────────────────

def test_price_avg_is_the_mean_of_the_reported_prices(recent_rows):
    problems = []
    for r in recent_rows:
        prices = [_num(r[f]) for f in PRICE_FIELDS if _num(r[f]) is not None]
        avg = _num(r["price_avg"])
        if prices and avg is None:
            problems.append(f"{_row_label(r)}: has prices {prices} but no price_avg")
        elif avg is not None and not prices:
            problems.append(f"{_row_label(r)}: price_avg {avg} with no price fields")
        elif prices and abs(avg - sum(prices) / len(prices)) > CENT:
            problems.append(f"{_row_label(r)}: price_avg {avg} but prices {prices} average "
                            f"{sum(prices) / len(prices):.3f}")
    _report(problems, "rows whose price_avg isn't the mean of their prices")


def test_per_lb_and_per_each_prices(recent_rows):
    problems = []
    for r in recent_rows:
        avg, lbs, units = _num(r["price_avg"]), _num(r["weight_lbs"]), _num(r["units"])
        per_lb, per_unit = _num(r["price_per_lb"]), _num(r["price_per_unit"])
        label = _row_label(r)
        if per_lb is not None and per_unit is not None:
            problems.append(f"{label}: has both $/lb and $/each")
        if per_lb is not None:
            if not lbs or lbs <= 0:
                problems.append(f"{label}: $/lb {per_lb} without a weight")
            elif abs(per_lb - round(avg / lbs, 2)) > CENT:
                problems.append(f"{label}: $/lb {per_lb} but {avg} / {lbs} lb = {avg / lbs:.3f}")
        elif lbs and lbs > 0 and avg and avg > 0:
            problems.append(f"{label}: weight {lbs} lb and price {avg} but no $/lb")
        if per_unit is not None:
            if not units or units <= 0:
                problems.append(f"{label}: $/each {per_unit} without a count")
            elif abs(per_unit - round(avg / units, 2)) > CENT:
                problems.append(f"{label}: $/each {per_unit} but {avg} / {units} = {avg / units:.3f}")
    _report(problems, "rows with wrong $/lb or $/each")


def test_values_are_in_range(recent_rows):
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    problems = []
    for r in recent_rows:
        label = _row_label(r)
        if not r["commodity"]:
            problems.append(f"{label}: no commodity")
        if r["report_date"][:10] >= tomorrow:
            problems.append(f"{label}: dated in the future")
        if r["organic"] not in ("yes", "no"):
            problems.append(f"{label}: organic = {r['organic']!r}")
        if r["category"] not in CATEGORIES:
            problems.append(f"{label}: category = {r['category']!r}")
        if not any(k in (r["market_type"] or "").lower() for k in MARKETS):
            problems.append(f"{label}: market_type = {r['market_type']!r}")
        for f in PRICE_FIELDS + ("price_avg", "price_per_lb", "price_per_unit"):
            v = _num(r[f])
            if v is not None and v <= 0:
                problems.append(f"{label}: {f} = {v}")
        for lo, hi in (("low_price", "high_price"), ("mostly_low_price", "mostly_high_price")):
            if _num(r[lo]) is not None and _num(r[hi]) is not None and r[lo] > r[hi]:
                problems.append(f"{label}: {lo} {r[lo]} > {hi} {r[hi]}")
    _report(problems, "rows with impossible values")


def test_no_report_stored_twice(recent_rows):
    """A report uploaded twice shows up as most of its rows repeated (2025's
    retail data was stored 1.5-3x over). A few identical rows are normal:
    USDA sometimes lists two quotes that differ only in a field we don't keep
    (e.g. appearance), and the USDA comparison below checks those counts."""
    by_report = defaultdict(list)
    for r in recent_rows:
        by_report[(r["report_date"][:10], r["slug_id"])].append(tuple(v for k, v in r.items() if k != "id"))
    problems = []
    for (day, slug), rows in sorted(by_report.items()):
        repeated = len(rows) - len(set(rows))
        if repeated > 0.1 * len(rows):
            problems.append(f"{day} slug {slug}: {repeated} of {len(rows)} rows are repeats")
    _report(problems, "reports that look stored more than once")


# ── Freshness and coverage ───────────────────────────────────────────────────

@pytest.mark.parametrize("market, max_age_days", [("terminal", 5), ("shipping", 5), ("retail", 14)])
def test_data_is_fresh(supabase, market, max_age_days):
    rows = (supabase.table("UnifiedCropPrice").select("report_date")
            .ilike("market_type", MARKETS[market]).gte("report_date", (date.today() - timedelta(days=60)).isoformat())
            .order("report_date", desc=True).limit(1).execute().data)
    assert rows, f"no {market} reports in the last 60 days"
    age = (date.today() - date.fromisoformat(rows[0]["report_date"][:10])).days
    assert age <= max_age_days, f"newest {market} report is {age} days old ({rows[0]['report_date'][:10]})"


def _month_starts(n):
    first = date.today().replace(day=1)
    months = []
    for _ in range(n):
        first = (first - timedelta(days=1)).replace(day=1)
        months.append(first)
    return list(reversed(months))  # the n complete months before this one


def test_no_missing_months(supabase):
    """Each market has reports in each of the last 24 complete months, at no
    less than 20% of its typical monthly volume (catches upload gaps)."""
    months = _month_starts(24)
    counts = defaultdict(dict)
    for m in months:
        nxt = (m + timedelta(days=32)).replace(day=1)
        for market, pattern in MARKETS.items():
            res = (supabase.table("UnifiedCropPrice").select("id", count="exact", head=True)
                   .ilike("market_type", pattern).gte("report_date", m.isoformat())
                   .lt("report_date", nxt.isoformat()).execute())
            counts[market][m] = res.count or 0
    problems = []
    for market, by_month in counts.items():
        typical = sorted(by_month.values())[len(by_month) // 2]
        for m, n in by_month.items():
            if n < 0.2 * typical:
                problems.append(f"{market} {m:%b %Y}: {n} rows (typical month {typical})")
    _report(problems, "market-months with missing or very thin data")


# ── Monthly rollup ───────────────────────────────────────────────────────────

def _basis(r):
    for basis, field in (("lb", "price_per_lb"), ("unit", "price_per_unit"), ("pkg", "price_avg")):
        if _num(r[field]) is not None:
            return basis, _num(r[field])
    return "none", None


def test_monthly_rollup_matches_raw_rows(supabase, recent_rows):
    """For the busiest commodities, last month's rollup rows equal the raw
    rows summed the same way refresh_price_monthly() does."""
    month = _month_starts(1)[0]
    nxt = (month + timedelta(days=32)).replace(day=1)
    busiest = [c for c, _ in Counter(r["commodity"] for r in recent_rows).most_common(4)]
    problems = []
    for commodity in busiest:
        raw = fetch_rows(supabase, month.isoformat(), nxt.isoformat(), commodity=commodity)
        expected = defaultdict(lambda: [0.0, 0, 0])
        for r in raw:
            basis, price = _basis(r)
            key = (r["market_type"], r["variety"] or "", r["package"] or "",
                   r["district"] or "", r["organic"] or "", basis)
            g = expected[key]
            if price is not None and price > 0:
                g[0] += price
                g[1] += 1
            g[2] += 1
        rollup = (supabase.table("UnifiedCropPriceMonthly")
                  .select("market_type,variety,package,district,organic,price_basis,price_sum,price_count,row_count")
                  .eq("commodity", commodity).eq("month", month.isoformat()).limit(10000).execute().data)
        actual = {(r["market_type"], r["variety"], r["package"], r["district"], r["organic"], r["price_basis"]):
                  [r["price_sum"], r["price_count"], r["row_count"]] for r in rollup}
        for key in expected.keys() | actual.keys():
            e, a = expected.get(key), actual.get(key)
            if e is None or a is None:
                problems.append(f"{commodity} {month:%b %Y} {key}: "
                                f"{'missing from rollup' if a is None else 'in rollup but no raw rows'}")
            elif e[1:] != a[1:] or abs(e[0] - a[0]) > 0.01 * max(1, e[1]):
                problems.append(f"{commodity} {month:%b %Y} {key}: raw sum/count/rows {e} vs rollup {a}")
    _report(problems, "rollup groups that don't match the raw rows")


# ── USDA source comparison ───────────────────────────────────────────────────

SLUGS = ["2306", "2307", "2308", "2309", "2390", "2391", "3324"]
PIPELINE_DAYS = 30  # update_daily.py's default fetch window


def _key(r):
    avg = _num(r.get("price_avg"))
    return (str(r["report_date"])[:10], r.get("market_type"), r.get("commodity"), r.get("variety"),
            r.get("package"), r.get("district"), r.get("origin"), r.get("organic"),
            None if avg is None else round(avg, 2))


@pytest.mark.parametrize("slug", SLUGS)
def test_supabase_matches_usda(supabase, env, slug):
    """Re-fetch the pipeline's window from USDA, format it the same way, and
    compare row by row with Supabase for report dates safely inside the window
    (the first 3 days and the last 2 may be mid-update)."""
    if not env.get("USDA_API_KEY"):
        pytest.skip("USDA_API_KEY is not set")
    import pandas as pd
    import get_recent_data as g
    import format_data as f

    today = date.today()
    published_from = today - timedelta(days=PIPELINE_DAYS)
    data = g.safe_request(f"{g.BASE_URL}/{slug}", {
        "allSections": "true",
        "q": f"published_date={published_from:%m/%d/%Y}:{today:%m/%d/%Y}",
    })
    if not data:
        pytest.skip(f"USDA returned nothing for slug {slug}")
    usda = f.format_for_unified_crop_price(g.flatten_sections(data)).to_dict("records")

    lo = (published_from + timedelta(days=3)).isoformat()
    hi = (today - timedelta(days=2)).isoformat()
    usda_keys = Counter(_key(r) for r in usda if lo <= str(r["report_date"])[:10] < hi)
    ours = fetch_rows(supabase, lo, hi, slug_id=slug)
    our_keys = Counter(_key(r) for r in ours)

    missing = usda_keys - our_keys
    extra = our_keys - usda_keys
    if not usda_keys and not our_keys:
        pytest.skip(f"no slug {slug} reports dated {lo} – {hi}")
    problems = ([f"in USDA, not in Supabase: {k}" for k in sorted(missing, key=str)] +
                [f"in Supabase, not in USDA: {k}" for k in sorted(extra, key=str)])
    _report(problems, f"row differences for slug {slug}, {lo} – {hi} "
                      f"(USDA {sum(usda_keys.values())} rows, Supabase {sum(our_keys.values())})")

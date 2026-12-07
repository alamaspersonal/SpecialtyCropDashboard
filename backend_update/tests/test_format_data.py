"""
Offline tests for format_data.py: how a raw USDA row becomes a
UnifiedCropPrice row (prices, weights, $/lb and $/each, dates, labels).
"""

import json

import pandas as pd
import pytest

import format_data as f


# ── Package measures ─────────────────────────────────────────────────────────
# (weight_lbs, weight_kgs, units) read from the package name itself.

@pytest.mark.parametrize("package, expected", [
    ("25 lb cartons", (25.0, 11.34, None)),
    ("50 lb sacks", (50.0, 22.68, None)),
    ("10 kg cartons", (22.05, 10.0, None)),
    ("cartons 12 6-oz", (4.5, 2.04, 12)),
    ("flats 8 1-lb containers with lids", (8.0, 3.63, 8)),
    ("per lb", (1.0, 0.45, None)),
    ("3 count bags", (None, None, 3)),
    ("each", (None, None, 1)),
    # No weight or count in the name: priced per package.
    ("cartons 2 layer", (None, None, None)),
    ("1 1/9 bushel cartons", (None, None, None)),
])
def test_package_measures(package, expected):
    assert f.parse_package_measures(package) == expected


@pytest.mark.parametrize("package", [
    "flats 12 1-pint baskets", "flats 12 1-pint cups", "flats 6 1-pint baskets",
])
def test_volume_packages_are_not_counted_as_units(package):
    # A pint is a volume, not an item: these stay $/package (regression for
    # strawberries' "12 1-pint baskets" once being priced as 12 units).
    assert f.parse_package_measures(package) == (None, None, None)


# ── USDA 2023 container weight table ─────────────────────────────────────────

def test_weight_table_entries_cite_usda_2023():
    with open(f._PACKAGE_UNITS_PATH) as fh:
        entries = json.load(fh)
    assert entries, "package_units.json is empty"
    for e in entries:
        assert e.get("crop") and e.get("package_size"), e
        assert e["weight_lbs"] > 0, e
        assert "CY2023" in e.get("source", ""), f"weight without the USDA 2023 source: {e}"
        if e.get("weight_kg") is not None:
            assert abs(e["weight_kg"] * f.LB_PER_KG - e["weight_lbs"]) < 0.05, e


def test_reference_weight_lookup():
    assert f.reference_weight("Apples", "Cartons Tray Pack") == (40.0, 18.14)
    assert f.reference_weight("Apples", "Some Unlisted Package") is None


# ── Field cleaning ───────────────────────────────────────────────────────────

def test_clean_price():
    assert f.clean_price("30") == 30.0
    assert f.clean_price(3) == 3.0
    assert f.clean_price("N/A") is None
    assert f.clean_price("") is None
    assert f.clean_price(None) is None
    # USDA's "0.00" means no price quoted
    assert f.clean_price("0.00") is None
    assert f.clean_price(0) is None


@pytest.mark.parametrize("raw, expected", [
    ("Yes", "yes"), ("ORGANIC", "yes"), ("no", "no"), ("", "no"), (None, "no"),
])
def test_normalize_organic(raw, expected):
    assert f.normalize_organic(raw) == expected


@pytest.mark.parametrize("raw, expected", [
    ("Fruit", "Fruits"), ("VEGETABLES", "Vegetables"), ("nuts", "Nuts"),
    ("Onions & Potatoes", "Potatoes & Onions"), ("Potatoes", "Potatoes & Onions"),
    ("Herbs", "Other"), (None, "Other"),
])
def test_normalize_category(raw, expected):
    assert f.normalize_category(raw) == expected


def test_title_case():
    assert f.to_title_case("ROMAINE hearts") == "Romaine Hearts"
    assert f.to_title_case(None) is None


# ── Whole rows ───────────────────────────────────────────────────────────────

def _format(rows):
    return f.format_for_unified_crop_price(pd.DataFrame(rows)).to_dict("records")


def test_terminal_row():
    [r] = _format([dict(
        report_date="12/01/2026", market_type="Terminal", slug_id=2306,
        commodity="APPLES", variety="GALA", package="cartons tray pack",
        category="Fruit", district="LOS ANGELES", origin="WASHINGTON", organic="N",
        low_price="30", high_price="34", mostly_low_price="31", mostly_high_price="33",
    )])
    assert r["report_date"].startswith("2026-12-01")
    assert (r["commodity"], r["variety"], r["package"]) == ("Apples", "Gala", "Cartons Tray Pack")
    assert (r["category"], r["organic"], r["origin"]) == ("Fruits", "no", "Washington")
    # Report price = mean of every price it quotes
    assert r["price_avg"] == 32.0
    # Weight from the USDA table (tray pack = 40 lb), so $/lb and not $/each
    assert r["weight_lbs"] == 40.0
    assert r["price_per_lb"] == 0.8
    assert pd.isna(r["price_per_unit"])
    assert r["slug_id"] == "2306"


def test_weighted_average_field_variant_is_included():
    # USDA spells it wtd_avg_price or wtd_Avg_Price depending on the section.
    [r] = _format([dict(
        report_date="12/01/2026", market_type="Shipping Point", slug_id=2309,
        commodity="onions dry", package="50 lb sacks",
        low_price="20", high_price="24", wtd_Avg_Price="22.5",
    )])
    assert r["price_avg"] == round((20 + 24 + 22.5) / 3, 2)
    assert r["price_per_lb"] == round(r["price_avg"] / 50, 2)


def test_zero_price_range_is_ignored_and_weighted_average_kept():
    # Retail rows priced only by a weighted average come with a "0.00-0.00"
    # range. The zeros aren't prices: the row's price is the weighted average.
    [r] = _format([dict(
        report_date="12/05/2026", report_end_date="12/04/2026",
        market_type="Retail - Specialty Crops", slug_id=3324,
        commodity="Apple Pears", package="per lb", price_Range="0.00-0.00",
        wtd_Avg_Price="3.33", region="National",
    )])
    assert r["price_avg"] == 3.33
    assert r["price_per_lb"] == 3.33
    assert r["low_price"] is None and r["high_price"] is None
    assert r["wtd_avg_price"] == 3.33


def test_retail_report_by_region_repeat_is_dropped():
    # Slug 3324 repeats each item in "Report by Region" with the same weighted
    # average; only the Report Details row is kept, so each price counts once.
    item = dict(report_date="12/05/2026", report_end_date="12/04/2026",
                market_type="Retail - Specialty Crops", slug_id=3324,
                commodity="Apples", variety="FUJI", package="3 lb bag", region="National")
    rows = _format([
        dict(item, _section="Report Details", wtd_avg_price="3.42", store_count="120"),
        dict(item, _section="Report by Region", wtd_Avg_Price="3.42", price_Range="0.00-0.00"),
    ])
    assert len(rows) == 1
    assert rows[0]["price_avg"] == 3.42
    assert rows[0]["price_per_lb"] == 1.14


def test_retail_row_uses_week_ending_date_range_and_region():
    [r] = _format([dict(
        report_date="12/05/2026", report_end_date="11/28/2026",
        market_type="Retail - Specialty Crops", slug_id=2390,
        commodity="avocados", package="each", price_Range="0.99-1.49",
        region="NATIONAL", organic="yes",
    )])
    assert r["report_date"].startswith("2026-11-28")
    assert (r["low_price"], r["high_price"]) == (0.99, 1.49)
    assert r["price_avg"] == 1.24
    assert r["origin"] == "National"
    assert r["units"] == 1 and r["price_per_unit"] == 1.24
    assert pd.isna(r["price_per_lb"])


def test_rows_without_date_or_commodity_are_dropped():
    rows = _format([
        dict(report_date="12/01/2026", market_type="Terminal", commodity="", package="x", low_price="1"),
        dict(report_date=None, market_type="Terminal", commodity="kale", package="x", low_price="1"),
        dict(report_date="12/01/2026", market_type="Terminal", commodity="kale", package="x", low_price="1"),
    ])
    assert [r["commodity"] for r in rows] == ["Kale"]


def test_price_per_lb_and_per_unit_are_exclusive():
    # Weight wins: a package with a weight and a count is priced per lb only.
    [r] = _format([dict(
        report_date="12/01/2026", market_type="Terminal", commodity="strawberries",
        package="flats 8 1-lb containers with lids", low_price="16", high_price="20",
    )])
    assert r["price_per_lb"] == round(18 / 8, 2)
    assert pd.isna(r["price_per_unit"])

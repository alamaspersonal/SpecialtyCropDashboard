#!/usr/bin/env python3
"""
Daily Update Pipeline for SpecialtyCropDashboard.

This script orchestrates the daily data update process:
1. Fetches recent data from USDA API
2. Formats data to match the UnifiedCropPrice schema
3. Uploads data to Supabase (overwriting existing data)

Usage:
    python update_daily.py             # last 30 days (what the daily workflow runs)
    python update_daily.py --days 100  # backfill a longer window
"""

import argparse
import os
import sys
from datetime import datetime, timedelta
from dotenv import load_dotenv

# Load environment variables first
load_dotenv()

# Import local modules
from get_recent_data import fetch_recent_data, REQUIRED_SLUG_IDS
from format_data import load_and_format_all_data
from overwrite_supabase import overwrite_supabase_data


def main(days=30):
    """Main pipeline execution: replace the last `days` days of data."""
    print("=" * 60)
    print("SpecialtyCropDashboard - Daily Update Pipeline")
    print("=" * 60)
    
    # Step 1: Fetch recent data from USDA API
    print(f"\n[Step 1/3] Fetching last {days} days of data from USDA API...")
    print("-" * 40)

    # Same start date fetch_recent_data filters published_date on. The upload
    # replaces exactly this window, never more.
    window_start = (datetime.now() - timedelta(days=days)).date()

    try:
        reports = fetch_recent_data(REQUIRED_SLUG_IDS, days=days)
        if not reports:
            print("✘ No data fetched from API. Aborting.")
            return False
        print(f"✔ Fetched data for {len(reports)} slug IDs")
    except Exception as e:
        print(f"✘ Error fetching data: {e}")
        return False
    
    # Step 2: Format data for UnifiedCropPrice table
    print("\n[Step 2/3] Formatting data for UnifiedCropPrice table...")
    print("-" * 40)

    try:
        unified_crop_price_df = load_and_format_all_data()

        if unified_crop_price_df.empty:
            print("✘ No data formatted. Aborting upload.")
            return False

        print(f"✔ Formatted {len(unified_crop_price_df)} UnifiedCropPrice records")

    except Exception as e:
        print(f"✘ Error formatting data: {e}")
        return False

    # Step 3: Upload to Supabase
    print("\n[Step 3/3] Uploading to Supabase...")
    print("-" * 40)

    success = overwrite_supabase_data(unified_crop_price_df, window_start)
    
    if success:
        print("\n" + "=" * 60)
        print("✔ Daily update completed successfully!")
        print("=" * 60)
        return True
    else:
        print("\n" + "=" * 60)
        print("✘ Daily update failed during Supabase upload")
        print("=" * 60)
        return False


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Replace the recent window of USDA price data")
    parser.add_argument("--days", type=int, default=30,
                        help="Days of published reports to fetch and replace (default: 30)")
    success = main(days=parser.parse_args().days)
    sys.exit(0 if success else 1)

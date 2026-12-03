"""
Supabase upload module for SpecialtyCropDashboard.
Uploads formatted data to the UnifiedCropPrice table in Supabase.
"""

import os
import pandas as pd
from dotenv import load_dotenv
from supabase import create_client, Client, ClientOptions


def get_supabase_client() -> Client:
    """Create and return a Supabase client with extended timeouts."""
    load_dotenv()

    supabase_url = os.getenv("SUPABASE_URL")
    supabase_key = os.getenv("SUPABASE_SECRET_KEY")

    if not supabase_url or not supabase_key:
        raise ValueError("SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env")

    # Client-side HTTP timeout only. Postgres still enforces its own
    # statement_timeout on the service_role, so statements must be kept small
    # regardless of what this is set to.
    options = ClientOptions(postgrest_client_timeout=300)
    return create_client(supabase_url, supabase_key, options=options)


import time


def delete_recent_rows(client: Client, table_name: str, days: int, chunk_days: int = 1):
    """
    Delete only the rows whose report_date falls within the last `days` days.
    Historical data outside that window is left untouched.

    The window is removed one `chunk_days`-sized slice at a time. Deleting the
    whole window in a single statement touches ~20k rows and all nine indexes on
    the table, which overruns Postgres' statement_timeout; per-day slices keep
    each statement small enough to finish comfortably inside it.
    """
    from datetime import datetime, timedelta

    today = datetime.utcnow().date()
    cutoff = today - timedelta(days=days)
    # Run past today so any future-dated report rows are cleared too.
    end = today + timedelta(days=7)

    print(f"Deleting rows in {table_name} with report_date >= {cutoff} "
          f"(in {chunk_days}-day slices)...")

    max_retries = 3
    total_deleted = 0
    current = cutoff

    while current < end:
        nxt = min(current + timedelta(days=chunk_days), end)
        for attempt in range(1, max_retries + 1):
            try:
                res = (client.table(table_name).delete()
                       .gte('report_date', current.isoformat())
                       .lt('report_date', nxt.isoformat())
                       .execute())
                total_deleted += len(res.data or [])
                break
            except Exception as e:
                if attempt == max_retries:
                    print(f"  ✘ Failed deleting {current}..{nxt} after "
                          f"{max_retries} attempts: {e}")
                    raise
                wait = attempt * 5
                print(f"  ⚠ Delete {current}..{nxt} attempt {attempt} failed: {e}. "
                      f"Retrying in {wait}s...")
                time.sleep(wait)
        current = nxt

    print(f"  ✔ Removed {total_deleted:,} recent rows (>= {cutoff})")


def detect_new_columns(client: Client, table_name: str, df: pd.DataFrame) -> pd.DataFrame:
    """
    Compare df columns against the existing Supabase table schema.
    Prints ALTER TABLE SQL for any columns in df not yet in the table,
    then returns a df with only the columns the table currently has.
    """
    try:
        res = client.table(table_name).select('*').limit(1).execute()
        if not res.data:
            print(f"  ⚠️  {table_name} is empty — cannot infer schema, uploading all columns.")
            return df

        existing_cols = set(res.data[0].keys())
        df_cols = set(df.columns)
        new_cols = df_cols - existing_cols

        if new_cols:
            print(f"\n⚠️  New columns detected that are not yet in {table_name}:")
            print("  Run the following SQL in your Supabase SQL editor, then re-run the pipeline:\n")
            for col in sorted(new_cols):
                print(f'    ALTER TABLE "{table_name}" ADD COLUMN IF NOT EXISTS "{col}" text;')
            print()
            # Strip unrecognized columns so the upload doesn't fail
            df = df[[c for c in df.columns if c in existing_cols]]
        else:
            print(f"  ✔ No new columns — schema is up to date")

        return df

    except Exception as e:
        print(f"  ⚠️  Could not detect schema for {table_name}: {e}")
        return df


def upload_dataframe(client: Client, table_name: str, df: pd.DataFrame, batch_size: int = 100):
    """
    Upload a DataFrame to a Supabase table in batches with retry/backoff.

    Args:
        client: Supabase client
        table_name: Name of the table to upload to
        df: DataFrame with data to upload
        batch_size: Number of records per batch (default 100 to stay well within timeouts)
    """
    if df.empty:
        print(f"No data to upload to {table_name}")
        return

    # Replace all NaN / NaT with None for JSON compatibility
    df_clean = df.copy()
    df_clean = df_clean.replace({pd.NA: None, pd.NaT: None})
    df_clean = df_clean.where(pd.notna(df_clean), None)

    records = []
    for record in df_clean.to_dict('records'):
        clean_record = {}
        for key, value in record.items():
            if isinstance(value, float) and (pd.isna(value) or value != value):
                clean_record[key] = None
            elif key in ('price_avg', 'price_per_lb', 'price_per_unit') and value is not None:
                clean_record[key] = round(float(value), 2)
            else:
                clean_record[key] = value
        records.append(clean_record)

    print(f"Uploading {len(records):,} records to {table_name} (batch_size={batch_size})...")

    total_uploaded = 0
    max_retries = 3

    for i in range(0, len(records), batch_size):
        batch = records[i:i + batch_size]
        for attempt in range(1, max_retries + 1):
            try:
                client.table(table_name).insert(batch).execute()
                total_uploaded += len(batch)
                if total_uploaded % 5000 == 0 or total_uploaded == len(records):
                    print(f"  Progress: {total_uploaded:,}/{len(records):,} records uploaded")
                time.sleep(0.05)
                break  # success — move to next batch
            except Exception as e:
                wait = attempt * 5
                print(f"  ⚠ Batch {i//batch_size + 1} attempt {attempt} failed: {e}. "
                      f"Retrying in {wait}s...")
                time.sleep(wait)
                if attempt == max_retries:
                    print(f"  ✘ Batch permanently failed after {max_retries} attempts.")
                    raise

    print(f"  ✔ Successfully uploaded {total_uploaded:,} records to {table_name}")


def refresh_monthly_rollup(client: Client, from_date, to_date=None):
    """
    Rebuild UnifiedCropPriceMonthly (the monthly rollup behind the web chart's
    1Y/2Y/All ranges and the raw-export row counts) for every month from the one
    containing `from_date` up to, but not including, the month containing
    `to_date` (None = through the latest data).

    Must run after ANY change to UnifiedCropPrice rows, or the rollup drifts out
    of sync. The refresh_price_monthly() Postgres function does the work in one
    transaction and is idempotent, so retrying is safe.
    """
    params = {'from_month': from_date.replace(day=1).isoformat()}
    if to_date is not None:
        params['to_month'] = to_date.replace(day=1).isoformat()

    span = f"{params['from_month']} → {params.get('to_month', 'latest')}"
    print(f"Refreshing UnifiedCropPriceMonthly ({span})...")

    max_retries = 3
    for attempt in range(1, max_retries + 1):
        try:
            written = client.rpc('refresh_price_monthly', params).execute().data
            print(f"  ✔ Rebuilt {written:,} monthly rollup rows")
            return
        except Exception as e:
            if attempt == max_retries:
                print(f"  ✘ Monthly rollup refresh failed after {max_retries} attempts: {e}")
                raise
            wait = attempt * 5
            print(f"  ⚠ Rollup refresh attempt {attempt} failed: {e}. Retrying in {wait}s...")
            time.sleep(wait)


def overwrite_supabase_data(unified_crop_price_df: pd.DataFrame, window_start):
    """
    Replace the rows of the UnifiedCropPrice Supabase table that fall in the
    fetch window (report_date >= window_start) with the freshly fetched data.

    Args:
        unified_crop_price_df: DataFrame formatted for UnifiedCropPrice table
        window_start: date the fetch window starts on. Nothing older is
            deleted or inserted.

    Returns:
        bool: True if successful, False otherwise
    """
    if 'organic' in unified_crop_price_df.columns:
        before_count = len(unified_crop_price_df)
        unified_crop_price_df = unified_crop_price_df[unified_crop_price_df['organic'] != 'N/A']
        filtered_count = before_count - len(unified_crop_price_df)
        if filtered_count > 0:
            print(f"Filtered out {filtered_count} UnifiedCropPrice rows with organic='N/A'")

    try:
        client = get_supabase_client()

        # Detect new columns BEFORE clearing (table must have rows to infer schema)
        print("\n=== Checking schema ===")
        unified_crop_price_df = detect_new_columns(client, "UnifiedCropPrice", unified_crop_price_df)

        # Delete exactly the fetch window, then re-insert it. The window must
        # come from the fetch, not from the data: the API filters on
        # published_date, so a late or corrected report can carry a much older
        # report_date. Deriving the delete from the oldest report_date once
        # wiped two months (a Nov-published report dated Sep 1 deleted
        # Sep 1-Nov 2, and only November came back). Rows dated before the
        # window were stored by the earlier runs whose window covered them, so
        # they are dropped here rather than widening the delete.
        from datetime import datetime

        oldest = pd.Timestamp(window_start).date()
        dates = pd.to_datetime(unified_crop_price_df['report_date']).dt.date
        stale = dates < oldest
        if stale.any():
            print(f"Skipping {int(stale.sum())} rows dated before the fetch window "
                  f"({dates[stale].min()} .. {dates[stale].max()} < {oldest})")
            unified_crop_price_df = unified_crop_price_df[~stale]
        if unified_crop_price_df.empty:
            print("✘ No rows inside the fetch window. Nothing deleted.")
            return False
        days = max((datetime.utcnow().date() - oldest).days, 0)

        print(f"\n=== Deleting data window being replaced (back to {oldest}) ===")
        delete_recent_rows(client, "UnifiedCropPrice", days=days)

        # Upload new data
        print("\n=== Uploading new data ===")
        upload_dataframe(client, "UnifiedCropPrice", unified_crop_price_df)

        # Rebuild the monthly rollup for every month the delete/re-insert touched
        # (the delete starts at `oldest`, so start from the 1st of its month).
        print("\n=== Refreshing monthly rollup ===")
        refresh_monthly_rollup(client, oldest)

        print("\n✔ Supabase upload completed successfully!")
        return True

    except Exception as e:
        print(f"\n✘ Supabase upload failed: {e}")
        return False


if __name__ == "__main__":
    # Test with sample data
    print("Testing Supabase connection...")
    try:
        client = get_supabase_client()
        print("✔ Connected to Supabase successfully!")
    except Exception as e:
        print(f"✘ Failed to connect: {e}")

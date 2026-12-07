# Testing

One command runs everything and prints a pass/fail summary:

```bash
./run_tests.sh             # offline: backend formatting, phone tests, web lint, shared-code check (~10 s)
./run_tests.sh --live      # + checks on the live Supabase data, compared with USDA (~3–4 min)
./run_tests.sh --live --days 90   # live checks over a longer recent window (default 30 days)
./run_tests.sh --build     # + a production build of the web app
```

The exit code is 0 only when every step passes, so it can gate a release or a CI job.

## What each step checks

| Step | Where | Checks |
|---|---|---|
| Backend: data formatting and package weights | `backend_update/tests/test_format_data.py` | How a raw USDA row becomes a `UnifiedCropPrice` row: package weights and counts read from names, pints/cups staying $/package, the USDA 2023 weight table (every entry cites it), price averaging, zero prices ignored, retail week-ending dates and regions, $/lb vs $/each |
| Backend: live data | `backend_update/tests/test_live_data.py` (`--live`) | See below |
| Phone app: unit tests | `phone_frontend/src/**/__tests__` (jest) | Package averaging and selection, period partitioning, CPI adjustment, the ⓘ price explanation |
| Web app: lint | `web_frontend` (ESLint, Next.js rules) | Errors fail the step; warnings are shown only |
| Web app: production build | `web_frontend` (`--build`) | `next build` succeeds |
| Shared code | `run_tests.sh` | The files both apps keep identical really are: `shared/packageAverage.js`, `shared/cpiAdjust.js`, `shared/priceExplanation.js`, `constants/cpiData.js` |

### Live data checks (`--live`)

Read the recent window through the Supabase API with the pipeline's keys from
`backend_update/.env` (`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `USDA_API_KEY`). Read-only.

- **Prices are consistent** — every row's `price_avg` is the mean of its low/high/mostly/weighted prices; `price_per_lb` = price ÷ weight and `price_per_unit` = price ÷ count, never both.
- **Values are in range** — no zero or negative prices, low ≤ high, known organic / category / market type values, no future dates.
- **No report stored twice** — fails when more than 10% of a report's rows are exact repeats (a double upload). USDA's own occasional identical lines are allowed; the USDA comparison checks their counts.
- **Data is fresh** — newest terminal and shipping reports within 5 days, retail within 14.
- **No missing months** — each market has data in each of the last 24 complete months, at ≥ 20% of its typical volume (catches upload gaps like the Aug–Nov 2026 one).
- **Monthly rollup matches** — last month's `UnifiedCropPriceMonthly` rows for the busiest commodities equal the raw rows summed the same way `refresh_price_monthly()` does.
- **Supabase matches USDA** — for each report slug, re-fetches the pipeline's 30-day window from the USDA MARS API, formats it with the current `format_data.py`, and compares row by row. A difference means the stored data is stale, incomplete, or was formatted by older code.

Failures list up to 10 example rows (with ids) so they can be looked up directly.

## Running pieces on their own

```bash
cd backend_update && python3 -m pytest                    # offline backend tests
cd backend_update && python3 -m pytest --live -k usda     # just the USDA comparison
cd phone_frontend && npx jest
cd web_frontend && npx eslint .
```

Backend test dependencies: `pip install -r backend_update/requirements-dev.txt`.

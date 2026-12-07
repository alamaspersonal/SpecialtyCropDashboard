#!/usr/bin/env bash
# Run the project's tests and print a pass/fail summary.
#
#   ./run_tests.sh             backend formatting tests, phone tests, web lint, shared-code check
#   ./run_tests.sh --live      also check the live Supabase data (and compare it with USDA);
#                              needs backend_update/.env (SUPABASE_URL, SUPABASE_SECRET_KEY, USDA_API_KEY)
#   ./run_tests.sh --days 90   how many recent days the live checks read (default 30)
#   ./run_tests.sh --build     also make a production build of the web app
#
# Exit code is 0 only if every step passed. See TESTING.md.

set -u
cd "$(dirname "$0")"

LIVE=0; BUILD=0; DAYS=30
while [ $# -gt 0 ]; do
    case "$1" in
        --live) LIVE=1 ;;
        --build) BUILD=1 ;;
        --days) DAYS="${2:?--days needs a number}"; shift ;;
        -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
        *) echo "Unknown option: $1 (see --help)"; exit 2 ;;
    esac
    shift
done

results=()
failed=0
step() {
    local name="$1"; shift
    printf '\n━━ %s\n' "$name"
    local start=$SECONDS
    if "$@"; then
        results+=("PASS  $name ($((SECONDS - start))s)")
    else
        results+=("FAIL  $name ($((SECONDS - start))s)")
        failed=1
    fi
}

# Files CLAUDE.md says the two apps keep identical
shared_copies() {
    local bad=0
    for f in shared/packageAverage.js shared/cpiAdjust.js shared/priceExplanation.js constants/cpiData.js; do
        if ! diff -q "phone_frontend/src/$f" "web_frontend/src/$f" >/dev/null; then
            echo "Differs: phone_frontend/src/$f vs web_frontend/src/$f"
            bad=1
        fi
    done
    [ "$bad" = 0 ] && echo "All shared copies are identical."
    return "$bad"
}

step "Backend: data formatting and package weights" \
    python3 -m pytest backend_update/tests -q
if [ "$LIVE" = 1 ]; then
    step "Backend: live data in Supabase vs USDA (last $DAYS days)" \
        python3 -m pytest backend_update/tests/test_live_data.py --live --days "$DAYS" -q
fi
step "Phone app: unit tests" bash -c 'cd phone_frontend && npx jest --silent'
step "Web app: lint" bash -c 'cd web_frontend && npx eslint .'
if [ "$BUILD" = 1 ]; then
    step "Web app: production build" bash -c 'cd web_frontend && npm run build'
fi
step "Shared code: phone and web copies identical" shared_copies

printf '\n━━ Summary\n'
printf '%s\n' "${results[@]}"
exit "$failed"

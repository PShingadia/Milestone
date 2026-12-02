#!/bin/sh
# Builds the TypeScript in src/ into the plain scripts the app loads (js/trip-model.js), after a strict type check.
# Needs tsc (TypeScript) and bun. Run from the repository folder: npm run build
# --check: build into a temporary file and fail if js/trip-model.js is out of date (used by the tests).
set -e
cd "$(dirname "$0")/.."
tsc -p .
out=js/trip-model.js
[ "$1" = "--check" ] && out=$(mktemp -d)/trip-model.js
bun build src/browser.ts --format=iife --target=browser --outfile="$out" >/dev/null
{ echo '/* Built from src/ by `npm run build` (the trip model, as the global TripModel). Do not edit by hand. */'; cat "$out"; } > "$out.tmp" && mv "$out.tmp" "$out"
if [ "$1" = "--check" ]; then
  cmp -s "$out" js/trip-model.js || { echo "js/trip-model.js is out of date: run npm run build" >&2; exit 1; }
  echo "js/trip-model.js is up to date"
else
  echo "built $out"
fi

#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tests=(
  test/band-colour-sample.test.mjs
  test/contact-form.test.mjs
  test/draft-cta-hydration.test.mjs
  test/engraved-edge-segment.test.mjs
  test/knockout-artifacts.test.mjs
  test/knockout-colour-artifacts.test.mjs
  test/knockout-colour-fixture.test.mjs
  test/knockout-colour.test.mjs
  test/knockout-logo-deboss.test.mjs
  test/knockout-shade-match.test.mjs
  test/relief-bevel.test.mjs
  test/tooltip-body.test.mjs
  test/tooltip-id.test.mjs
)
for file in "${tests[@]}"; do
  echo "==> $file"
  node --test "$file"
done
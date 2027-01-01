#!/usr/bin/env bash
# Deploy one commit to Render and wait until that commit is the one answering.
#
# Usage: deploy_render.sh <name> <version URL>
# Env:   DEPLOY_HOOK  Render deploy hook (secret, never printed)
#        COMMIT       full git commit SHA
#        TIMEOUT      seconds to wait (default 900)
#        INTERVAL     seconds between checks (default 15)
set -euo pipefail

name=$1
version_url=${2:-}

if [[ -z "${DEPLOY_HOOK:-}" ]]; then
  echo "::notice title=$name not deployed::Its deploy hook secret is not set. See docs/deploy.md."
  exit 0
fi

# The hook URL already has "?key=...", so the commit is added with "&".
status=$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' --max-time 60 \
  --request POST "${DEPLOY_HOOK}&ref=${COMMIT}" 2>/dev/null) || status=000
if [[ "$status" != 2* ]]; then
  echo "::error title=$name deploy failed::Render answered HTTP $status to the deploy hook."
  exit 1
fi
echo "$name: Render accepted commit ${COMMIT:0:7}."

if [[ -z "$version_url" ]]; then
  echo "::notice title=$name not checked::Its URL variable is not set, so the live site was not checked."
  exit 0
fi

deadline=$((SECONDS + ${TIMEOUT:-900}))
until curl --silent --max-time 70 "$version_url" 2>/dev/null | grep --quiet --fixed-strings "$COMMIT"; do
  if ((SECONDS >= deadline)); then
    echo "::error title=$name not live::$version_url still doesn't show commit ${COMMIT:0:7}. Check the deploy log in Render."
    exit 1
  fi
  echo "$name: waiting for the new version..."
  sleep "${INTERVAL:-15}"
done
echo "::notice title=$name is live::$version_url runs commit ${COMMIT:0:7}."

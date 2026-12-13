#!/usr/bin/env bash
# Fetches quickjs-ng's pinned qjs and the players named in scripts/youtube-solver-vectors.json, then
# runs :youtube-solver:test with the qjs vector check required. Players are YouTube's public static
# player scripts (no page, no API call); a cache directory keeps them between runs.
#
# Usage: bash scripts/youtube-solver-qjs.sh [cache-dir]
set -euo pipefail
cd "$(dirname "$0")/.."
cache="${1:-${RUNNER_TEMP:-/tmp}/youtube-solver-cache}"
mkdir -p "$cache/players"

QJS_VERSION="v0.18.0"
QJS_SHA256="85ded23b9fabe8c1644fc40a8d2bbdd71157affcbd807359c618cc717ee24d7d"
qjs="${YFT_QJS_DIR:-$cache}/qjs-linux-x86_64-$QJS_VERSION"
if ! echo "$QJS_SHA256  $qjs" | sha256sum -c --quiet - 2>/dev/null; then
  curl -fsSL --retry 3 -o "$qjs" "https://github.com/quickjs-ng/quickjs/releases/download/$QJS_VERSION/qjs-linux-x86_64"
  echo "$QJS_SHA256  $qjs" | sha256sum -c -
fi
chmod +x "$qjs"

for id in $(python3 -c 'import json; print(" ".join(v["player"] for v in json.load(open("scripts/youtube-solver-vectors.json"))))'); do
  file="$cache/players/$id.js"
  if [[ ! -s "$file" ]]; then
    curl -fsSL --retry 3 -H "Accept-Language: en-US,en;q=0.9" -o "$file.part" \
      "https://www.youtube.com/s/player/$id/player_ias.vflset/en_US/base.js"
    mv "$file.part" "$file"
  fi
done

YFT_QJS="$qjs" YFT_SOLVER_PLAYERS="$cache/players" YFT_SOLVER_VECTORS_REQUIRED=true \
  ./gradlew --no-daemon :youtube-solver:test

#!/usr/bin/env bash
set -euo pipefail

# Offline end-to-end GLW smoke: replace the API and poster art in a scratch copy.
ROOT=$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
if [[ ${1:-} != --in-xvfb ]]; then
  exec xvfb-run -a -s '-screen 0 1280x720x24 -nolisten tcp' "$ROOT/test/glw-smoke.sh" --in-xvfb
fi
FIXTURE="$ROOT/test/fixtures/api.js"
ARTIFACTS=${GLW_SMOKE_ARTIFACTS:-}
KEEP_ARTIFACTS=0
if [[ -n "$ARTIFACTS" ]]; then
  mkdir -p "$ARTIFACTS"
  KEEP_ARTIFACTS=1
else
  ARTIFACTS=$(mktemp -d "${TMPDIR:-/tmp}/krasview-glw-smoke.XXXXXX")
fi
SCRATCH=$(mktemp -d "${TMPDIR:-/tmp}/krasview-glw-plugin.XXXXXX")
NAME="krasview-glw-${SCRATCH##*.}"

cleanup() {
  set +e
  mdev stop --name "$NAME" >/dev/null 2>&1 || true
  rm -rf -- "/tmp/mdev/$NAME"
  rm -rf "$SCRATCH"
  [[ "$KEEP_ARTIFACTS" == 1 ]] || rm -rf "$ARTIFACTS"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

for command in mdev xdotool python3 ffmpeg; do
  command -v "$command" >/dev/null || { echo "missing prerequisite: $command" >&2; exit 2; }
done
[[ -f "$FIXTURE" ]] || { echo "missing fixture: $FIXTURE" >&2; exit 2; }

cp -a "$ROOT"/{plugin.json,krasview.js,views,lib} "$SCRATCH/"
cp "$FIXTURE" "$SCRATCH/lib/api.js"
ffmpeg -nostdin -v error -f lavfi -i color=magenta:s=160x240 \
  -frames:v 1 -threads 1 -update 1 "$SCRATCH/logo.png"

mdev run --name "$NAME" -p "$SCRATCH" krasview:start >"$ARTIFACTS/run.txt"
mdev open --name "$NAME" krasview:start >"$ARTIFACTS/start.txt"

prop() {
  local path=$1
  mdev props --name "$NAME" --json --depth 0 "$path" \
    | python3 -c 'import json,sys; print(json.load(sys.stdin).get("value", ""))'
}
assert_eq() {
  [[ "$1" == "$2" ]] || { echo "FAIL: $3 (got '$1', expected '$2')" >&2; exit 1; }
}
assert_contains() {
  [[ "$1" == *"$2"* ]] || { echo "FAIL: $3 (got '$1')" >&2; exit 1; }
}

TITLE_PATH=global/navigators/current/currentpage/model/metadata/title
NODES_PATH=global/navigators/current/currentpage/model/nodes
assert_contains "$(prop "$TITLE_PATH")" "Фильмы" "start route"
assert_eq "$(prop "$NODES_PATH")" "directory" "catalog nodes"

# Real X11 keys exercise GLW keyboard mode and the production rail focus path.
WINDOW=$(xdotool search --onlyvisible --class movian 2>/dev/null | head -n1 || true)
[[ -n "$WINDOW" ]] || WINDOW=$(xdotool search --onlyvisible --name Movian 2>/dev/null | head -n1 || true)
[[ -n "$WINDOW" ]] || { echo "FAIL: could not find Movian X11 window" >&2; exit 1; }
xdotool windowfocus --sync "$WINDOW"
xkey() { xdotool key "$1"; sleep .4; }

xkey Right
xkey Left
xkey Down
xkey Return
assert_contains "$(prop "$TITLE_PATH")" "Сериалы" "rail Left -> section -> Activate"
assert_rail() {
  # At 1280x720 the active series row spans x=0..239 only when expanded.
  local expanded=$1
  ffmpeg -nostdin -v error -f x11grab -video_size 1280x720 -i "$DISPLAY" \
    -frames:v 1 -threads 1 -vf 'crop=220:2:0:138' -pix_fmt rgb24 -f rawvideo - |
    python3 -c 'import sys
b = sys.stdin.buffer.read()
assert len(b) == 1320, "missing rail frame"
same_row = max(abs(a-c) for a,c in zip(b[30:33], b[630:633])) <= 4
assert same_row == (sys.argv[1] == "open"), "unexpected rail state: expected " + sys.argv[1]' "$expanded"
}
xkey Left
assert_rail open
xkey Right
assert_rail closed
assert_contains "$(prop "$TITLE_PATH")" "Сериалы" "rail Right closes without route change"
xkey Left
assert_rail open
xkey BackSpace
assert_rail closed
assert_contains "$(prop "$TITLE_PATH")" "Сериалы" "rail Back closes without route change"

# The fixture omits photos so the formatter uses the magenta fixture logo.
URL_PATH=global/navigators/current/currentpage/url
GROUP_PATH=$NODES_PATH/*0
mdev open --name "$NAME" search:fixture >"$ARTIFACTS/global-search.txt"
SHOT="$ARTIFACTS/global-search.png"

# Wait for all six results, then verify portrait art below the old shallow tile.
for _ in {1..24}; do
  [[ "$(prop "$GROUP_PATH/entries" 2>/dev/null || true)" == 6 ]] && break
  sleep .25
done
assert_eq "$(prop "$GROUP_PATH/entries")" 6 "global Searcher result count"
poster_visible() {
  ffmpeg -nostdin -v error -f x11grab -video_size 1280x720 -i "$DISPLAY" \
    -frames:v 1 -threads 1 -y "$SHOT" &&
  ffmpeg -v error -i "$SHOT" -vf 'crop=60:100:120:250' -f rawvideo -pix_fmt rgb24 - |
    python3 -c 'import sys; b=sys.stdin.buffer.read(); assert sum(r>120 and g<75 and s>120 for r,g,s in zip(b[::3],b[1::3],b[2::3])) > 3000'
}
for _ in {1..8}; do
  if poster_visible 2>/dev/null; then break; fi
done
poster_visible

xdotool mousemove 919 255 click 1
for _ in {1..20}; do
  [[ "$(prop "$URL_PATH")" == prop:* ]] && break
  sleep .25
done
assert_contains "$(prop "$URL_PATH")" "prop:" "Show more opens the Searcher group"
assert_eq "$(prop 'global/navigators/current/currentpage/model/contents')" grid "full results use grid"
COUNT=$(mdev props --name "$NAME" --json --depth 0 "$NODES_PATH" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin).get("child_count", -1))')
assert_eq "$COUNT" 6 "full grid result count"

mdev open --name "$NAME" search:fixture >/dev/null
for _ in {1..24}; do
  [[ "$(prop "$GROUP_PATH/entries" 2>/dev/null || true)" == 6 ]] && break
  sleep .25
done
xdotool mousemove 150 255 click 1
for _ in {1..20}; do
  [[ "$(prop "$TITLE_PATH")" == "Fixture Film" ]] && break
  sleep .25
done
assert_eq "$(prop "$URL_PATH")" krasview:channel:fixture-film "click on result opens its route"
assert_eq "$(prop "$TITLE_PATH")" "Fixture Film" "result loads the fixture title"

printf 'PASS offline GLW smoke\n'
printf 'control frame: %s\n' "$SHOT"
if [[ "$KEEP_ARTIFACTS" == 0 ]]; then
  printf 'set GLW_SMOKE_ARTIFACTS=/path to retain artifacts\n'
fi

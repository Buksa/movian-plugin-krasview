#!/bin/sh
# Fast local gate: JS behavior, Duktape compilation and GLW entry views.
set -eu
cd "$(dirname "$0")/.."

core=${MOVIAN_CORE:-$(mdev core)}
analyze="$core/build.debug/movian-analyze"
if [ ! -x "$analyze" ]; then
    printf 'check: %s not found; build Movian C or set MOVIAN_CORE\n' "$analyze" >&2
    exit 2
fi

node --test tests/*.test.js
# tools/ stays in the private repo.
[ ! -f tools/release.test.sh ] || sh tools/release.test.sh
for js in krasview.js lib/*.js; do
    "$analyze" --js "$js" >/dev/null
done

# Direct entry views and runtime-loaded children. Include-only fragments are
# checked in the entry that supplies their macros.
for view in views/grid_video_switcher.view views/grid_video_content_*.view \
    views/catalog_header.view views/release.view views/release_landscape.view views/player.view; do
    "$analyze" --check --root "$PWD" --skin "$core/glwskins/flat" "$view" >/dev/null
done
printf 'check: ok\n'

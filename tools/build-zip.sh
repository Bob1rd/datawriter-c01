#!/bin/sh
# Packages extension/ into dist/.
#   sh tools/build-zip.sh          dist/datawriter-c01-<version>.zip: the extension folder itself at the
#                                  zip's root, as the Chrome Web Store expects.
#   sh tools/build-zip.sh --demo   dist/datawriter-c01-demo.zip: one folder, datawriter-c01-demo/, to unzip
#                                  and choose with "Load unpacked". It holds the extension, START-HERE.txt and
#                                  the user guide, and its version reads "c.01 demo".
# Run from anywhere.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
version=$(node -p "require('$root/extension/manifest.json').version")
mkdir -p "$root/dist"
if [ "${1:-}" = "--demo" ]; then
  out="$root/dist/datawriter-c01-demo.zip"
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  dest="$work/datawriter-c01-demo"
  cp -R "$root/extension" "$dest"
  find "$dest" \( -name '.DS_Store' -o -name 'Thumbs.db' \) -delete
  node -e "
    const fs = require('fs'); const p = process.argv[1] + '/manifest.json';
    const m = JSON.parse(fs.readFileSync(p, 'utf8')); m.version_name = m.version_name + ' demo';
    fs.writeFileSync(p, JSON.stringify(m, null, 2) + '\n');" "$dest"
  cp "$root/docs/instructions/START-HERE.txt" "$dest/START-HERE.txt"
  mkdir "$dest/guide"
  cp "$root"/docs/instructions/INSTRUCTIONS*.md "$dest/guide/"
  rm -f "$out"
  (cd "$work" && zip -q -9 -r -X "$out" datawriter-c01-demo)
else
  out="$root/dist/datawriter-c01-$version.zip"
  rm -f "$out"
  # -X drops OS metadata.
  (cd "$root/extension" && zip -q -9 -r -X "$out" . -x '.DS_Store' '*/.DS_Store' 'Thumbs.db')
fi
ls -l "$out"
# What the package is made of, largest first, so growth is noticed before it ships.
printf '  %6.1f MB  extension/ unpacked, in all\n' "$(du -sk "$root/extension" | awk '{ print $1 / 1024 }')"
(cd "$root/extension" && du -sk data/photos data/leaders data/zips.js i18n.js panel.js | sort -rn | awk '{ printf "  %6.1f MB  %s\n", $1 / 1024, $2 }')

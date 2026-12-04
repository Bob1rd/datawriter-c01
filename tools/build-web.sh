#!/bin/sh
# Builds the website into dist/web/: the same panel the extension runs, as static files for any host.
#   sh tools/build-web.sh
# It copies the panel's scripts and data from extension/, the pages from web/, and writes web-config.js
# (which tells the panel it is a website, and carries the version). Nothing is compiled, and it needs no
# tool beyond a POSIX shell, so a host's build step can run it as it is. Output directory: dist/web
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
out="$root/dist/web"
ext="$root/extension"
field() { sed -n "s/^ *\"$1\": *\"\\([^\"]*\\)\".*/\\1/p" "$ext/manifest.json" | head -1; }
version=$(field version)
name=$(field version_name)

rm -rf "$out"
mkdir -p "$out"
# The panel: every script but the extension's own plumbing (background worker, toolbar popup).
for f in i18n.js states.js finder.js tracker.js perspectives.js letter.js sitemap.js panel-css.js panel.js about.js about.html; do
  cp "$ext/$f" "$out/$f"
done
cp -R "$ext/data" "$ext/icons" "$out/"
cp "$root/web/index.html" "$root/web/404.html" "$root/web/_headers" "$root/web/robots.txt" "$out/"
find "$out" \( -name '.DS_Store' -o -name 'Thumbs.db' \) -delete

cat > "$out/web-config.js" <<CONFIG
// Written by tools/build-web.sh. Tells the panel it is running as a website, where its files are, and
// which version this is.
window.__dcfSolo = true;
window.__dcfWeb = true;
window.__dcfBase = './';
window.__dcfVersion = { name: '$name', build: '$version' };
CONFIG
# The about page reads the same file, so its version and its note for website visitors are right.
sed 's|<script src="i18n.js"></script>|<script src="web-config.js"></script>\
  <script src="i18n.js"></script>|' "$ext/about.html" > "$out/about.html"

printf 'built %s (%s, build %s)\n' "$out" "$name" "$version"
printf '  %s files, %s MB\n' "$(find "$out" -type f | wc -l | tr -d ' ')" "$(du -sk "$out" | awk '{ printf "%.1f", $1 / 1024 }')"

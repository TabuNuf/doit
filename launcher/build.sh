#!/bin/sh
# Builds "Doit.app" next to this script from the Electron that npm installed: a copy of
# Electron.app that imports this project's desktop/main.js, so a commit or a pull needs
# no rebuild. Run it again if you move the project folder or update Electron. The .app is
# gitignored.
set -eu

here="$(cd "$(dirname "$0")" && pwd)"
project="$(cd "$here/.." && pwd)"
electron="$project/node_modules/electron/dist/Electron.app"
out="$here/Doit.app"

if [ ! -d "$electron" ]; then
  echo "Electron is not installed. Run: npm install (in $project)" >&2
  exit 1
fi

chmod +x "$here"/*.sh
rm -rf "$out"
cp -R "$electron" "$out"

# The app's code: a stub that imports the checkout's desktop/main.js, with the project's
# path written in (escaped for a JS string literal).
app="$out/Contents/Resources/app"
mkdir -p "$app"
cat > "$app/package.json" <<'JSON'
{
  "name": "doit-app",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "main": "index.js"
}
JSON
perl -e '$d = shift; $d =~ s/([\\"])/\\$1/g; print "import \"$d/desktop/main.js\";\n"' "$project" > "$app/index.js"

# Name and identity, so the Dock and the menu bar say Doit.
plist="$out/Contents/Info.plist"
set_key() {
  /usr/libexec/PlistBuddy -c "Set :$1 $2" "$plist" 2>/dev/null ||
    /usr/libexec/PlistBuddy -c "Add :$1 string $2" "$plist"
}
set_key CFBundleName Doit
set_key CFBundleDisplayName Doit
set_key CFBundleIdentifier com.polyspice.doit

# App icon: render icon.svg with Quick Look, scale it into an iconset and
# replace Electron's own icon.
work="$(mktemp -d -t doit-icon)"
qlmanage -t -s 1024 -o "$work" "$here/icon.svg" >/dev/null 2>&1
png="$work/icon.svg.png"
set="$work/Doit.iconset"
mkdir "$set"
for s in 16 32 128 256 512; do
  sips -z "$s" "$s" "$png" --out "$set/icon_${s}x${s}.png" >/dev/null
  sips -z "$((s * 2))" "$((s * 2))" "$png" --out "$set/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$set" -o "$out/Contents/Resources/electron.icns"
rm -rf "$work"

# Changing the bundle breaks Electron's signature; sign it again ad hoc.
codesign --force --deep --sign - "$out" 2>/dev/null
touch "$out"
echo "Built: $out"

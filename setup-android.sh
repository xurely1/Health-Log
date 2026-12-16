#!/usr/bin/env bash
set -euo pipefail

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22.13+ (22.x), 24.3+ (24.x), or 26+ is required."
  exit 1
fi

node - <<'JS'
const [major, minor] = process.versions.node.split('.').map(Number);
const supported = (major === 22 && minor >= 13) || (major === 24 && minor >= 3) || major >= 26;
if (!supported) {
  console.error(`Unsupported Node.js ${process.versions.node}. Use 22.13+ (22.x), 24.3+ (24.x), or 26+.`);
  process.exit(1);
}
JS

npm install
npx expo install --check
npx expo prebuild --platform android
npx expo run:android

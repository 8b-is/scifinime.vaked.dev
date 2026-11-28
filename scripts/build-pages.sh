#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="${ROOT_DIR}/dist"

rm -rf "${DIST_DIR}"
mkdir -p "${DIST_DIR}"

cp "${ROOT_DIR}"/*.html "${DIST_DIR}/"
cp "${ROOT_DIR}/_headers" "${DIST_DIR}/"

for optional in apple-touch-icon.png favicon-32x32.png favicon.svg icon-192.png icon-512.png og-image.png og-image.svg site.webmanifest; do
  if [ -f "${ROOT_DIR}/${optional}" ]; then
    cp "${ROOT_DIR}/${optional}" "${DIST_DIR}/"
  fi
done

if [ -d "${ROOT_DIR}/assets" ]; then
  cp -R "${ROOT_DIR}/assets" "${DIST_DIR}/assets"
fi

printf '[build-pages] Staged public static files into %s\n' "${DIST_DIR}"

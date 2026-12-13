#!/bin/sh
# Regera os ícones PNG a partir dos SVGs (requer rsvg-convert / librsvg).
set -e
cd "$(dirname "$0")/.."
rsvg-convert -w 192 -h 192 public/favicon.svg -o public/pwa-192.png
rsvg-convert -w 512 -h 512 public/favicon.svg -o public/pwa-512.png
rsvg-convert -w 512 -h 512 scripts/icon-maskable.svg -o public/pwa-maskable-512.png
rsvg-convert -w 180 -h 180 scripts/icon-full.svg -o public/apple-touch-icon.png

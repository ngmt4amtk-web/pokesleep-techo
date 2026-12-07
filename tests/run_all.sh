#!/bin/sh
# 全部の試験を順に走らせる。引数に住所を渡すと e2e はその住所で走る（無ければ手元で配信）
set -e
cd "$(dirname "$0")/.."
node tests/unit.mjs
node tests/unit_calc_v3.mjs
node tests/unit_io_v3.mjs
node tests/unit_v4.mjs
node tests/unit_c.mjs
node tests/unit_d.mjs
node tests/unit_e.mjs
node tests/unit_f.mjs
node tests/unit_g.mjs
node tests/e2e.cjs "$@"
node tests/e2e_c.cjs
node tests/sw_update.cjs
node tests/broken_race.cjs
echo "全部の試験が通った"

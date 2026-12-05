#!/bin/sh
# nitoyon/pokesleep-tool（MIT）の計算部分だけを1つのJSに束ねる。固定の版を使う。
set -e
COMMIT=b3688fda26caff6e9babbed3a0478e56f70ce542
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${TMPDIR:-/tmp}/nitoyon-engine-$COMMIT"
if [ ! -d "$WORK/.git" ]; then
  git clone -q https://github.com/nitoyon/pokesleep-tool.git "$WORK"
fi
git -C "$WORK" fetch -q --depth 1 origin "$COMMIT" 2>/dev/null || true
git -C "$WORK" checkout -q "$COMMIT"
cp "$ROOT/tools/nitoyon_entry.ts" "$WORK/__entry_ps.ts"
npx -y esbuild@0.24.0 "$WORK/__entry_ps.ts" --bundle --format=esm --platform=browser --minify \
  --legal-comments=none --outfile="$ROOT/app/js/vendor/nitoyon-engine.js"
cp "$WORK/LICENSE.md" "$ROOT/app/js/vendor/NITOYON_LICENSE.txt"
printf '/* nitoyon/pokesleep-tool %s (MIT). Built by tools/build_engine.sh */\n' "$COMMIT" | cat - "$ROOT/app/js/vendor/nitoyon-engine.js" > "$ROOT/app/js/vendor/.tmp" && mv "$ROOT/app/js/vendor/.tmp" "$ROOT/app/js/vendor/nitoyon-engine.js"
echo "built app/js/vendor/nitoyon-engine.js from $COMMIT"

python3 "$ROOT/tools/adapt_engine.py"

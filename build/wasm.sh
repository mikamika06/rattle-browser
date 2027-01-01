#!/bin/bash
set -euo pipefail

usage='usage: TREE=upstream/rattle RELEASE=rattle-x86_64-linux WASM_TREE=rattle-wasm build/wasm.sh WORK_DIR ASSETS_DIR'
work=${1:?$usage}
assets=${2:?$usage}
: "${TREE:?$usage}"
: "${RELEASE:?$usage}"
: "${WASM_TREE:?$usage}"
here=$(cd "$(dirname "$0")" && pwd)
export STAGE=$work/stage
export RATTLE=$RELEASE/bin/rattle

"$here/compiler-mir.sh" "$work" compiler/cli/bootstrap

(cd "$WASM_TREE" && scripts/stage.sh "$RELEASE" "$work/tool-stage" > /dev/null)
(cd "$WASM_TREE" && STAGE=$work/tool-stage scripts/build-with-rattle.sh "$work/tool" > /dev/null)
tool=$work/tool/rattle-wasm

source "$WASM_TREE/scripts/common.sh"
(cd "$WASM_TREE" && scripts/mir.sh "$work/mir" library > /dev/null)

direct=(library/std compiler/base compiler/limits compiler/encoding compiler/mir compiler/backend/abi/layout
  compiler/cli/header:file_header)
options=(--interface "$STAGE/core.interface" --codegen-interface "$STAGE/core.codegen-interface")
for crate in "${direct[@]}"; do
  name=$(crate_name "$crate")
  options+=(--interface "$STAGE/$name.interface" --codegen-interface "$STAGE/$name.codegen-interface")
done
"$RATTLE" mir --library-crates "$LIBRARY" --crate-name rattle_wasm --output "$work/mir/rattle_wasm.rtm" \
  "${options[@]}" "$WASM_TREE/src/main.rs"

units() {
  for crate in $(crate_closure "$@"); do
    echo "$work/mir/$(crate_name "$crate").rtm"
  done
}

mkdir -p "$assets/lib"
"$tool" --single-thread --crate-name bootstrap --output "$work/rattle.wasm" \
  $(units compiler/cli/bootstrap) 2> "$work/rattle.report"
"$tool" --single-thread --crate-name rattle_wasm --output "$work/rattle-wasm.wasm" \
  $(units "${direct[@]}") "$work/mir/rattle_wasm.rtm" 2> "$work/rattle-wasm.report"

for name in rattle rattle-wasm; do
  wasm-opt -O2 --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-multivalue \
    "$work/$name.wasm" -o "$assets/$name.wasm"
done
for name in ${LIBRARY//,/ }; do
  cp -L "$RELEASE/lib/$name.rti" "$assets/lib/$name.rti"
  cp -L "$RELEASE/lib/$name.rtc" "$assets/lib/$name.rtc"
  cp "$work/mir/$name.rtm" "$assets/lib/$name.rtm"
done
ls -l "$assets" "$assets/lib"

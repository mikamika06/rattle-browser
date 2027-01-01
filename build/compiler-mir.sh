#!/bin/bash
set -euo pipefail

usage='usage: TREE=upstream/rattle RELEASE=rattle-x86_64-linux build/compiler-mir.sh WORK_DIR [ROOT_CRATE]'
work=${1:?$usage}
root_crate=${2:-compiler/cli/bootstrap}
: "${TREE:?$usage}"
: "${RELEASE:?$usage}"
: "${WASM_TREE:?set WASM_TREE to a rattle-wasm checkout}"
export STAGE=$work/stage
export RATTLE=$RELEASE/bin/rattle
THREADS=${THREADS:-8}
source "$WASM_TREE/scripts/common.sh"
mkdir -p "$STAGE" "$work/mir" "$work/gen/source-hash/src" "$work/log"

hash=$(head -c 200 "$RELEASE/lib/core.rti" | head -n 1 | cut -d ' ' -f 2)
printf '#![dialect(Rust)]\npub const HASH: &[u8] = b"%s";\n' "$hash" > "$work/gen/source-hash/src/lib.rt"

root_of() {
  case $1 in
    compiler/cli/source-hash:compiler_source) echo "$work/gen/source-hash/src/lib.rt" ;;
    compiler/backend/abi/tables/listings:table_listings) echo "$work/gen/table_listings/src/lib.rt" ;;
    *) crate_root "$1" ;;
  esac
}

closure=$(crate_closure "$root_crate")
echo "$closure" > "$work/closure.txt"

for crate in $closure; do
  name=$(crate_name "$crate")
  case $crate in
    library/*)
      ln -sf "$(realpath "$RELEASE/lib/$name.rti")" "$STAGE/$name.interface"
      ln -sf "$(realpath "$RELEASE/lib/$name.rtc")" "$STAGE/$name.codegen-interface"
      continue
      ;;
  esac
  [ -s "$work/mir/$name.rtm" ] && continue
  options=()
  for dependency in $(crate_dependencies "$crate"); do
    dependency=$STAGE/$(crate_name "$dependency")
    options+=(--interface "$dependency.interface" --codegen-interface "$dependency.codegen-interface")
  done
  root=$(root_of "$crate")
  start=$(date +%s%N)
  for step in interface codegen-interface mir; do
    case $step in
      mir) output=$work/mir/$name.rtm ;;
      *) output=$STAGE/$name.$step ;;
    esac
    /usr/bin/time -f "$name $step %e s %M KB" -a -o "$work/log/times.txt" \
      "$RATTLE" $step --threads "$THREADS" --library-crates "$LIBRARY" --crate-name "$name" \
      --output "$output" "${options[@]}" "$root" > "$work/log/$name.$step.log" 2>&1 || {
      echo "FAILED: $name $step" >&2
      tail -n 30 "$work/log/$name.$step.log" >&2
      exit 1
    }
  done
  echo "$name $(( ($(date +%s%N) - start) / 1000000 )) ms $(stat -c %s "$work/mir/$name.rtm") bytes"
done

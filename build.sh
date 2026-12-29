#!/bin/sh
# Tests the game and builds web/beats.wasm. Needs: brew install llvm lld
set -eu
cd "$(dirname "$0")"
brew=$(brew --prefix 2>/dev/null || echo /opt/homebrew)
export BLOOD_CC="${BLOOD_CC:-$brew/opt/llvm/bin/clang}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-$brew/opt/lld/bin/wasm-ld}"
blood check
blood test
node --test tests/scores.test.mjs
blood build beats --target wasm32-unknown-unknown --emit cdylib -o web/beats.wasm

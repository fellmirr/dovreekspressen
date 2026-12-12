#!/bin/zsh
# Bygger Rust-motoren (railsim-rs, via railsim-wasm/) til WebAssembly og legger den i site/railsim.wasm.
# Krever rustup med stable og målet wasm32-unknown-unknown:  rustup target add wasm32-unknown-unknown
# Homebrew-versjonen av cargo/rustc kan ikke bygge wasm, så verktøykjeden fra rustup brukes direkte.
# Valg: JOBS=3 (antall tråder til byggingen), TOOLCHAIN=stable.
set -e
cd "$(dirname "$0")/.."
TC="${RUSTUP_HOME:-$HOME/.rustup}/toolchains/${TOOLCHAIN:-stable}-$(uname -m | sed 's/arm64/aarch64/')-apple-darwin/bin"
[[ -x "$TC/cargo" ]] || TC="$(dirname "$(rustup which --toolchain "${TOOLCHAIN:-stable}" cargo)")"
# --remap-path-prefix: lokale stier (hjemmemappe, prosjektmappe) havner ikke i feilmeldingene i den publiserte fila
ROOT="$PWD"; CARGO_DIR="${CARGO_HOME:-$HOME/.cargo}"
(cd railsim-wasm && RUSTFLAGS="--remap-path-prefix=$ROOT=dovreekspressen --remap-path-prefix=$CARGO_DIR=cargo" RUSTC="$TC/rustc" "$TC/cargo" build --locked --target wasm32-unknown-unknown --release -j "${JOBS:-3}")
cp railsim-wasm/target/wasm32-unknown-unknown/release/railsim_wasm.wasm site/railsim.wasm
# valgfritt: wasm-opt (binaryen) gjør fila litt mindre
if command -v wasm-opt >/dev/null; then wasm-opt -O3 site/railsim.wasm -o site/railsim.wasm; fi
echo "site/railsim.wasm: $(wc -c < site/railsim.wasm | tr -d ' ') byte, gzip $(gzip -9 -c site/railsim.wasm | wc -c | tr -d ' ') byte"

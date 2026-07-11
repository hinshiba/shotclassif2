# Windows では PowerShell 7 (pwsh) を使う。5.1 は && 非対応のため pwsh を要求する。
set windows-shell := ["pwsh", "-NoProfile", "-Command"]

# 既定タスク: 一覧表示。
default:
    just --list

# フロントエンドをビルドする (js/css/html を dist へ出力)。
# just の各行は別シェルで動くため 1 行にまとめる。
build-front:
    cd frontend && bun install && bun run build

# バックエンドを release ビルドする。
build-back:
    cargo build --release

# フロント・バック両方をビルドする。
build: build-front build-back

# フロントをビルドしてサーバを起動する。
run: build-front
    cargo run -p server

# バックエンドのみ起動 (フロント dist 未ビルドでも起動する)。
run-back:
    cargo run -p server

# フォーマット。
fmt:
    cargo fmt

# 静的解析。
check:
    cargo clippy --all-targets

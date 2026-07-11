//! Axum ルータ・serde DTO・静的ファイル配信。

mod dto;
mod error;
mod handlers;

use std::path::{Path, PathBuf};

use axum::Router;
use axum::routing::{get, post};
use tower_http::services::{ServeDir, ServeFile};
use usecase::UseCases;

/// ハンドラ間で共有する状態。
#[derive(Clone)]
struct AppState {
    usecases: UseCases,
}

/// アプリのルータを構築する。
///
/// `/api/*` は API ハンドラへ、それ以外は `dist_dir` の静的ファイルへ
/// フォールバックし、無ければ SPA 用に `index.html` を返す。
pub fn build_router(usecases: UseCases, dist_dir: impl AsRef<Path>) -> Router {
    let state = AppState { usecases };

    let api = Router::new()
        .route("/config", get(handlers::get_config))
        .route("/files", get(handlers::list_files))
        .route("/files/{id}/preview", get(handlers::get_preview))
        .route("/files/{id}/classify", post(handlers::classify))
        .with_state(state);

    let dist_dir: PathBuf = dist_dir.as_ref().to_path_buf();
    let index = dist_dir.join("index.html");
    let static_service = ServeDir::new(&dist_dir).fallback(ServeFile::new(index));

    Router::new()
        .nest("/api", api)
        .fallback_service(static_service)
}

/// 構築済みルータを指定リスナで配信する。
pub async fn serve(listener: tokio::net::TcpListener, router: Router) -> std::io::Result<()> {
    axum::serve(listener, router).await
}

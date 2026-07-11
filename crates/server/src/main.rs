//! サーバ起動: config 読込・DI 配線・tracing 初期化・listen。

mod config;

use std::sync::Arc;

use adapter_fs::FsFileRepository;
use anyhow::Context;
use config::FileConfig;
use tracing_subscriber::EnvFilter;
use usecase::{FileRepository, UseCases};

/// フロントエンドの静的ファイル配信元。
const DIST_DIR: &str = "frontend/dist";
/// 設定ファイルのパス。
const CONFIG_PATH: &str = "config.toml";

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
        .init();

    let cfg = FileConfig::load(std::path::Path::new(CONFIG_PATH))?;
    tracing::info!(
        target_dir = %cfg.target_dir().display(),
        port = cfg.server.port,
        "loaded config"
    );

    let repo: Arc<dyn FileRepository> =
        Arc::new(FsFileRepository::new(cfg.target_dir().to_path_buf()));
    let usecases = UseCases::new(repo, cfg.to_usecase_config());

    let app = adapter_web::build_router(usecases, DIST_DIR);

    let addr = format!("0.0.0.0:{}", cfg.server.port);
    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .with_context(|| format!("failed to bind {addr}"))?;

    tracing::info!("listening on http://{addr}  (LAN からは http://<PCのIP>:{})", cfg.server.port);

    adapter_web::serve(listener, app)
        .await
        .context("server error")?;

    Ok(())
}

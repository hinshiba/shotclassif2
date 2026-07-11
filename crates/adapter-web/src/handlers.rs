//! API ハンドラ。

use axum::Json;
use axum::extract::{Path, State};
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};

use crate::AppState;
use crate::dto::{ClassifyRequest, ConfigResponse, FileEntryDto};
use crate::error::ApiError;

/// `GET /api/config`
pub async fn get_config(State(state): State<AppState>) -> Json<ConfigResponse> {
    let config = &state.usecases.config;
    tracing::info!(categories = config.categories.len(), "get config");
    Json(ConfigResponse::from_categories(&config.categories))
}

/// `GET /api/files`
pub async fn list_files(State(state): State<AppState>) -> Result<Json<Vec<FileEntryDto>>, ApiError> {
    let files = state.usecases.list_files()?;
    tracing::info!(count = files.len(), "list files");
    Ok(Json(files.into_iter().map(FileEntryDto::from).collect()))
}

/// `GET /api/files/{id}/preview`
pub async fn get_preview(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Response, ApiError> {
    match state.usecases.get_preview(&id)? {
        Some(preview) => {
            tracing::info!(%id, mime = %preview.mime, bytes = preview.bytes.len(), "preview served");
            Ok(([(header::CONTENT_TYPE, preview.mime)], preview.bytes).into_response())
        }
        None => {
            tracing::info!(%id, "preview unavailable (non-image)");
            Ok(StatusCode::NO_CONTENT.into_response())
        }
    }
}

/// `POST /api/files/{id}/classify`
pub async fn classify(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(req): Json<ClassifyRequest>,
) -> Result<StatusCode, ApiError> {
    state.usecases.classify(&id, req.direction.into())?;
    tracing::info!(%id, direction = ?req.direction, "classified");
    Ok(StatusCode::NO_CONTENT)
}

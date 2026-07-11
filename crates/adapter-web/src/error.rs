//! DomainError から HTTP レスポンスへのマッピング。

use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use domain::DomainError;

use crate::dto::ErrorResponse;

/// ハンドラ用のエラーラッパ。
pub struct ApiError(pub DomainError);

impl From<DomainError> for ApiError {
    fn from(e: DomainError) -> Self {
        ApiError(e)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let status = match &self.0 {
            DomainError::NotFound => StatusCode::NOT_FOUND,
            DomainError::AlreadyExists => StatusCode::CONFLICT,
            DomainError::Io(_) => StatusCode::INTERNAL_SERVER_ERROR,
        };

        match &self.0 {
            DomainError::Io(msg) => tracing::error!(error = %msg, "internal error"),
            other => tracing::warn!(error = %other, "request failed"),
        }

        let body = Json(ErrorResponse {
            error: self.0.to_string(),
        });
        (status, body).into_response()
    }
}

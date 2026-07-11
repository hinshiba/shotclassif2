//! serde DTO。ドメイン型と HTTP 表現を分離する。

use std::collections::BTreeMap;

use domain::{Category, Direction, FileEntry, FileKind};
use serde::{Deserialize, Serialize};

/// `GET /api/config` のレスポンス。
#[derive(Debug, Serialize)]
pub struct ConfigResponse {
    pub categories: BTreeMap<String, CategoryDto>,
}

/// カテゴリ DTO。宛先ディレクトリは公開しない。
#[derive(Debug, Serialize)]
pub struct CategoryDto {
    pub label: String,
}

impl ConfigResponse {
    pub fn from_categories(categories: &std::collections::HashMap<Direction, Category>) -> Self {
        let categories = categories
            .iter()
            .map(|(dir, cat)| {
                (
                    direction_key(*dir).to_string(),
                    CategoryDto {
                        label: cat.label.clone(),
                    },
                )
            })
            .collect();
        Self { categories }
    }
}

/// `GET /api/files` の各要素。
#[derive(Debug, Serialize)]
pub struct FileEntryDto {
    pub id: String,
    pub name: String,
    pub kind: &'static str,
}

impl From<FileEntry> for FileEntryDto {
    fn from(e: FileEntry) -> Self {
        Self {
            id: e.id,
            name: e.name,
            kind: match e.kind {
                FileKind::Image => "image",
                FileKind::Other => "other",
            },
        }
    }
}

/// `POST /api/files/{id}/classify` のリクエストボディ。
#[derive(Debug, Deserialize)]
pub struct ClassifyRequest {
    pub direction: DirectionDto,
}

/// スワイプ方向の DTO。
#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DirectionDto {
    Left,
    Right,
    Down,
}

impl From<DirectionDto> for Direction {
    fn from(d: DirectionDto) -> Self {
        match d {
            DirectionDto::Left => Direction::Left,
            DirectionDto::Right => Direction::Right,
            DirectionDto::Down => Direction::Down,
        }
    }
}

/// エラーレスポンスボディ。
#[derive(Debug, Serialize)]
pub struct ErrorResponse {
    pub error: String,
}

/// `Direction` を JSON キーへ変換する。
fn direction_key(d: Direction) -> &'static str {
    match d {
        Direction::Left => "left",
        Direction::Right => "right",
        Direction::Down => "down",
    }
}

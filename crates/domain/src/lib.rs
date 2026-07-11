//! 純粋なドメイン型。web/fs への依存を持たない。

use std::path::PathBuf;

use thiserror::Error;

/// 分類対象ファイルの種別。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FileKind {
    Image,
    Other,
}

/// 分類対象ファイル。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileEntry {
    /// URL-safe にエンコードされた識別子。
    pub id: String,
    /// 表示用ファイル名。
    pub name: String,
    pub kind: FileKind,
}

/// スワイプ方向。`up`(後回し)はフロント完結のためドメインには含めない。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Direction {
    Left,
    Right,
    Down,
}

/// 振り分け先カテゴリ。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Category {
    pub label: String,
    pub dir: PathBuf,
}

/// プレビュー画像データ。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Preview {
    pub bytes: Vec<u8>,
    pub mime: String,
}

/// ドメイン層のエラー。
#[derive(Debug, Error)]
pub enum DomainError {
    #[error("not found")]
    NotFound,
    #[error("already exists")]
    AlreadyExists,
    #[error("io error: {0}")]
    Io(String),
}

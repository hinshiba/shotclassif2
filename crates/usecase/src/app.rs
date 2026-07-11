//! ユースケース本体。

use std::collections::HashMap;
use std::sync::Arc;

use domain::{Category, Direction, DomainError, FileEntry, Preview};

use crate::repository::FileRepository;

/// アプリ設定。方向ごとの宛先カテゴリを保持する。
#[derive(Debug, Clone)]
pub struct Config {
    pub categories: HashMap<Direction, Category>,
}

/// ファイル一覧取得ユースケース。
pub struct ListFiles {
    repo: Arc<dyn FileRepository>,
}

impl ListFiles {
    pub fn new(repo: Arc<dyn FileRepository>) -> Self {
        Self { repo }
    }

    pub fn execute(&self) -> Result<Vec<FileEntry>, DomainError> {
        self.repo.list_targets()
    }
}

/// プレビュー取得ユースケース。
pub struct GetPreview {
    repo: Arc<dyn FileRepository>,
}

impl GetPreview {
    pub fn new(repo: Arc<dyn FileRepository>) -> Self {
        Self { repo }
    }

    pub fn execute(&self, id: &str) -> Result<Option<Preview>, DomainError> {
        self.repo.load_preview(id)
    }
}

/// 分類ユースケース。方向からカテゴリを解決して移動する。
pub struct Classify {
    repo: Arc<dyn FileRepository>,
    config: Config,
}

impl Classify {
    pub fn new(repo: Arc<dyn FileRepository>, config: Config) -> Self {
        Self { repo, config }
    }

    pub fn execute(&self, id: &str, direction: Direction) -> Result<(), DomainError> {
        let category = self
            .config
            .categories
            .get(&direction)
            .ok_or(DomainError::NotFound)?;
        self.repo.move_file(id, category)
    }
}

/// 全ユースケースを束ねる集約。
#[derive(Clone)]
pub struct UseCases {
    pub config: Config,
    list_files: Arc<ListFiles>,
    get_preview: Arc<GetPreview>,
    classify: Arc<Classify>,
}

impl UseCases {
    pub fn new(repo: Arc<dyn FileRepository>, config: Config) -> Self {
        Self {
            list_files: Arc::new(ListFiles::new(repo.clone())),
            get_preview: Arc::new(GetPreview::new(repo.clone())),
            classify: Arc::new(Classify::new(repo, config.clone())),
            config,
        }
    }

    pub fn list_files(&self) -> Result<Vec<FileEntry>, DomainError> {
        self.list_files.execute()
    }

    pub fn get_preview(&self, id: &str) -> Result<Option<Preview>, DomainError> {
        self.get_preview.execute(id)
    }

    pub fn classify(&self, id: &str, direction: Direction) -> Result<(), DomainError> {
        self.classify.execute(id, direction)
    }
}

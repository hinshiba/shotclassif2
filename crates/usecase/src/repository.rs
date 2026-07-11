//! リポジトリのトレイト定義。

use domain::{Category, DomainError, FileEntry, Preview};

/// 分類対象ファイルの永続化・操作を抽象化するリポジトリ。
pub trait FileRepository: Send + Sync {
    /// 分類対象ファイルの一覧を返す。
    fn list_targets(&self) -> Result<Vec<FileEntry>, DomainError>;

    /// 指定 id のプレビューを返す。非画像は `Ok(None)`。
    fn load_preview(&self, id: &str) -> Result<Option<Preview>, DomainError>;

    /// 指定 id のファイルをカテゴリの宛先へ移動する。
    fn move_file(&self, id: &str, category: &Category) -> Result<(), DomainError>;
}

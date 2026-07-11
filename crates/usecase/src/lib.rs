//! ユースケース層。ドメインにのみ依存する。

pub mod app;
pub mod repository;

pub use app::{Classify, Config, GetPreview, ListFiles, UseCases};
pub use repository::FileRepository;

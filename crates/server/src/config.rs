//! `config.toml` の読込。

use std::collections::HashMap;
use std::path::PathBuf;

use anyhow::Context;
use domain::{Category, Direction};
use serde::Deserialize;
use usecase::Config as UseCaseConfig;

/// `config.toml` の生表現。
#[derive(Debug, Deserialize)]
pub struct FileConfig {
    /// 分類対象ディレクトリ。
    pub dir: PathBuf,
    #[serde(default)]
    pub server: ServerSection,
    #[serde(default)]
    pub categories: CategoriesSection,
}

/// `[server]` セクション。
#[derive(Debug, Deserialize)]
pub struct ServerSection {
    #[serde(default = "default_port")]
    pub port: u16,
}

impl Default for ServerSection {
    fn default() -> Self {
        Self {
            port: default_port(),
        }
    }
}

fn default_port() -> u16 {
    3000
}

/// `[categories.*]` セクション。`up` は受け付けない(無視)。
#[derive(Debug, Default, Deserialize)]
pub struct CategoriesSection {
    pub left: Option<CategoryEntry>,
    pub right: Option<CategoryEntry>,
    pub down: Option<CategoryEntry>,
}

/// 個々のカテゴリ設定。
#[derive(Debug, Deserialize)]
pub struct CategoryEntry {
    pub label: String,
    pub dir: PathBuf,
}

impl FileConfig {
    /// パスから読み込む。
    pub fn load(path: &std::path::Path) -> anyhow::Result<Self> {
        let text = std::fs::read_to_string(path)
            .with_context(|| format!("failed to read {}", path.display()))?;
        let cfg: FileConfig =
            toml::from_str(&text).with_context(|| format!("failed to parse {}", path.display()))?;
        Ok(cfg)
    }

    /// 分類対象ディレクトリ。
    pub fn target_dir(&self) -> &std::path::Path {
        &self.dir
    }

    /// ユースケース用の設定へ変換する。
    pub fn to_usecase_config(&self) -> UseCaseConfig {
        let mut categories: HashMap<Direction, Category> = HashMap::new();
        for (dir, entry) in [
            (Direction::Left, &self.categories.left),
            (Direction::Right, &self.categories.right),
            (Direction::Down, &self.categories.down),
        ] {
            if let Some(entry) = entry {
                categories.insert(
                    dir,
                    Category {
                        label: entry.label.clone(),
                        dir: entry.dir.clone(),
                    },
                );
            }
        }
        UseCaseConfig { categories }
    }
}

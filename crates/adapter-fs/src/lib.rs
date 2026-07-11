//! `FileRepository` の FS 実装。

use std::path::{Path, PathBuf};

use domain::{Category, DomainError, FileEntry, FileKind, Preview};
use image::ImageFormat;
use image::imageops::FilterType;
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, percent_decode_str, utf8_percent_encode};
use usecase::repository::FileRepository;

/// プレビュー画像の長辺上限(px)。これを超える場合のみ縮小する。
const MAX_PREVIEW_EDGE: u32 = 1600;

/// id エンコード用の文字集合。unreserved 文字(`.` `-` `_` `~`)以外をエンコードする。
const ID_SET: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'.')
    .remove(b'-')
    .remove(b'_')
    .remove(b'~');

/// FS 上のディレクトリを対象とするリポジトリ。
pub struct FsFileRepository {
    base_dir: PathBuf,
}

impl FsFileRepository {
    pub fn new(base_dir: impl Into<PathBuf>) -> Self {
        Self {
            base_dir: base_dir.into(),
        }
    }

    /// ファイル名から URL-safe な id を生成する。
    fn encode_id(name: &str) -> String {
        utf8_percent_encode(name, ID_SET).to_string()
    }

    /// id をデコードし、`base_dir` 直下のファイルパスへ解決する。
    /// パストラバーサル対策として区切り文字・`..`・空を拒否する。
    fn resolve(&self, id: &str) -> Result<PathBuf, DomainError> {
        let name = percent_decode_str(id)
            .decode_utf8()
            .map_err(|_| DomainError::NotFound)?
            .into_owned();

        if name.is_empty()
            || name == ".."
            || name == "."
            || name.contains('/')
            || name.contains('\\')
        {
            return Err(DomainError::NotFound);
        }

        Ok(self.base_dir.join(name))
    }
}

/// 拡張子から `FileKind` を判定する。
fn kind_from_ext(path: &Path) -> FileKind {
    match ext_lower(path).as_deref() {
        Some("jpg" | "jpeg" | "png" | "gif" | "webp" | "bmp") => FileKind::Image,
        _ => FileKind::Other,
    }
}

/// 小文字化した拡張子を返す。
fn ext_lower(path: &Path) -> Option<String> {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
}

impl FileRepository for FsFileRepository {
    fn list_targets(&self) -> Result<Vec<FileEntry>, DomainError> {
        let read_dir = match std::fs::read_dir(&self.base_dir) {
            Ok(rd) => rd,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                tracing::warn!(dir = %self.base_dir.display(), "target dir not found");
                return Ok(Vec::new());
            }
            Err(e) => return Err(DomainError::Io(e.to_string())),
        };

        let mut entries = Vec::new();
        for entry in read_dir {
            let entry = entry.map_err(|e| DomainError::Io(e.to_string()))?;
            let file_type = entry.file_type().map_err(|e| DomainError::Io(e.to_string()))?;
            if !file_type.is_file() {
                continue;
            }
            let path = entry.path();
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            entries.push(FileEntry {
                id: Self::encode_id(name),
                name: name.to_string(),
                kind: kind_from_ext(&path),
            });
        }
        entries.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(entries)
    }

    fn load_preview(&self, id: &str) -> Result<Option<Preview>, DomainError> {
        let path = self.resolve(id)?;

        if !path.is_file() {
            return Err(DomainError::NotFound);
        }

        if kind_from_ext(&path) != FileKind::Image {
            return Ok(None);
        }

        let img = image::open(&path).map_err(|e| DomainError::Io(e.to_string()))?;

        let (w, h) = (img.width(), img.height());
        let long_edge = w.max(h);
        let img = if long_edge > MAX_PREVIEW_EDGE {
            let scale = MAX_PREVIEW_EDGE as f32 / long_edge as f32;
            let nw = (w as f32 * scale).round().max(1.0) as u32;
            let nh = (h as f32 * scale).round().max(1.0) as u32;
            img.resize(nw, nh, FilterType::Triangle)
        } else {
            img
        };

        let is_jpeg = matches!(ext_lower(&path).as_deref(), Some("jpg" | "jpeg"));
        let (format, mime) = if is_jpeg {
            (ImageFormat::Jpeg, "image/jpeg")
        } else {
            (ImageFormat::Png, "image/png")
        };

        let mut bytes = Vec::new();
        let encoded = if is_jpeg {
            // JPEG は透過非対応のため RGB8 へ変換する。
            image::DynamicImage::ImageRgb8(img.to_rgb8())
        } else {
            img
        };
        encoded
            .write_to(&mut std::io::Cursor::new(&mut bytes), format)
            .map_err(|e| DomainError::Io(e.to_string()))?;

        Ok(Some(Preview {
            bytes,
            mime: mime.to_string(),
        }))
    }

    fn move_file(&self, id: &str, category: &Category) -> Result<(), DomainError> {
        let src = self.resolve(id)?;
        if !src.is_file() {
            return Err(DomainError::NotFound);
        }

        let file_name = src
            .file_name()
            .ok_or_else(|| DomainError::Io("source has no file name".to_string()))?;

        std::fs::create_dir_all(&category.dir).map_err(|e| DomainError::Io(e.to_string()))?;

        let dest = category.dir.join(file_name);
        if dest.exists() {
            return Err(DomainError::AlreadyExists);
        }

        std::fs::rename(&src, &dest).map_err(|e| DomainError::Io(e.to_string()))?;
        Ok(())
    }
}

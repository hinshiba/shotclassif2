# スワイプファイル分類アプリ 構成計画

## 概要

スワイプ操作でファイルを複数フォルダへ振り分けるローカル Web アプリを新規に作る。
フロントは単一ページ（HTML + SCSS + TS）で、UI は lit の Web Components で構築する。
バックエンドは Axum 単一バイナリで、`127.0.0.1:3000` にて静的配信と JSON API を兼ね、実ファイルシステム上のファイルを移動する。
初版は画像を対象とするが、ドメインは「ファイル」として一般化し、API パスも `file/` として PDF・zip 等へ拡張できるようにする。

## アーキテクチャ

バックエンドはクリーンアーキテクチャを採り、cargo workspace で層ごとにクレートを分ける。
依存の向きは常に内側へ向き、`web → application → domain`、`infrastructure → domain` とする。
`domain` はエンティティとリポジトリ trait を持つ最内層で、serde を含む外部クレートに一切依存しない。
`application` はユースケース（ブートストラップ・分類・undo）、`infrastructure` は config 読み込みとファイル走査・`std::fs` による移動を担う。
`web` は最外層の Axum アダプタ兼バイナリで、起動時に infrastructure の実装を application へ注入する。
既存 TUI（`src/`）には手を加えず、ワークスペースに並置して依存もしない。
ローカル単一ユーザ・単一セッション前提で、サーバはメモリ上に分類セッション状態を保持する。

## リポジトリ構成

```
/
├─ Cargo.toml            # [workspace] members = ["crates/*"]（既存 TUI と並置）
├─ crates/
│  ├─ domain/            # FileItem, Direction, Category, Session, リポジトリ trait
│  ├─ application/       # bootstrap / classify / undo ユースケース
│  ├─ infrastructure/    # config.toml 読み込み・走査・fs による移動/undo/衝突判定
│  └─ web/               # Axum ルータ・DI・AppState・handlers、config.toml、static/
└─ frontend/             # bun プロジェクト（lit コンポーネント、SCSS、参照ガイドライン準拠）
```

フロントのディレクトリ・SCSS 構成は参照ガイドラインに従い、`tags/` に要素セレクタの基本スタイル、`pages/classify/<セクション名>.scss` にページ別スタイルを置く。

## データモデルと状態管理

サーバ起動時に対象ディレクトリを走査し、順序付きファイルリストを構築する。
各ファイルに不透明な連番 ID（`usize`）を割り当て、URL には ID のみを載せて生パスを露出させない（パストラバーサル対策）。
以下のエンティティ・状態は domain に純ロジックとして置き、I/O は trait 越しに infrastructure が担う。
domain 型は serde を導出せず、API の JSON は web 側の専用 DTO と相互変換する。

```rust
struct FileItem { id: usize, path: PathBuf, kind: FileKind }   // FileKind は拡張子から判定
struct Session {
    files: HashMap<usize, FileItem>,  // 現存する全ファイル（移動で削除 / undo で復帰）
    queue: VecDeque<usize>,           // 未処理・表示順。up は末尾へ回す
    history: Vec<HistoryEntry>,       // undo スタック
    categories: Categories,           // config 由来の方向→カテゴリ
    total: usize,                     // 進捗表示用の初期総数
}
struct HistoryEntry { id: usize, from: PathBuf, to: Option<PathBuf>, direction: Direction }
```

AppState は `Arc<tokio::sync::Mutex<Session>>` を保持する薄いアダプタで、ファイル移動は短時間ゆえロック保持のまま実行する。

## 設定（config.toml）

方向とカテゴリの対応はサーバ側が持ち、API 経由でフロントへ渡す。
`up` は常に「後回し（defer）」固定でカテゴリを持たず、`left` / `right` / `down` に宛先フォルダを割り当てる。

```toml
dir = "./testfiles"                     # 分類対象ディレクトリ

[categories.left]  # 他に right / down
label = "不要"
dir   = "./sorted/trash"
```

カテゴリは最大 3 つで、未定義の方向はフロントで無効化する。
4 つ以上の分類先が必要な場合は本スワイプモデルの対象外とする。

## API

すべて `127.0.0.1` にバインドし、レスポンス・リクエストは JSON、ファイル本体のみバイナリで返す。

| メソッド | パス | 用途 |
| --- | --- | --- |
| GET  | `/api/file/{id}` | ファイルのバイト列を返す（`Content-Type` は拡張子判定） |
| GET  | `/api/session`   | 初期化。カテゴリ定義・進捗・先頭ファイル・先読み ID を返す |
| POST | `/api/classify`  | `{ id, direction }` を受けて移動 or 後回し、次の状態を返す |
| POST | `/api/undo`      | 直前の操作を取り消し、ファイルを元へ戻す |

`classify` の `direction` は `left|right|down|up`。
成功時は `remaining` と次の `current`・`upcoming`（先読み ID 列）を返し、キューが尽きれば `current: null, done: true` を返す。
失敗時は `{ ok: false, error }` を返し、フロントはトースト表示して現ファイルに留まる。
`undo` も `current` と `upcoming` を返し、専用 GET を設けずフロントの先読みバッファを更新する。

## ファイル操作の意味論

移動（left/right/down）は対象ファイルを方向に対応する `categories.*.dir` へ `fs::rename` する。
移動先が無ければ `create_dir_all` で作成し、同名ファイルが存在すれば上書きせずエラーを返す。
成功時は `to: Some(dest)` の履歴を push し、files のパスを更新して queue から ID を除く。
後回し（up）はファイルを移動せず、queue 先頭 ID を末尾へ回し、`to: None` の履歴を push する。
undo は履歴を pop し、移動系なら `to → from` へ戻して queue 先頭へ ID を再挿入、後回しなら queue 末尾から先頭へ ID を戻す。
履歴が空なら no-op とする。
別ドライブ間 rename の失敗は copy+remove へのフォールバックで将来対応し、初版は同一ボリューム前提とする。

## スワイプ UX

lit の LitElement で組み、`classify-app` が状態・API・先読みを担い、`file-card` と四辺の `direction-label` を描画する。
要素間は親→子のプロパティと子→親のカスタムイベント（`swipe` 等）で連携する。
カード内はファイル種別で描画を分岐し、画像は `<img>`、将来の PDF/zip はサムネイルやアイコン＋ファイル名で表す。
Pointer Events でドラッグ追従し、移動量が閾値を超えた方向で確定して CSS トランジションで飛ばし、閾値未満なら中央へ戻す。
キーボード代替として矢印キーを各方向に、`z` / `Ctrl+Z` を undo に割り当てる。
config で未定義の方向はラベルを淡色にしてスワイプを無効化し、`done: true` で完了画面を出す（undo は引き続き可能）。

## フロントエンド構成とビルド

UI は lit で実装し、`package.json` の依存に `lit` を加えて各コンポーネントを `customElements` へ登録する。
グローバル SCSS を効かせるため Shadow DOM を使わず light DOM に描画する（`createRenderRoot() { return this; }`）。
HTML は参照ガイドラインの構造（`header`/`aside` → `main` → `section`/`article` → `footer`、見出し先頭）に従い、外部 CDN を使わず自己完結させる。
SCSS はエントリ `style.scss` が `@use`（`tags/` → `pages/`）とタグ初期設定のみを持ち、クラスは原則 `section`/`article` にのみ付与、ID スタイルと `!important` は禁止、色・寸法は `_var.scss` に集約する。
ビルドは `bun build` で TS を、`sass` で SCSS を `crates/web/static/` へ出力し、`index.html` も同所へコピーする。
リント・フォーマットは `bun run check` で TS（oxlint / tsc / oxfmt）・CSS（stylelint / Prettier）・HTML（superHTML / Prettier）を一括検査する。

## 静的配信とルーティング

`tower-http` の `ServeDir` で `crates/web/static/` を `/` に配信し、`fallback` を `index.html` にする（SPA 的挙動）。
`/api/*` は Router で個別ハンドラに結線し、ハンドラは application ユースケースを呼ぶ薄い層に留める。
`/api/file/{id}` は ID からパスを解決し、解決パスが対象ディレクトリ配下であることを検証して返す。
主な依存クレートは `axum`・`tokio`・`tower-http`・`serde`・`serde_json`・`toml`・`anyhow`・`mime_guess`・`image`・`tracing`（domain は含まない）。
ログは tracing に統一し、web の main で subscriber を初期化、リクエストは `TraceLayer`、ユースケースは `#[tracing::instrument]` で記録する。

## パフォーマンスと先読み

`/api/file/{id}` は元画像をデコードし、長辺 1600px 程度を上限に縮小してから返し、転送量とデコード負荷を抑える。
縮小結果は ID→バイト列で LRU 等にキャッシュし、元サイズ以下や画像以外は縮小せず生バイトを返す。
縮小はあくまで表示用で、分類時の移動は常に元ファイルを対象とする。
フロントは各レスポンスの `upcoming` を使い、画像を `new Image().src` で先読みして表示を即時化する。
メモリ上に持つのはパス表・ID と縮小キャッシュのみで、大量ファイルでも軽量に保つ。

## セキュリティ

`127.0.0.1` のみにバインドし、URL には不透明 ID のみを載せて生パスやディレクトリ名を受け取らない。
ファイル配信・移動時に、解決した絶対パスが設定ディレクトリ配下に収まることを検証する。
API と静的配信が同一ポートのため CORS は不要とする。

## エラーハンドリング

API は失敗時に `{ ok: false, error }` と適切な HTTP ステータスを返す。
主な失敗は移動先の同名衝突・ファイル消失・権限・undo 履歴なしで、フロントは非破壊的に現カードへ留まりトーストで通知する。

## ビルド・起動フロー

```bash
cd frontend && bun install && bun run build   # crates/web/static/ へ出力
cd .. && cargo run -p web                      # config.toml を読み 127.0.0.1:3000 で待受
```

開発時は `frontend` で `bun run watch`、ルートで `cargo watch -x 'run -p web'` を並行する。

## 検証（end-to-end）

`crates/web/testfiles/` にサンプル画像を置き、config の `dir` と 3 カテゴリを設定して起動する。
各方向へスワイプ／矢印キーで分類し、対応フォルダへ実ファイルが移動することをファイラで確認する。
縮小画像が元より小さいサイズで表示され、元ファイル自体は縮小されないことを確認する。
`up` でファイルがキュー末尾に回り後で再表示されること、`undo` で直前の移動が元フォルダへ戻ること、同名衝突が上書きされずエラートーストになることを確認する。
API 単体は `curl` で `GET /api/session`・`GET /api/file/0`・`POST /api/classify`・`POST /api/undo` を確認し、全処理後の完了画面でも undo が効くことを確認する。

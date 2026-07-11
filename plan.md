# スワイプファイル分類アプリ 構成計画

## 概要

スワイプ操作でファイルを複数フォルダへ振り分けるローカル Web アプリを新規に作る

クライアントはスマホを主対象とする（モバイルファースト，PC でも動くレスポンシブ）
入力はスワイプ（ポインタ／タッチのドラッグ）のみとする

## 設計

### バックエンド

クリーンアーキテクチャとする
Woekspaceで分ける
- domain: ワークスペース
- usecase: ワークスペース
  - app
  - repository
- adapter
  - web: ワークスペース Axum, Serdeを用いる
  - fs: ワークスペース

ログはtracing

### フロントエンド

bunでSCSS, TSをビルド

HTML, CSSガイドライン
`C:\Users\haruh\Dev\_circle\document-uploader\fronte
nd\docs`

Litを用いる

- ログ: logtape
- スマホ主対象のモバイルファースト
  - `touch-action: none`，`env(safe-area-inset-*)`，`dvh` を用いる
  - スワイプ判定は Pointer Events で一元化する

## 設定

`config.toml`を設定

`up` は常に後回し
`left` / `right` / `down` に宛先フォルダを割り当てる

```toml
dir = "./testfiles"                     # 分類対象ディレクトリ

[categories.left]  # 他に right / down
label = "不要"
dir   = "./sorted/trash"
```

## API

いずれも JSON．プレビューのみ画像バイナリを返す．

| Method | Path | 内容 |
| --- | --- | --- |
| GET | `/api/config` | `{ "categories": { "left": {"label": "不要"}, ... } }`（存在する方向のみ．`dir` は返さない） |
| GET | `/api/files` | 分類対象キュー `[{ "id", "name", "kind": "image"｜"other" }]` |
| GET | `/api/files/{id}/preview` | 画像は長辺 1600px 上限に縮小したバイナリ．非画像は `204` |
| POST | `/api/files/{id}/classify` | body `{ "direction": "left"｜"right"｜"down" }`．成功 `204`／同名衝突 `409`／不在 `404`／その他 `500`（`{"error": "..."}`） |

- `id` はファイル名を URL-safe にしたもの
- `up`（後回し）は API を呼ばず，フロントでキュー末尾へ回す
- 先読み: 次カードの `preview` を先んじて取得する


## ファイル操作

- 移動先が無ければ`create_dir_all`で作成
- 同名ファイルが存在すれば上書きせずエラー
- 同一ボリューム前提でよい
- 失敗時はフロントエンドにトースト通知


## パフォーマンスと先読み

- 画像である場合は長辺 1600px 程度を上限に縮小
- 画像以外はTODO
- 先読みすること


## ビルド

- 各ツールのベストプラクティスで書くことを前提とする
- justfileでルートからコマンドを叩けるようにする

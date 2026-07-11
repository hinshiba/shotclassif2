# スワイプファイル分類アプリ 構成計画

## 概要

スワイプ操作でファイルを複数フォルダへ振り分けるローカル Web アプリを新規に作る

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

<!-- 書き直してください -->
- `/api/`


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

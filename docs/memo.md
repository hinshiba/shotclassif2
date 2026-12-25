# lit学習メモ

- Lit使い方
  - 下へはpropertyかcontext，上へはevent
  - propertyは外部，stateは内部
  - 全てにデフォルト値
  - render()は純粋関数
    - life cycle methodにするんだ
      - willUpdate
      - updated
  - 返さないときはnothing使え
  - 適切な組み込みディレクティブ 
    - when
    - choose
    - map
    - repeat
    - range
    - ifDefined
    - ref
    - classMap: 動的な属性
    - styleMap: 動的な属性
  - hostにスタイル設定
  - カスタムイベントにもハイフン，そして@fires
  - addEventListenerはdisconnectCallbackで消去
  - @queryデコレータ
  - delegatesFocus: true

  - ReactiveController: 部分コンポーネント, 外部入力，非同期などに
    - 非同期処理: task

- TS規則
  - nullの禁止
  - Resultの導入
  - privateは#強制

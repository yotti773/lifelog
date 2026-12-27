---
paths:
  - "src/pages/**"
  - "src/components/**"
  - "src/hooks/**"
  - "src/theme.ts"
  - "src/App.tsx"
---

# UI(`src/pages/`・`src/components/`・`src/hooks/`)

## ファイル配置

- **特定の画面からしか使わないコンポーネントは、その画面のディレクトリ(`src/pages/<画面>/`)に置く。** `src/components/` には複数画面で共有するものだけを置く。
- **複数画面で共有するReactフックは `src/hooks/` に置く。**
- ルートコンポーネントは `〜Page` という命名(`HomePage.tsx` など)。ルーティングは `App.tsx`。
- 単一ファイルで完結する記録系ページ(体重・水分・日記・筋トレ)は `src/pages/` 直下のフラット配置のまま。

## 状態の取得と `useLiveQuery`

- **クライアントの状態は `dexie-react-hooks` の `useLiveQuery` から得る。** React state + 手動再取得にしない。IndexedDBが変われば自動で再レンダリングされる。
- **`useLiveQuery` は「ロード中」と「`undefined` に解決した」を区別できない。** 空のテーブルに対する `.first()`/`.last()`/`.get()` は `undefined` に解決するため、記録が無い新規ユーザーではローディング分岐から永久に抜けられなくなる。
- **対処: 「見つからない」に解決しうるクエリは、クエリ関数の中で結果を `?? null` で `null` に正規化して返し、`undefined` だけを「ロード中」として扱う。** 例は `TrendsPage.tsx`。新しい `useLiveQuery` 呼び出しにも必ず適用する。

## グラフ(`src/pages/trends/charts/`)

- **チャートライブラリを入れず、手書きのSVGで描く。** デザインガイドのパレットを厳密に制御するため(ライブラリのデフォルトと戦わない)。

## デザインシステム

- **UIはMUI。`src/theme.ts` がデザインガイドのパレットをMUIテーマとデザイントークン(`tokens`)として、フォントを `fontRounded`(数字・見出し、M PLUS Rounded 1c)と `fontBody`(Noto Sans JP)として登録している。** Tailwindは使わない(#27で廃止)。
- **アクセントの黄色(`accent`)は「達成の瞬間」(目標達成、連続記録など)の演出専用。** 誤用を防ぐためMUIのpaletteに載せず、`theme.ts` の独立した `accent` トークンとして隔離してある。
  - **基準線やバッジのような常時表示の静的UIに使わない。** グラフの目標線がミュートグレーなのはこのため。
  - デザインガイドの根拠を読み直さずに `accent` へ変更しない。
- **絵文字を使わない。アイコンは必ず `src/components/icons.tsx` のSVGコンポーネントを使う。**
  - 新しい用途のアイコンが無ければ、同ファイルに追加してから使う。
  - 既存アイコンと同じ手描きスタイル(ストローク1.6〜1.9・丸みのあるlinecap/linejoin)で描く。
  - 色は `currentColor` を継承させ、親要素の色指定で変える。個別に色をハードコードしない。

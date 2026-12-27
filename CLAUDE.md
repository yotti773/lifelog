# CLAUDE.md

このリポジトリで作業する Claude Code (claude.ai/code) 向けのガイド。**このファイルは毎セッション全文が読み込まれるため、全作業に効くことと「踏むと痛い」禁止事項だけを置く。** 領域ごとの詳細は `.claude/rules/` にあり、該当ファイルを触ったときに自動で読み込まれる(下記「領域ごとのルール」)。

## 言語

- **このファイルを含め、リポジトリ内のドキュメントは日本語で記述する。**
- **PRの説明文・コメント、Issueのコメントなど、GitHub上でのやり取りも基本的に日本語で書く。** コード中の識別子・コメントや、既存の英語表記(コマンド名など)はそのままでよい。

## これは何か

体重・食事(カロリー・PFC)・水分・筋トレ・日記を記録し、週次レビュー+AIコーチングで振り返るローカルファーストPWA(React + Vite + TypeScript + MUI)。`docs/` 配下の仕様書をもとに作られている:

- `docs/からだログ_要件定義書.md` — 要件定義(目的、フェーズ構成、技術選定の理由)
- `docs/からだログ_画面設計書.md` — 画面仕様、データモデル、同期フロー
- `docs/からだログ_デザインガイド.md` — カラーパレット、タイポグラフィ、レイアウトルール
- `docs/からだログ_AIコンサルティング設計書.md` — AIコーチング(週次・月次レビューへのAIコメント)の設計。データ契約・プロンプト・モデル選定・プライバシー
- `docs/からだログ_意思決定ログ.md` — 決定済み論点の経緯の記録。**現在の仕様ではない**(現在の仕様は各仕様書の本文が正)。「なぜこうなっているか」を知りたいときに読む
- `docs/からだログ_レビューチェックリスト.md` — リポジトリ全体レビュー・ドキュメント整合チェックの機械的な手順書。全体レビューやドキュメント最新化を頼まれたら、まずこれに従って実行する

プロダクト/UXに関わる判断をする前にこれらを読むこと。真実の情報源はこれらの仕様書であり、このファイルではない。

`docs/` 直下には上記の `からだログ_*.md` 仕様書群・検討メモだけを置き、ファイルを動かさない(過去Issue・`content-ops` からのパス参照が多いため。#191)。それ以外はサブフォルダ: `docs/icon/`(PWAアイコンの正)、`docs/screenshots/`(動作確認スクリーンショット)、`docs/data/`(シート貼り付け用サンプルCSV)、`docs/archive/`(現役でない過去資料)。

**発信(note / Zenn / X)は別リポジトリ `yotti773/content-ops` にあり、このリポジトリには置かない。** 記事は仕様の真実の情報源ではないため、ドキュメント整合チェックの対象外。記事側の判断がプロダクトに影響する場合(マネタイズの需要検証など)は `docs/からだログ_マネタイズ検討メモ.md` に書き戻す。

## コマンド

```
npm run dev       # Vite開発サーバーを起動(localhost:5173)
npm run build     # tsc -b && vite build(PWAのService Workerも生成される)
npm run test      # vitest run(ユニットテスト全実行。e2e/は含まない)
npx vitest run src/db/__tests__/weightRecords.test.ts   # 単一テストファイルの実行
npm run typecheck:worker   # worker/ の型検査(tsc -b の対象外)
npm run e2e       # playwright test(E2Eスモーク。devサーバーは自動起動される)
npx playwright test e2e/weight.spec.ts   # 単一E2Eファイルの実行
npm run preview   # 本番ビルドをローカルで配信(実際のPWA/インストール動作の確認に必要)
```

`npm run lint` は package.json に定義されているが、ESLintはインストール・設定されていない。当てにしないこと。

### テストの構成(#198)

- **ユニットテスト(vitest)** — `src/**/__tests__/`・`worker/__tests__/`。データ層は `fake-indexeddb` で実Dexieを動かし、ロジック・同期・行パースは純関数として検証する。ブラウザは使わない。
- **E2Eスモーク(Playwright)** — `e2e/`。ユニットで見えない結線(ルーティング・`useLiveQuery`・フォーム→IndexedDB)を、クリティカルフロー(体重・食事・水分・日記・レビュー・完全バックアップの復元)に絞って確認する。**Worker必須の機能(シート同期・AI生成)はE2Eの対象外** — ユニットのfetchモックで担保済みで、E2Eに持ち込むと認証情報が要るため。
- 初回は `npx playwright install chromium` が必要。標準の場所にChromiumが無い環境では `PLAYWRIGHT_CHROMIUM_PATH` にパスを渡す。
- **E2Eは `npm run test` にもCIにも含めない**(数分かかるため)。下記「開発フロー」の条件でローカル実行する。
- 個々のUI変更の目視確認は、E2Eスイートとは別に `npm run dev` + Playwrightのアドホックなスクリプトで行ってよい。

**CI(`.github/workflows/ci.yml`、#201)** はPR作成時と `main`・`epic/**` へのpushで `npm run test` / `npm run build` / `npm run typecheck:worker` を回す。**PRの品質シグナルであってデプロイのゲートではない** — 本番デプロイはCloudflareのGit連携が `main` へのpushで行い、CIやテストが落ちていても止まらない(ゲート化は見送り。#18)。

## 開発フロー

作業は GitHub Issue で管理する — Issues タブが「何が残っているか」の唯一の情報源。各Issueは元になった `docs/` の該当箇所にリンクしている。

- **非自明な作業は着手前にIssueを立てる**(一人で作業する場合も)。`docs/` の意思決定とそれを実装したコードの対応を、後続のセッションがたどれるようにするため。
- **Issue作成時は優先度ラベル(`優先度: 高` / `優先度: 中` / `優先度: 低`)とカテゴリラベル(`bug` / `ux` / `mastery` / `tech`)を1つずつ付ける**(#108)。
  - 優先度は `docs/からだログ_要件定義書.md` 3章のMVP優先表に沿う(体重・食事記録が最優先、筋トレは後回し)。減量目標に直結するMVPコア機能ほど高く、フェーズ2以降の拡張や検討中の論点ほど低い
  - カテゴリ: `bug` = 同期失敗・UI崩れ・予期しない動作、`ux` = 見せ方・操作手順の改善、`mastery` = 食事・種目マスタの登録や分類、`tech` = ドキュメント・依存更新・デバッグ利便性などの技術改善
  - `gh issue create` は `.github/ISSUE_TEMPLATE/` を経由しないため `--label` で明示的に付ける
- **新規画面の追加や大きなレイアウト変更では、実装前にArtifactツールでHTMLモックアップを作り、レイアウト・配色案を確認する。** モックアップは実装前の合意用で、実装後の見え方は `npm run dev` + Playwrightで別途確認する。
- **作業ブランチを切る前に、`git status` でクリーンなことを確かめ、`git checkout main && git pull --ff-only origin main` で最新化する。** 未コミットの変更がある、または `--ff-only` が失敗する場合は強行せずユーザーに確認する。
- **PR作成前に、ローカルで次が通ることを確認する(必須)。**
  - `npm run test` と `npm run build`(全変更)
  - `npm run typecheck:worker`(`worker/` を触った場合)
  - `npm run e2e`(画面・ルーティング・データ層に影響する変更をした場合。ドキュメントのみ・Worker内部のみの変更では省いてよい)
  - UI変更なら、Playwrightで見た目を目視確認する
- **仕様に影響する変更を実装したら、対応する `docs/` の仕様書本文を現在の仕様に更新する(必須)。** 画面の挙動・データモデル・同期・意思決定に関わる変更が対象。見送っていた論点を実装した場合は、論点リスト(画面設計書12章など)と意思決定ログにも経緯を残す。純粋なバグ修正・リファクタは不要だが、影響の有無は毎回確認する。
- **PR作成前にレビューする(必須)。** `docs/からだログ_レビューチェックリスト.md`(特に「4. コード不変条件チェック」「5. UIコードのレビュー観点」)で自分の変更を点検する。まとまった変更では `/code-review` skill を併用してよい。指摘は修正するか、対応しない理由を残す。
- **Issueが完了したらPRを作成し、本文で `Closes #N` と参照する。** `main` へPRを介さず直接マージしない。
- **複数のIssueが揃って初めて意味を持つ機能群は、エピックブランチ(`epic/<名前>`)にまとめる。** 子IssueのPRはエピックへ向け、関連Issueが全て完了してからエピックを `main` へマージする。進行中のエピックは `git ls-remote --heads origin 'epic/*'` で確認する。
  - `pull_request` のCIトリガーはベースブランチ側のワークフロー定義で判定されるため、`epic/**` の設定はエピックブランチ自身に入っている必要がある
  - 子PRを重ねる間に `main` が進んだら、エピックへ `main` を取り込んでから続ける
- **PRのマージはユーザーの明示的な指示(「マージして」など)を受けてから `gh pr merge --squash` で行う。** 自分が作成したPRはGitHub上でApproveできないため、チャットでの指示をレビュー完了の合図とする。マージ方式は常にsquash。
- **マージ後はローカルの作業ブランチを削除する**(`git checkout main && git pull --ff-only origin main && git branch -d <ブランチ名>`)。リモート側はリポジトリ設定で自動削除される。

### CLAUDE.md・`.claude/rules/` の書き方(#195)

- **現在の状態と、守るべきルール+理由1行だけを書く。** 「当初は」「〜時点で」「追記」のような経緯は `docs/からだログ_意思決定ログ.md` へ書き、ここにはIssue番号だけ残す。
- **コードを見れば分かること(ファイル一覧・列構成・タブ数など)は書かない。** 書くなら「正は `<ファイル>` の `<識別子>`」という参照だけにする(#194)。
- **同じ事実を2か所に書かない。** ルート(このファイル)の禁止事項は1行の要約にとどめ、詳細はルールファイル側にだけ書く。

## 領域ごとのルール(`.claude/rules/`)

各ファイルは先頭の `paths` に一致するファイルを読んだときに自動で読み込まれる。**新しいファイルを作るとき(既存ファイルを読まずに書き始めるとき)は読み込まれないので、その領域に新規ファイルを足す前に該当ルールを自分で開くこと。**

| ファイル | 対象 | 内容 |
|---|---|---|
| `.claude/rules/data-layer.md` | `src/db/`・`src/types.ts` | Dexieの主キー設計、`synced` フラグ、完全バックアップ、データ層のテスト |
| `.claude/rules/sync.md` | `src/sync/` ほか | 同期エンジン、upsert・削除トゥームストーン、取り込み、AIコメント・設定の同期、同期先シート |
| `.claude/rules/api-and-auth.md` | `worker/`・`src/api/` | 共有トークン認証、AI送信の同意、ユーザー自身のGoogle認可、Workerが扱うデータの範囲 |
| `.claude/rules/ui.md` | `src/pages/`・`src/components/`・`src/hooks/`・`src/theme.ts` | ファイル配置、`useLiveQuery` の注意点、グラフ、デザインシステム |
| `.claude/rules/deploy-pwa.md` | `wrangler.toml`・`vite.config.ts`・`public/` ほか | Cloudflareへのデプロイ設定、PWA・Service Worker、アイコン |

**Garmin連携**(`scripts/garmin/`、`.github/workflows/garmin-sync.yml`)はアプリ・Workerとは独立したGitHub Actionsのcronで、活動記録タブへ書き込む。正は `scripts/garmin/README.md`。

## 禁止事項(どの作業でも守る)

詳細と理由は括弧内のルールファイルにある。

- **`synced: true` を `mark*Synced` 系と取り込み(`runImport`/`runActivityImport`)以外で直接セットしない。**(data-layer)
- **新しいDexieテーブルは `BACKUP_TABLES` か `BACKUP_EXCLUDED_TABLES` のどちらかに必ず載せる。** `backup.test.ts` の番人を外さない。(data-layer)
- **秘密情報(refresh token など)を `Settings` に置かない。** `Settings` はシート同期とバックアップJSONの両方へ流れる。(api-and-auth)
- **新しい `/api/*` 呼び出しは共有トークン認証(`src/api/apiAuth.ts`)に乗せる。AIへ送る経路は先頭で `assertAiConsent()` を呼ぶ。**(api-and-auth)
- **Google OAuthのスコープに `spreadsheets` を足さない。** `drive.file` だけにする。(api-and-auth)
- **`useLiveQuery` で「見つからない」に解決しうるクエリは、結果を `null` に正規化して返す。** `undefined` はロード中と区別できない。(ui)
- **絵文字を使わない。アイコンは `src/components/icons.tsx` のSVGを使い、無ければ同ファイルに足す。**(ui)
- **アクセントの黄色(`accent`)は「達成の瞬間」専用。常時表示の静的UIに使わない。**(ui)
- **グラフにチャートライブラリを入れない。** 手書きSVGでパレットを制御している。(ui)
- **`public/_redirects` を追加しない。** SPA設定と衝突してデプロイが拒否される。(deploy-pwa)
- **`wrangler.toml` の `run_worker_first` を配列にするなら `/api/*` を必ず含める。** 本番でAPIが全滅した実績がある(#252)。(deploy-pwa)
- **「アプリのリセット」(`src/lib/appReset.ts`)でIndexedDBを消さない。**(deploy-pwa)
- **Garmin連携用のGitHub Actions Secrets(サービスアカウント)を消さない。** アプリの同期はサービスアカウントを使わなくなったが、Garmin連携はいまも使う。
- **`npm run deploy` には `wrangler login` が要る。この開発環境では未認証と想定し、特に指示が無い限り実行しない。**

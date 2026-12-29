---
paths:
  - "src/sync/**"
  - "src/db/syncDeletions.ts"
  - "src/db/settings.ts"
  - "src/db/adviceRecords.ts"
  - "src/pages/settings/SheetsSyncCard.tsx"
---

# 同期エンジン(`src/sync/`)

同期先は、利用者自身のGoogle Driveにアプリが作成するスプレッドシート。**タブの一覧・タブ名・ID列・列の並びの正は `src/sync/sheets/sheetsSync.ts`(`*_CONFIG`・`*_HEADER`・`*ToRow`)で、ドキュメントに再掲しない**(#194)。

## push(`runSync()`、`syncEngine.ts`)

- **トランスポート非依存。** 未同期のレコードと削除トゥームストーンを取得して `SyncTransport.push()` を呼び、成功が報告されたレコードだけを同期済みにする(部分的な成功は想定内)。
- **エラーがthrowされたら何も同期済みにせず、呼び出し元へ伝播させる。これがリトライの仕組みで、別のリトライキューは作らない。**
- **編集はID列をキーにした upsert**(既存行を上書き、無ければ追記。#30)。編集で `synced: false` に戻る性質をそのまま使う。
- **削除はトゥームストーン**(`src/db/syncDeletions.ts`)。削除関数が対象タブとID列の値を残し、次回同期で該当行を `deleteDimension` で物理削除してからトゥームストーンを消す。日付キーのレコードを同じ日付で再登録したら、保存関数が保留中のトゥームストーンを取り消す(`cancelDeletion`)。
- `planUpserts`/`planRowDeletions`(`sheetsSync.ts`)は純関数で、単体テストがある。

## 取り込み(シート→アプリ)

置き場所: マージの規則は `src/sync/importEngine.ts`、Sheets APIからの読み取りと行パースは `src/sync/sheets/sheetsImport.ts`、両者をつなぐのは `src/sync/googleSheetsTransport.ts`(`pull()`/`pullActivity()`)。

- **全タブの取り込み(`runImport()`、`importEngine.ts`、#54)は設定画面の「シートから取り込み」ボタンだけがトリガー。** 追加のみ・ローカル優先でマージする(既存キー・トゥームストーン保留中のキーはスキップ)。取り込んだレコードは `synced: true` で保存し、再送信しない。
  - **活動記録だけは常にシート側で上書きする**(#81)。アプリ内に編集・削除が無く、Garminが真実の情報源のため。
  - **マスタ系タブは、IDが違っても同名(前後空白無視)の既存品目・種目をスキップする**(#96)。種目マスタは名前がサジェストのキーで同名を許さないため。
  - **ID列が空の行(手入力の過去データ)にはIDを採番してシートに書き戻す。書き戻しの失敗は取り込み全体の失敗にする。** 書き戻せないと以後のupsert・行削除がその行を見つけられず、重複行を生むため。採番は主キーと同じ規則(日付キー=日付、習慣記録=`${日付}_${習慣ID}`、それ以外=UUID)。
  - 行パース(`plan*Import`)は純関数で、単体テストがある。
- **活動記録タブだけは自動同期のたびに取り込む**(`runActivityImport()`、#133)。全タブを読む `pullFromSheets` と分けた軽量版の `pullActivityFromSheets` を使う。**ベストエフォートで、throwせずエラーを返す** — pushの成功を打ち消さないため。

## トリガー

- **自動同期**は起動時・アプリ復帰時(`visibilitychange`)・オンライン復帰時(`online`)の3つ(#105)。そのたびに push と活動記録の取り込みを行う(`createAutoSyncRunner` の既定動作 `runAutoSync`)。
- **スロットリング(最小間隔5分)と再入抑止は `src/sync/autoSync.ts` の `createAutoSyncRunner` が持つ。** 手動ボタンは対象外。
- **手動の「今すぐ同期」はpushのみ。** 全タブの取り込みは「シートから取り込み」ボタンのみ。
- **`runSync()`/`runImport()`/`runActivityImport()` の引数無しデフォルトは `notConfiguredTransport`(常にthrowするプレースホルダー)のままにする。** テストが「デフォルトは未設定エラー」を検証している。実際の呼び出し元(`App.tsx`・`SheetsSyncCard.tsx`)は `googleSheetsTransport` を明示的に渡す。

## Google Sheets API(#215)

- **ブラウザから直接叩く。** `googleSheetsTransport` が `src/sync/sheets/` の `pushToSheets`/`pullFromSheets`/`pullActivityFromSheets` を呼ぶ。Workerを経由させない(記録が開発者のインフラを通らないことがプライバシーポリシーの前提。`.claude/rules/api-and-auth.md`)。
- **`fetch` を直接呼ばず `sheetsFetch`(`src/sync/sheets/sheetsRequest.ts`)を通す。** 応答が返らないと自動同期の実行中フラグが下りず、以後の自動同期も止まるため(#272)。
- **access token(#214)と `Settings.spreadsheetId`(#216)のどちらかが無ければ、通信する前にエラーにする。** 未同期フラグは残るので後から同期できる。

## 同期先シート(#216)

- **設定画面の「スプレッドシートを作成」でアプリが作り、IDを `Settings.spreadsheetId` に保存する。IDの手入力UIは作らない** — `drive.file` スコープはアプリが作成したファイルにしかアクセスできないため。
- **全タブを作成時に用意し、後から増えたタブは同期時に見出し行付きで自動作成する。** 利用者のDriveに置く以上、手動作成を前提にしない。
- **活動記録タブだけはGarmin側(`scripts/garmin/garmin_to_sheet.py`)が作る。** 列構成の正があちらにあるため。
- 既存の手動運用シートを使わず新規シートにした理由は #3(意思決定ログ「データ同期」)。

## AIコメントの同期(#164)

- **週次・月次のAIコメント(`adviceRecords`/`monthlyAdviceRecords`)は同期の対象。** 生成が非決定的で、失うと復旧手段が無いため。
- **シートに載せるのは `advice`(判定・総評・良かった点・アクション)だけで、`digest` は載せない。** digestはレコードから再計算でき(`getWeeklyDigest()`)、画面からも参照されていない。シート由来のレコードは `digest` 未設定になるため `AdviceRecord.digest` は任意。
- 判定は日本語ラベル(順調/やや遅れ/遅れ/要注意)でシートに書き、取り込み時に `VERDICT_FROM_LABEL` で逆引きする。
- 削除UIが無いため、トゥームストーンの仕組みには乗せていない。

## 設定の同期(#164)

- **1設定=1行の key-value 形式で「設定」タブに書く。** 同期するフィールドは `src/sync/settingsSync.ts` の `SETTINGS_SYNC_FIELDS` と `src/sync/sheets/sheetsSync.ts` の `SETTINGS_FIELDS` の2か所にあり、**手で揃えること**(いずれ片方に寄せる)。
- **`apiToken` は載せない。** 取り込みAPIの呼び出し自体にこの値が要るため、シートからは原理的に復元できない。
- **`lastSyncedAt` は端末固有なので載せない。`lastSyncedAt` だけの更新では `SettingsRow.synced` を未同期に戻さない** — 同期完了のたびに書くため、戻すと永久に同期待ちになる。
- AI送信の同意(`Settings.aiConsentAt`)は載せない(`.claude/rules/api-and-auth.md`)。

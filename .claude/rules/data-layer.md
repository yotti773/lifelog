---
paths:
  - "src/db/**"
  - "src/types.ts"
---

# データ層(`src/db/`)

DexieでIndexedDBをラップしている。`db.ts` がスキーマを定義し、エンティティごとに1ファイルがプレーンな非同期CRUD関数をexportする。リポジトリクラスやORM的な抽象化は作らない。フィールド定義の正は `src/types.ts`。

## 主キー設計(型からは読み取りにくい判断)

- **日付キー(`date`、YYYY-MM-DD)のエンティティは「1日1件・後勝ち」。** 例: `WeightRecord`。保存は `.put()` だけで、手動の上書きロジックは不要。
- **UUIDキーのエンティティは同じ日に複数件を許す。** 例: `MealRecord`(同じ `mealType` に複数件。間食2回など)。
- **習慣記録(`habitRecords`)のIDは常に `${日付}_${習慣ID}` の合成キー。** 1日・1習慣につき1件。
- 各テーブルのキーの正は `db.ts` のスキーマ定義。

## `synced` フラグ

- **すべてのレコードが `synced: boolean` を持ち、内容が変わるたびに保存・更新関数が `false` に戻す。** これで同期後の編集も再送される。
- **`synced: true` を立ててよいのは `mark*Synced` 系の関数と、シート由来のレコードを保存する取り込み(`runImport`/`runActivityImport`)だけ。** それ以外で直接セットしない。
- **未同期の抽出(`getUnsynced*`)はDexieのインデックスではなくJS側の `.filter()` で行う。インデックス化して「最適化」しない。** IndexedDBはbooleanをインデックスのキーにできず、単一ユーザー・1日数件の規模では全件走査で十分軽いため。

## 日次集計

- **`getDailyCalorieTotals(startDate, endDate)` など日次集計は、記録の無い日も範囲内の全日を `0` で埋める。** グラフ上で記録の空白を圧縮された線ではなく隙間として見せるため。

## 完全バックアップ(`src/db/backup.ts`、#164)

設定画面の「完全バックアップ(ファイル)」。シート同期で戻せないデータ(食事のAI推定値・写真参照、`apiToken`)を埋めるためのもので、対象テーブルを1つのJSONに書き出し、全削除+書き戻しで復元する。

- **新しいテーブルは `BACKUP_TABLES` か `BACKUP_EXCLUDED_TABLES`(理由付き)のどちらかに必ず載せる。** `backup.test.ts` が `db.tables` と突き合わせて載せ忘れを検出する。この番人を外さない(3テーブルのまま放置されていた実績がある)。
- **`BACKUP_EXCLUDED_TABLES` は `syncDeletions`(同期の途中状態)と `googleAuth`(refresh token)。**
- **復元は必ず `parseBackupData()` の検証を通してから `clear()` する。** 壊れたファイルで既存データを消さないため。
- **IndexedDBはオリジン単位。** 配信URLを変えるときも、同じブラウザ内でデータは引き継がれないので退避が要る。

## テスト

- `fake-indexeddb/auto`(`src/db/__tests__/setup.ts`、`vitest.config.ts` の `setupFiles`)でデータ層全体をNode上でテストする。
- 共通のDBリセットヘルパーは無い。各テストファイルが `beforeEach` で自分の使うテーブルを直接クリアする(`db.weightRecords.clear()` など)。

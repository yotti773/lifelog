---
paths:
  - "worker/**"
  - "src/api/**"
  - "src/db/googleAuth.ts"
  - "src/db/aiConsent.ts"
---

# Worker・API・認可

## Workerが扱うデータの範囲(#215)

- **Workerに残るのは、AIの2本(週次・月次コメント)と食事の写真判定、Google認可のトークン交換だけ。** AIへ送るのはダイジェストと写真に限る。
- **記録そのもの(健康データ)をWorkerに通さない。** シート同期はブラウザから直接行う。プライバシーポリシー(#238)の「記録はお預かりしません」はこの構成が前提。
- サービスアカウント経由の同期(旧 `/api/sync-sheets` など)は削除済み。**Garmin連携は別経路でいまもサービスアカウントを使うので、GitHub Actions の Secrets(`scripts/garmin/`)は消さない。**

## 共有トークン認証(`worker/auth.ts`、#87・#218)

- **全 `/api/*` エンドポイントを共有トークン認証の内側に置く。** クライアントは設定画面で入力したAPIトークン(`Settings.apiToken`)を `Authorization: Bearer` で送る。付与は `src/api/apiAuth.ts` のヘルパー経由。**新しいエンドポイント・API呼び出しもこれに乗せる。**
- **Workerのシークレット `API_AUTH_TOKEN` はカンマ区切りで複数指定できる。** 配布先ごとに別トークンを配り、1本外せば1人分だけ失効させられる(`parseAuthTokens`)。
- **認証を要求しないのは、シークレット自体が無い(`undefined`)ときだけ。シークレットはあるのに解釈できるトークンが0本(`""`・`","`・`"  "`)なら全拒否する。** 最後の1本を抜いた状態を全許可にすると、失効させたつもりでAPIが全開放されるため。全員を止めたいときは、空にせず誰にも渡していない新しい値に差し替える。
- 発行・失効のUIやユーザー管理(D1など)は作らない。Cloudflareのシークレットを手で書き換える運用。

## AIへの送信の同意(`src/api/aiConsent.ts`、#219)

- **AIへ送る前に利用者の同意を要求する。** 健康データを第三者(GoogleのGemini API)へ送るため。
- **歯止めは送信経路に置く。** `assertAiConsent()` を `judgeMealPhoto`・`requestWeeklyAdvice`・`requestMonthlyAdvice` の先頭で呼ぶ。AIへ送る新しい経路も同様にする(画面側の分岐だけだと、呼び出し口が増えたときに漏れる)。
- **同意を聞くのはUI側**(`useAiConsentGate`)。AI機能を使う直前にダイアログを出し、同意しなければ何も送らずに戻る。同意済みなら以後は聞かない。
- **同意状態は `Settings.aiConsentAt`(同意日時)。シート同期には載せず、バックアップJSONには入る。** 記録ではなく「この人が同意した」という事実のため。
- **同意しなくても記録・グラフ・同期は全部使える。** 止まるのはAI機能だけ。
- **ダイアログの文言はプライバシーポリシー(#238)4章と揃える。片方だけ変えない。**

## ユーザー自身のGoogle認可(`worker/googleOAuth.ts`・`src/api/googleOAuth.ts`、#214)

同期先シートを各ユーザー自身のDriveに置くための認可。Sheets APIはクライアントから直接叩き、refresh tokenもクライアントが持つ(マネタイズ検討メモ12.8の案A)。

- **要求スコープは `drive.file` だけ。`spreadsheets` を足さない。** `drive.file` は非機微でGoogleのアプリ検証が必須にならないが、`spreadsheets` を足すとsensitiveになる。正は `worker/googleOAuth.ts` の `GOOGLE_OAUTH_SCOPE` で、テストが `spreadsheets` の混入を検出する。
- **Workerが担うのはトークン交換だけで、refresh token は保存しない(ステートレスな中継)。** Googleはrefresh tokenの発行・使用の両方で `client_secret` を要求し、PKCEで代替できないため、サーバ側の口が1つだけ要る。
- **`/api/google-oauth/token` は必ず共有トークン認証の内側に置く**(`worker/index.ts` のルーティング順)。実質「client_secret の代行窓口」なので、外に出すとrefresh tokenを盗んだ相手に代行させられる。
- **refresh token は `googleAuth` テーブル(1行)に置き、シート同期にもバックアップにも載せない**(`BACKUP_EXCLUDED_TABLES`)。`Settings` に相乗りさせると、シートとバックアップJSONの両方へ流出する。
- **access token は永続化しない。** `src/api/googleOAuth.ts` がメモリで保持し、期限切れ時に作り直す。
- **失効は正常系として扱う**(6ヶ月未使用・ユーザーによる解除・上限超過)。Workerは `code: "google_reauth_required"` 付きの401を返し、クライアントはそのときだけ保存済みトークンを捨てて未連携に戻す。
  - **401のステータスだけで捨てない。** 401は共有トークン認証の失敗でも返るため、`API_AUTH_TOKEN` の差し替えやAPIトークンの打ち間違いで、無関係にGoogle連携まで失われる。
  - **一時障害(502など)でも捨てない。**
- **連携を解除したら `Settings.spreadsheetId` も一緒に捨てる。** シートは連携したアカウントのDriveにあり、別アカウントでは `drive.file` で読めない。IDを残すと、読めないシートを指したまま同期が失敗し続け、作り直す導線も出ない。
- **配信URLを変えたら、Google Cloud Consoleの「承認済みのリダイレクトURI」(`/oauth/callback`)も更新する。**

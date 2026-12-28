import { ApiConnectionError, SYNC_REQUEST_TIMEOUT_MS } from "@/api/request";

export const SHEETS_CONNECTION_MESSAGE =
  "Googleスプレッドシートに接続できませんでした。通信環境を確認してください";

export const SHEETS_TIMEOUT_MESSAGE =
  "Googleスプレッドシートから応答がありませんでした。時間をおいて再試行してください";

/**
 * Google Sheets API呼び出しの共通処理(Issue #272)。**`src/sync/sheets/` で `fetch` を直接呼ばないこと。**
 *
 * Workerを経由しない(#215)ため `requestApi` のタイムアウトが効かない。応答が無いまま待ち続けると、
 * 画面が処理中のまま固まるうえ、自動同期の実行中フラグが下りず以後の自動同期も止まる。
 *
 * **本文もここで読み切る。** ヘッダーだけ届いて本文が来ない場合も、同じエラーにまとめるため。
 * HTTPエラー(4xx・5xx)は投げずに返す — 400を「タブが無い」と解釈する呼び出し元があるため。
 */
export async function sheetsFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(SYNC_REQUEST_TIMEOUT_MS) });
    const body = await res.text();
    return new Response(body, { status: res.status });
  } catch (error) {
    const isTimeout = error instanceof DOMException && error.name === "TimeoutError";
    throw new ApiConnectionError(isTimeout ? SHEETS_TIMEOUT_MESSAGE : SHEETS_CONNECTION_MESSAGE);
  }
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isApiConnectionError } from "@/api/request";
import { db } from "@/db/db";
import { updateSettings } from "@/db/settings";
import { getUnsyncedWeightRecords, saveWeightRecord } from "@/db/weightRecords";
import { createAutoSyncRunner } from "@/sync/autoSync";
import { googleSheetsTransport } from "@/sync/googleSheetsTransport";
import { runSync } from "@/sync/syncEngine";
import { SHEETS_CONNECTION_MESSAGE, SHEETS_TIMEOUT_MESSAGE, sheetsFetch } from "../sheetsRequest";
import { createSpreadsheet } from "../spreadsheetSetup";

vi.mock("@/api/googleOAuth", () => ({
  getGoogleAccessToken: vi.fn(async () => "test-access-token"),
}));

/** 応答を返さず、signalが打ち切られたときだけrejectするfetch(実際のブラウザと同じ振る舞い) */
function hangingFetch() {
  return vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      }),
  );
}

beforeEach(async () => {
  await db.settings.clear();
  await db.weightRecords.clear();
  await db.syncDeletions.clear();
  await updateSettings({ spreadsheetId: "sheet-1" });
  // 本番の待ち時間は長いため、テストでは短く打ち切る
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  vi.spyOn(AbortSignal, "timeout").mockImplementation(() => realTimeout(10));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("sheetsFetch(Issue #272)", () => {
  it("応答が返らなければ打ち切り、タイムアウトの文言で失敗する", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const error = await sheetsFetch("https://example.com", {}).catch((e: unknown) => e);
    expect(isApiConnectionError(error)).toBe(true);
    expect((error as Error).message).toBe(SHEETS_TIMEOUT_MESSAGE);
  });

  it("ヘッダーだけ届いて本文が来ない場合も打ち切る", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const stream = new ReadableStream({
          start(controller) {
            init.signal!.addEventListener("abort", () => controller.error(init.signal!.reason));
          },
        });
        return new Response(stream, { status: 200 });
      }),
    );
    await expect(sheetsFetch("https://example.com", {})).rejects.toThrow(SHEETS_TIMEOUT_MESSAGE);
  });

  it("接続できなければ、ブラウザ生の文言ではなく接続エラーの文言にする", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(sheetsFetch("https://example.com", {})).rejects.toThrow(SHEETS_CONNECTION_MESSAGE);
  });

  it("HTTPエラーは投げず、ステータスと本文を呼び出し元へ渡す", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("bad range", { status: 400 })));
    const res = await sheetsFetch("https://example.com", {});
    expect(res.status).toBe(400);
    expect(await res.text()).toBe("bad range");
  });
});

describe("シートの各経路がハングしても終わる(Issue #272)", () => {
  it("同期: エラーで終わり、記録は未同期のまま残る。同じ文言は繰り返さない", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    await updateSettings({ goalWeightKg: 65 }); // 体重と設定の2タブを同時に失敗させる
    await saveWeightRecord({ date: "2026-07-01", weightKg: 72.1 });

    const outcome = await runSync({ transport: googleSheetsTransport, isOnline: () => true });

    expect(outcome).toEqual({ status: "error", message: SHEETS_TIMEOUT_MESSAGE });
    expect(await getUnsyncedWeightRecords()).toHaveLength(1);
  });

  it("自動同期: ハングした後も、次のトリガーで再び試行できる", async () => {
    const fetchMock = hangingFetch();
    vi.stubGlobal("fetch", fetchMock);
    await saveWeightRecord({ date: "2026-07-01", weightKg: 72.1 });
    const runner = createAutoSyncRunner({
      run: () => runSync({ transport: googleSheetsTransport, isOnline: () => true }),
      minIntervalMs: 0,
    });

    await runner.trigger();
    const callsAfterFirst = fetchMock.mock.calls.length;
    expect(await runner.trigger()).toMatchObject({ status: "error" });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterFirst);
  });

  it("取り込み・活動記録の取り込み・シート作成もタイムアウトする", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    await expect(googleSheetsTransport.pull()).rejects.toThrow(SHEETS_TIMEOUT_MESSAGE);
    await expect(googleSheetsTransport.pullActivity()).rejects.toThrow(SHEETS_TIMEOUT_MESSAGE);
    await expect(createSpreadsheet("token")).rejects.toThrow(SHEETS_TIMEOUT_MESSAGE);
  });
});

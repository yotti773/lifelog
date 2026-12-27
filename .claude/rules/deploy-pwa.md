---
paths:
  - "wrangler.toml"
  - "vite.config.ts"
  - "index.html"
  - "public/**"
  - "docs/icon/**"
  - "src/lib/appReset.ts"
  - "worker/index.ts"
  - "worker/__tests__/wranglerRouting.test.ts"
---

# デプロイ・PWA

## デプロイ(Cloudflare Workers)

- **Cloudflare Workers のGit連携版でホストし、`main` へのpushで自動デプロイされる。** 配信URLは https://lifelog.n1lab.workers.dev/ 。ビルドは `npm run build`、デプロイは `npx wrangler deploy`。
- 静的アセットは `wrangler.toml` の `[assets]` ブロック(`directory = "dist"`、`not_found_handling = "single-page-application"`)で配信する。
- **`public/_redirects` を追加しない。** `not_found_handling = "single-page-application"` と組み合わせると、CloudflareがSPAフォールバックを二重に試みるとみなし、無限リダイレクトループとしてデプロイを拒否する。`[assets]` の設定だけで足りる。
- **`run_worker_first` を配列にするなら `/api/*` を必ず含める。**(#252)
  - 配列にした時点で、Cloudflareは既定の暗黙ルーティング(アセットに無いパスをWorkerへ回す)をやめ、書いたパスだけをWorkerへ通す。
  - `["/"]` にしたとき、`/api/*` がWorkerまで届かず、シート同期とAI判定が本番で全滅した。
  - 画面には呼び出し元のフォールバック文言しか出ないため、症状からはWorkerに届いていないことが読み取れない。
  - `worker/__tests__/wranglerRouting.test.ts` が番人。
- **デプロイにテストのゲートは無い。** CIは品質シグナルで、落ちてもデプロイは止まらない(#18・#201)。
- **`npm run deploy` には `wrangler login` が要る。** この開発環境では未認証と想定し、特に指示が無い限り実行しない。
- **配信URLを変えるときは、IndexedDB(オリジン単位)の退避と、Google OAuthのリダイレクトURIの更新が要る。**(`.claude/rules/data-layer.md`・`.claude/rules/api-and-auth.md`)

## PWA・Service Worker

- **`vite-plugin-pwa`(`vite.config.ts`)がビルド時にマニフェストとService Workerを生成する。** 手でメンテナンスするのはアイコンだけ。
- **SWは precache と NavigationRoute だけを持ち、`/api/*` を横取りしない。** APIの通信失敗をSWではなく本物のネットワーク失敗として切り分ける前提になる。
- **SWが壊れたときの復旧経路は設定画面の「アプリのリセット」(`src/lib/appReset.ts`、#203)。SW登録解除とCache Storage削除だけを行い、IndexedDBには触れない。**
  - IndexedDBも消すように「整理」しない。記録はすべてIndexedDBにあり、再インストールに頼らず復旧するための経路だから(PWAのアンインストールはストレージごと消えることがある)。

## アイコン

- **正はベクターの `docs/icon/icon_master.svg`**(1024px、クリーム `#FFF8F0` の角丸背景+プライマリ `#FF6B4A` のマーク)。
- **`public/icons/` のPNGはマスターから書き出したもの。PNGを直接編集せず、マスターSVGを直してから書き出し直す。**
- **`icon-512-maskable` と `apple-touch-icon` は角丸を付けず全面をクリームで塗る**(OS側がマスクをかけるため)。maskableはさらに、中央80%のセーフゾーンに収まるようマークを縮小する。
- `public/icons/icon.svg` はマスターSVGのコピーで、ファビコン(`index.html` の `rel="icon"`)に使う。

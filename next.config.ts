import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function config(phase: string): NextConfig {
  return {
    // 上位ディレクトリの余計な lockfile（例: ~/package-lock.json）でワークスペース
    // ルートを誤認しないよう、このプロジェクトを明示的にルートに固定する
    turbopack: { root: __dirname },
    ...(phase === PHASE_DEVELOPMENT_SERVER
      // 開発時の /api は `npx wrangler dev` に転送する。本番は worker/index.ts が受ける
      ? { rewrites: async () => [{ source: "/api/:path*", destination: "http://localhost:8787/api/:path*" }] }
      // 全画面を out/ に書き出す。応答ヘッダーは public/_headers で付ける
      : { output: "export" as const }),
  };
}

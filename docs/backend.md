# バックエンド

画面は `next build` で `out/` に書き出した静的ファイルです。Cloudflare がそのまま配信します。
サーバーで動くのは `/api/*` を受ける `worker/` だけです。

- **スタッフ画面**: ブラウザが `src/lib/db.ts` の `db` で Supabase を直接読み書きする。範囲は RLS（`supabase/migrations/`）が決める。未ログインの判定は `src/components/AppShell.tsx`。
- **保護者ポータル**: `src/components/portal/PortalShell.tsx` が `GET /api/portal` を1回呼び、各画面で使う。
- **API**: `worker/api.ts`。Supabase のアクセストークンを `Authorization: Bearer` で受け取る。

| API | 使える人 | 内容 |
|---|---|---|
| POST /setup-studio | 登録直後の本人 | 教室とオーナーを作る |
| POST /guardians/invite | スタッフ | 招待メール |
| POST /messages/notify | スタッフ | 連絡をメールで知らせる |
| GET /messages/reads | スタッフ | 連絡ごとの既読数 |
| POST /billing/remind | スタッフ | 支払いのお願いメール |
| POST /billing/charge | スタッフ | 登録済みのカードに請求 |
| GET, POST /payjp/keys | スタッフ（変更はオーナー） | PAY.JP のキー |
| POST /payjp/webhook | PAY.JP | `X-Payjp-Webhook-Token` を照合して結果を反映 |
| GET /portal | 保護者 | ポータルのデータ一式 |
| POST /portal/link | メール確認済みの本人 | 保護者とログインを結び付ける |
| POST /portal/read, /absence, /card, /pay | 保護者 | 既読、欠席と振替、カード登録、支払い |

作りを選んだ理由は [decisions.md](decisions.md) にあります。

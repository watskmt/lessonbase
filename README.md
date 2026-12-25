# Lessonbase

音楽・スポーツ・習い事教室向けのスタジオ管理 SaaS。生徒管理・出席記録・月謝請求・保護者連絡を一元化します。

---

## 概要

Lessonbase は、教室運営者（スタジオ）と保護者の双方が利用できる Web アプリケーションです。

- **スタジオ管理画面**: 生徒・クラス・出席・請求・メッセージを管理
- **保護者ポータル**: 出席確認・月謝支払い・教室からのお知らせ受信

---

## 採用技術

### フロントエンド

| 技術 | バージョン | 用途 |
|------|-----------|------|
| [Next.js](https://nextjs.org/) | 16.1.7 | App Router（静的ファイルとして書き出し） |
| [React](https://react.dev/) | 19.2.3 | UI コンポーネント |
| [TypeScript](https://www.typescriptlang.org/) | 5.x | 型安全な開発 |
| [Tailwind CSS](https://tailwindcss.com/) | 4.x | ユーティリティファーストの CSS |
| [Lucide React](https://lucide.dev/) | 最新 | アイコン |
| [clsx](https://github.com/lukeed/clsx) | 最新 | 条件付きクラス名生成 |

### バックエンド

| 技術 | 用途 |
|------|------|
| Cloudflare Workers（`worker/`） | メール送信、決済、保護者ポータルの API |

### データベース / 認証

| 技術 | 用途 |
|------|------|
| [Supabase](https://supabase.com/) | PostgreSQL データベース・認証（Auth）・Row Level Security |
| `@supabase/ssr` | ブラウザでのログイン状態の管理 |
| `@supabase/supabase-js` | クライアントサイドの Supabase 操作 |

### 決済

| 技術 | 用途 |
|------|------|
| [PAY.JP](https://pay.jp/) | クレジットカード決済（月謝・臨時請求） |
| PAY.JP Webhook | 決済イベント（成功 / 失敗）のリアルタイム処理 |

### メール

| 技術 | 用途 |
|------|------|
| [Resend](https://resend.com/) | トランザクションメール送信（招待・支払い催促・お知らせ通知） |

### インフラ / デプロイ

| 技術 | 用途 |
|------|------|
| Cloudflare Workers | 画面（静的ファイル）の配信と API |
| GitHub Actions | テスト、ビルド、公開 |

### テスト

| 技術 | 用途 |
|------|------|
| [Vitest](https://vitest.dev/) | ユニットテスト |

---

## アーキテクチャ

- 画面: `out/` の静的ファイル。スタッフ画面はブラウザから Supabase を直接読み書きする（範囲は RLS）
- API: `worker/`。Supabase の秘密キー、Resend、PAY.JP を使う処理だけ

詳しくは [docs/backend.md](docs/backend.md)、選んだ理由は [docs/decisions.md](docs/decisions.md)。

---

## 主要機能

### スタジオ管理画面

#### 生徒管理
- 生徒の登録・編集・在籍ステータス管理（在籍 / 休会 / 退会）
- 保護者情報の管理（メール・電話・続柄）
- 保護者ポータルへの招待メール送信（保護者はメールで届くリンクからログイン）

#### クラス管理
- クラスの作成・編集・削除
- 曜日・時間・定員・月謝・カラーの設定
- 生徒の複数クラスへの登録

#### 出席管理
- レッスンごとの出席記録（出席 / 欠席 / 振替 / 未記録）
- 振替申請の承認・却下
- 出席率の自動計算

#### 請求管理
- 月謝の一括生成（受講クラスの合計を生徒ごとに1件）
- 臨時請求（発表会費・教材費など）の作成
- 未払い請求への催促メール送信
- 請求ステータス管理（未払い / 支払済 / 失敗 / キャンセル）

#### メッセージ
- 全生徒・クラス別・個別へのお知らせ送信
- 送信時に保護者へメール通知
- 既読管理

#### 設定
- PAY.JP API キーの設定（スタジオごとの個別キー）

### 保護者ポータル

- 出席記録の確認
- 月謝のクレジットカード決済
- 振替申請
- 教室からのお知らせ確認

---

## データモデル

```
Studio（教室）
  └── StudioUser（スタッフ: owner / teacher）
  └── Class（クラス）
        └── ClassEnrollment（受講登録）
        └── Lesson（授業）
              └── Attendance（出席記録）
                    └── RescheduleRequest（振替申請）
  └── Student（生徒）
        └── Guardian（保護者）
              └── Invoice（請求書）
  └── Message（お知らせ）
        └── MessageRead（既読記録）
  └── BillingPeriod（請求期間）
```

---

## ディレクトリ構成

```
src/app/         画面（portal/ は保護者ポータル）
src/components/  画面の部品
src/lib/         Supabase、日付、請求の計算、メールの文面
worker/          API
supabase/        表の定義とアクセス制限
```

---

## セットアップ

### 必要条件

- Node.js 22 以上
- npm

### 環境変数

`.env.local`（画面）:

```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

`.dev.vars`（API）:

```env
SUPABASE_URL=
SUPABASE_SECRET_KEY=
RESEND_API_KEY=
PAYJP_WEBHOOK_SECRET=
```

### 開発サーバーの起動

```bash
npm install
npm run build && npx wrangler dev   # API（8787）
npm run dev                         # 画面（3000）。/api は 8787 へ転送
```

---

## テスト

```bash
# 一回実行
npm test

# ウォッチモード
npm run test:watch

# カバレッジ付き
npm run test:coverage
```

---

## CI/CD

`main` か `cloudflare-workers` への push で、GitHub Actions がテスト、ビルド、Cloudflare への公開を行います。

---

## ライセンス

Private

import { createClient } from "@/lib/supabase/client";

/** ブラウザから Supabase を読み書きするクライアント。見える範囲は RLS が決める */
export const db = createClient();

/** Supabase の結果からデータだけを取り出す。エラーなら例外にする */
export async function must<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as T;
}

/** worker/api.ts の API を、ログイン中の本人として呼ぶ */
export async function api<T = unknown>(path: string, body?: unknown): Promise<T> {
  const { data: { session } } = await db.auth.getSession();
  const res = await fetch(`/api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(session && { Authorization: `Bearer ${session.access_token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error ?? "通信に失敗しました");
  return json as T;
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : "処理に失敗しました");

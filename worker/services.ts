import type { Env } from "./api";

export interface Mail { to: string; subject: string; html: string }

/** Resend でまとめて送る（1回の通信で100通まで） */
export async function sendEmails(env: Env, mails: Mail[]) {
  for (let i = 0; i < mails.length; i += 100) {
    const res = await fetch(`${env.RESEND_URL ?? "https://api.resend.com"}/emails/batch`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(mails.slice(i, i + 100).map((m) => ({ from: "Lessonbase <noreply@lessonbase.app>", ...m, to: [m.to] }))),
    });
    if (!res.ok) throw new Error(`Email send failed: ${res.status} ${await res.text()}`);
  }
}

/** PAY.JP が断ったときのエラー。通信の失敗とは区別する */
export class PayjpError extends Error {}

export async function payjp<T>(env: Env, secretKey: string, path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${env.PAYJP_URL ?? "https://api.pay.jp"}/v1/${path}`, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${secretKey}:`)}` },
    body: new URLSearchParams(params),
  });
  const json = await res.json() as T & { error?: { message?: string } };
  if (res.status >= 400 && res.status < 500) throw new PayjpError(json.error?.message ?? "PAY.JP がエラーを返しました");
  if (!res.ok) throw new Error(`PAY.JP ${res.status}`);
  return json;
}

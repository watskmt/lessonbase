"use client";

import { useState } from "react";
import { CheckCircle2, AlertCircle, ExternalLink, KeyRound } from "lucide-react";
import { useStaff } from "@/components/AppShell";
import { Field, inputClass, Notice, primaryButton, Status } from "@/components/ui";
import { api, messageOf } from "@/lib/db";
import { useLoad } from "@/lib/useLoad";

interface Keys { configured: boolean; publicKey: string; mode: "live" | "test" }

export default function PayjpSettingsPage() {
  const { staff } = useStaff();
  const { data: keys, error, reload } = useLoad(() => api<Keys>("payjp/keys"));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  if (!keys) return <Status error={error} />;

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setSaving(true);
    try {
      await api("payjp/keys", Object.fromEntries(new FormData(form)));
      form.reset();
      setNotice({ ok: true, text: "PAY.JP のキーを保存しました" });
      await reload();
    } catch (err) { setNotice({ ok: false, text: messageOf(err) }); }
    setSaving(false);
  };

  return (
    <div className="p-8 max-w-2xl space-y-6">
      <div><h1 className="text-2xl font-bold text-slate-800">PAY.JP 決済設定</h1><p className="text-slate-400 text-sm mt-1">保護者のカード払いを受け付けます</p></div>
      <div className="bg-white rounded-xl border border-slate-200 p-6 flex items-center gap-3">
        {keys.configured ? <CheckCircle2 className="text-emerald-600" /> : <AlertCircle className="text-amber-600" />}
        <div>
          <p className="font-semibold text-slate-800">{keys.configured ? `設定済み（${keys.mode === "live" ? "本番" : "テスト"}用キー）` : "未設定"}</p>
          <a href="https://pay.jp" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs text-indigo-600 hover:underline">PAY.JP の管理画面を開く<ExternalLink size={12} /></a>
        </div>
      </div>
      {staff.role === "owner" ? (
        <form onSubmit={save} autoComplete="off" className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-semibold text-slate-800 flex items-center gap-2"><KeyRound size={16} className="text-slate-400" />API キーの設定</h2>
          <Field label={keys.configured ? "シークレットキー（保存済みのキーは表示しません）" : "シークレットキー"}><input type="password" name="secretKey" required pattern="sk_.+" placeholder="sk_test_ または sk_live_ で始まるキー" className={`${inputClass} font-mono`} /></Field>
          <Field label="公開キー"><input name="publicKey" required pattern="pk_.+" key={keys.publicKey} defaultValue={keys.publicKey} placeholder="pk_test_ または pk_live_ で始まるキー" className={`${inputClass} font-mono`} /></Field>
          <Notice notice={notice} />
          <button type="submit" disabled={saving} className={primaryButton}>保存する</button>
        </form>
      ) : <p className="text-sm text-slate-500">キーを変更できるのはオーナーだけです。</p>}
      <div className="bg-white rounded-xl border border-slate-200 p-6">
        <h2 className="font-semibold text-slate-800 mb-3">Webhook 設定</h2>
        <p className="text-sm text-slate-500 mb-3">PAY.JP の管理画面の「Webhook」に、次の URL を登録してください。</p>
        <p className="bg-slate-50 rounded-lg px-4 py-3 font-mono text-sm text-slate-700 break-all">https://lessonbase.amtech-service.com/api/payjp/webhook</p>
      </div>
    </div>
  );
}

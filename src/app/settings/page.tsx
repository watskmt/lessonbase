"use client";

import { useState } from "react";
import { CreditCard, Users, Building2 } from "lucide-react";
import Link from "next/link";
import { useStaff } from "@/components/AppShell";
import { Field, inputClass, Notice, primaryButton, Status } from "@/components/ui";
import { db, messageOf, must } from "@/lib/db";
import { useLoad } from "@/lib/useLoad";

const TYPES = ["ピアノ", "バレエ", "英会話", "サッカー", "書道", "ダンス", "水泳", "その他"];

export default function SettingsPage() {
  const { staff, reloadStaff } = useStaff();
  const studio = staff.studios;
  const { data: members, error } = useLoad(() => must<{ id: string; name: string; email: string; role: string }[]>(db.from("studio_users").select("id, name, email, role").order("created_at")));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaving(true);
    try {
      await must(db.from("studios").update({
        name: f.name.trim(), type: f.type, phone: f.phone.trim() || null, email: f.email.trim() || null, address: f.address.trim() || null, billing_day: Number(f.billing_day),
      }).eq("id", studio.id).select("id").single());
      await reloadStaff();
      setNotice({ ok: true, text: "設定を保存しました" });
    } catch (err) { setNotice({ ok: false, text: `保存できませんでした: ${messageOf(err)}` }); }
    setSaving(false);
  };

  return (
    <div className="p-8 max-w-3xl space-y-6">
      <div><h1 className="text-2xl font-bold text-slate-800">設定</h1><p className="text-slate-400 text-sm mt-1">教室・決済の設定</p></div>
      <form onSubmit={save} className="bg-white rounded-xl border border-slate-200">
        <h2 className="flex items-center gap-3 px-6 py-4 border-b border-slate-100 font-semibold text-slate-800"><Building2 size={18} className="text-slate-400" />教室情報</h2>
        <div className="p-6 grid grid-cols-2 gap-4">
          <Field label="教室名"><input name="name" required maxLength={100} defaultValue={studio.name} className={inputClass} /></Field>
          <Field label="教室の種別"><select name="type" defaultValue={studio.type} className={inputClass}>{[...new Set([studio.type, ...TYPES])].map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="電話番号"><input name="phone" type="tel" maxLength={30} defaultValue={studio.phone ?? ""} className={inputClass} /></Field>
          <Field label="メールアドレス"><input name="email" type="email" maxLength={200} defaultValue={studio.email ?? ""} className={inputClass} /></Field>
          <Field label="住所" className="col-span-2"><input name="address" maxLength={200} defaultValue={studio.address ?? ""} className={inputClass} /></Field>
          <Field label="月謝の支払期日"><select name="billing_day" defaultValue={studio.billing_day} className={inputClass}>{Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>毎月 {d}日</option>)}</select></Field>
          <div className="col-span-2 flex items-center justify-end gap-4"><Notice notice={notice} /><button type="submit" disabled={saving} className={primaryButton}>{saving ? "保存中..." : "保存する"}</button></div>
        </div>
      </form>
      <section className="bg-white rounded-xl border border-slate-200 px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-3"><CreditCard size={18} className="text-slate-400" /><div><h2 className="font-semibold text-slate-800">PAY.JP 決済</h2><p className="text-xs text-slate-400 mt-0.5">カード払いを受け付けるためのキーを設定します</p></div></div>
        <Link href="/settings/payjp" className="text-xs text-indigo-600 font-medium border border-indigo-200 px-3 py-1.5 rounded-lg hover:bg-indigo-50">決済設定へ</Link>
      </section>
      <section className="bg-white rounded-xl border border-slate-200">
        <h2 className="flex items-center gap-3 px-6 py-4 border-b border-slate-100 font-semibold text-slate-800"><Users size={18} className="text-slate-400" />講師アカウント</h2>
        {!members ? <Status error={error} /> : (
          <div className="divide-y divide-slate-100">
            {members.map((m) => (
              <div key={m.id} className="flex items-center gap-4 px-6 py-4">
                <div className="flex-1"><p className="text-sm font-medium text-slate-800">{m.name}</p><p className="text-xs text-slate-400">{m.email}</p></div>
                <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-600">{m.role === "owner" ? "オーナー" : "講師"}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

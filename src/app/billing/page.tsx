"use client";

import { useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { useStaff } from "@/components/AppShell";
import { paymentCfg } from "@/components/StudentDetail";
import { Field, inputClass, Modal, Notice, primaryButton, secondaryButton, Status } from "@/components/ui";
import { buildMonthlyInvoices, type BillingStudent } from "@/lib/billing";
import { ymd } from "@/lib/dates";
import { api, db, messageOf, must } from "@/lib/db";
import { useLoad } from "@/lib/useLoad";
import { formatJpy } from "@/lib/utils";

interface Invoice {
  id: string; amount: number; description: string; status: string; type: string; due_date: string | null; student_id: string; payjp_charge_id: string | null; reminder_sent_at: string | null;
  students: { name: string } | null; guardians: { email: string; payjp_customer_id: string | null } | null;
}

/** 請求月の期間を用意して id を返す */
async function periodId(studio_id: string, year: number, month: number) {
  await must(db.from("billing_periods").upsert({ studio_id, year, month }, { onConflict: "studio_id,year,month", ignoreDuplicates: true }));
  return (await must<{ id: string }>(db.from("billing_periods").select("id").eq("studio_id", studio_id).eq("year", year).eq("month", month).single())).id;
}

export default function BillingPage() {
  const { staff } = useStaff();
  const now = new Date();
  const months = [-2, -1, 0, 1].map((n) => new Date(now.getFullYear(), now.getMonth() + n, 1));
  const [{ year, month }, setPeriod] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const [extra, setExtra] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const { data: invoices, error, reload } = useLoad(() => must<Invoice[]>(db.from("invoices")
    .select("*, students(name), guardians(email, payjp_customer_id), billing_periods!inner(year, month)")
    .eq("billing_periods.year", year).eq("billing_periods.month", month).order("created_at", { ascending: false })), `${year}-${month}`);

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setNotice(null);
    try { setNotice({ ok: true, text: await action() }); } catch (e) { setNotice({ ok: false, text: messageOf(e) }); }
    await reload();
    setBusy(false);
  };
  const generate = () => {
    if (!confirm(`${year}年${month}月分の月謝の請求を、まだ作っていない在籍生徒の分だけ作ります。この時点では引き落としもメール送信もしません。`)) return;
    run(async () => {
      const billing_period_id = await periodId(staff.studio_id, year, month);
      const [students, existing] = await Promise.all([
        must<BillingStudent[]>(db.from("students").select("id, status, guardians(id), class_enrollments(left_at, custom_fee, classes(name, monthly_fee))").eq("status", "active")),
        must<{ student_id: string }[]>(db.from("invoices").select("student_id").eq("billing_period_id", billing_period_id).eq("type", "monthly").neq("status", "cancelled")),
      ]);
      const result = buildMonthlyInvoices(students, new Set(existing.map((i) => i.student_id)), year, month, staff.studios.billing_day);
      if (result.invoices.length) await must(db.from("invoices").insert(result.invoices.map((i) => ({ ...i, billing_period_id, studio_id: staff.studio_id }))));
      return `${result.invoices.length}件の請求を作りました${result.skipped ? `（請求済み、または受講クラスか保護者の登録がない ${result.skipped}名は対象外）` : ""}`;
    });
  };
  const setStatus = (inv: Invoice, change: object, question: string, done: string) => {
    if (confirm(question)) run(async () => {
      // 画面を開いている間に状態が変わっていたら書き換えない
      const rows = await must<unknown[]>(db.from("invoices").update(change).eq("id", inv.id).eq("status", inv.status).is("payjp_charge_id", null).select("id"));
      if (!rows.length) throw new Error("請求の状態が変わっています。表示を確認してください");
      return done;
    });
  };
  const who = (inv: Invoice) => `${inv.students?.name ?? ""} さんの ${formatJpy(inv.amount)}（${inv.description}）`;

  const sum = (f: (i: Invoice) => boolean) => { const l = (invoices ?? []).filter(f); return { value: formatJpy(l.reduce((s, i) => s + i.amount, 0)), sub: `${l.length}件` }; };
  const cards = [
    { label: "請求合計", ...sum((i) => i.status !== "cancelled"), color: "text-slate-800" },
    { label: "入金済", ...sum((i) => i.status === "paid"), color: "text-emerald-600" },
    { label: "未収", ...sum((i) => i.status === "pending"), color: "text-red-500" },
    { label: "引落失敗", ...sum((i) => i.status === "failed"), color: "text-red-700" },
  ];

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div><h1 className="text-2xl font-bold text-slate-800">請求・決済</h1><p className="text-slate-400 text-sm mt-1">{year}年{month}月分</p></div>
        <div className="flex gap-3">
          <button onClick={generate} disabled={busy} className={secondaryButton}><RefreshCw size={16} />月次請求を生成</button>
          <button onClick={() => setExtra(true)} className={primaryButton}><Plus size={16} />臨時請求を作成</button>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-4 mb-8">
        {cards.map((c) => <div key={c.label} className="bg-white rounded-xl border border-slate-200 p-5"><p className="text-sm text-slate-500 mb-2">{c.label}</p><p className={`text-2xl font-bold ${c.color}`}>{c.value}</p><p className="text-xs text-slate-400 mt-1">{c.sub}</p></div>)}
      </div>
      <div className="flex gap-2 mb-6">
        {months.map((d) => {
          const active = d.getFullYear() === year && d.getMonth() + 1 === month;
          return <button key={d.getTime()} onClick={() => { setPeriod({ year: d.getFullYear(), month: d.getMonth() + 1 }); setNotice(null); }} className={`px-4 py-2 rounded-lg text-sm font-medium ${active ? "bg-indigo-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{d.getFullYear()}年{d.getMonth() + 1}月</button>;
        })}
      </div>
      <div className="mb-4 empty:hidden"><Notice notice={notice} /></div>
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {!invoices ? <Status error={error} /> : invoices.length === 0 ? <p className="px-6 py-12 text-center text-slate-400 text-sm">この月の請求データはありません。「月次請求を生成」で作成できます。</p> : (
          <table className="w-full">
            <thead><tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold text-slate-500"><th className="px-6 py-3.5">生徒名</th><th className="px-4 py-3.5">内容</th><th className="px-4 py-3.5 text-right">金額</th><th className="px-4 py-3.5">ステータス</th><th className="px-4 py-3.5">期日</th><th className="px-4 py-3.5">操作</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => {
                const open = (inv.status === "pending" || inv.status === "failed") && !inv.payjp_charge_id;
                const link = "text-xs text-indigo-600 font-medium hover:underline disabled:opacity-50";
                return (
                  <tr key={inv.id}>
                    <td className="px-6 py-4 text-sm font-medium text-slate-800">{inv.students?.name}</td>
                    <td className="px-4 py-4 text-sm text-slate-500">{inv.description}</td>
                    <td className="px-4 py-4 text-sm font-mono text-slate-800 text-right">{formatJpy(inv.amount)}</td>
                    <td className="px-4 py-4"><span className={`text-xs font-medium px-2.5 py-1 rounded-full whitespace-nowrap ${paymentCfg[inv.status]?.class}`}>{paymentCfg[inv.status]?.label}</span></td>
                    <td className="px-4 py-4 text-sm text-slate-500 whitespace-nowrap">{inv.due_date ?? "—"}</td>
                    <td className="px-4 py-4">
                      {open && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          {inv.guardians?.payjp_customer_id && <button disabled={busy} className={link} onClick={() => { if (confirm(`${who(inv)} を、登録済みのカードに今すぐ請求しますか？`)) run(async () => { await api("billing/charge", { invoiceId: inv.id }); return "カードから引き落としました"; }); }}>カードに請求</button>}
                          <button disabled={busy} className={link} onClick={() => setStatus(inv, { status: "paid", paid_at: new Date().toISOString() }, `${who(inv)} を、現金や振込で受け取り済みにしますか？`, "入金済みにしました")}>入金済みにする</button>
                          <button disabled={busy} className={link} onClick={() => { if (confirm(`${inv.guardians?.email} に、${who(inv)} のお支払いのお願いメールを送りますか？`)) run(async () => { await api("billing/remind", { invoiceId: inv.id }); return "リマインドを送りました"; }); }}>リマインド{inv.reminder_sent_at && `（${ymd(new Date(inv.reminder_sent_at)).slice(5).replace("-", "/")} 送信済み）`}</button>
                          <button disabled={busy} className={link} onClick={() => setStatus(inv, { status: "cancelled" }, `${who(inv)} の請求を取り消しますか？`, "請求を取り消しました")}>取消</button>
                        </div>
                      )}
                      {inv.payjp_charge_id && inv.status !== "paid" && <span className="text-xs text-amber-600">処理中（PAY.JP で確認）</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {extra && <Modal title={`臨時請求を作成（${year}年${month}月分）`} onClose={() => setExtra(false)}><ExtraForm year={year} month={month} onDone={() => { setExtra(false); setNotice({ ok: true, text: "臨時請求を作りました" }); reload(); }} /></Modal>}
    </div>
  );
}

function ExtraForm({ year, month, onDone }: { year: number; month: number; onDone: () => void }) {
  const { staff } = useStaff();
  const { data: students, error } = useLoad(() => must<{ id: string; name: string; guardians: { id: string }[] }[]>(db.from("students").select("id, name, guardians(id)").neq("status", "withdrawn").order("kana")));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  if (!students) return <Status error={error} />;
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    try {
      const guardian = students.find((s) => s.id === f.student_id)?.guardians[0];
      if (!guardian) throw new Error("保護者が登録されていません");
      await must(db.from("invoices").insert({
        studio_id: staff.studio_id, billing_period_id: await periodId(staff.studio_id, year, month), student_id: f.student_id, guardian_id: guardian.id,
        amount: Number(f.amount), description: f.description.trim(), type: "extra", status: "pending", due_date: f.due_date || null,
      }));
      onDone();
    } catch (err) { setFailure(messageOf(err)); setBusy(false); }
  };
  return (
    <form onSubmit={save} className="space-y-4">
      <Field label="生徒"><select name="student_id" required className={inputClass}>{students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <Field label="内容"><input name="description" required maxLength={200} placeholder="発表会参加費 など" className={inputClass} /></Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="金額（円）"><input name="amount" type="number" min={50} max={9999999} required className={inputClass} /></Field>
        <Field label="期日"><input name="due_date" type="date" className={inputClass} /></Field>
      </div>
      <Notice notice={failure ? { ok: false, text: failure } : null} />
      <button type="submit" disabled={busy || !students.length} className={`${primaryButton} w-full`}>作成する</button>
    </form>
  );
}

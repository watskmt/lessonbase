"use client";

import { useState } from "react";
import { PayjpCardForm } from "@/components/portal/PayjpCardForm";
import { usePortal } from "@/components/portal/PortalShell";
import { Notice } from "@/components/ui";
import { api, messageOf } from "@/lib/db";
import { CheckCircle2, Clock, CreditCard, XCircle } from "lucide-react";
import { formatJpy } from "@/lib/utils";

const statusConfig = {
  paid:    { label: "支払済",   icon: CheckCircle2, class: "text-emerald-600 bg-emerald-50" },
  pending: { label: "未払い",   icon: Clock,        class: "text-amber-600 bg-amber-50" },
  failed:  { label: "引落失敗", icon: XCircle,      class: "text-red-600 bg-red-50" },
};

export default function PortalBillingPage() {
  const { portal: { invoices, guardian, studio }, reload } = usePortal();
  const [editingCard, setEditingCard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const pay = async (invoiceId: string, label: string) => {
    if (!confirm(`登録済みのカードで ${label} を支払いますか？`)) return;
    setBusy(true);
    try {
      await api("portal/pay", { invoiceId });
      setNotice({ ok: true, text: "お支払いが完了しました" });
    } catch (e) { setNotice({ ok: false, text: messageOf(e) }); }
    await reload();
    setBusy(false);
  };

  const pending = invoices.filter(i => i.status === "pending" || i.status === "failed");
  const paid = invoices.filter(i => i.status === "paid");

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-800">支払い</h1>
        <p className="text-slate-400 text-sm mt-0.5">月謝・請求の確認</p>
      </div>

      <Notice notice={notice} />

      {/* 未払い・失敗 */}
      {pending.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">お支払い待ち</h2>
          {pending.map((inv) => {
            const period = inv.billing_periods;
            const monthLabel = period ? `${period.year}年${period.month}月` : "";
            const cfg = statusConfig[inv.status as keyof typeof statusConfig] ?? statusConfig.pending;
            return (
              <div key={inv.id} className="bg-white rounded-2xl border border-amber-200 p-4">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <p className="text-xs text-amber-600 font-medium">{monthLabel}</p>
                    <p className="font-semibold text-slate-800 mt-0.5">{inv.description}</p>
                  </div>
                  <span className={`flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full ${cfg.class}`}>
                    <cfg.icon size={12} />
                    {cfg.label}
                  </span>
                </div>
                <div className="flex items-center justify-between mb-3">
                  <p className="text-2xl font-bold text-slate-800">{formatJpy(inv.amount)}</p>
                  {inv.due_date && <p className="text-xs text-slate-400">期日: {inv.due_date}</p>}
                </div>
                {guardian.hasCard && studio.publicKey ? (
                  <button disabled={busy} onClick={() => pay(inv.id, `${inv.description}（${formatJpy(inv.amount)}）`)} className="w-full bg-indigo-600 text-white py-3 rounded-xl text-sm font-semibold hover:bg-indigo-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-50">
                    <CreditCard size={14} />
                    カードで支払う
                  </button>
                ) : (
                  <p className="text-xs text-slate-500">{studio.publicKey ? "カードを登録すると、ここから支払えます。" : "お支払い方法は教室にご確認ください。"}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 支払い方法 */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center">
              <CreditCard size={18} className="text-slate-500" />
            </div>
            <div>
              <p className="text-xs text-slate-400">登録カード</p>
              {guardian.hasCard ? (
                <p className="font-semibold text-slate-800 text-sm">カード登録済み</p>
              ) : (
                <p className="font-semibold text-slate-500 text-sm">カード未登録</p>
              )}
            </div>
          </div>
          {studio.publicKey && (
            <button onClick={() => setEditingCard(!editingCard)} className="text-xs text-indigo-600 font-medium">
              {editingCard ? "閉じる" : guardian.hasCard ? "変更" : "登録"}
            </button>
          )}
        </div>
      </div>

      {editingCard && studio.publicKey && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <PayjpCardForm publicKey={studio.publicKey} onSuccess={reload} />
        </div>
      )}

      {/* 支払い履歴 */}
      {paid.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">支払い履歴</h2>
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
            {paid.map((inv) => {
              const period = inv.billing_periods;
              const monthLabel = period ? `${period.year}年${period.month}月` : "";
              const paidAt = inv.paid_at
                ? new Date(inv.paid_at).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" })
                : "—";
              return (
                <div key={inv.id} className="flex items-center px-4 py-4 gap-3">
                  <div className="w-9 h-9 bg-emerald-50 rounded-xl flex items-center justify-center shrink-0">
                    <CheckCircle2 size={16} className="text-emerald-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{inv.description}</p>
                    <p className="text-xs text-slate-400">{monthLabel}　{paidAt}支払済</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold text-slate-800">{formatJpy(inv.amount)}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {invoices.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 px-5 py-8 text-center text-slate-400 text-sm">
          支払い履歴はまだありません
        </div>
      )}
    </div>
  );
}

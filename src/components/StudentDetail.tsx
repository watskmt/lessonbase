"use client";

import { useState } from "react";
import { CheckCircle2, XCircle, ArrowLeftRight } from "lucide-react";
import { StudentForm, type ClassOption, type Student } from "@/components/StudentForm";
import { Modal, Notice, secondaryButton, Status } from "@/components/ui";
import { shortDate } from "@/lib/dates";
import { api, db, messageOf, must } from "@/lib/db";
import { useLoad } from "@/lib/useLoad";
import { formatJpy, getAttendanceRate } from "@/lib/utils";

const attendanceCfg = {
  present: { label: "出席", icon: CheckCircle2, class: "text-emerald-600 bg-emerald-50" },
  absent: { label: "欠席", icon: XCircle, class: "text-red-500 bg-red-50" },
  reschedule: { label: "振替", icon: ArrowLeftRight, class: "text-amber-600 bg-amber-50" },
};
export const paymentCfg: Record<string, { label: string; class: string }> = {
  paid: { label: "支払済", class: "text-emerald-600 bg-emerald-50" },
  pending: { label: "未払い", class: "text-red-500 bg-red-50" },
  failed: { label: "引落失敗", class: "text-red-700 bg-red-100" },
  cancelled: { label: "取消", class: "text-slate-400 bg-slate-100" },
};
const tabs = { profile: "プロフィール", attendance: "出席記録", billing: "支払い履歴" };

export default function StudentDetail({ student, classes, onClose, onChanged }: {
  student: Student; classes: ClassOption[]; onClose: () => void; onChanged: () => void;
}) {
  const [tab, setTab] = useState<keyof typeof tabs>("profile");
  return (
    <Modal title={student.name} onClose={onClose}>
      <div className="flex border-b border-slate-100 -mt-3 mb-5">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((key) => (
          <button key={key} onClick={() => setTab(key)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px ${tab === key ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
            {tabs[key]}
          </button>
        ))}
      </div>
      {tab === "profile" && (
        <div className="space-y-5">
          {student.guardians[0] && <Invite guardian={student.guardians[0]} onChanged={onChanged} />}
          <StudentForm student={student} classes={classes} onSaved={() => { onChanged(); onClose(); }} />
        </div>
      )}
      {tab === "attendance" && <AttendanceTab studentId={student.id} />}
      {tab === "billing" && <BillingTab studentId={student.id} />}
    </Modal>
  );
}

function Invite({ guardian, onChanged }: { guardian: Student["guardians"][0]; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const invite = async () => {
    if (!confirm(`${guardian.name} 様（${guardian.email}）に招待メールを送りますか？`)) return;
    setBusy(true);
    try {
      await api("guardians/invite", { guardianId: guardian.id });
      setNotice({ ok: true, text: "招待メールを送りました" });
      onChanged();
    } catch (e) { setNotice({ ok: false, text: messageOf(e) }); }
    setBusy(false);
  };
  return (
    <div className="space-y-3">
      <div className="bg-slate-50 rounded-xl p-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-800">{guardian.name}（{guardian.relationship}）</p>
          <p className="text-xs text-slate-400">ポータル: {guardian.auth_id ? "登録済み" : guardian.invite_token ? "招待済み（未登録）" : "未招待"}</p>
        </div>
        {!guardian.auth_id && <button type="button" onClick={invite} disabled={busy} className={secondaryButton}>{guardian.invite_token ? "招待メールを再送" : "招待メールを送る"}</button>}
      </div>
      <Notice notice={notice} />
    </div>
  );
}

function AttendanceTab({ studentId }: { studentId: string }) {
  const { data, error } = useLoad(() => must<{ id: string; status: keyof typeof attendanceCfg; note: string | null; lessons: { date: string; classes: { name: string } } }[]>(
    db.from("attendance").select("id, status, note, lessons!inner(date, classes(name))").eq("student_id", studentId).neq("status", "none")), studentId);
  if (!data) return <Status error={error} />;
  const rows = [...data].sort((a, b) => b.lessons.date.localeCompare(a.lessons.date));
  const count = (status: string) => rows.filter((r) => r.status === status).length;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="bg-emerald-50 rounded-xl p-4"><p className="text-2xl font-bold text-emerald-700">{getAttendanceRate(count("present"), rows.length)}%</p><p className="text-xs text-emerald-600 mt-1">出席率</p></div>
        <div className="bg-slate-50 rounded-xl p-4"><p className="text-2xl font-bold text-slate-700">{count("present")}</p><p className="text-xs text-slate-500 mt-1">出席</p></div>
        <div className="bg-red-50 rounded-xl p-4"><p className="text-2xl font-bold text-red-600">{count("absent")}</p><p className="text-xs text-red-500 mt-1">欠席</p></div>
      </div>
      {rows.length === 0 && <p className="text-center text-sm text-slate-400 py-6">出席記録はまだありません</p>}
      <div className="divide-y divide-slate-100">
        {rows.map((r) => {
          const cfg = attendanceCfg[r.status];
          return (
            <div key={r.id} className="flex items-center py-3 gap-3">
              <p className="text-sm text-slate-500 w-24 shrink-0">{shortDate(r.lessons.date)}</p>
              <p className="flex-1 text-sm text-slate-700">{r.lessons.classes.name}{r.note && <span className="block text-xs text-slate-400">{r.note}</span>}</p>
              <span className={`flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full ${cfg.class}`}><cfg.icon size={11} />{cfg.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BillingTab({ studentId }: { studentId: string }) {
  const { data, error } = useLoad(() => must<{ id: string; description: string; amount: number; status: string; due_date: string | null }[]>(
    db.from("invoices").select("id, description, amount, status, due_date").eq("student_id", studentId).order("created_at", { ascending: false })), studentId);
  if (!data) return <Status error={error} />;
  if (data.length === 0) return <p className="text-center text-sm text-slate-400 py-6">請求はまだありません</p>;
  return (
    <div className="divide-y divide-slate-100">
      {data.map((p) => (
        <div key={p.id} className="flex items-center py-3 gap-3">
          <div className="flex-1"><p className="text-sm text-slate-700">{p.description}</p><p className="text-xs text-slate-400">期日 {p.due_date ?? "未設定"}</p></div>
          <p className="text-sm font-semibold text-slate-800">{formatJpy(p.amount)}</p>
          <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${paymentCfg[p.status]?.class}`}>{paymentCfg[p.status]?.label}</span>
        </div>
      ))}
    </div>
  );
}

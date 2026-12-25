"use client";

import { useState } from "react";
import { Plus, Search } from "lucide-react";
import StudentDetail, { paymentCfg } from "@/components/StudentDetail";
import { enrolled, statusLabels, StudentForm, type ClassOption, type Student } from "@/components/StudentForm";
import { Modal, primaryButton, Status } from "@/components/ui";
import { ageOn, ymd } from "@/lib/dates";
import { db, must } from "@/lib/db";
import { useLoad } from "@/lib/useLoad";

const statusBadge = { active: "bg-emerald-50 text-emerald-600", suspended: "bg-amber-50 text-amber-600", withdrawn: "bg-slate-100 text-slate-400" };

export default function StudentsPage() {
  const { data, error, reload } = useLoad(async () => {
    const [students, classes] = await Promise.all([
      must<Student[]>(db.from("students").select("*, guardians(*), class_enrollments(class_id, left_at, classes(name)), invoices(status, type, billing_periods(year, month))").order("kana").order("name")),
      must<ClassOption[]>(db.from("classes").select("id, name, day_of_week, start_time, end_time").order("day_of_week").order("start_time")),
    ]);
    return { students, classes };
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | keyof typeof statusLabels>("all");
  if (!data) return <Status error={error} />;

  const today = ymd(new Date());
  const [year, month] = today.split("-").map(Number);
  const count = (status: string) => data.students.filter((s) => s.status === status).length;
  const shown = data.students.filter((s) => (filter === "all" || s.status === filter) && `${s.name} ${s.kana ?? ""}`.includes(search.trim()));
  const open = data.students.find((s) => s.id === openId);

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">生徒管理</h1>
          <p className="text-slate-400 text-sm mt-1">在籍 {count("active")}名 / 休会 {count("suspended")}名</p>
        </div>
        <button onClick={() => setOpenId("new")} className={primaryButton}><Plus size={16} />生徒を追加</button>
      </div>

      <div className="flex items-center gap-3 mb-6">
        <div className="flex-1 relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="生徒を検索" placeholder="生徒名・フリガナで検索..."
            className="w-full pl-9 pr-4 py-2.5 border border-slate-200 rounded-lg text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white" />
        </div>
        <div className="flex border border-slate-200 rounded-lg overflow-hidden bg-white text-sm">
          {(["all", "active", "suspended", "withdrawn"] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`px-4 py-2.5 ${filter === f ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
              {f === "all" ? "すべて" : statusLabels[f]}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs font-semibold text-slate-500">
              <th className="px-6 py-3.5">生徒名</th><th className="px-4 py-3.5">年齢</th><th className="px-4 py-3.5">クラス</th>
              <th className="px-4 py-3.5">ステータス</th><th className="px-4 py-3.5">{month}月分月謝</th><th className="px-4 py-3.5">登録日</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((s) => {
              const invoice = s.invoices.find((i) => i.type === "monthly" && i.status !== "cancelled" && i.billing_periods?.year === year && i.billing_periods.month === month);
              const pay = invoice ? paymentCfg[invoice.status] : undefined;
              return (
                <tr key={s.id} className="hover:bg-slate-50 transition-colors cursor-pointer" onClick={() => setOpenId(s.id)}>
                  <td className="px-6 py-4"><button className="text-sm font-medium text-slate-800">{s.name}</button><p className="text-xs text-slate-400">{s.kana}</p></td>
                  <td className="px-4 py-4 text-sm text-slate-600">{s.birth_date ? `${ageOn(s.birth_date, today)}歳` : "—"}</td>
                  <td className="px-4 py-4"><div className="flex flex-wrap gap-1">{enrolled(s).map((e) => <span key={e.class_id} className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md">{e.classes?.name}</span>)}</div></td>
                  <td className="px-4 py-4"><span className={`text-xs font-medium px-2.5 py-1 rounded-full ${statusBadge[s.status]}`}>{statusLabels[s.status]}</span></td>
                  <td className="px-4 py-4"><span className={`text-xs font-medium px-2.5 py-1 rounded-full ${pay?.class ?? "text-slate-400"}`}>{pay?.label ?? "未請求"}</span></td>
                  <td className="px-4 py-4 text-sm text-slate-500">{ymd(new Date(s.created_at)).replaceAll("-", "/")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shown.length === 0 && <p className="px-6 py-12 text-center text-sm text-slate-400">{data.students.length ? "条件に合う生徒はいません" : "生徒はまだ登録されていません"}</p>}
      </div>

      {openId === "new" && <Modal title="生徒を追加" onClose={() => setOpenId(null)}><StudentForm classes={data.classes} onSaved={() => { setOpenId(null); reload(); }} /></Modal>}
      {open && <StudentDetail student={open} classes={data.classes} onClose={() => setOpenId(null)} onChanged={reload} />}
    </div>
  );
}

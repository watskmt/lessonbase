"use client";

import { CheckCircle2, XCircle, AlertCircle, Users, CalendarCheck, TrendingUp, Clock } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { useStaff } from "@/components/AppShell";
import { Notice, Status } from "@/components/ui";
import { shortDate, ymd } from "@/lib/dates";
import { db, messageOf, must } from "@/lib/db";
import { useLoad } from "@/lib/useLoad";

type Named = { name: string } | null;
interface Lesson { date: string; classes: Named }

export default function Dashboard() {
  const { staff } = useStaff();
  const studioName = staff.studios.name;
  const today = new Date();
  const { data, error, reload } = useLoad(async () => {
    const [students, todayClasses, unpaid, sales, failed, requests] = await Promise.all([
      must<{ id: string }[]>(db.from("students").select("id").eq("status", "active")),
      must<{ id: string; name: string; start_time: string; class_enrollments: { left_at: string | null }[] }[]>(
        db.from("classes").select("id, name, start_time, class_enrollments(left_at)").eq("day_of_week", today.getDay()).order("start_time")),
      must<{ id: string; due_date: string | null; students: Named }[]>(db.from("invoices").select("id, due_date, students(name)").eq("status", "pending").order("due_date")),
      must<{ amount: number }[]>(db.from("invoices").select("amount").eq("status", "paid").gte("paid_at", new Date(today.getFullYear(), today.getMonth(), 1).toISOString())),
      must<{ id: string; students: Named }[]>(db.from("invoices").select("id, students(name)").eq("status", "failed").order("failed_at", { ascending: false }).limit(5)),
      must<{ id: string; note: string | null; students: Named; attendance: { lessons: Lesson } | null; lessons: Lesson | null }[]>(
        db.from("reschedule_requests").select("id, note, students(name), attendance(lessons(date, classes(name))), lessons(date, classes(name))").eq("status", "pending").order("created_at")),
    ]);
    return { students, todayClasses, unpaid, sales, failed, requests };
  }, ymd(today));
  const [failure, setFailure] = useState("");
  if (!data) return <Status error={error} />;

  const respond = async (id: string, status: "approved" | "rejected") => {
    setFailure("");
    try {
      await must(db.from("reschedule_requests").update({ status, responded_at: new Date().toISOString() }).eq("id", id).eq("status", "pending"));
      await reload();
    } catch (e) { setFailure(messageOf(e)); }
  };

  const { todayClasses, requests: rescheduleRequests } = data;
  const activeStudents = data.students.length;
  const totalSales = data.sales.reduce((sum, i) => sum + i.amount, 0);
  const unpaidCount = data.unpaid.length;
  const nowTime = today.toTimeString().slice(0, 5);
  const next = todayClasses.find((c) => c.start_time.slice(0, 5) >= nowTime);

  const stats = [
    { label: "在籍生徒数", value: String(activeStudents), unit: "名", icon: Users, color: "bg-indigo-50 text-indigo-600", sub: "" },
    { label: "未払い", value: String(unpaidCount), unit: "件", icon: AlertCircle, color: "bg-red-50 text-red-500", sub: unpaidCount > 0 ? "要対応" : "なし" },
    { label: "今日の授業", value: String(todayClasses.length), unit: "コマ", icon: CalendarCheck, color: "bg-emerald-50 text-emerald-600", sub: next ? `次: ${next.start_time.slice(0, 5)}〜` : "" },
    { label: "今月の売上", value: totalSales.toLocaleString(), unit: "円", icon: TrendingUp, color: "bg-amber-50 text-amber-600", sub: "" },
  ];

  return (
    <div className="p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800">ダッシュボード</h1>
        <p className="text-slate-400 text-sm mt-1">
          {today.toLocaleDateString("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "short" })}
          　{studioName}
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-4 mb-8">
        {stats.map((s) => (
          <div key={s.label} className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-slate-500">{s.label}</span>
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${s.color}`}>
                <s.icon size={18} />
              </div>
            </div>
            <div className="flex items-end gap-1">
              <span className="text-3xl font-bold text-slate-800">{s.value}</span>
              <span className="text-slate-500 text-sm mb-0.5">{s.unit}</span>
            </div>
            {s.sub && <p className="text-xs text-slate-400 mt-1">{s.sub}</p>}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-6">
        {/* Today's classes */}
        <div className="col-span-2 bg-white rounded-xl border border-slate-200">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
            <h2 className="font-semibold text-slate-800">今日の授業</h2>
            <span className="text-xs text-slate-400">
              {today.toLocaleDateString("ja-JP", { month: "numeric", day: "numeric", weekday: "short" })}
            </span>
          </div>
          {todayClasses.length === 0 ? (
            <div className="px-6 py-8 text-center text-slate-400 text-sm">今日は授業がありません</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {todayClasses.map((c) => {
                const enrollCount = c.class_enrollments.filter((e) => !e.left_at).length;
                return (
                  <div key={c.id} className="flex items-center px-6 py-4 gap-4">
                    <div className="flex items-center gap-2 w-16">
                      <Clock size={14} className="text-slate-400" />
                      <span className="text-sm font-mono text-slate-600">{c.start_time.slice(0, 5)}</span>
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-medium text-slate-800">{c.name}</p>
                      <p className="text-xs text-slate-400">{enrollCount}名</p>
                    </div>
                    <Link href="/attendance" className="text-xs bg-indigo-600 text-white px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors">
                      出欠入力
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-6">
          {/* Alerts */}
          <div className="bg-white rounded-xl border border-slate-200">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-slate-800">アラート</h2>
              {unpaidCount > 0 && (
                <span className="bg-red-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-bold">
                  {unpaidCount}
                </span>
              )}
            </div>
            <div className="divide-y divide-slate-100">
              {data.unpaid.slice(0, 3).map((inv) => (
                <div key={inv.id} className="px-5 py-3.5 flex gap-3">
                  <XCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {inv.students?.name} の月謝が未払いです
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      期日: {inv.due_date ?? "未設定"}
                    </p>
                  </div>
                </div>
              ))}
              {data.failed.slice(0, 2).map((inv) => (
                <div key={inv.id} className="px-5 py-3.5 flex gap-3">
                  <AlertCircle size={16} className="text-amber-400 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {inv.students?.name} の引き落としが失敗しました
                    </p>
                  </div>
                </div>
              ))}
              {unpaidCount === 0 && data.failed.length === 0 && (
                <div className="px-5 py-4 text-center">
                  <CheckCircle2 size={16} className="text-emerald-500 mx-auto mb-1" />
                  <p className="text-xs text-slate-400">アラートはありません</p>
                </div>
              )}
            </div>
          </div>

          {/* Reschedule requests */}
          <div className="bg-white rounded-xl border border-slate-200">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-slate-800">振替申請</h2>
              <span className="text-xs text-indigo-600 font-medium">{rescheduleRequests.length}件</span>
            </div>
            <Notice notice={failure ? { ok: false, text: failure } : null} />
            {rescheduleRequests.length === 0 ? (
              <div className="px-5 py-4 text-center text-xs text-slate-400">申請はありません</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {rescheduleRequests.map((r) => {
                  const studentName = r.students?.name ?? "—";
                  return (
                    <div key={r.id} className="px-5 py-3.5">
                      <div className="flex items-center justify-between mb-1.5">
                        <p className="text-sm font-medium text-slate-800">{studentName}</p>
                        <span className="text-xs bg-amber-50 text-amber-600 px-2 py-0.5 rounded-full">承認待ち</span>
                      </div>
                      <p className="text-xs text-slate-500">
                        {r.attendance && shortDate(r.attendance.lessons.date)} → {r.lessons ? `${shortDate(r.lessons.date)} ${r.lessons.classes?.name ?? ""}` : "振替先未定"}
                      </p>
                      {r.note && <p className="text-xs text-slate-400 mt-0.5">{r.note}</p>}
                      <div className="flex gap-2 mt-2.5">
                        <button onClick={() => respond(r.id, "approved")} className="flex-1 text-xs bg-indigo-600 text-white px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors flex items-center gap-1">
                            <CheckCircle2 size={12} />
                            承認
                          </button>
                        <button onClick={() => respond(r.id, "rejected")} className="flex-1 text-xs border border-slate-200 text-slate-600 px-3 py-1.5 rounded-lg hover:bg-slate-50 transition-colors flex items-center gap-1">
                            <XCircle size={12} />
                            却下
                          </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

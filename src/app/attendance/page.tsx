"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Check, X, ArrowLeftRight } from "lucide-react";
import { useStaff } from "@/components/AppShell";
import { Notice, primaryButton, Status } from "@/components/ui";
import { addDays, dayOfWeek, longDate, timeRange, ymd } from "@/lib/dates";
import { db, messageOf, must } from "@/lib/db";
import { useLoad } from "@/lib/useLoad";

type Mark = "present" | "absent" | "reschedule" | "none";
interface Person { id: string; name: string }
interface DayClass {
  id: string; name: string; start_time: string; end_time: string;
  class_enrollments: { left_at: string | null; students: (Person & { status: string }) | null }[];
  lessons: { id: string; attendance: { status: Mark; note: string | null; students: Person | null }[] }[];
}
const marks = {
  present: { label: "出席", icon: Check, class: "bg-emerald-100 text-emerald-600 border-emerald-200" },
  absent: { label: "欠席", icon: X, class: "bg-red-50 text-red-500 border-red-200" },
  reschedule: { label: "振替", icon: ArrowLeftRight, class: "bg-amber-50 text-amber-600 border-amber-200" },
};

export default function AttendancePage() {
  const today = ymd(new Date());
  const [date, setDate] = useState(today);
  const [classId, setClassId] = useState<string | null>(null);
  const { data, error, reload } = useLoad(async () => {
    const classes = await must<DayClass[]>(db.from("classes")
      .select("id, name, start_time, end_time, class_enrollments(left_at, students(id, name, status)), lessons(id, attendance(status, note, students(id, name)))")
      .eq("day_of_week", dayOfWeek(date)).eq("lessons.date", date).order("start_time"));
    // 承認済みの振替で、この日の授業に来る生徒
    const lessonIds = classes.flatMap((c) => c.lessons.map((l) => l.id));
    const guests = lessonIds.length
      ? await must<{ target_lesson_id: string; students: Person }[]>(db.from("reschedule_requests").select("target_lesson_id, students(id, name)").eq("status", "approved").in("target_lesson_id", lessonIds))
      : [];
    return { classes, guests };
  }, date);
  const current = data?.classes.find((c) => c.id === classId) ?? data?.classes[0];

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold text-slate-800">出欠管理</h1>
      <p className="text-slate-400 text-sm mt-1 mb-8">日次の出欠を記録します</p>
      <div className="flex items-center gap-4 mb-6">
        <div className="flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden">
          <button aria-label="前の日" onClick={() => setDate(addDays(date, -1))} className="p-2.5 hover:bg-slate-50 text-slate-500"><ChevronLeft size={18} /></button>
          <span className="px-4 py-2.5 text-sm font-semibold text-slate-800 border-x border-slate-200">{longDate(date)}</span>
          <button aria-label="次の日" onClick={() => setDate(addDays(date, 1))} className="p-2.5 hover:bg-slate-50 text-slate-500"><ChevronRight size={18} /></button>
        </div>
        <input type="date" aria-label="日付を選ぶ" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white text-slate-700" />
        <button onClick={() => setDate(today)} className="px-4 py-2.5 text-sm text-indigo-600 font-medium bg-indigo-50 rounded-lg hover:bg-indigo-100">今日</button>
      </div>
      {!data ? <Status error={error} /> : !current ? (
        <p className="bg-white rounded-xl border border-slate-200 px-6 py-12 text-center text-sm text-slate-400">この日の授業はありません</p>
      ) : (
        <>
          <div className="flex gap-2 mb-6 overflow-x-auto pb-1">
            {data.classes.map((c) => (
              <button key={c.id} onClick={() => setClassId(c.id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap border ${c.id === current.id ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>
                <span className="font-mono">{c.start_time.slice(0, 5)}</span><span>{c.name}</span>
              </button>
            ))}
          </div>
          <Sheet key={`${date}/${current.id}`} date={date} value={current} guests={data.guests.filter((g) => g.target_lesson_id === current.lessons[0]?.id).map((g) => g.students)} onSaved={reload} />
        </>
      )}
    </div>
  );
}

function Sheet({ date, value, guests, onSaved }: { date: string; value: DayClass; guests: Person[]; onSaved: () => Promise<void> }) {
  const { staff } = useStaff();
  const recorded = value.lessons[0]?.attendance ?? [];
  // 在籍中の受講者に、振替で来る生徒と、この日の記録が残っている生徒を足す
  const people = new Map<string, Person>();
  for (const e of value.class_enrollments) if (!e.left_at && e.students?.status === "active") people.set(e.students.id, e.students);
  for (const p of [...guests, ...recorded.map((a) => a.students)]) if (p) people.set(p.id, p);
  const guestIds = new Set(guests.map((g) => g.id));

  const [status, setStatus] = useState<Record<string, Mark>>(() => Object.fromEntries(recorded.flatMap((a) => (a.students ? [[a.students.id, a.status]] : []))));
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const count = (m: Mark) => Object.values(status).filter((s) => s === m).length;

  const save = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await must(db.from("lessons").upsert({ class_id: value.id, date, start_time: value.start_time, end_time: value.end_time }, { onConflict: "class_id,date", ignoreDuplicates: true }));
      const lesson = await must<{ id: string }>(db.from("lessons").select("id").eq("class_id", value.id).eq("date", date).single());
      // 変えた生徒だけを書く。保護者から届いた理由（note）はそのまま残る
      await must(db.from("attendance").upsert(
        [...changed].map((student_id) => ({ lesson_id: lesson.id, student_id, status: status[student_id] ?? "none", recorded_by: staff.id, updated_at: new Date().toISOString() })),
        { onConflict: "lesson_id,student_id" }));
      setChanged(new Set());
      setNotice({ ok: true, text: "出欠を保存しました" });
      await onSaved();
    } catch (e) { setNotice({ ok: false, text: `保存できませんでした: ${messageOf(e)}` }); }
    setSaving(false);
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
        <div><h2 className="font-semibold text-slate-800">{value.name}</h2><p className="text-xs text-slate-400 mt-0.5">{timeRange(value.start_time, value.end_time)} ／ {people.size}名</p></div>
        <p className="text-sm text-slate-600">出席 <b>{count("present")}</b>　欠席 <b>{count("absent")}</b>　振替 <b>{count("reschedule")}</b></p>
      </div>
      {people.size === 0 && <p className="px-6 py-10 text-center text-sm text-slate-400">受講中の生徒がいません</p>}
      <div className="divide-y divide-slate-100">
        {[...people.values()].map((p) => {
          const note = recorded.find((a) => a.students?.id === p.id)?.note;
          return (
            <div key={p.id} className="flex items-center px-6 py-4 gap-4">
              <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 font-bold text-sm shrink-0">{p.name[0]}</div>
              <p className="flex-1 text-sm font-medium text-slate-800">{p.name}{guestIds.has(p.id) && <span className="ml-2 text-xs text-amber-600">振替で参加</span>}{note && <span className="block text-xs font-normal text-slate-400">{note}</span>}</p>
              <div className="flex gap-2">
                {(Object.keys(marks) as (keyof typeof marks)[]).map((key) => {
                  const cfg = marks[key];
                  const active = status[p.id] === key;
                  return (
                    <button key={key} aria-pressed={active} onClick={() => {
                      // もう一度押すと未入力に戻る
                      setStatus({ ...status, [p.id]: active ? "none" : key });
                      setChanged(new Set(changed).add(p.id));
                      setNotice(null);
                    }} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${active ? cfg.class : "bg-white text-slate-400 border-slate-200 hover:border-slate-300"}`}>
                      <cfg.icon size={12} />{cfg.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-4">
        <Notice notice={notice} />
        <button onClick={save} disabled={saving || changed.size === 0} className={primaryButton}>{saving ? "保存中..." : "保存する"}</button>
      </div>
    </div>
  );
}

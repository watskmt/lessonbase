"use client";

import { useState } from "react";
import { Plus, Clock, Users } from "lucide-react";
import { useStaff } from "@/components/AppShell";
import { Field, inputClass, Modal, Notice, primaryButton, Status } from "@/components/ui";
import { timeRange } from "@/lib/dates";
import { db, messageOf, must } from "@/lib/db";
import { useLoad } from "@/lib/useLoad";
import { formatJpy, getDayLabel } from "@/lib/utils";

interface Class {
  id: string; name: string; day_of_week: number; start_time: string; end_time: string; capacity: number; monthly_fee: number; color: string | null;
  class_enrollments: { left_at: string | null; students: { id: string; name: string } | null }[];
}
const colors: Record<string, { label: string; class: string }> = {
  indigo: { label: "藍", class: "bg-indigo-100 text-indigo-700 border-indigo-200" },
  violet: { label: "すみれ", class: "bg-violet-100 text-violet-700 border-violet-200" },
  purple: { label: "紫", class: "bg-purple-100 text-purple-700 border-purple-200" },
  emerald: { label: "緑", class: "bg-emerald-100 text-emerald-700 border-emerald-200" },
  amber: { label: "黄", class: "bg-amber-100 text-amber-700 border-amber-200" },
};
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const members = (c: Class) => c.class_enrollments.filter((e) => !e.left_at);

export default function ClassesPage() {
  const { data: classes, error, reload } = useLoad(() => must<Class[]>(db.from("classes").select("*, class_enrollments(left_at, students(id, name))").order("start_time")));
  const [openId, setOpenId] = useState<string | null>(null);
  if (!classes) return <Status error={error} />;
  const open = classes.find((c) => c.id === openId);
  const done = () => { setOpenId(null); reload(); };

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">クラス管理</h1>
          <p className="text-slate-400 text-sm mt-1">全 {classes.length} クラス / 総定員 {classes.reduce((a, c) => a + c.capacity, 0)}名</p>
        </div>
        <button onClick={() => setOpenId("new")} className={primaryButton}><Plus size={16} />クラスを追加</button>
      </div>
      {classes.length === 0 && <p className="bg-white rounded-xl border border-slate-200 px-6 py-12 text-center text-sm text-slate-400">クラスはまだ登録されていません</p>}
      <div className="space-y-6">
        {WEEK.filter((d) => classes.some((c) => c.day_of_week === d)).map((d) => (
          <div key={d}>
            <h2 className="text-sm font-semibold text-slate-500 mb-3">{getDayLabel(d)}曜日</h2>
            <div className="grid grid-cols-2 gap-4">
              {classes.filter((c) => c.day_of_week === d).map((c) => {
                const n = members(c).length;
                const full = n >= c.capacity;
                return (
                  <div key={c.id} className="bg-white rounded-xl border border-slate-200 p-5">
                    <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${(colors[c.color ?? ""] ?? colors.indigo).class}`}>{c.name}</span>
                    <div className="flex items-center gap-4 my-4 text-sm text-slate-600">
                      <span className="flex items-center gap-1.5"><Clock size={14} className="text-slate-400" />{timeRange(c.start_time, c.end_time)}</span>
                      <span className="flex items-center gap-1.5"><Users size={14} className="text-slate-400" />{n} / {c.capacity}名</span>
                    </div>
                    <div className="mb-4">
                      <div className="flex justify-between text-xs text-slate-400 mb-1"><span>定員</span><span className={full ? "text-red-500 font-medium" : ""}>{full ? "満員" : `空き${c.capacity - n}名`}</span></div>
                      <div className="bg-slate-100 rounded-full h-2"><div className={`h-2 rounded-full ${full ? "bg-red-400" : "bg-indigo-500"}`} style={{ width: `${Math.min(100, (n / c.capacity) * 100)}%` }} /></div>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-800">{formatJpy(c.monthly_fee)}<span className="text-xs font-normal text-slate-400">/月</span></span>
                      <button onClick={() => setOpenId(c.id)} className="text-xs text-indigo-600 font-medium hover:underline">編集・生徒一覧</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {(openId === "new" || open) && (
        <Modal title={open ? open.name : "クラスを追加"} onClose={() => setOpenId(null)}><ClassForm key={openId} value={open} onDone={done} /></Modal>
      )}
    </div>
  );
}

function ClassForm({ value, onDone }: { value?: Class; onDone: () => void }) {
  const { staff } = useStaff();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try { await action(); } catch (e) { setNotice({ ok: false, text: messageOf(e) }); }
    setBusy(false);
  };
  const save = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    run(async () => {
      if (f.start_time >= f.end_time) throw new Error("終了時刻は開始時刻より後にしてください");
      const row = { name: f.name.trim(), day_of_week: Number(f.day_of_week), start_time: f.start_time, end_time: f.end_time, capacity: Number(f.capacity), monthly_fee: Number(f.monthly_fee), color: f.color };
      if (value) await must(db.from("classes").update(row).eq("id", value.id).select("id").single());
      else await must(db.from("classes").insert({ ...row, studio_id: staff.studio_id }));
      onDone();
    });
  };
  // 出欠の記録ごと消えるので、受講者も授業の記録もないクラスだけ削除できる
  const remove = () => run(async () => {
    if (members(value!).length) throw new Error("受講中の生徒がいるため削除できません。先に生徒の受講クラスから外してください");
    const lessons = await must<unknown[]>(db.from("lessons").select("id").eq("class_id", value!.id).limit(1));
    if (lessons.length) throw new Error("出欠の記録があるため削除できません");
    if (!confirm(`「${value!.name}」を削除しますか？ 元に戻せません。`)) return;
    await must(db.from("classes").delete().eq("id", value!.id));
    onDone();
  });

  return (
    <form onSubmit={save} className="space-y-5">
      <div className="grid grid-cols-2 gap-4">
        <Field label="クラス名 *" className="col-span-2"><input name="name" required maxLength={100} defaultValue={value?.name} className={inputClass} /></Field>
        <Field label="曜日"><select name="day_of_week" defaultValue={value?.day_of_week ?? 1} className={inputClass}>{WEEK.map((d) => <option key={d} value={d}>{getDayLabel(d)}曜日</option>)}</select></Field>
        <Field label="色"><select name="color" defaultValue={value?.color ?? "indigo"} className={inputClass}>{Object.entries(colors).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</select></Field>
        <Field label="開始 *"><input name="start_time" type="time" required defaultValue={value?.start_time.slice(0, 5)} className={inputClass} /></Field>
        <Field label="終了 *"><input name="end_time" type="time" required defaultValue={value?.end_time.slice(0, 5)} className={inputClass} /></Field>
        <Field label="定員 *"><input name="capacity" type="number" min={1} max={999} required defaultValue={value?.capacity ?? 8} className={inputClass} /></Field>
        <Field label="月謝（円） *"><input name="monthly_fee" type="number" min={0} max={9999999} required defaultValue={value?.monthly_fee} className={inputClass} /></Field>
      </div>
      {value && (
        <div>
          <p className="text-xs font-medium text-slate-500 mb-1.5">受講中の生徒</p>
          <p className="text-sm text-slate-700">{members(value).map((e) => e.students?.name).join("、") || "いません"}</p>
        </div>
      )}
      <Notice notice={notice} />
      <div className="flex gap-3">
        {value && <button type="button" disabled={busy} onClick={remove} className="px-5 py-2.5 rounded-lg text-sm font-medium text-red-600 border border-red-200 hover:bg-red-50 disabled:opacity-50">削除</button>}
        <button type="submit" disabled={busy} className={`${primaryButton} flex-1`}>{value ? "変更を保存" : "追加する"}</button>
      </div>
    </form>
  );
}

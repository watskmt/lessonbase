"use client";

import { useState } from "react";
import { useStaff } from "@/components/AppShell";
import { Field, inputClass, Notice, primaryButton } from "@/components/ui";
import { db, messageOf, must } from "@/lib/db";
import { timeRange } from "@/lib/dates";
import { getDayLabel } from "@/lib/utils";

export interface ClassOption { id: string; name: string; day_of_week: number; start_time: string; end_time: string }
export interface Guardian { id: string; name: string; email: string; phone: string | null; relationship: string; auth_id: string | null; invite_token: string | null; payjp_customer_id: string | null }
export interface Student {
  id: string; name: string; kana: string | null; birth_date: string | null; notes: string | null;
  status: "active" | "suspended" | "withdrawn"; created_at: string;
  guardians: Guardian[];
  class_enrollments: { class_id: string; left_at: string | null; classes: { name: string } | null }[];
  invoices: { status: string; type: string; billing_periods: { year: number; month: number } | null }[];
}
export const statusLabels = { active: "在籍", suspended: "休会", withdrawn: "退会" } as const;
export const enrolled = (s: Student) => s.class_enrollments.filter((e) => !e.left_at);

/** 生徒と保護者の登録・編集。保存すると受講クラスも選んだ内容にそろえる */
export function StudentForm({ student, classes, onSaved }: { student?: Student; classes: ClassOption[]; onSaved: () => void }) {
  const { staff } = useStaff();
  const guardian = student?.guardians[0];
  const [selected, setSelected] = useState(() => new Set(student ? enrolled(student).map((e) => e.class_id) : []));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "").trim() || null;
    setSaving(true);
    setNotice(null);
    let createdId: string | null = null;
    try {
      const status = text("status") ?? "active";
      const fields = { name: text("name"), kana: text("kana"), birth_date: text("birth_date"), notes: text("notes"), status };
      if (student) await must(db.from("students").update(fields).eq("id", student.id).select("id").single());
      else createdId = (await must<{ id: string }>(db.from("students").insert({ ...fields, studio_id: staff.studio_id }).select("id").single())).id;
      const studentId = student?.id ?? createdId!;

      const contact = { name: text("guardian_name"), phone: text("guardian_phone"), relationship: text("guardian_relationship") ?? "保護者" };
      const email = text("guardian_email")?.toLowerCase();
      if (guardian) await must(db.from("guardians").update({ ...contact, ...(!guardian.auth_id && { email }) }).eq("id", guardian.id).select("id").single());
      else await must(db.from("guardians").insert({ ...contact, email, student_id: studentId }));

      // 退会した生徒はどのクラスにも残さない
      const wanted = status === "withdrawn" ? new Set<string>() : selected;
      const before = student ? enrolled(student).map((e) => e.class_id) : [];
      const added = [...wanted].filter((id) => !before.includes(id));
      const removed = before.filter((id) => !wanted.has(id));
      if (added.length) {
        await must(db.from("class_enrollments").upsert(
          added.map((class_id) => ({ class_id, student_id: studentId, left_at: null, enrolled_at: new Date().toISOString() })),
          { onConflict: "class_id,student_id" }));
      }
      if (removed.length) {
        await must(db.from("class_enrollments").update({ left_at: new Date().toISOString() }).eq("student_id", studentId).in("class_id", removed));
      }
      onSaved();
    } catch (err) {
      // 途中で失敗した新規登録は残さない
      if (createdId) await db.from("students").delete().eq("id", createdId);
      setNotice({ ok: false, text: `保存できませんでした: ${messageOf(err)}` });
    }
    setSaving(false);
  };

  return (
    <form onSubmit={save} className="space-y-5">
      <div className="grid grid-cols-2 gap-4">
        <Field label="生徒名 *"><input name="name" required maxLength={100} defaultValue={student?.name} className={inputClass} /></Field>
        <Field label="フリガナ"><input name="kana" maxLength={100} defaultValue={student?.kana ?? ""} className={inputClass} /></Field>
        <Field label="生年月日"><input name="birth_date" type="date" defaultValue={student?.birth_date ?? ""} className={inputClass} /></Field>
        <Field label="ステータス">
          <select name="status" defaultValue={student?.status ?? "active"} className={inputClass}>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
      </div>

      <fieldset>
        <legend className="text-xs font-medium text-slate-500 mb-1.5">受講クラス</legend>
        {classes.length === 0 && <p className="text-xs text-slate-400">クラスがまだありません。クラス管理で追加できます。</p>}
        <div className="grid grid-cols-2 gap-2">
          {classes.map((c) => (
            <label key={c.id} className="flex items-center gap-2 border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700">
              <input type="checkbox" checked={selected.has(c.id)} onChange={(e) => {
                const next = new Set(selected);
                if (e.target.checked) next.add(c.id); else next.delete(c.id);
                setSelected(next);
              }} />
              <span>{c.name}<span className="block text-xs text-slate-400">{getDayLabel(c.day_of_week)} {timeRange(c.start_time, c.end_time)}</span></span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-4">
        <Field label="保護者名 *"><input name="guardian_name" required maxLength={100} defaultValue={guardian?.name} className={inputClass} /></Field>
        <Field label="続柄"><input name="guardian_relationship" maxLength={20} defaultValue={guardian?.relationship ?? "母"} className={inputClass} /></Field>
        <Field label={guardian?.auth_id ? "メール（ポータル登録済みのため変更不可）" : "保護者のメール *"}>
          <input name="guardian_email" type="email" required maxLength={200} disabled={!!guardian?.auth_id} defaultValue={guardian?.email} className={`${inputClass} disabled:bg-slate-50 disabled:text-slate-400`} />
        </Field>
        <Field label="電話番号"><input name="guardian_phone" type="tel" maxLength={30} defaultValue={guardian?.phone ?? ""} className={inputClass} /></Field>
      </div>

      <Field label="備考"><textarea name="notes" rows={3} maxLength={2000} defaultValue={student?.notes ?? ""} className={inputClass} /></Field>
      <Notice notice={notice} />
      <button type="submit" disabled={saving} className={`${primaryButton} w-full`}>{saving ? "保存中..." : student ? "変更を保存" : "登録する"}</button>
    </form>
  );
}

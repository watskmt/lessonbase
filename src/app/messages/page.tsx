"use client";

import { useState } from "react";
import { Send, Users, Trash2 } from "lucide-react";
import { useStaff } from "@/components/AppShell";
import { Field, inputClass, Notice, primaryButton, secondaryButton, Status } from "@/components/ui";
import { api, db, messageOf, must } from "@/lib/db";
import { useLoad } from "@/lib/useLoad";

interface Message { id: string; title: string; body: string; target_type: string; target_id: string | null; created_at: string }
interface Template { id: string; name: string; title: string; body: string }
interface Target { id: string; name: string; status: string; guardians: { auth_id: string | null }[]; class_enrollments: { class_id: string; left_at: string | null }[] }

export default function MessagesPage() {
  const { staff } = useStaff();
  const { data, error, reload } = useLoad(async () => {
    const [messages, templates, classes, students, reads] = await Promise.all([
      must<Message[]>(db.from("messages").select("*").order("created_at", { ascending: false }).limit(100)),
      must<Template[]>(db.from("message_templates").select("id, name, title, body").order("created_at")),
      must<{ id: string; name: string }[]>(db.from("classes").select("id, name").order("day_of_week").order("start_time")),
      must<Target[]>(db.from("students").select("id, name, status, guardians(auth_id), class_enrollments(class_id, left_at)").order("kana")),
      api<Record<string, number>>("messages/reads").catch(() => null),
    ]);
    return { messages, templates, classes, students: students.filter((s) => s.status !== "withdrawn"), reads };
  });
  const [target, setTarget] = useState("all");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  if (!data) return <Status error={error} />;

  /** 宛先のうち、ポータルに登録済みで連絡が届く保護者の人数 */
  const reach = (type: string, id: string | null) => data.students
    .filter((s) => type === "all" || (type === "individual" ? s.id === id : s.class_enrollments.some((e) => !e.left_at && e.class_id === id)))
    .reduce((n, s) => n + s.guardians.filter((g) => g.auth_id).length, 0);
  const nameOf = (type: string, id: string | null) =>
    type === "all" ? "全員" : (type === "class" ? data.classes : data.students).find((x) => x.id === id)?.name ?? "（削除済み）";
  const [type, id = null] = target.split(":");

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try { await action(); } catch (e) { setNotice({ ok: false, text: messageOf(e) }); }
    setBusy(false);
  };
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirm(`${nameOf(type, id)}（ポータル登録済みの保護者 ${reach(type, id)}名）に送りますか？`)) return;
    run(async () => {
      const m = await must<{ id: string }>(db.from("messages").insert({ studio_id: staff.studio_id, sender_id: staff.id, title: title.trim(), body: body.trim(), target_type: type, target_id: id }).select("id").single());
      setTitle("");
      setBody("");
      try {
        const { sent } = await api<{ sent: number }>("messages/notify", { messageId: m.id });
        setNotice({ ok: true, text: `ポータルに掲載し、${sent}名にメールで知らせました` });
      } catch (e) { setNotice({ ok: false, text: `ポータルには掲載しましたが、メールを送れませんでした: ${messageOf(e)}` }); }
      await reload();
    });
  };
  const saveTemplate = () => {
    const name = prompt("テンプレートの名前", title)?.trim();
    if (name) run(async () => {
      await must(db.from("message_templates").insert({ studio_id: staff.studio_id, name, title: title.trim(), body: body.trim() }));
      setNotice({ ok: true, text: "テンプレートを保存しました" });
      await reload();
    });
  };
  const removeTemplate = (t: Template) => {
    if (confirm(`テンプレート「${t.name}」を削除しますか？`)) run(async () => { await must(db.from("message_templates").delete().eq("id", t.id)); await reload(); });
  };

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold text-slate-800">連絡</h1>
      <p className="text-slate-400 text-sm mt-1 mb-8">保護者への一斉・個別連絡</p>
      <div className="grid grid-cols-3 gap-6 items-start">
        <div className="col-span-2 space-y-4">
          {data.messages.length === 0 && <p className="bg-white rounded-xl border border-slate-200 px-6 py-12 text-center text-sm text-slate-400">送った連絡はまだありません</p>}
          {data.messages.map((m) => {
            const total = reach(m.target_type, m.target_id);
            const read = data.reads?.[m.id] ?? 0;
            return (
              <details key={m.id} className="group bg-white rounded-xl border border-slate-200 p-5">
                <summary className="cursor-pointer list-none">
                  <p className="font-semibold text-slate-800 text-sm">{m.title}</p>
                  <p className="flex items-center gap-3 mt-1 text-xs text-slate-400"><span className="flex items-center gap-1"><Users size={12} />{nameOf(m.target_type, m.target_id)}</span>{new Date(m.created_at).toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" })}</p>
                  <p className="text-xs text-slate-500 leading-relaxed line-clamp-2 mt-3 group-open:hidden">{m.body}</p>
                  <p className="text-xs text-slate-500 mt-3">{data.reads ? <>既読 <b>{read}</b> / {Math.max(total, read)}名</> : "既読数を読み込めませんでした"}</p>
                </summary>
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line my-3">{m.body}</p>
              </details>
            );
          })}
        </div>
        <div className="space-y-6">
          <form onSubmit={send} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h2 className="font-semibold text-slate-800">新しい連絡</h2>
            <Field label="送信先">
              <select value={target} onChange={(e) => setTarget(e.target.value)} className={inputClass}>
                <option value="all">全員</option>
                <optgroup label="クラス">{data.classes.map((c) => <option key={c.id} value={`class:${c.id}`}>{c.name}</option>)}</optgroup>
                <optgroup label="生徒">{data.students.map((s) => <option key={s.id} value={`individual:${s.id}`}>{s.name}</option>)}</optgroup>
              </select>
            </Field>
            <p className="text-xs text-slate-400">届く保護者: {reach(type, id)}名（ポータル登録済みの人）</p>
            <Field label="件名"><input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} /></Field>
            <Field label="本文"><textarea required rows={6} maxLength={10000} value={body} onChange={(e) => setBody(e.target.value)} className={inputClass} /></Field>
            <Notice notice={notice} />
            <button type="submit" disabled={busy} className={`${primaryButton} w-full`}><Send size={14} />送信する</button>
            <button type="button" disabled={busy || !title.trim() || !body.trim()} onClick={saveTemplate} className={`${secondaryButton} w-full`}>テンプレートに保存</button>
          </form>
          <div className="bg-white rounded-xl border border-slate-200">
            <h2 className="px-5 py-4 border-b border-slate-100 font-semibold text-slate-800">テンプレート</h2>
            {data.templates.length === 0 && <p className="px-5 py-4 text-xs text-slate-400">件名と本文を書いて「テンプレートに保存」を押すと、ここから呼び出せます。</p>}
            <div className="divide-y divide-slate-100">
              {data.templates.map((t) => (
                <div key={t.id} className="flex items-center">
                  <button onClick={() => { setTitle(t.title); setBody(t.body); }} className="flex-1 text-left px-5 py-3 text-sm text-slate-700 hover:bg-slate-50">{t.name}</button>
                  <button aria-label={`${t.name}を削除`} onClick={() => removeTemplate(t)} className="p-3 text-slate-300 hover:text-red-500"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

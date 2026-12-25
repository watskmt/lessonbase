"use client";

import { useState } from "react";
import { usePortal, type Slot } from "@/components/portal/PortalShell";
import { Notice } from "@/components/ui";
import { shortDate, timeRange } from "@/lib/dates";
import { api, messageOf } from "@/lib/db";
import { CalendarDays, ChevronRight, CheckCircle2, ArrowLeftRight } from "lucide-react";

type Step = "select" | "reason" | "reschedule" | "done";

export default function PortalAttendancePage() {
  const { portal: { upcoming, slots }, reload } = usePortal();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [step, setStep] = useState<Step>("select");
  const [selectedLesson, setSelectedLesson] = useState<Slot | null>(null);
  const [reason, setReason] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [wantReschedule, setWantReschedule] = useState<boolean | null>(null);

  const submit = async (target: Slot | null) => {
    if (!selectedLesson) return;
    setBusy(true);
    setFailure("");
    const pick = (s: Slot) => ({ classId: s.classId, date: s.date });
    try {
      await api("portal/absence", { lesson: pick(selectedLesson), target: target && pick(target), reason, note });
      setWantReschedule(!!target);
      setStep("done");
      await reload();
    } catch (e) { setFailure(messageOf(e)); }
    setBusy(false);
  };

  if (step === "done") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center space-y-4">
        <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center">
          <CheckCircle2 size={32} className="text-emerald-600" />
        </div>
        <div>
          <p className="text-xl font-bold text-slate-800">連絡が完了しました</p>
          <p className="text-slate-400 text-sm mt-1">
            {wantReschedule ? "振替申請も送信しました。先生の承認をお待ちください。" : "欠席連絡を送信しました。"}
          </p>
        </div>
        <button
          onClick={() => { setStep("select"); setSelectedLesson(null); setReason(""); setNote(""); setSelectedSlot(null); setWantReschedule(null); }}
          className="mt-4 text-sm text-indigo-600 font-medium underline"
        >
          続けて連絡する
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-800">欠席連絡</h1>
        <p className="text-slate-400 text-sm mt-0.5">お休みする授業を選択してください</p>
      </div>

      <Notice notice={failure ? { ok: false, text: failure } : null} />

      {/* Step 1: 授業を選ぶ */}
      {step === "select" && (
        <div className="space-y-3">
          {upcoming.length === 0 && <p className="text-sm text-slate-400">3週間以内の授業はありません</p>}
          {upcoming.map((lesson) => (
            <button
              key={lesson.classId + lesson.date}
              onClick={() => { setSelectedLesson(lesson); setStep("reason"); }}
              className={`w-full bg-white rounded-2xl border p-4 flex items-center gap-4 text-left transition-colors hover:border-indigo-300 border-slate-200`}
            >
              <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center shrink-0">
                <CalendarDays size={18} className="text-indigo-600" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-slate-800 text-sm">{shortDate(lesson.date)}{lesson.told && <span className="ml-2 text-xs font-normal text-amber-600">連絡済み</span>}</p>
                <p className="text-xs text-slate-400 mt-0.5">{lesson.name}　{timeRange(lesson.start_time, lesson.end_time)}</p>
              </div>
              <ChevronRight size={16} className="text-slate-400" />
            </button>
          ))}
        </div>
      )}

      {/* Step 2: 理由を入力 */}
      {step === "reason" && (
        <div className="space-y-4">
          <div className="bg-indigo-50 rounded-xl px-4 py-3">
            <p className="text-xs text-indigo-500">選択した授業</p>
            <p className="text-sm font-semibold text-indigo-800 mt-0.5">
              {selectedLesson && `${shortDate(selectedLesson.date)} ${selectedLesson.name}`}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-500 block mb-2">欠席理由</label>
              <div className="grid grid-cols-2 gap-2">
                {["体調不良", "学校行事", "家庭の事情", "その他"].map((r) => (
                  <button
                    key={r}
                    onClick={() => setReason(r)}
                    className={`py-2.5 rounded-xl text-sm font-medium border transition-colors ${reason === r ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-600 border-slate-200 hover:border-indigo-300"}`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 block mb-2">備考（任意）</label>
              <textarea
                rows={3}
                maxLength={400}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="詳細があればご記入ください..."
                className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-500 block mb-2">振替授業を希望しますか？</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setStep("reschedule")}
                  className="py-3 rounded-xl text-sm font-medium border border-slate-200 text-slate-700 hover:border-indigo-300 flex items-center justify-center gap-2"
                >
                  <ArrowLeftRight size={14} />
                  希望する
                </button>
                <button
                  disabled={busy}
                  onClick={() => submit(null)}
                  className="py-3 rounded-xl text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 flex items-center justify-center gap-2"
                >
                  欠席のみ連絡
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 3: 振替コマを選ぶ */}
      {step === "reschedule" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-800">振替授業を選択</h2>
            <p className="text-xs text-slate-400 mt-0.5">振替可能なコマを選んでください</p>
          </div>

          {slots.length === 0 && <p className="text-sm text-slate-400">空きのある振替先がありません。欠席のみご連絡ください。</p>}
          {slots.map((slot) => (
            <button
              key={slot.classId + slot.date}
              onClick={() => setSelectedSlot(slot)}
              className={`w-full bg-white rounded-2xl border p-4 flex items-center gap-4 text-left transition-colors ${selectedSlot === slot ? "border-indigo-500 bg-indigo-50" : "border-slate-200 hover:border-indigo-300"}`}
            >
              <div className={`w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center ${selectedSlot === slot ? "border-indigo-600 bg-indigo-600" : "border-slate-300"}`}>
                {selectedSlot === slot && <div className="w-2 h-2 bg-white rounded-full" />}
              </div>
              <div>
                <p className="font-semibold text-slate-800 text-sm">{shortDate(slot.date)}　{timeRange(slot.start_time, slot.end_time)}</p>
                <p className="text-xs text-slate-400 mt-0.5">{slot.name}</p>
              </div>
            </button>
          ))}

          <button
            disabled={!selectedSlot || busy}
            onClick={() => submit(selectedSlot)}
            className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-semibold text-sm disabled:opacity-40 disabled:cursor-not-allowed hover:bg-indigo-700 transition-colors"
          >
            振替申請を送信する
          </button>
          <button onClick={() => { setSelectedSlot(null); setStep("reason"); }} className="w-full text-sm text-slate-500">戻る</button>
        </div>
      )}
    </div>
  );
}

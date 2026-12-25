"use client";

import { createContext, useContext } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { GraduationCap } from "lucide-react";
import { Status } from "@/components/ui";
import { api, db } from "@/lib/db";
import { useLoad } from "@/lib/useLoad";

export interface Slot { classId: string; date: string; name: string; start_time: string; end_time: string; told?: boolean }
/** GET /api/portal が返す、ログイン中の保護者の生徒の情報 */
export interface Portal {
  guardian: { name: string; hasCard: boolean };
  studio: { name: string; publicKey: string | null };
  student: { name: string; status: string; classes: { id: string; name: string; day_of_week: number; start_time: string; end_time: string }[] };
  history: { status: string; date: string; name: string }[];
  messages: { id: string; title: string; body: string; created_at: string; isRead: boolean }[];
  invoices: { id: string; amount: number; description: string; status: string; due_date: string | null; paid_at: string | null; billing_periods: { year: number; month: number } | null }[];
  upcoming: Slot[];
  slots: Slot[];
}
const PortalContext = createContext<{ portal: Portal; reload: () => Promise<void> } | null>(null);
export const usePortal = () => useContext(PortalContext)!;

export default function PortalShell({ children }: { children: React.ReactNode }) {
  return usePathname() === "/portal/login" ? children : <SignedIn>{children}</SignedIn>;
}

function SignedIn({ children }: { children: React.ReactNode }) {
  const { data: portal, error, reload } = useLoad(async () => {
    const { data: { session } } = await db.auth.getSession();
    if (!session) { location.replace("/portal/login"); return undefined; }
    return api<Portal>("portal");
  });

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top nav */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 bg-indigo-600 rounded-lg flex items-center justify-center">
              <GraduationCap size={15} className="text-white" />
            </div>
            <span className="font-bold text-slate-800 text-base">Lessonbase</span>
            <span className="text-slate-300 mx-1">|</span>
            <span className="text-sm text-slate-500">{portal?.studio.name}</span>
          </div>
          <button onClick={async () => { await db.auth.signOut(); location.href = "/portal/login"; }} className="text-xs text-slate-500 hover:text-slate-800">ログアウト</button>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-2xl mx-auto px-4 py-6">
        {portal ? <PortalContext.Provider value={{ portal, reload }}>{children}</PortalContext.Provider> : <Status error={error} />}
      </main>

      {/* Bottom nav */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200">
        <div className="max-w-2xl mx-auto flex">
          {[
            { href: "/portal", label: "ホーム", icon: "🏠" },
            { href: "/portal/attendance", label: "出欠連絡", icon: "📋" },
            { href: "/portal/billing", label: "支払い", icon: "💳" },
            { href: "/portal/messages", label: "お知らせ", icon: "🔔" },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex-1 flex flex-col items-center gap-1 py-3 text-slate-500 hover:text-indigo-600 transition-colors"
            >
              <span className="text-xl">{item.icon}</span>
              <span className="text-xs">{item.label}</span>
            </Link>
          ))}
        </div>
      </nav>

      {/* Bottom nav spacer */}
      <div className="h-20" />
    </div>
  );
}

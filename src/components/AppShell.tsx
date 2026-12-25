"use client";

import { createContext, useContext, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import { Status } from "@/components/ui";
import { db, must } from "@/lib/db";
import { useLoad } from "@/lib/useLoad";

export interface Staff {
  id: string;
  name: string;
  role: string;
  studio_id: string;
  studios: { id: string; name: string; type: string; phone: string | null; email: string | null; address: string | null; billing_day: number };
}
const StaffContext = createContext<{ staff: Staff; reloadStaff: () => Promise<void> } | null>(null);
export const useStaff = () => useContext(StaffContext)!;

/** ログイン中の教室スタッフ。未ログインやスタッフ以外なら null */
export async function loadStaff(): Promise<Staff | null> {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return null;
  return must<Staff | null>(db
    .from("studio_users")
    .select("id, name, role, studio_id, studios(id, name, type, phone, email, address, billing_day)")
    .eq("auth_id", session.user.id)
    .maybeSingle());
}

const STAFF_ROUTES = ["/", "/students", "/classes", "/attendance", "/billing", "/messages", "/settings"];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const isStaff = STAFF_ROUTES.some((r) => path === r || (r !== "/" && path.startsWith(`${r}/`)));
  return isStaff ? <StaffShell>{children}</StaffShell> : <main className="flex-1 overflow-auto">{children}</main>;
}

function StaffShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data: staff, error, reload } = useLoad(loadStaff);
  useEffect(() => { if (staff === null) router.replace("/login"); }, [staff, router]);
  if (!staff) return <main className="flex-1"><Status error={error} /></main>;
  return (
    <StaffContext.Provider value={{ staff, reloadStaff: reload }}>
      <Sidebar />
      <main className="flex-1 overflow-auto">{children}</main>
    </StaffContext.Provider>
  );
}

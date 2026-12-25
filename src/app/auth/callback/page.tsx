"use client";

import { useEffect } from "react";
import { loadStaff } from "@/components/AppShell";
import { Status } from "@/components/ui";
import { api } from "@/lib/db";

/** 確認メールやログインリンクの戻り先。スタッフは管理画面、保護者はポータルへ */
export default function AuthCallbackPage() {
  useEffect(() => {
    (async () => {
      if (await loadStaff()) return location.replace("/");
      await api("portal/link", {});
      location.replace("/portal");
    })().catch(() => location.replace("/login?error=auth"));
  }, []);
  return <Status />;
}

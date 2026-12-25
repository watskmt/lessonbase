import { createClient } from "@/lib/supabase/server";

/** ログイン中の教室スタッフの所属教室。スタッフでなければ null */
export async function getStaffStudioId(): Promise<string | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("studio_users")
    .select("studio_id")
    .eq("auth_id", user.id)
    .maybeSingle();
  return data?.studio_id ?? null;
}

import { NextRequest, NextResponse } from "next/server";
import { sendEmail } from "@/lib/email/sender";
import { guardianInviteEmail } from "@/lib/email/templates";
import { createServerClient } from "@supabase/ssr";
import { getStaffStudioId } from "@/lib/api-auth";

function createServiceClient() {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { cookies: { getAll: () => [], setAll: () => {} } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const staffStudioId = await getStaffStudioId();
    if (!staffStudioId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { guardianEmail, guardianName, studentName, inviteToken, studioName } = await req.json();

    // 自分の教室の保護者にだけ送れる
    const supabase = createServiceClient();
    const { data: guardian } = await supabase
      .from("guardians")
      .select("id, students!inner(studio_id)")
      .eq("email", guardianEmail)
      .eq("invite_token", inviteToken)
      .eq("students.studio_id", staffStudioId)
      .maybeSingle();
    if (!guardian) return NextResponse.json({ error: "Guardian not found" }, { status: 404 });

    const studio = studioName ?? "習い事教室";
    const inviteUrl = `${process.env.NEXT_PUBLIC_APP_URL}/portal/login?invite_token=${inviteToken}`;

    const { subject, html } = guardianInviteEmail({
      guardianName,
      studentName,
      studioName: studio,
      inviteUrl,
    });

    await sendEmail({ to: guardianEmail, subject, html });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("invite error:", err);
    return NextResponse.json({ error: "Failed to send invite" }, { status: 500 });
  }
}

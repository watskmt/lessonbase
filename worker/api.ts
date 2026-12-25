// 秘密の鍵が必要な処理だけを行う API。
// スタッフ画面のデータはブラウザが Supabase から直接読む（範囲は RLS が決める）。
// 保護者用のデータは RLS に頼らず、ここで本人の生徒の分だけに絞って返す。
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { addDays, dayOfWeek } from "../src/lib/dates";
import { guardianInviteEmail, messageNotificationEmail, paymentReminderEmail } from "../src/lib/email/templates";
import { generateInviteToken } from "../src/lib/utils";
import { payjp, PayjpError, sendEmails } from "./services";

export interface Env {
  APP_URL: string;
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY: string;
  RESEND_API_KEY: string;
  PAYJP_WEBHOOK_SECRET?: string;
  RESEND_URL?: string; // テスト用
  PAYJP_URL?: string; // テスト用
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type Body = Record<string, unknown>;

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const fail = (status: number, message: string): never => { throw new HttpError(status, message); };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const now = () => new Date().toISOString();
const todayJst = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const str = (body: Body, key: string, max = 200): string => {
  const v = body[key];
  if (typeof v !== "string" || !v.trim() || v.length > max) return fail(400, `${key} が正しくありません`);
  return v.trim();
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function must<T = any>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as T;
}

class Api {
  constructor(private env: Env, private db: SupabaseClient, private request: Request, private body: Body) {}

  // ===== だれが呼んでいるか =====
  private async user() {
    const token = this.request.headers.get("Authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return fail(401, "ログインしてください");
    const { data: { user } } = await this.db.auth.getUser(token);
    return user ?? fail(401, "ログインしてください");
  }
  private async staff(): Promise<{ id: string; studio_id: string; role: string }> {
    const user = await this.user();
    return await must(this.db.from("studio_users").select("id, studio_id, role").eq("auth_id", user.id).maybeSingle())
      ?? fail(403, "教室のスタッフだけが使えます");
  }
  private async guardian(): Promise<Row> {
    const user = await this.user();
    return await must(this.db.from("guardians")
      .select("id, name, email, student_id, payjp_customer_id, students(id, name, status, studio_id, class_enrollments(class_id, left_at, classes(id, name, day_of_week, start_time, end_time)))")
      .eq("auth_id", user.id).maybeSingle()) ?? fail(403, "保護者として登録されていません");
  }

  // ===== 教室の登録 =====
  async setupStudio() {
    const [authId, name, email, studioName, studioType] = ["authId", "name", "email", "studioName", "studioType"].map((k) => str(this.body, k)) as [string, string, string, string, string];
    // 今登録したばかりの、教室をまだ持たない本人の ID だけを受け付ける
    const { data: { user } } = await this.db.auth.admin.getUserById(authId);
    if (!user || Date.now() - Date.parse(user.created_at) > 3600_000 || user.email?.toLowerCase() !== email.toLowerCase()) return fail(401, "登録を確認できませんでした");
    if (await must(this.db.from("studio_users").select("id").eq("auth_id", authId).maybeSingle())) return fail(409, "教室は登録済みです");
    const studio = await must(this.db.from("studios").insert({ name: studioName, type: studioType, email, billing_day: 1 }).select("id").single());
    const { error } = await this.db.from("studio_users").insert({ studio_id: studio.id, auth_id: authId, name, email, role: "owner" });
    if (error) {
      await this.db.from("studios").delete().eq("id", studio.id);
      throw new Error(error.message);
    }
    return json({ studioId: studio.id });
  }

  // ===== メール =====
  async invite() {
    const staff = await this.staff();
    const g = await must(this.db.from("guardians")
      .select("id, name, email, auth_id, invite_token, students!inner(name, studio_id, studios(name))")
      .eq("id", str(this.body, "guardianId")).eq("students.studio_id", staff.studio_id).maybeSingle());
    if (!g) return fail(404, "保護者が見つかりません");
    if (g.auth_id) return fail(409, "すでに登録済みです");
    await sendEmails(this.env, [{ to: g.email, ...guardianInviteEmail({
      guardianName: g.name, studentName: g.students.name, studioName: g.students.studios.name, inviteUrl: `${this.env.APP_URL}/portal/login`,
    }) }]);
    await must(this.db.from("guardians").update({ invite_token: g.invite_token ?? generateInviteToken() }).eq("id", g.id));
    return json({ ok: true });
  }

  /** 連絡の宛先になる保護者（ポータルに登録済みの人だけ） */
  private async recipients(message: Row): Promise<Row[]> {
    const guardians = await must<Row[]>(this.db.from("guardians")
      .select("id, name, email, student_id, students!inner(studio_id, status, class_enrollments(class_id, left_at))")
      .eq("students.studio_id", message.studio_id).neq("students.status", "withdrawn").not("auth_id", "is", null));
    return guardians.filter((g) => isTarget(message, g.student_id, g.students.class_enrollments));
  }
  async notify() {
    const staff = await this.staff();
    const message = await must(this.db.from("messages").select("*, studios(name)")
      .eq("id", str(this.body, "messageId")).eq("studio_id", staff.studio_id).maybeSingle());
    if (!message) return fail(404, "連絡が見つかりません");
    const to = await this.recipients(message);
    await sendEmails(this.env, to.map((g) => ({ to: g.email, ...messageNotificationEmail({
      guardianName: g.name, studioName: message.studios.name, messageTitle: message.title,
      messagePreview: message.body.length > 100 ? `${message.body.slice(0, 100)}…` : message.body,
      portalUrl: `${this.env.APP_URL}/portal/messages`,
    }) })));
    return json({ sent: to.length });
  }
  async reads() {
    const staff = await this.staff();
    const rows = await must<Row[]>(this.db.from("message_reads").select("message_id, messages!inner(studio_id)").eq("messages.studio_id", staff.studio_id).limit(10000));
    const counts: Record<string, number> = {};
    for (const r of rows) counts[r.message_id] = (counts[r.message_id] ?? 0) + 1;
    return json(counts);
  }
  async remind() {
    const staff = await this.staff();
    const inv = await must(this.db.from("invoices")
      .select("id, amount, status, due_date, students(name), guardians(name, email), billing_periods(year, month)")
      .eq("id", str(this.body, "invoiceId")).eq("studio_id", staff.studio_id).maybeSingle());
    if (!inv) return fail(404, "請求が見つかりません");
    if (!["pending", "failed"].includes(inv.status)) return fail(409, "未払いの請求ではありません");
    const p = inv.billing_periods;
    await sendEmails(this.env, [{ to: inv.guardians.email, ...paymentReminderEmail({
      guardianName: inv.guardians.name, studentName: inv.students.name, amount: inv.amount,
      month: p ? `${p.year}年${p.month}月` : "",
      dueDate: inv.due_date ? `${Number(inv.due_date.slice(5, 7))}月${Number(inv.due_date.slice(8, 10))}日` : "期日不明",
      portalUrl: `${this.env.APP_URL}/portal/billing`,
    }) }]);
    await must(this.db.from("invoices").update({ reminder_sent_at: now() }).eq("id", inv.id));
    return json({ ok: true });
  }

  // ===== 決済（PAY.JP） =====
  async payjpKeys() {
    const staff = await this.staff();
    if (this.request.method === "POST") {
      if (staff.role !== "owner") return fail(403, "オーナーだけが変更できます");
      const secret = str(this.body, "secretKey"), pub = str(this.body, "publicKey");
      if (!secret.startsWith("sk_") || !pub.startsWith("pk_")) return fail(400, "キーの形式が正しくありません");
      await must(this.db.from("studios").update({ payjp_secret_key: secret, payjp_public_key: pub }).eq("id", staff.studio_id));
    }
    const s = await must(this.db.from("studios").select("payjp_secret_key, payjp_public_key").eq("id", staff.studio_id).single());
    return json({ configured: !!s.payjp_secret_key, publicKey: s.payjp_public_key ?? "", mode: s.payjp_secret_key?.startsWith("sk_live_") ? "live" : "test" });
  }
  private async secretKey(studioId: string): Promise<string> {
    const s = await must(this.db.from("studios").select("payjp_secret_key").eq("id", studioId).single());
    return s.payjp_secret_key ?? fail(400, "PAY.JP が設定されていません");
  }
  async registerCard() {
    const g = await this.guardian();
    const card = str(this.body, "tokenId");
    const key = await this.secretKey(g.students.studio_id);
    if (g.payjp_customer_id) {
      const added = await payjp<{ id: string }>(this.env, key, `customers/${g.payjp_customer_id}/cards`, { card });
      await payjp(this.env, key, `customers/${g.payjp_customer_id}`, { default_card: added.id });
    } else {
      const customer = await payjp<{ id: string }>(this.env, key, "customers", { card, email: g.email, description: g.name, "metadata[guardian_id]": g.id });
      await must(this.db.from("guardians").update({ payjp_customer_id: customer.id }).eq("id", g.id));
    }
    return json({ ok: true });
  }
  /** スタッフは自分の教室の、保護者は自分あての請求を、登録済みのカードに請求する */
  async charge() {
    const staff = await this.staff();
    return this.chargeInvoice("studio_id", staff.studio_id);
  }
  async pay() {
    const g = await this.guardian();
    return this.chargeInvoice("guardian_id", g.id);
  }
  private async chargeInvoice(column: string, owner: string) {
    const inv = await must(this.db.from("invoices").select("id, studio_id, student_id, guardian_id, amount, description, status, guardians(payjp_customer_id)")
      .eq("id", str(this.body, "invoiceId")).eq(column, owner).maybeSingle());
    if (!inv) return fail(404, "請求が見つかりません");
    const customer = inv.guardians.payjp_customer_id ?? fail(400, "カードが登録されていません");
    const key = await this.secretKey(inv.studio_id);
    // 二重に請求しないよう、先に印を付けられた1回だけが進む
    const claimed = await must<Row[]>(this.db.from("invoices").update({ payjp_charge_id: `processing:${inv.id}` })
      .eq("id", inv.id).in("status", ["pending", "failed"]).is("payjp_charge_id", null).select("id"));
    if (!claimed.length) return fail(409, "支払い済みか、処理中の請求です。PAY.JP の管理画面で確認してください");
    let charge: { id: string; paid: boolean };
    try {
      charge = await payjp(this.env, key, "charges", {
        amount: String(inv.amount), currency: "jpy", customer, capture: "true", description: inv.description,
        "metadata[invoice_id]": inv.id, "metadata[student_id]": inv.student_id,
      });
    } catch (e) {
      // 断られたときだけ、やり直せる状態に戻す。結果が不明なら印を残して二重請求を防ぐ
      if (e instanceof PayjpError) {
        await must(this.db.from("invoices").update({ status: "failed", failed_at: now(), payjp_charge_id: null }).eq("id", inv.id));
        return fail(402, `引き落とせませんでした: ${e.message}`);
      }
      throw e;
    }
    await must(this.db.from("invoices").update({ payjp_charge_id: charge.id, ...(charge.paid && { status: "paid", paid_at: now() }) }).eq("id", inv.id));
    return json({ paid: charge.paid });
  }
  async webhook() {
    // PAY.JP は署名ではなく、アカウントごとの固定トークンをヘッダーで送る
    const secret = this.env.PAYJP_WEBHOOK_SECRET;
    if (!secret || !(await sameText(this.request.headers.get("X-Payjp-Webhook-Token") ?? "", secret))) return fail(401, "Invalid token");
    // イベントの中の対象は、data に直接入る形と data.object に入る形の両方を受け付ける
    const data = this.body.data as Row | undefined;
    const charge = data?.object ?? data;
    const invoiceId = charge?.metadata?.invoice_id;
    const change = { "charge.succeeded": { status: "paid", paid_at: now() }, "charge.failed": { status: "failed", failed_at: now() } }[String(this.body.type)];
    if (change && typeof charge?.id === "string" && typeof invoiceId === "string") {
      // 結果が分からないまま止まった課金（processing:）もここで確定する。支払い済みは書き換えない
      await must(this.db.from("invoices").update({ ...change, payjp_charge_id: change.status === "paid" ? charge.id : null })
        .eq("id", invoiceId).in("payjp_charge_id", [charge.id, `processing:${invoiceId}`]).neq("status", "paid"));
    }
    return json({ received: true });
  }

  // ===== 保護者ポータル =====
  /** 確認済みのメールアドレスが一致する保護者に、ログインした本人を結び付ける */
  async link() {
    const user = await this.user();
    const linked = await must<Row[]>(this.db.from("guardians").select("id").eq("auth_id", user.id));
    if (linked.length) return json({ ok: true });
    if (!user.email || !user.email_confirmed_at) return fail(403, "メールアドレスを確認できません");
    const found = await must<Row[]>(this.db.from("guardians").select("id")
      .ilike("email", user.email.replace(/[\\%_]/g, "\\$&")).is("auth_id", null).order("created_at").limit(1));
    if (!found[0]) return fail(403, "保護者として登録されていません");
    await must(this.db.from("guardians").update({ auth_id: user.id, invite_accepted_at: now(), invite_token: null }).eq("id", found[0].id).is("auth_id", null));
    return json({ ok: true });
  }

  private classesOf = (g: Row): Row[] => g.students.class_enrollments.filter((e: Row) => !e.left_at).map((e: Row) => e.classes);

  /** 今日から days 日間の授業日 */
  private upcoming(classes: Row[], days: number) {
    const today = todayJst();
    return Array.from({ length: days }, (_, i) => addDays(today, i + 1)).flatMap((date) =>
      classes.filter((c) => c.day_of_week === dayOfWeek(date))
        .map((c) => ({ classId: c.id as string, date, name: c.name as string, start_time: c.start_time as string, end_time: c.end_time as string })));
  }
  /** 振替先に選べる授業: 同じ教室の別のクラスで、定員に空きがあるもの */
  private async slots(g: Row) {
    const mine = new Set(this.classesOf(g).map((c) => c.id));
    const classes = (await must<Row[]>(this.db.from("classes").select("id, name, day_of_week, start_time, end_time, capacity, class_enrollments(left_at)").eq("studio_id", g.students.studio_id)))
      .filter((c) => !mine.has(c.id) && c.class_enrollments.filter((e: Row) => !e.left_at).length < c.capacity);
    return this.upcoming(classes, 21);
  }

  async portal() {
    const g = await this.guardian();
    const [studio, history, messages, reads, invoices, slots, lessons] = await Promise.all([
      must(this.db.from("studios").select("name, payjp_public_key, payjp_secret_key").eq("id", g.students.studio_id).single()),
      must<Row[]>(this.db.from("attendance").select("status, lessons!inner(date, class_id, classes(name))").eq("student_id", g.student_id).neq("status", "none").limit(200)),
      must<Row[]>(this.db.from("messages").select("id, title, body, created_at, target_type, target_id").eq("studio_id", g.students.studio_id).order("created_at", { ascending: false }).limit(200)),
      must<Row[]>(this.db.from("message_reads").select("message_id").eq("guardian_id", g.id)),
      must<Row[]>(this.db.from("invoices").select("id, amount, description, status, due_date, paid_at, billing_periods(year, month)").eq("guardian_id", g.id).neq("status", "cancelled").order("created_at", { ascending: false }).limit(100)),
      this.slots(g),
      must<Row[]>(this.db.from("lessons").select("class_id, date, is_cancelled, classes!inner(studio_id)").eq("classes.studio_id", g.students.studio_id).eq("is_cancelled", true).gte("date", todayJst())),
    ]);
    const read = new Set(reads.map((r) => r.message_id));
    const off = new Set(lessons.map((l) => `${l.class_id}/${l.date}`));
    const told = new Set(history.map((a) => `${a.lessons.class_id}/${a.lessons.date}`));
    const today = todayJst();
    return json({
      guardian: { name: g.name, hasCard: !!g.payjp_customer_id },
      studio: { name: studio.name, publicKey: studio.payjp_secret_key ? studio.payjp_public_key : null },
      student: { name: g.students.name, status: g.students.status, classes: this.classesOf(g) },
      history: history.filter((a) => a.lessons.date <= today).map((a) => ({ status: a.status, date: a.lessons.date, name: a.lessons.classes.name }))
        .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5),
      messages: messages.filter((m) => isTarget(m, g.student_id, g.students.class_enrollments))
        .map((m) => ({ id: m.id, title: m.title, body: m.body, created_at: m.created_at, isRead: read.has(m.id) })),
      invoices,
      upcoming: g.students.status === "active" ? this.upcoming(this.classesOf(g), 21).filter((l) => !off.has(`${l.classId}/${l.date}`)).map((l) => ({ ...l, told: told.has(`${l.classId}/${l.date}`) })) : [],
      slots: slots.filter((l) => !off.has(`${l.classId}/${l.date}`)),
    });
  }
  async read() {
    const g = await this.guardian();
    const m = await must(this.db.from("messages").select("id").eq("id", str(this.body, "messageId")).eq("studio_id", g.students.studio_id).maybeSingle());
    if (!m) return fail(404, "お知らせが見つかりません");
    await must(this.db.from("message_reads").upsert({ message_id: m.id, guardian_id: g.id }, { onConflict: "message_id,guardian_id" }));
    return json({ ok: true });
  }
  private async lessonId(classId: string, date: string, c: { start_time: string; end_time: string }): Promise<string> {
    await must(this.db.from("lessons").upsert({ class_id: classId, date, start_time: c.start_time, end_time: c.end_time }, { onConflict: "class_id,date", ignoreDuplicates: true }));
    return (await must(this.db.from("lessons").select("id").eq("class_id", classId).eq("date", date).single())).id;
  }
  /** 欠席連絡。target があれば振替も申し込む */
  async absence() {
    const g = await this.guardian();
    const pick = (list: { classId: string; date: string; start_time: string; end_time: string }[], v: unknown) =>
      list.find((l) => l.classId === (v as Row)?.classId && l.date === (v as Row)?.date);
    const lesson = pick(this.upcoming(this.classesOf(g), 21), this.body.lesson) ?? fail(400, "授業を選び直してください");
    const target = this.body.target ? pick(await this.slots(g), this.body.target) ?? fail(400, "振替先を選び直してください") : null;
    const reason = [this.body.reason, this.body.note].filter((v) => typeof v === "string" && v).join(" / ").slice(0, 500) || null;
    const lesson_id = await this.lessonId(lesson.classId, lesson.date, lesson);
    const attendance = await must(this.db.from("attendance").upsert(
      { lesson_id, student_id: g.student_id, status: target ? "reschedule" : "absent", note: reason, updated_at: now() },
      { onConflict: "lesson_id,student_id" }).select("id").single());
    // 出し直したときは、まだ返事のない前の申請を置き換える
    await must(this.db.from("reschedule_requests").delete().eq("attendance_id", attendance.id).eq("status", "pending"));
    if (target) {
      await must(this.db.from("reschedule_requests").insert({
        attendance_id: attendance.id, student_id: g.student_id, guardian_id: g.id, note: reason,
        target_lesson_id: await this.lessonId(target.classId, target.date, target),
      }));
    }
    return json({ ok: true });
  }
}

const isTarget = (m: Row, studentId: string, enrollments: Row[]) =>
  m.target_type === "all" ||
  (m.target_type === "individual" && m.target_id === studentId) ||
  (m.target_type === "class" && enrollments.some((e) => !e.left_at && e.class_id === m.target_id));

async function sameText(a: string, b: string) {
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((diff, v, i) => diff | (v ^ y[i]!), 0) === 0;
}

const ROUTES: Record<string, (api: Api) => Promise<Response>> = {
  "POST /setup-studio": (a) => a.setupStudio(),
  "POST /guardians/invite": (a) => a.invite(),
  "POST /messages/notify": (a) => a.notify(),
  "GET /messages/reads": (a) => a.reads(),
  "POST /billing/remind": (a) => a.remind(),
  "POST /billing/charge": (a) => a.charge(),
  "GET /payjp/keys": (a) => a.payjpKeys(),
  "POST /payjp/keys": (a) => a.payjpKeys(),
  "POST /payjp/webhook": (a) => a.webhook(),
  "GET /portal": (a) => a.portal(),
  "POST /portal/link": (a) => a.link(),
  "POST /portal/read": (a) => a.read(),
  "POST /portal/absence": (a) => a.absence(),
  "POST /portal/card": (a) => a.registerCard(),
  "POST /portal/pay": (a) => a.pay(),
};

export async function handleApi(request: Request, env: Env): Promise<Response> {
  const route = ROUTES[`${request.method} ${new URL(request.url).pathname.replace(/^\/api/, "")}`];
  if (!route) return json({ error: "Not found" }, 404);
  try {
    const parsed: unknown = request.method === "POST" ? await request.json().catch(() => null) : {};
    if (!parsed || typeof parsed !== "object") return json({ error: "Invalid JSON" }, 400);
    const db = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    return await route(new Api(env, db, request, parsed as Body));
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    if (e instanceof PayjpError) return json({ error: e.message }, 402);
    console.error(e);
    return json({ error: "サーバーでエラーが起きました" }, 500);
  }
}

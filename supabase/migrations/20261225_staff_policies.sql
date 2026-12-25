-- LessonBase: 教室スタッフが自分の教室のデータだけを読み書きできるようにする
-- 途中でエラーが出た場合は、何も変更されません。
begin;

-- ログイン中のスタッフが所属する教室（ポリシーの無限再帰を避けるための関数）
create or replace function public.my_studio_ids() returns setof uuid
language sql stable security definer set search_path = ''
as $$ select studio_id from public.studio_users where auth_id = (select auth.uid()) $$;
revoke all on function public.my_studio_ids() from public;
grant execute on function public.my_studio_ids() to anon, authenticated, service_role;

alter policy "studio_users_own_records" on public.studio_users
  using (studio_id in (select public.my_studio_ids()));

-- スタッフ用のポリシーがなかったテーブル
create policy "studio_users_classes" on public.classes
  for all using (studio_id in (select public.my_studio_ids()));
create policy "studio_users_class_enrollments" on public.class_enrollments
  for all using (
    class_id in (select id from public.classes where studio_id in (select public.my_studio_ids()))
    and student_id in (select id from public.students where studio_id in (select public.my_studio_ids())));
create policy "studio_users_lessons" on public.lessons
  for all using (class_id in (select id from public.classes where studio_id in (select public.my_studio_ids())));
create policy "studio_users_attendance" on public.attendance
  for all using (student_id in (select id from public.students where studio_id in (select public.my_studio_ids())));
create policy "studio_users_reschedule_requests" on public.reschedule_requests
  for all using (student_id in (select id from public.students where studio_id in (select public.my_studio_ids())));
create policy "studio_users_billing_periods" on public.billing_periods
  for all using (studio_id in (select public.my_studio_ids()));
create policy "studio_users_invoices" on public.invoices
  for all using (studio_id in (select public.my_studio_ids()));
create policy "studio_users_messages" on public.messages
  for all using (studio_id in (select public.my_studio_ids()));

-- 誰でも読み書きできる状態だったテーブル
alter table public.message_templates enable row level security;
create policy "studio_users_message_templates" on public.message_templates
  for all using (studio_id in (select public.my_studio_ids()));

commit;

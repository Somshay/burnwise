-- BurnWise: หน้าแอดมิน (ดูบันทึกการเผา + รายงานเหตุไฟ, ติดสถานะ, เขียนโน้ต)
-- รันทั้งไฟล์ใน Supabase > SQL Editor ครั้งเดียว (รันซ้ำได้) หลังรัน burn_records.sql และ fire_reports.sql แล้ว
--
-- หลักการ: แอดมินล็อกอินด้วย Supabase Auth (อีเมล + รหัสผ่าน) แล้วฐานข้อมูลเป็นผู้ตัดสินสิทธิ์
--   - ผู้ใช้ทั่วไป (anon) ยังเขียนได้อย่างเดียว อ่านไม่ได้ และตั้งสถานะ/โน้ตเองไม่ได้
--   - เฉพาะอีเมลที่อยู่ในตาราง admins เท่านั้นที่อ่านบันทึก/รูป และแก้ได้เฉพาะ status กับ admin_note
--   - ไม่มีการลบ และไม่ใช้ service_role key ในเว็บ

-- 1) รายชื่อแอดมิน (ไม่มี policy = ไม่มีใครอ่านหรือแก้ผ่านเว็บได้ แก้ได้ที่ Table Editor ของ Supabase เท่านั้น)
create table if not exists public.admins (
  email text primary key check (email = lower(email))
);
alter table public.admins enable row level security;

-- ตรวจว่าผู้ที่ล็อกอินอยู่เป็นแอดมินหรือไม่ (อ่านตาราง admins ด้วยสิทธิ์ของฟังก์ชัน)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 2) คอลัมน์สถานะ/โน้ต/ผู้ตรวจ
alter table public.burn_records add column if not exists status text not null default 'new';
alter table public.burn_records add column if not exists admin_note text check (admin_note is null or char_length(admin_note) <= 500);
alter table public.burn_records add column if not exists reviewed_by text;
alter table public.burn_records add column if not exists reviewed_at timestamptz;
alter table public.burn_records drop constraint if exists burn_records_status_check;
alter table public.burn_records add constraint burn_records_status_check check (status in ('new', 'followup', 'checked'));

alter table public.fire_reports add column if not exists admin_note text check (admin_note is null or char_length(admin_note) <= 500);
alter table public.fire_reports add column if not exists reviewed_by text;
alter table public.fire_reports add column if not exists reviewed_at timestamptz;
alter table public.fire_reports drop constraint if exists fire_reports_status_check;
alter table public.fire_reports add constraint fire_reports_status_check check (status in ('new', 'followup', 'checked', 'closed', 'spam'));

-- 3) anon ส่งแถวใหม่ได้ แต่ต้องเป็นสถานะ 'new' และห้ามใส่โน้ต/ผู้ตรวจเอง
drop policy if exists "anon can add burn record" on public.burn_records;
create policy "anon can add burn record" on public.burn_records
  for insert to anon
  with check (status = 'new' and admin_note is null and reviewed_by is null and reviewed_at is null);

drop policy if exists "anon can report" on public.fire_reports;
create policy "anon can report" on public.fire_reports
  for insert to anon
  with check (status = 'new' and admin_note is null and reviewed_by is null and reviewed_at is null);

-- 4) แอดมินอ่านได้ทั้งหมด แก้ได้เฉพาะ status กับ admin_note
grant select on public.burn_records, public.fire_reports to authenticated;
grant update (status, admin_note) on public.burn_records, public.fire_reports to authenticated;

drop policy if exists "admin can read burn records" on public.burn_records;
create policy "admin can read burn records" on public.burn_records
  for select to authenticated using (public.is_admin());
drop policy if exists "admin can update burn records" on public.burn_records;
create policy "admin can update burn records" on public.burn_records
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin can read fire reports" on public.fire_reports;
create policy "admin can read fire reports" on public.fire_reports
  for select to authenticated using (public.is_admin());
drop policy if exists "admin can update fire reports" on public.fire_reports;
create policy "admin can update fire reports" on public.fire_reports
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- บันทึกว่าใครแก้เมื่อไร (ตั้งโดยฐานข้อมูล แอดมินปลอมไม่ได้)
create or replace function public.stamp_review() returns trigger
language plpgsql as $$
begin
  new.reviewed_by := lower(coalesce(auth.jwt() ->> 'email', ''));
  new.reviewed_at := now();
  return new;
end;
$$;
drop trigger if exists burn_records_stamp on public.burn_records;
create trigger burn_records_stamp before update on public.burn_records
  for each row execute function public.stamp_review();
drop trigger if exists fire_reports_stamp on public.fire_reports;
create trigger fire_reports_stamp before update on public.fire_reports
  for each row execute function public.stamp_review();

-- 5) แอดมินเปิดดูรูป (ที่เก็บยัง private ใช้ลิงก์ชั่วคราว)
drop policy if exists "admin can read photos" on storage.objects;
create policy "admin can read photos" on storage.objects
  for select to authenticated
  using (bucket_id in ('burn-photos', 'fire-reports') and public.is_admin());

-- 6) เพิ่มแอดมินคนแรก (แก้อีเมลเป็นของจริง ตัวพิมพ์เล็กทั้งหมด) แล้วรันบรรทัดนี้
--    และสร้างบัญชีที่ Authentication > Users > Add user (ติ๊ก Auto Confirm User)
-- insert into public.admins (email) values ('admin@example.com') on conflict do nothing;

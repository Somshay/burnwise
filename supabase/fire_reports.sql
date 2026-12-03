-- BurnWise: รายงานเหตุไฟจากประชาชน (ไม่ต้องล็อกอิน)
-- รันทั้งไฟล์ใน Supabase > SQL Editor ครั้งเดียว (รันซ้ำได้)
--
-- ความปลอดภัย: เว็บใช้ anon key เขียนได้อย่างเดียว (insert) อ่านกลับไม่ได้
-- เจ้าหน้าที่ดูรายงานและรูปผ่านหน้า Supabase (Table Editor / Storage) เท่านั้น
-- ห้ามใส่ service_role key ในเว็บ

create table if not exists public.fire_reports (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  lat         double precision not null check (lat between 19.1 and 19.6),   -- ต้องอยู่ในกรอบอำเภอปาย
  lon         double precision not null check (lon between 98.2 and 98.7),
  description text not null check (char_length(description) between 5 and 500),
  photo_path  text check (photo_path is null or photo_path ~ '^[0-9a-f-]{36}\.jpg$'),
  status      text not null default 'new' check (status in ('new', 'checked', 'closed', 'spam'))
);

create index if not exists fire_reports_created_idx on public.fire_reports (created_at desc);

alter table public.fire_reports enable row level security;

-- anon เพิ่มแถวได้ แต่ต้องเป็นสถานะ 'new' เท่านั้น และอ่าน/แก้/ลบไม่ได้ (ไม่มี policy อื่น)
grant insert on public.fire_reports to anon;
drop policy if exists "anon can report" on public.fire_reports;
create policy "anon can report" on public.fire_reports
  for insert to anon with check (status = 'new');

-- ที่เก็บรูป (private: ไม่มีลิงก์สาธารณะ) จำกัด 1.5 MB เฉพาะ JPEG
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fire-reports', 'fire-reports', false, 1572864, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = 1572864, allowed_mime_types = array['image/jpeg'];

drop policy if exists "anon can upload report photo" on storage.objects;
create policy "anon can upload report photo" on storage.objects
  for insert to anon with check (bucket_id = 'fire-reports');

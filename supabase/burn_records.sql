-- BurnWise: สำเนาบันทึก "เผาเสร็จแล้ว" จากผู้ใช้ (ไม่ต้องล็อกอิน)
-- รันทั้งไฟล์ใน Supabase > SQL Editor ครั้งเดียว (รันซ้ำได้)
--
-- ความปลอดภัย: เว็บใช้ anon key เขียนได้อย่างเดียว (insert) อ่านกลับไม่ได้
-- เจ้าหน้าที่ดูข้อมูลและรูปผ่านหน้า Supabase (Table Editor / Storage) เท่านั้น
-- หมายเหตุ: ข้อมูลนี้เป็นคำบอกเล่าของผู้ใช้ ไม่มีการยืนยันตัวตนหรือตรวจสอบ

create table if not exists public.burn_records (
  id              uuid primary key,                       -- สร้างจากเครื่องผู้ใช้ ส่งซ้ำแล้วไม่เกิดแถวซ้ำ
  created_at      timestamptz not null default now(),     -- เวลาที่ระบบได้รับ
  zone_id         text not null check (char_length(zone_id) between 1 and 80),
  zone_name       text not null check (char_length(zone_name) between 1 and 120),
  lat             double precision check (lat between 19.1 and 19.6),   -- พิกัดแปลง ต้องอยู่ในกรอบอำเภอปาย
  lon             double precision check (lon between 98.2 and 98.7),
  rai             real not null check (rai > 0 and rai <= 10000),
  material        text not null check (char_length(material) between 1 and 60),
  marked_at       timestamptz,                            -- เวลาที่ผู้ใช้กดว่า "จะเผา"
  done_at         timestamptz not null,                   -- เวลาที่ผู้ใช้บอกว่าเผาเสร็จ
  note            text not null default '' check (char_length(note) <= 300),
  verdict_at_done text check (verdict_at_done is null or char_length(verdict_at_done) <= 80),  -- ผลตามเกณฑ์ตัวอย่างตอนนั้น
  sample          boolean not null default true,          -- true = ข้อมูลแปลงเป็นข้อมูลตัวอย่าง
  pm              jsonb check (pm is null or pg_column_size(pm) < 1000),  -- PM2.5 ใกล้สถานี (ไม่ใช่หลักฐานว่าเกิดจากการเผานี้)
  photo_path      text check (photo_path is null or photo_path ~ '^[0-9a-f-]{36}\.jpg$')
);

create index if not exists burn_records_done_idx on public.burn_records (done_at desc);

alter table public.burn_records enable row level security;

grant insert on public.burn_records to anon;
drop policy if exists "anon can add burn record" on public.burn_records;
create policy "anon can add burn record" on public.burn_records
  for insert to anon with check (true);   -- ข้อจำกัดอยู่ที่ check constraint ด้านบน; ไม่มี policy อ่าน/แก้/ลบ

-- ที่เก็บรูป (private) จำกัด 1.5 MB เฉพาะ JPEG
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('burn-photos', 'burn-photos', false, 1572864, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = 1572864, allowed_mime_types = array['image/jpeg'];

drop policy if exists "anon can upload burn photo" on storage.objects;
create policy "anon can upload burn photo" on storage.objects
  for insert to anon with check (bucket_id = 'burn-photos');

-- BurnWise: รับข้อมูลดิบจากเซนเซอร์เข้า Supabase (ยังไม่ได้ติดตั้งสถานีจริง)
-- รันทั้งไฟล์ใน Supabase > SQL Editor ครั้งเดียว (รันซ้ำได้)
--
-- หมายเหตุเรื่องเวลา: ในข้อมูลเดิมคอลัมน์ ts คือเวลาไทยแต่ถูกติดป้าย +00 ผิด
-- ส่วน created_at คือ UTC จริง (ตั้งโดยฐานข้อมูล) ดังนั้น view ใช้ created_at เป็นเวลาอ้างอิง

create table if not exists public.readings (
  id            bigint generated always as identity primary key,
  ts            timestamptz,            -- เวลาจากอุปกรณ์ (ไทย ติดป้าย +00 ผิด) เก็บไว้เทียบเท่านั้น
  origin        smallint not null,      -- รหัสสถานี
  seq           integer,
  temperature   real,
  humidity      real,
  bmp_temp      real,
  pressure      real,
  pm1_0         real,
  pm2_5         real,
  pm10          real,
  soil_raw      integer,
  soil_percent  real,
  soil_dry      smallint,
  risk_level    text,
  wind_speed    real,
  rssi          real,                   -- uploader ส่งเป็นทศนิยมได้
  snr           real,
  battery       smallint,
  created_at    timestamptz not null default now()
);

-- กรณีรันไฟล์ฉบับก่อนหน้าไปแล้ว (rssi เป็น integer, battery เป็น real) ให้ปรับชนิดให้ตรง
-- ต้องลบ view ก่อนเปลี่ยนชนิดคอลัมน์ที่ view ใช้ (view ถูกสร้างใหม่ด้านล่าง)
drop view if exists public.station_latest_public;
drop view if exists public.station_series_public;
alter table public.readings alter column rssi type real;
alter table public.readings alter column battery type smallint using round(battery)::smallint;

create index if not exists readings_origin_created_idx
  on public.readings (origin, created_at desc);

-- ล็อกตารางดิบ: ไม่มี policy = anon/authenticated อ่านและเขียนไม่ได้
-- ฝั่งส่งข้อมูล (Raspberry Pi) ใช้ service_role key เขียนเท่านั้น ห้ามใส่ key นี้ในเว็บ
alter table public.readings enable row level security;

-- โปรเจกต์ที่ปิด "Grant API access to new tables automatically" ต้องให้สิทธิ์เอง
-- มิฉะนั้น Pi ส่งข้อมูลไม่ได้ (HTTP 403, permission denied for table readings)
grant select, insert on public.readings to service_role;

-- view สาธารณะแบบอ่านอย่างเดียว (เว็บอ่านผ่าน anon key)
-- security_invoker = false: view อ่านตารางดิบด้วยสิทธิ์เจ้าของ view ผู้เรียก (anon) จึงไม่ต้องมีสิทธิ์บนตารางดิบ
-- ค่า -99 คือ sentinel เซนเซอร์เสีย และความดัน < 900 hPa ถือเป็นค่าผิดปกติ -> null
create or replace view public.station_series_public with (security_invoker = false) as
select
  origin,
  created_at as ts,
  nullif(temperature, -99) as temperature,
  nullif(humidity, -99)    as humidity,
  case when pressure >= 900 then pressure end as pressure,
  nullif(pm2_5, -99)       as pm2_5
from public.readings;

create or replace view public.station_latest_public with (security_invoker = false) as
select distinct on (origin)
  origin,
  created_at as ts,
  nullif(temperature, -99) as temperature,
  nullif(bmp_temp, -99)    as bmp_temp,
  nullif(humidity, -99)    as humidity,
  case when pressure >= 900 then pressure end as pressure,
  nullif(pm2_5, -99)       as pm2_5,
  battery
from public.readings
order by origin, created_at desc;

grant select on public.station_series_public, public.station_latest_public to anon;

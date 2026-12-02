# เช็กลิสต์สั้น: ต่อสถานีตั้งโต๊ะเข้า Supabase (สำหรับโชว์)

รายละเอียดเต็มอยู่ที่ `code101/PI5_SETUP.md` ไฟล์นี้คือเส้นทางเร็วสุด

## A. บน Mac (~5 นาที)
1. Supabase → New project ชื่อ `burnwise` (region Singapore)
2. SQL Editor → วางไฟล์ `station_public_views.sql` ทั้งไฟล์ → Run
3. Project Settings → API Keys → สร้าง **Secret key** (`sb_secret_...` เห็นครั้งเดียว) และจด Project URL

## B. ทดสอบก่อนไปที่ Pi (บน Mac)
```bash
cd /Users/apple/Code101/code101/lora_base_station
cp .env.example .env && nano .env      # ใส่ SUPABASE_URL กับ SUPABASE_KEY
python3 -m pip install requests
python3 supabase_uploader.py --test
```
ต้องขึ้น `Test insert: OK` แล้วเปิด Table Editor จะเห็นแถว `origin = 999` ลบทิ้งด้วย:
```sql
delete from readings where origin = 999;
```
ตรวจ view: `select * from station_latest_public;` ต้องเห็นข้อมูลทดสอบก่อนลบ

## C. บน Pi (~5 นาที)
```bash
ssh z9@z9.local 'mkdir -p ~/lora'
scp lora_serial_receiver.py supabase_uploader.py ../pi5_bootstrap.sh .env z9@z9.local:~/lora/
ssh z9@z9.local 'chmod 600 ~/lora/.env && bash ~/lora/pi5_bootstrap.sh'
```
ถ้าบอกให้ logout/login (กลุ่ม dialout ครั้งแรก):
```bash
ssh z9@z9.local 'sudo systemctl start lora.service'
```

## D. ตรวจว่าไหลเข้า
```bash
ssh z9@z9.local 'journalctl -u lora.service -f'
```
ต้องเห็น `Supabase: ENABLED` และบรรทัด `Node 1 ...` (รอได้ถึง 10 นาที) แล้วดู:
```sql
select count(*), max(created_at) from readings where origin = 1;
```

## ข้อควรระวัง
- secret key อยู่บน Mac/Pi เท่านั้น ห้ามใส่ในเว็บหรือแชท
- เว็บยังไม่ต้องตั้ง `.env.local` และปล่อย `STATION_LOCATION_CONFIRMED=false` จนกว่าจะติดตั้งจริง

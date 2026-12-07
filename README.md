# Service OPD · ระบบแสดงระยะเวลาของผู้รับบริการ OPD

ระบบเว็บ (พอร์ต 3502) แสดงระยะเวลารอคอยของผู้รับบริการ OPD และห้องฉุกเฉิน (ER) จากฐานข้อมูล HOSxP (MySQL / PostgreSQL)

## ติดตั้งบน Windows (แนะนำ)
1. ดาวน์โหลด `service_opd.exe` จากหน้า [Releases](https://github.com/tannamnaja-ui/service_opd/releases)
2. ดับเบิลคลิกเพื่อติดตั้ง — **ไม่ต้องใช้อินเทอร์เน็ต** (มี Node.js และไลบรารีทั้งหมดมาในตัว)
   - ถ้าเครื่องมี Node.js v18 ขึ้นไปอยู่แล้ว ตัวติดตั้งจะข้ามการติดตั้ง Node.js
   - ถ้ามีเวอร์ชันเดิมอยู่ จะถอนการติดตั้งให้อัตโนมัติก่อน (ค่าการเชื่อมต่อเดิมยังอยู่)
3. เปิดโปรแกรมจากไอคอน **Service OPD** — ไม่มีหน้าต่าง command prompt
   - หน้าโปรแกรมเปิดเป็นหน้าต่างแอป · ไอคอนที่ถาดระบบ (ข้างนาฬิกา) ใช้เปิดหน้าโปรแกรม / ปิดโปรแกรม
   - ค่าการเชื่อมต่อและ log เก็บที่ `C:\ProgramData\ServiceOPD`

### สร้างตัวติดตั้งเอง
ต้องมี Inno Setup 6, Git, Node.js (สำหรับ npm) และอินเทอร์เน็ตตอน build
```
powershell -ExecutionPolicy Bypass -File installer\build.ps1          # ดึงซอร์สจาก GitHub
powershell -ExecutionPolicy Bypass -File installer\build.ps1 -Local   # ใช้ซอร์สในเครื่อง
```
ได้ไฟล์ `dist\service_opd.exe`

## รันแบบนักพัฒนา
```
npm install
npm start
```
เปิด http://localhost:3502 (หรือ http://<IP เครื่อง>:3502)

## ขั้นตอนใช้งานครั้งแรก
1. หน้า login กด **ตั้งค่าการเชื่อมต่อ** → เลือก MySQL / PostgreSQL → กรอก IP, Port, Database, Username, Password
2. กด **ทดสอบการเชื่อมต่อ**
3. กด **สร้าง Token** (= รหัสสถานพยาบาล + รหัสสุ่ม 10 หลัก) → **บันทึกข้อมูลเชื่อมต่อ**
4. Login ด้วย `officer.officer_login_name` / รหัสผ่าน (ตรวจเทียบกับ MD5 ใน `officer_login_password_md5`)
   หรือเปิดจาก HOSxP ด้วย `http://<server>:3502/?bms-session-id=XXXX` จะเข้าระบบอัตโนมัติ

## API
- ข้อมูลทั้งหมดเรียกผ่าน `GET /api/x/<เส้นทางที่เข้ารหัส AES-256>` และต้องส่ง header `X-API-Token: <token>`
- ไม่มี token → 401, token ผิด → 403

## ที่มาของเวลา
ดูได้ในโปรแกรมที่ปุ่ม **ℹ About · คิดจากอะไร** (แยกของ OPD และ ER) · โค้ดอยู่ที่ `server/queries.js`

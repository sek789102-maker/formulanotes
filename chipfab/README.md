# โรงงานชิป EUV

เกม 3D สร้างโรงงานผลิตชิป: ทราย → ซิลิคอนบริสุทธิ์ → แท่งผลึก → เวเฟอร์ → DUV/EUV → ชิป → ส่งขาย

- `src/data.js` ตัวเลขทั้งหมดของเกม (ราคา เวลา โหนด ลูกค้า) ปรับสมดุลที่นี่
- `src/sim.js` ระบบจำลองโรงงาน, `src/main.js` หน้าจอ, `src/learn.js` บทเรียน ชิ้นส่วนเครื่อง และแบบทดสอบ
- `src/models.js` เครื่องจักร, `src/live.js` ส่วนที่ขยับ, `src/scene.js` อาคารและรอบโรงงาน, `src/shade.js` แสงและวัสดุ, `src/world.js` ตัววาดภาพและกล้อง
- แก้โมเดลหรืออาคารแล้วต้องสั่ง `npm run bake` (อบแสงและทำโมเดลหลายระดับ -> `src/baked.js`) ตอนลองใช้ `Q=.35 node tools/bake.mjs` จะเร็วกว่ามาก
- `npm ci && npm run build` สร้าง `dist/index.html` และคัดลอกเข้าแอป Android
- `npm test` ทดสอบระบบจำลอง, `npm run balance` ให้บอตเล่นดูจังหวะเกม, `npm run perf` วัดเวลาต่อเฟรม
- `node tools/play.mjs` และ `node tools/check.mjs` เล่นเกมจริงในเบราว์เซอร์แล้วตรวจผล
- `cd android && gradle assembleRelease` สร้าง APK (ต้องมี Android SDK 35)

`android/test.keystore` เป็นกุญแจทดสอบสำหรับติดตั้งเองเท่านั้น ก่อนขึ้น Play Store ต้องใช้กุญแจของตัวเอง

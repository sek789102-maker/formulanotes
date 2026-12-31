# โรงงานชิป EUV

เกม 3D สร้างโรงงานผลิตชิป: ทราย → ซิลิคอนบริสุทธิ์ → แท่งผลึก → เวเฟอร์ → DUV/EUV → ชิป → ส่งขาย

- `src/data.js` ตัวเลขทั้งหมดของเกม (ราคา เวลา โหนด ลูกค้า) ปรับสมดุลที่นี่
- `src/sim.js` ระบบจำลองโรงงาน, `src/models.js` โมเดลเครื่องจักร, `src/world.js` ฉากและกล้อง, `src/main.js` หน้าจอ
- `npm ci && npm run build` สร้าง `dist/index.html` และคัดลอกเข้าแอป Android
- `npm test` ทดสอบระบบจำลอง, `npm run balance` ให้บอตเล่นดูจังหวะเกม
- `cd android && gradle assembleRelease` สร้าง APK (ต้องมี Android SDK 35)

`android/test.keystore` เป็นกุญแจทดสอบสำหรับติดตั้งเองเท่านั้น ก่อนขึ้น Play Store ต้องใช้กุญแจของตัวเอง

# จำแลงมังกร

เกมแอ็กชัน 3 มิติแนวนอนบน Android เล่นเป็นจอมยุทธ์ที่รวมพลังชี่แล้วแปลงร่างเป็นมังกร ใช้โมเดล `ChineseDragon_Smooth.glb` เป็นตัวเอก เล่นออฟไลน์ได้ทั้งหมด

## โครงสร้าง

| โฟลเดอร์ | หน้าที่ |
| --- | --- |
| `web/` | ตัวเกม (three.js) ไฟล์หลักคือ `src/game.js` |
| `web/public/assets/` | โมเดล ภาพ และเสียงที่แปลงแล้ว |
| `tools/` | สคริปต์ Python ที่สร้างไฟล์ใน `assets` เช่น ใส่กระดูกให้มังกร และจำลองไฟ/ระเบิดด้วยสมการของไหล |
| `android/` | แอปที่เปิดเกมใน WebView เต็มจอ |

## สร้าง APK

ต้องมี Node 18+, JDK 17+, Gradle 8.13+ และ Android SDK 35

```sh
cd web && npm install && npm run build
cd ../android && gradle assembleRelease
# ได้ไฟล์ app/build/outputs/apk/release/app-release.apk
```

ถ้าไม่มี `android/keystore.properties` จะเซ็นด้วยกุญแจ debug ของเครื่องที่สร้าง APK ที่เซ็นคนละกุญแจติดตั้งทับกันไม่ได้ ต้องถอนของเดิมก่อน

## ลองในเบราว์เซอร์

```sh
cd web && npm run build && npm run serve
```

คีย์บอร์ด: WASD เดิน/บิน, J K L = ปุ่มพลัง, Space กระโดด/พุ่ง, Shift พุ่งหลบ, T แปลงร่าง, Esc หยุด

## สร้างไฟล์ assets ใหม่ (ไม่จำเป็นถ้าแค่แก้เกม)

```sh
pip install numpy scipy numba scikit-image fast-simplification soundfile Pillow
python3 tools/rig_dragon.py ChineseDragon_Smooth.glb web/public/assets
```

สคริปต์อื่นใน `tools/` รับโฟลเดอร์ปลายทางเป็นอาร์กิวเมนต์แบบเดียวกัน ส่วน `fluid_flipbook.py` ใช้เวลา 2-4 นาทีต่อเอฟเฟกต์

ฟอนต์ Chonburi และ Kanit ใช้สัญญาอนุญาต SIL OFL (ดู `web/public/fonts/OFL.txt`)

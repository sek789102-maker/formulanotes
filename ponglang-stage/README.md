# เวทีโปงลาง
ฉาก 3D ฮอลล์ประกวดวงโปงลาง (three.js ใน WebView, ทำงานออฟไลน์ ไม่มีคนและไม่มีเครื่องดนตรี มีไฟ 3 โหมด เอฟเฟกต์ และมุมกล้อง 6 มุม)

    npm install
    BUILD_TOOLS=<android build-tools 35> ANDROID_JAR=<platforms/android-35/android.jar> npm run apk

ได้ไฟล์ `build/PonglangStage.apk` เซ็นด้วยกุญแจ debug (`android/debug.keystore`) ใช้ติดตั้งเองเท่านั้น ถ้าจะขึ้น Play Store ต้องใช้กุญแจ release ของตัวเอง
ฟอนต์ Kanit ใช้สัญญาอนุญาต OFL (`src/Kanit-OFL.txt`)

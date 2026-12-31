#!/bin/bash
# ใช้: BUILD_TOOLS=<โฟลเดอร์ build-tools> ANDROID_JAR=<android.jar> ./build-apk.sh   (รัน npm run build ก่อน)
set -euo pipefail
cd "$(dirname "$0")"; B=build; mkdir -p $B/classes $B/gen $B/dex
"$BUILD_TOOLS/aapt2" compile --dir android/res -o $B/res.zip
"$BUILD_TOOLS/aapt2" link -o $B/base.apk -I "$ANDROID_JAR" --manifest android/AndroidManifest.xml -A dist --java $B/gen $B/res.zip
javac -nowarn --release 11 -cp "$ANDROID_JAR" -d $B/classes android/java/com/ponglang/stage/*.java
"$BUILD_TOOLS/d8" --release --min-api 24 --lib "$ANDROID_JAR" --output $B/dex $(find $B/classes -name '*.class')
(cd $B/dex && zip -q -X ../base.apk classes.dex)
"$BUILD_TOOLS/zipalign" -f -p 4 $B/base.apk $B/aligned.apk
# กุญแจ debug (รหัสมาตรฐาน android) เก็บไว้ในโปรเจกต์เพื่อให้ติดตั้งทับเวอร์ชันเดิมได้
[ -f android/debug.keystore ] || keytool -genkeypair -keystore android/debug.keystore -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
"$BUILD_TOOLS/apksigner" sign --ks android/debug.keystore --ks-pass pass:android --out $B/PonglangStage.apk $B/aligned.apk
"$BUILD_TOOLS/apksigner" verify --verbose $B/PonglangStage.apk | head -5
ls -l $B/PonglangStage.apk

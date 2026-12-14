#!/bin/bash
set -e
SDK=/downloads/sdk; BT=$SDK/android-14; AJ=$SDK/android-34/android.jar
cd /downloads/vagent/android
rm -rf build && mkdir -p build/gen build/classes build/dex
rm -rf assets && mkdir -p assets && cp -r /downloads/vagent/www/. assets/
$BT/aapt2 compile --dir res -o build/res.zip
$BT/aapt2 link -o build/base.apk -I $AJ --manifest AndroidManifest.xml -R build/res.zip --auto-add-overlay \
  -A assets --java build/gen --min-sdk-version 24 --target-sdk-version 34 --version-code 1 --version-name 1.0
java -jar $SDK/ecj.jar -source 1.8 -target 1.8 -nowarn -bootclasspath $AJ -classpath $AJ -d build/classes \
  $(find src build/gen -name '*.java')
$BT/d8 --min-api 24 --lib $AJ --output build/dex $(find build/classes -name '*.class')
cp build/base.apk build/work.apk
(cd build/dex && zip -q ../work.apk classes.dex)
$BT/zipalign -f 4 build/work.apk build/aligned.apk
$BT/apksigner sign --ks /downloads/vagent/vagent.keystore --ks-pass pass:vagent2026 --key-pass pass:vagent2026 \
  --out /downloads/vagent/VAgent-1.0.apk build/aligned.apk
$BT/apksigner verify /downloads/vagent/VAgent-1.0.apk && echo "SIGNED OK"
ls -l /downloads/vagent/VAgent-1.0.apk
sha256sum /downloads/vagent/VAgent-1.0.apk

#!/usr/bin/env bash
# Builds glasses-desk.apk without Gradle: resources, Java, dex, align, sign. Usage: bash build.sh
set -e
cd "$(dirname "$0")"
SDK="${ANDROID_SDK_ROOT:-$LOCALAPPDATA/Android/Sdk}"; BT="$SDK/build-tools/34.0.0"; JAR="$SDK/platforms/android-34/android.jar"
JDK="${JAVA17_HOME:-/c/Program Files/Java/jdk-17}"
rm -rf build; mkdir -p build/classes build/dex
"$BT/aapt2" compile --dir res -o build/res.zip
VC=$(( $(date +%s) / 60 )); VN=$(date +%m%d.%H%M)   # every build is newer than the last: the app updates itself from the harness by this number
"$BT/aapt2" link -o build/base.apk --manifest AndroidManifest.xml -I "$JAR" build/res.zip --min-sdk-version 26 --target-sdk-version 33 --version-code $VC --version-name "$VN"
"$JDK/bin/javac" -encoding UTF-8 -Xlint:-options -source 11 -target 11 -cp "$JAR" -d build/classes $(find src -name '*.java')
"$BT/d8.bat" --min-api 26 --lib "$JAR" --output build/dex $(find build/classes -name '*.class') 2>&1 | grep -v "^Warning" || true
cp build/base.apk build/unsigned.apk; (cd build/dex && "$JDK/bin/jar" uf ../unsigned.apk classes.dex)
"$BT/zipalign" -f 4 build/unsigned.apk build/aligned.apk
[ -f debug.keystore ] || "$JDK/bin/keytool" -genkeypair -keystore debug.keystore -storepass android -keypass android -alias desk -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Glasses Desk" >/dev/null 2>&1
"$BT/apksigner.bat" sign --ks debug.keystore --ks-pass pass:android --key-pass pass:android --out glasses-desk.apk build/aligned.apk
# the copy the harness serves (events-app is a harness-served folder): the app's "Check for a newer app" reads it, so a fix
# reaches the phone without anyone's hold on it
mkdir -p ../events-app/glasses-desk && cp glasses-desk.apk ../events-app/glasses-desk/glasses-desk.apk && printf '{"versionCode":%s,"versionName":"%s"}\n' "$VC" "$VN" > ../events-app/glasses-desk/glasses-desk.json
echo "version $VN ($VC)"
ls -la glasses-desk.apk | awk '{print "built", $5, "bytes"}'

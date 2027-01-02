set -x
mkdir -p out
sudo chmod 666 /dev/kvm
M=$(find $ANDROID_HOME/cmdline-tools -name sdkmanager -path '*bin*' | sort -V | tail -1)
(yes | $M --licenses; $M --install emulator platform-tools "system-images;android-36;google_apis;x86_64") > out/sdk.log 2>&1
export PATH=$ANDROID_HOME/platform-tools:$PATH
echo no | $(dirname $M)/avdmanager create avd -n a -k "system-images;android-36;google_apis;x86_64" -d pixel_5
$ANDROID_HOME/emulator/emulator -avd a -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 4096 -cores 4 > out/emu.log 2>&1 &
timeout 300 adb wait-for-device shell 'while [ -z "$(getprop sys.boot_completed)" ]; do sleep 1; done'
sleep 15
adb root; adb wait-for-device
adb shell cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.$1
adb shell settings put secure show_ime_with_hard_keyboard 1
adb shell dumpsys package com.google.android.webview | grep -m1 versionName
sleep 5
adb install controle/controle.apk
adb logcat -c
adb shell am start -n org.astra.publicapp.controle/org.astra.publicapp.ReportActivity --ez auto true
for i in $(seq 1 150); do sleep 4; adb logcat -d -s ASTRA_CONTROLE | grep -q REPORT && break; done
sleep 4
adb exec-out screencap -p > out/end.png
adb logcat -d > out/logcat.txt
adb logcat -d -s ASTRA_CONTROLE | tee out/controle.txt
adb pull /data/data/org.astra.publicapp.controle/files out/files
grep -q REPORT out/controle.txt

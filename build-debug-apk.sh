#!/usr/bin/env bash
set -euo pipefail

if [ ! -d android ]; then
  echo "Native Android project not found. Run ./setup-android.sh or: npx expo prebuild --platform android"
  exit 1
fi

cd android
./gradlew assembleDebug

echo
echo "Debug APK created at: android/app/build/outputs/apk/debug/app-debug.apk"

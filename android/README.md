# 📱 Registan Imtihon — Android ilova

Imtihon botining (`supabase/functions/telegram-bot`) Mini App'i (`web/miniapp.html`) uchun yengil Android qobiq.

- **Kirish:** ilova → `miniapp` `appStart` → botda `/start app_<nonce>` → «✅ Tasdiqlash» → ilova `appPoll` bilan token oladi.
- **Sahifa:** WebView `miniAppUrl` sozlamasidagi sahifani ochadi; `telegram-web-app.js` o'rniga `assets/tg-shim.js` beriladi
  (`initData = "app:<token>"`, server `crm_app_sessions` orqali taniydi). Ekranlar serverda yangilanadi.
- **Tarqatish:** `release/registan-imtihon.apk` → `telegram-bot` cron amali `{internal:'apk'}` Storage `app/` ga ko'chiradi,
  `examApk` sozlamasini yangilaydi; botda `/android`, ilovada «Yangilash» dialogi.

## Yig'ish

```bash
cd android
echo "sdk.dir=$ANDROID_HOME" > local.properties
# keystore.properties (repoga yozilmaydi): storeFile, storePassword, keyAlias=registan, keyPassword
#   kalit zaxirasi: crm_secrets → android_keystore_b64 / android_keystore_pass
./gradlew assembleRelease lintRelease
cp app/build/outputs/apk/release/app-release.apk release/registan-imtihon.apk
```

Yangi versiyada `app/build.gradle.kts` dagi `versionCode`/`versionName` ni oshiring (har doim **bir xil kalit** bilan imzolang,
aks holda telefonlarda ustidan o'rnatilmaydi).

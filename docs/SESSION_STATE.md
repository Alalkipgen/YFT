# Session state
Overwrite this file at each checkpoint (40 lines at most). Never append. History is in git.
## Now
- 1.0.4 is published (2026-12-13): https://github.com/Alalkipgen/YFT/releases/tag/v1.0.4, from
  `main` at `d8a0db5` (PR #19), versionCode 1000400.
- APK `video-downloader-1.0.4.apk`, 7403336 bytes, SHA-256
  `1421175e19bc6c6762a8418ed61ae893dc6d8fd19a3e55ac792f906740e079db`; `verify-release-apk.sh`
  passed on the published APK: v2+v3, one signer, release certificate, upgrade-compatible with
  1.0.3 (same package and signer).
- Release draft run 49118741172 (draft), publish run 49120873285; `ALLOW_RELEASE` is back to
  false.
- The owner approved releasing 1.0.4 without the phone checks (DECISIONS.md, 2026-12-13). Branch
  CI passed: checkpoint validation, emulator smoke and Android 9 save path, minified check,
  preview APK.
## Next steps
- Owner's phone: the in-app update from 1.0.3 to 1.0.4 and a few YouTube lookups.
- New work goes under `## [Unreleased]` in `CHANGELOG.md`.

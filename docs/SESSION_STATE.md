# Session state
Overwrite this file at each checkpoint (40 lines at most). Never append. History is in git.
## Now
- Branch `work/phase-release-1.0.4`: prepare release 1.0.4 from `main` (PR #17 ejs 0.9.0 solver
  update, PR #18 youtube-solver library; libraries published as prerelease `lib-1`).
- `gradle.properties`: `yft.versionName=1.0.4`, `yft.versionCode=1000400` (version code rule).
- `CHANGELOG.md` has `## [1.0.4]` (Changed: YouTube solver library, Libraries publish; Fixed:
  YouTube solver ejs 0.9.0); notes in `docs/release/1.0.4.md`.
- The owner approved releasing 1.0.4 without the phone checks (DECISIONS.md, Testing and
  release, 2026-12-13).
## Validation and next steps
- Green CI on the branch (checkpoint validation, emulator smoke, minified check, preview APK),
  then a PR to main with a merge commit.
- Then Release draft on `main` (draft), review the draft's APK, `SHA256SUMS` and certificate line,
  set `ALLOW_RELEASE=true`, run Release draft with `publish`, set `ALLOW_RELEASE` back to false.
- After publishing: date the `CHANGELOG.md` section and start the next version's section.

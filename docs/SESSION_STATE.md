# Session state
Overwrite this file at each checkpoint (40 lines at most). Never append. History is in git.
## Now
- Branch `work/phase-solver-libs`: YouTube solver library and Libraries publish (GLOSSARY).
- `youtube-solver` (plain JVM 17) now holds `SolverEngine`, `EjsSolverProtocol`,
  `YouTubePlayerScriptRunner` and `JsonText`, moved from `app` with their packages and tests; the
  app depends on it, so its behaviour is unchanged. `EjsSolverProtocol`, `JsonText`,
  `playerIdOf` and `mainPlayerUrl` are public now (other modules use them).
- The ejs files stay in `app/src/main/assets/youtube-solver/` (WebView host, scripts); the jar
  copies them as resources (`com/alal/yft/youtube/solver/`).
- New `QjsSolverEngine`: one quickjs-ng `qjs` process per job (`qjs --std -C host.js`, job on
  stdin, solver JSON on stdout), killed when the caller stops waiting.
- `scripts/youtube-solver-qjs.sh` fetches pinned qjs 0.18.0 (sha256 85ded23b…ee24d7d) and the
  seven public players of `scripts/youtube-solver-vectors.json`, then runs
  `:youtube-solver:test` with the vector check required. Checkpoint validation runs it with the
  players cached.
- `libs-publish.yml` (by hand, main only) publishes core-model, extractor-api,
  extractor-sites and youtube-solver as `yft-<module>-<N>.jar` + `-sources.jar` + SHA256SUMS on
  prerelease `lib-<N>`.
## Validation and next steps
- Local: `bash scripts/youtube-solver-qjs.sh` passed on host: EjsSolverProtocolTest 5,
  YouTubePlayerScriptRunnerTest 7, QjsSolverEngineTest 5 (all 7 players' vectors in 33 s).
- Next: green CI, PR to main with a merge commit, then run Libraries publish with N=1 for
  Auto Flow's link import.

# Tartanism v1 release status

**Latest uploaded candidate: build 8, validated by Apple on November 17, 2026.**
The agreement blocker cleared. Apple accepted the original signed IPA and reports
the build as `VALID`. Build 8 is assigned to the private **Automation Internal**
TestFlight group, which had zero testers when it was assigned.

- App Store Connect: [Tartanism 6826004437](https://appstoreconnect.apple.com/apps/6826004437), `com.edgeless.tartanism`, iOS 1.0 **PREPARE_FOR_SUBMISSION**; build **7** was the last verified App Store version attachment. Final review submission has **not** been pressed.
- TestFlight: build **8** is `VALID` and expires February 15, 2027. Apple confirmed build 8 in **Automation Internal**. The intended tester still needs an invitation.
- V1 free, no in-app purchase, no account. App's collection is local; no app analytics/network calls found in app source. The App Store privacy questionnaire still needs David's confirmation and the general https://edgelesslab.com/privacy/ does not yet explicitly describe Tartanism.
- 6.9-inch (1320×2868) simulator screenshot is uploaded and in `fastlane/screenshots/en-US/`; copy, subtitle, keywords, support/privacy URLs and icon are staged in ASC. Marketing URL was corrected from a 404 to the live https://edgelesslab.com homepage. The release preview is `Deliverables/tartanism-submission-preview.png`.
- Verification on build-7 source: `npm test --prefix app` 144/144; `node app/seam_check.mjs` pass; `npm run ios:sync` pass; signed `xcodebuild archive` pass; `ffprobe export-probe.mp4` H.264 320×568 / 2 s. Source/asset checks are not a physical-device acceptance test.
- **David's 2-minute device test:** install build 8 once it is available in TestFlight, breed a set, open live preview, export an MP4, save it to Photos and share it; report smoothness/FPS or lag. This is the one remaining runtime risk.
- Release approval: do not submit until David explicitly replies **“submit”**, the device test passes, and the App Store privacy details/agreement are resolved.

## Inflections

1. Profile-scoped HOME hid the login keychain and broke ASC credential path expansion. With explicit real HOME and the worker keychain search list corrected by Hive, local manual signing and API calls succeeded without rotating the shared certificate.
2. Capacitor CLI requires Node 22; using `/opt/homebrew/opt/node@22/bin` fixed sync. Package's regenerated Swift manifest needed Swift tools 6.2 to build under Xcode 26.6; minimum native target is iOS 26, not the obsolete default.
3. An `INTERNAL_ONLY` export can pass VALID TestFlight and private-group checks yet ASC rejects it as an App Store version build (`409 ENTITY_ERROR.RELATIONSHIP.INVALID`). Built/uploaded build 7 with unrestricted audience, still in the *private internal* group, and verified the version→build relationship by API readback.
4. Fastlane `deliver` wrote description/keywords/subtitle/privacy before crashing on a missing review-detail response (`No data`). A narrowly scoped ASC API staging script finished the one real simulator screenshot and build attachment; screenshot state `UPLOAD_COMPLETE` verified.
5. WKWebView `capacitor://localhost` is not a shareable deep link. Share now exports the real PNG instead of copying a dead link; card/loop QR links lead to the live support site. Rich shareable-genome deep links require a later hosted web route/AASA, not a fabricated domain.

## 2026-11-12 — single-sett detail implementation (local, unsubmitted)

- Grid and collection previews now open a full-screen sett detail dialog. Separate keyboard-accessible parent controls keep selection distinct from exploration. Detail includes animated preview, pause, Keep/naming, parent selection, Share/Card, MP4, copy seed, and trait pinning.
- Preview uses the existing loop renderer with a reused tile, capped display resolution, and no watermark. It suspends while hidden, covered by another sheet, exporting, or paused; reduced-motion preference renders a still. Dialogs use native focus trapping, Escape and history Back, and restore page scroll/focus.
- Exports capture the viewed individual before asynchronous work, with a shared busy guard and sanitized filenames. Browser feedback reports a download; native feedback reports a Photos save even if subsequent sharing is cancelled. Image/video branding no longer promises a tappable replay link. Native loop export reuses its tile across frames.
- Verification: all 154 Node tests pass, including 10 new export-subject/concurrency, preview-lifecycle, and nested-modal/history checks; Vite production build passes. Existing dependency installations were reused through ignored local links, without package installation. Physical-device preview/Photos/share/MP4 acceptance remains required; this change has not been uploaded or submitted.

## Build 8 verification and handoff — November 12, 2026

- Existing task: Hermes `t_58a1a963`; existing review card `t_bcd2de02`. Worktree:
  `/Users/djm/claude-projects/projects/tartanism-finish-20261112`, branch
  `codex/tartanism-finish-20261112`, based on release commit `1ffa15c` from draft
  PR #3. The original dirty checkouts were preserved. No new task backlog.
- Adopted the existing native plugin-instance registration fix after checking
  installed Capacitor source: type registration is skipped when auto-registration
  is enabled. Photos and native video plugins are now registered as instances.
- Native video retries explicit encoder back-pressure asynchronously for at most
  two seconds per frame; permanent errors abort the session. Native filenames
  reject path components and use unique temporary destinations. Bridge logging
  is disabled so video frame data does not flood diagnostics.
- App and Clip build numbers follow Xcode's build variable (8). `exportOptions.plist`
  now specifies local **export**, matching the archive-only lane's promise; the
  separate beta lane still owns an explicitly authorized upload.
- Final Node suite: **157 passed, 0 failed**. Loop seam gate: **1,152 passed**.
  Vite build and Capacitor sync passed. Independent browser checks passed for
  grid/detail/collection state, Keep/name/reload, breeding, nested Back/Escape,
  exact viewed-subject export, safe filenames, reduced motion, animation/pause,
  mobile portrait/landscape and desktop. No page errors.
- Actual browser MP4: **H.264, 1080×1920, 120 frames, 4.000 seconds**. This is a
  real encoded/downloaded file, not the mock-encoder unit result.
- Signed `xcodebuild archive` and local `-exportArchive` succeeded. Archive
  signature verified with `codesign --verify --deep --strict`. Archive and IPA
  bundle identifiers are `com.edgeless.tartanism`, version 1.0, build 8, minimum
  iOS 26. Their web assets match `app/dist` byte-for-byte.
- Local IPA: `build/export-8/App.ipa`. Archive: `build/Tartanism-8.xcarchive`.
  [QA evidence and screenshots](../../../output/playwright/tartanism-finish-20261112/)
  include the browser script/results, real exports, build logs and IPA hash.
- [Privacy text](privacy-draft.md) and the local store description are prepared;
  no public privacy page, store metadata, PR, or app distribution was changed.

### Remaining release gates

1. Invite the intended internal tester and confirm iPhone installation. Existing
   draft PR #3 remains unmerged.
2. On the intended iPhone: open a pattern, inspect animated preview, keep/name,
   relaunch offline, export card and MP4, save to Photos, share, and check denied
   Photos permission/recovery. Chromium and compile checks do not establish
   iPhone runtime behavior. No physical-device result is claimed.
3. Approve/publish Tartanism-specific privacy text, confirm the App Store privacy
   answers, and refresh store
   screenshots with the tested native build.
4. Obtain explicit final submission approval. No App Store review submission was
   made, and no public release is implied by these local checks.

## November 13, 2026 — approved TestFlight upload blocked by Apple

- David explicitly approved uploading build 8 to internal TestFlight. This does
  not authorize App Store review, public release, code publication, tester
  invitations, or accepting legal agreements.
- Reverified clean branch `codex/tartanism-finish-20261112` at `aab4b1b` and the
  existing IPA SHA-256 against the November 12 manifest before attempting upload.
- The live ASC API returned `FORBIDDEN.REQUIRED_AGREEMENTS_MISSING_OR_EXPIRED`.
  Tested the actual upload independently: automatic app lookup failed, then
  `altool --upload-package` with explicit app ID `6826004437` reached Apple's
  ContentDelivery uploader and was rejected with the same **403** agreement code.
  Apple request ID: `V74PCJKBD57XRHNEHKROQTNGYQ`.
- Apple reports: “This request requires an in-effect agreement that has not been
  signed or has expired.” Its response directs the account holder to
  [App Store Connect Business](https://appstoreconnect.apple.com/business).
  The response does not identify the exact agreement. David must review the
  outstanding agreement before retrying. No agreement was accepted by the agent.
- No successful upload/delivery ID, processing result, group assignment, tester
  invitation, or App Store review submission. Preserve and retry the same build
  after the account gate is resolved; upload approval already exists.
- Receipt: `output/playwright/tartanism-finish-20261112/build8-upload-attempt.json`
  in the canonical workspace.

## November 17, 2026 — build 8 uploaded and validated

- The account check succeeded after David completed the agreement. The original
  signed IPA matched the recorded hash and uploaded through Apple’s uploader.
- Delivery and build ID: `863c4f04-e0fe-4dd2-bfaa-f70da78478ef`. Apple reported
  upload state `COMPLETE` and build processing state `VALID`. No export
  compliance declaration was requested.
- The app version remains in `PREPARE_FOR_SUBMISSION`. The upload used the
  existing IPA and left distribution settings and tester assignments unchanged.
- Upload receipt: `output/playwright/tartanism-finish-20261112/build8-altool-20261117.log`
  in the canonical workspace.

## Internal TestFlight group assignment

- Apple marked build 8 `READY_FOR_BETA_TESTING`. The existing private
  **Automation Internal** group had zero testers. Apple accepted the build
  assignment (HTTP 204), and the group's build list included build 8 on readback.

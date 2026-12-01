# GEN CUT AI — PHASE 03B: WINDOWS INSTALLER DOWNLOAD, SECURITY & MANUAL TESTING REPORT

**Repository:** `ragul-genz/GEN-CUT-AI`  
**Branch:** `phase-03-tauri-desktop`  
**Build Commit:** `a18a5f6`  
**GitHub Actions Run ID:** `46408696727` (`https://github.com/ragul-genz/GEN-CUT-AI/actions/runs/46408696727`)  
**Artifact Name:** `gen-cut-ai-windows-installer` (`14,878,700` bytes, ID `15372614853`)  
**Date:** 2026-11-30

---

## 1. GitHub Artifact Packaging & Browser Download Procedure

- **Verified Workflow Packaging** (`.github/workflows/desktop-windows.yml:86-94`, `frontend/src-tauri/tauri.conf.json:33-41`):
  - `tauri.conf.json` sets `"bundle": { "active": true, "targets": "all" }`, producing **both** an NSIS `.exe` installer and a WiX `.msi` installer.
  - `actions/upload-artifact@v4` uploads **both installers and the standalone binary** under `gen-cut-ai-windows-installer` (`if-no-files-found: error`):
    - `frontend/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/*.exe` (NSIS Setup `.exe`)
    - `frontend/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/msi/*.msi` (Windows Installer `.msi`)
    - `frontend/src-tauri/target/x86_64-pc-windows-msvc/release/gen-cut-ai-desktop.exe` (Standalone `.exe`)
- **Browser Download Steps** (required because GitHub Actions artifact API returns `401 Unauthorized` without an authenticated session):
  1. Open `https://github.com/ragul-genz/GEN-CUT-AI/actions/runs/46408696727` in a browser signed in to GitHub.
  2. Scroll down to the **Artifacts** section.
  3. Click **`gen-cut-ai-windows-installer`** (`14.2 MB` / `14,878,700` bytes) to download `gen-cut-ai-windows-installer.zip`.
  4. Extract the `.zip` into a clean folder (e.g. `C:\Temp\gencut-test\`).

---

## 2. Windows Security & Code-Signing Compatibility

- **Code-Signing Status**: **Unsigned** (`frontend/src-tauri/tauri.conf.json` has no `bundle.windows.certificateThumbprint` or `signCommand` configured).
- **Why Windows Application Control Blocks It**:
  - This workstation enforces **Windows Application Control / Smart App Control (`os error 4551`)**, which blocks execution of unsigned `.exe` binaries that lack a trusted **Authenticode** digital signature.
- **Compliant Recommendations** (without disabling Windows security):
  1. **Internal QA**: Run the extracted `.msi` or NSIS `.exe` on an authorized Windows 10/11 test machine or VM that permits unsigned internal QA builds.
  2. **Public / Smart App Control Distribution**: Configure **Authenticode** code signing in `tauri.conf.json` (`bundle.windows`) using an organization code-signing certificate (e.g. Azure Trusted Signing / DigiCert / Sectigo) via GitHub Actions encrypted secrets before public release.

---

## 3. Verification Status Summary (PASS / FAIL / BLOCKED / NOT TESTED)

### PASS (Verified Prerequisites & CI Build)
- **WebView2 Runtime**: Version `158.0.4370.45` present on host.
- **Host FFmpeg & FFprobe**: `ffmpeg 9.1` & `ffprobe 9.1` installed and verified.
- **Backend Health API**: `GET http://localhost:8000/api/v1/health` -> `200 OK` (`healthy`).
- **Desktop Static Export**: `npm run build:desktop` exported `41/41` pages to `frontend/out/`.
- **Windows CI Build (`46408696727`)**: `cargo test` (`x86_64-pc-windows-msvc`), `tauri build`, and `gen-cut-ai-windows-installer` upload all succeeded.

### FAIL
- None (`0` failures in current build/config).

### BLOCKED (Environment / Policy)
- **Automated Artifact Download**: Blocked by GitHub `401 Unauthorized` (no authenticated `gh` CLI or token in agent environment).
- **Local Workstation `.exe` Execution**: Blocked by Windows Application Control (`os error 4551`) on unsigned binaries.

### NOT TESTED (11 Manual Desktop Runtime Tests)

| # | Test | Status |
|---|------|--------|
| 1 | Install application (NSIS `.exe` or `.msi`) | **NOT TESTED** |
| 2 | Launch application (`GEN CUT AI`) | **NOT TESTED** |
| 3 | Verify desktop window (title, dark `#090A0F` shell, resize, no Vercel redirect) | **NOT TESTED** |
| 4 | Verify login (`/login` -> authenticated session inside desktop) | **NOT TESTED** |
| 5 | Test native video picker (`Probe Local Video (FFprobe)` in `/app/settings`) | **NOT TESTED** |
| 6 | Test native folder picker (`Choose Folder` in `/app/settings`) | **NOT TESTED** |
| 7 | Create local project (`Save Local Project Snapshot` in `/app/settings`) | **NOT TESTED** |
| 8 | Save and reopen project (verify persistence & `.bak` recovery) | **NOT TESTED** |
| 9 | Verify FFmpeg and FFprobe detection (`Native FFmpeg: Ready` badge) | **NOT TESTED** |
| 10 | Verify backend connection (`Cloud API: online` badge for `http://localhost:8000/api/v1`) | **NOT TESTED** |
| 11 | Close application safely (File -> Exit / window X with zero crash dialogs) | **NOT TESTED** |

---

## 4. Complete Manual Runtime Testing Guide (For Authorized Windows Test Machine)

1. **Install Application**: Run the extracted `.msi` or NSIS `*-setup.exe` from `gen-cut-ai-windows-installer.zip`. Confirm installation completes and creates the Start Menu / Desktop shortcut for **GEN CUT AI**.
2. **Launch & Window Check**: Open **GEN CUT AI**. Confirm the window title reads **`GEN CUT AI — GEN Z Neural-X Studio`**, background is dark (`#090A0F`), window resizes/maximizes/minimizes smoothly, and DevTools/address bar shows the local packaged frontend (not `https://gen-cut-ai.vercel.app/`).
3. **Login & Backend Check**: Ensure the local FastAPI backend (`http://localhost:8000`) is running (or your configured `NEXT_PUBLIC_API_URL`), sign in on `/login`, and navigate to **Settings** (`/app/settings`). Confirm **Cloud API** shows `online`.
4. **FFmpeg & FFprobe Check**: In **Settings -> Desktop Runtime & Native Diagnostics**, confirm **Native FFmpeg** shows `Ready` and displays the detected `ffmpeg version`.
5. **Native Folder Picker**: Click **Choose Folder**, select a local directory in the native Windows dialog, and verify **Media Storage Folder** updates and persists after clicking **Refresh**.
6. **Native Video Picker & FFprobe**: Click **Probe Local Video (FFprobe)**, select a local `.mp4`/`.mov` file in the native Windows file dialog, and verify resolution, FPS, duration, and video/audio codecs appear.
7. **Local Project Create / Save / Reopen**: Click **Save Local Project Snapshot**, confirm the counter increments, close **GEN CUT AI** (`File -> Exit GEN CUT AI` or window close button `X`), reopen the app, and verify in `%APPDATA%\ai.genzneuralx.gencut\projects\` (and in Settings counter) that the `.gencut.json` project persists cleanly without errors.

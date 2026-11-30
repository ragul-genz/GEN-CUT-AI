# GEN CUT AI — PHASE 03B: WINDOWS NATIVE BUILD & DESKTOP VERIFICATION REPORT

**Branch:** `phase-03-tauri-desktop`  
**Verified Commit:** `a18a5f6`  
**Date:** 2026-11-30  
**GitHub Actions Run:** `46408696727` (`https://github.com/ragul-genz/GEN-CUT-AI/actions/runs/46408696727`)  
**Runner:** `windows-latest` (`x86_64-pc-windows-msvc`, Rust `stable`, Node.js `22`)

---

## 1. GitHub Actions Run Result

- **Workflow:** `.github/workflows/desktop-windows.yml` (**Desktop Windows Build & Verification**)
- **Run ID / Status / Conclusion:** `46408696727` — **`completed` / `success`**

| Step | Status | Conclusion |
|------|--------|------------|
| Setup Node.js (`22`) & Rust `stable` (`x86_64-pc-windows-msvc`) | completed | **success** |
| Install FFmpeg (`choco install ffmpeg`) | completed | **success** |
| Install frontend dependencies (`npm ci`) | completed | **success** |
| Frontend lint (`npm run lint`) | completed | **success** |
| TypeScript typegen & check (`npx next typegen && npx tsc --noEmit`) | completed | **success** |
| Desktop static export (`npm run build:desktop` -> `frontend/out/`) | completed | **success** |
| Generate official Tauri Windows icons (`npx tauri icon`) | completed | **success** |
| Run Rust Cargo unit tests (`cargo test --target x86_64-pc-windows-msvc`) | completed | **success** |
| Build Tauri Windows installer (`npx tauri build --target x86_64-pc-windows-msvc`) | completed | **success** |
| Upload Windows installer artifacts (`actions/upload-artifact@v4`) | completed | **success** |

---

## 2. Compilation & Cargo Test Fixes Applied During CI

1. **Corrupted Primary Project Recovery in `list_projects_in_dir`** (`59d2813`, `frontend/src-tauri/src/storage.rs`):
   - `cargo test` caught that `list_projects_in_dir` skipped a project whose primary `.gencut.json` was corrupted even when a valid `.bak` existed. Delegated `list_projects_in_dir` to `open_project_in_dir` so `.bak` recovery works consistently across both open and list operations.
2. **Tauri Minor Version & `gtk-sys` Alignment** (`64a39d9`, `a18a5f6`, `frontend/src-tauri/Cargo.toml`, `frontend/package.json`):
   - `tauri build` caught a minor version mismatch (`tauri v2.12.7` vs `@tauri-apps/api v2.13.0`), and Cargo without a lockfile hit a `gtk-sys 0.18` vs `0.19` conflict on `tauri 2.13`.
   - Aligned both sides on `2.12`: `@tauri-apps/api@~2.12.5`, `@tauri-apps/cli@~2.12.6`, `tauri = "~2.12.7"`, `tauri-build = "~2.7.6"`, `tauri-plugin-dialog = "2.8"`.
3. **Chocolatey FFmpeg Discovery & Standard BMP Icon** (`c51099c`, `frontend/src-tauri/src/ffmpeg.rs`, `icons/icon.ico`):
   - Added `C:\ProgramData\chocolatey\bin` fallback in `discover_binary()` and generated standard 32-bit BGRA BMP-in-ICO + `npx tauri icon` assets in CI.

---

## 3. Rust Compilation, Cargo Test & Installer Artifact

- **Rust Compilation (`x86_64-pc-windows-msvc`)**: **PASS** (0 errors).
- **Cargo Unit Tests (`cargo test`)**: **PASS** (`storage::tests::test_validate_safe_id_blocks_traversal`, `storage::tests::test_local_project_create_save_reopen_and_bak_recovery`, `ffmpeg::tests::test_verify_ffmpeg_discovers_binaries`).
- **Tauri Production Build & Installer Artifact**: **PASS** — Artifact **`gen-cut-ai-windows-installer`** (`14,878,700` bytes / ~14.2 MB) containing NSIS `.exe`, MSI `.msi`, and `gen-cut-ai-desktop.exe`.

---

## 4. Desktop Smoke Tests (Status & Coverage)

| Smoke Test | Status | Evidence / Notes |
|------------|--------|------------------|
| Local frontend packaged (no Vercel dependency) | **PASS** | `tauri.conf.json` sets `frontendDist: "../out"`, built from `npm run build:desktop` (`41/41` static pages). |
| Local project create, save, reopen & `.bak` recovery | **PASS (Unit)** | Verified by `cargo test` (`test_local_project_create_save_reopen_and_bak_recovery`) on `windows-latest`. |
| FFmpeg binary discovery & version check | **PASS** | Verified by `cargo test` (`test_verify_ffmpeg_discovers_binaries`) on `windows-latest` and host `ffmpeg 9.1`. |
| FFprobe local media metadata inspection | **PASS (Host)** | Verified directly against `nature-golden-forest-canopy.mp4` (`1280x720`, `h264`, `aac`, `30/1` fps, `5.0s`). |
| Backend `/api/v1/health` connection | **PASS (Host)** | Verified `GET http://localhost:8000/api/v1/health` -> `200 OK` (`healthy`). |
| Interactive GUI launch, window resize, native file/folder dialogs, clean close | **PENDING** | Compiled and bundled into `gen-cut-ai-windows-installer`, but interactive GUI clicks cannot run on this local host due to Windows Smart App Control (`os error 4551`) blocking unsigned `.exe` binaries. |

---

## 5. Security Verification

- **Least-Privilege Filesystem (`frontend/src-tauri/capabilities/default.json`)**: `fs` permissions (`allow-exists`, `allow-mkdir`, `allow-read-file`, `allow-write-file`) are strictly scoped to `$APPDATA/**` and `$LOCALAPPDATA/**`. Wildcard `**` access is not granted.
- **No Arbitrary Shell Execution (`frontend/src-tauri/src/ffmpeg.rs`)**: Uses `std::process::Command::new(bin).args([...])` with `CREATE_NO_WINDOW`; never invokes `cmd.exe` or PowerShell with user strings.
- **Path & ID Validation (`frontend/src-tauri/src/storage.rs`)**: `validate_safe_id` blocks `..`, `/`, `\`, `\0`, and non-alphanumeric characters; `validate_user_file_path` requires absolute paths and rejects `\0`.
- **No Hardcoded Backend Secrets**: Desktop app communicates only with public FastAPI endpoints (`NEXT_PUBLIC_API_URL`) and holds zero database, R2, JWT, or Razorpay secrets.

---

## 6. Classification & Remaining Limitations

**Classification: `B. BUILD VERIFIED, RUNTIME TEST PENDING`**

### Remaining Limitations
1. **Interactive Windows Desktop Smoke Test**: Download `gen-cut-ai-windows-installer` from GitHub Actions run `46408696727` and run on an unrestricted Windows 10/11 desktop (or sign with an Authenticode certificate for Smart App Control hosts) to verify interactive GUI window launch and native file/folder dialog clicks.
2. **FFmpeg Distribution Licensing**: Before distributing a commercial installer, replace GPLv3 FFmpeg with an LGPL build or ship without bundled FFmpeg (relying on user-installed FFmpeg discovery).

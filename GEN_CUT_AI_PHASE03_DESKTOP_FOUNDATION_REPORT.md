# GEN CUT AI — PHASE 03: TAURI V2 DESKTOP FOUNDATION REPORT

**Branch:** `phase-03-tauri-desktop`  
**Date:** 2026-11-30  
**Tauri Version:** `@tauri-apps/cli@^2` (`tauri` v2.12.7, `tauri-build` v2.7.6, plugins `dialog`, `fs`, `os`, `shell` v2)  
**Rust Version:** `rustc 1.100.1 (20ddd0171 2026-11-25)` (`stable-x86_64-pc-windows-msvc` & `stable-x86_64-pc-windows-gnu`)  
**Node / npm:** `v26.4.0` / `11.17.0`

---

## 1. Architecture Implemented

- **Hybrid Desktop + Cloud Architecture**:
  - **Local Desktop Frontend**: Next.js 16 static export (`frontend/out/`, `41/41` pages) packaged directly into Tauri v2 `frontendDist: "../out"`, requiring zero dependency on Vercel or Node.js at runtime.
  - **Rust Core (`frontend/src-tauri/src/`)**:
    - `lib.rs` & `main.rs`: Tauri v2 desktop shell, dark window (`#090A0F`, `1440×900`, min `1024×680`, resizable, minimize/maximize/close), native Windows application menu (`File -> New AI Project / Desktop Settings / Exit`, `Edit`, `View -> Fullscreen`) emitting `desktop://navigate`.
    - `storage.rs`: Least-privilege AppData/LocalAppData project, cache, temp, and settings storage with path traversal guards, atomic `.tmp` + `.bak` saves, missing media detection, and corrupted-JSON `.bak` recovery.
    - `ffmpeg.rs`: Safe `ffmpeg.exe`/`ffprobe.exe` discovery (sidecar `binaries/`, WinGet Links, `PATH`), `CREATE_NO_WINDOW` non-shell `Command` execution, version verification, and structured `probe_local_media` metadata extraction.
  - **Cloud Integration**: Retains FastAPI (`http://localhost:8000/api/v1` / configurable `NEXT_PUBLIC_API_URL`), PostgreSQL, Redis/Celery, Razorpay, and Cloudflare R2 without exposing backend secrets in desktop code.

---

## 2. Files Created & Modified

### Created
- `frontend/src-tauri/Cargo.toml`
- `frontend/src-tauri/build.rs`
- `frontend/src-tauri/tauri.conf.json`
- `frontend/src-tauri/capabilities/default.json`
- `frontend/src-tauri/.gitignore`
- `frontend/src-tauri/icons/32x32.png`, `128x128.png`, `icon.ico`
- `frontend/src-tauri/src/main.rs`
- `frontend/src-tauri/src/lib.rs`
- `frontend/src-tauri/src/storage.rs`
- `frontend/src-tauri/src/ffmpeg.rs`
- `frontend/scripts/build-desktop.mjs`
- `frontend/src/lib/desktop/tauri-bridge.ts`
- `frontend/src/components/desktop/desktop-settings-panel.tsx`
- `frontend/src/app/app/(workspace)/projects/analysis/page.tsx`

### Modified
- `frontend/package.json` & `frontend/package-lock.json` (`@tauri-apps/cli`, `@tauri-apps/api`, `dialog`, `fs`, `shell`, `os`, `build:desktop`)
- `frontend/next.config.ts` (conditional `TAURI_DESKTOP_BUILD=1` -> `output: "export"`, `images: { unoptimized: true }`)
- `frontend/src/app/globals.css` (`@source not "../../src-tauri";` to prevent Tailwind v4 Turbopack from scanning Rust build lockfiles)
- `frontend/src/lib/constants/routes.ts` (query-param desktop routing when `NEXT_PUBLIC_DESKTOP_MODE=true`)
- `frontend/src/app/app/(workspace)/editor/page.tsx` (handles `?projectId=...` in desktop export)
- `frontend/src/app/app/editor/[projectId]/page.tsx` & `frontend/src/app/app/(workspace)/projects/[id]/analysis/page.tsx` (`generateStaticParams` for static export)
- `frontend/src/app/app/(workspace)/settings/page.tsx` (embedded `DesktopSettingsPanel`)
- `frontend/src/components/dashboard/dashboard-shell.tsx` (native menu `desktop://navigate` listener)

---

## 3. Frontend Integration Details

- **Static Export Limitation & Resolution**:
  - Next.js `output: "export"` is incompatible with `src/proxy.ts` middleware and Server Components calling `cookies()` (`src/app/admin/**`), and cannot pre-render arbitrary runtime UUIDs on `/app/editor/[projectId]`.
  - **Solution implemented**: `npm run build` (Vercel web deployment) remains 100% unchanged (`47/47` routes + `proxy.ts`). `npm run build:desktop` (`scripts/build-desktop.mjs`) stashes `proxy.ts` and `/admin` SSR pages in a temp dir during `next build` (restoring in `finally`), sets `NEXT_PUBLIC_DESKTOP_MODE=true` so links route to `/app/editor?projectId=...` and `/app/projects/analysis?id=...`, and outputs `frontend/out/` (`41/41` static pages).

---

## 4. Security Capability Configuration (`capabilities/default.json`)

- Grants only `core:default`, window controls (`minimize`, `maximize`, `unmaximize`, `close`, `set-title`), `dialog:allow-open`, `dialog:allow-save`, `os:default`, and `fs` permissions (`allow-exists`, `allow-mkdir`, `allow-read-file`, `allow-write-file`) **strictly scoped to `$APPDATA/**` and `$LOCALAPPDATA/**`**.
- Unrestricted filesystem access (`**`) is not granted. Rust validates project IDs (`validate_safe_id`) and media paths (`validate_user_file_path`) and never invokes a system shell (`Command::new` with explicit args).

---

## 5. FFmpeg Licensing & Distribution Notes

- The Windows host currently has `ffmpeg 9.1-full_build-www.gyan.dev` (GPLv3 full build).
- **Important**: Before distributing bundled FFmpeg binaries inside a commercial desktop installer, either switch to an **LGPLv2.1+ build** (without `--enable-gpl` / `--enable-nonfree`, or dynamically linked) or comply with GPLv3 source-disclosure terms, or discover user-installed FFmpeg/WinGet binaries at runtime as implemented in `ffmpeg.rs`.

---

## 6. Test Results (Actual Evidence)

| # | Test | Status | Evidence |
|---|------|--------|----------|
| 1 | Tauri development startup (`tauri dev`) | **BLOCKED** | Blocked by Windows Application Control (`os error 4551`) preventing execution of unsigned `cargo` `build_script_build.exe` on this host. |
| 2 | Windows desktop application startup | **BLOCKED** | Same host Application Control policy (`os error 4551`) blocks compiling/running unsigned Rust `.exe`. |
| 3 | Frontend loading (desktop static bundle) | **PASS** | `npm run build:desktop` exported `41/41` static pages into `frontend/out/` (`exit 0`). |
| 4 | Window resize & lifecycle | **BLOCKED** | Window config (`resizable: true`, `minWidth: 1024`, `minHeight: 680`) and menu handlers implemented in `tauri.conf.json` & `lib.rs`; runtime execution blocked by `os error 4551`. |
| 5 | Native file picker | **BLOCKED** | Implemented via `@tauri-apps/plugin-dialog` in `tauri-bridge.ts`; interactive desktop runtime blocked by `os error 4551`. |
| 6 | Native folder picker | **BLOCKED** | Implemented via `desktopBridge.pickFolder()` & `DesktopSettingsPanel`; interactive desktop runtime blocked by `os error 4551`. |
| 7 | Local project creation (`storage.rs`) | **BLOCKED** | Unit test `test_local_project_create_save_reopen_and_bak_recovery` written in `storage.rs`; `cargo test` blocked by `os error 4551` on `serde` `build_script_build.exe`. |
| 8 | Local project save & reopen (`storage.rs`) | **BLOCKED** | Atomic `.tmp`/`.bak` save & recovery implemented and covered by `cargo test`; blocked by `os error 4551`. |
| 9 | FFmpeg version check | **PASS** | Host `ffmpeg -version` & `ffprobe -version` returned `ffmpeg version 9.1-full_build-www.gyan.dev` (`exit 0`). |
| 10 | FFprobe media metadata test | **PASS** | `ffprobe -v quiet -print_format json -show_format -show_streams` on `nature-golden-forest-canopy.mp4` returned `1280x720`, `h264`, `aac`, `30/1` fps, `5.000000s` (`exit 0`). |
| 11 | Backend health connection | **PASS** | `GET http://localhost:8000/api/v1/health` returned `{"status":"healthy","dependencies":{"database":"configured","redis":"configured","celery":"configured","ffmpeg":"ffmpeg"}}` (`exit 0`). |
| 12 | Existing web build (`npm run build`) | **PASS** | `next build` built `47/47` routes + `Proxy (Middleware)` (`exit 0`). |
| 13 | Existing frontend lint & TypeScript checks | **PASS** | `npm run lint` (`0` errors), `npx next typegen`, and `npx tsc --noEmit` (`0` errors) all passed (`exit 0`). |
| 14 | Tauri production build (`tauri build`) | **BLOCKED** | Blocked by Windows Application Control (`os error 4551`: `An Application Control policy has blocked this file`) when Cargo runs `build_script_build.exe` for `serde` / `tauri`. |

---

## 7. Known Limitations & Remaining Tasks

1. **Windows Smart App Control (`os error 4551`)**: Local Cargo `build_script_build.exe` execution is blocked on this Windows workstation. Running `cargo test` and `npm run tauri build` on an unrestricted Windows runner / GitHub Actions `windows-latest` CI (with code-signing certificate for distribution) will compile and package the NSIS/MSI installer.
2. **Next Phase (Phase 04 — Do not start automatically)**: Desktop native FFmpeg render execution (reusing `render_engine_service.py` filtergraph logic or local sidecar) and local-to-cloud project sync.

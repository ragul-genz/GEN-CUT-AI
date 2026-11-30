# GEN CUT AI — Phase 1 Redesign Pre-Implementation Audit

- **Company**: GEN Z Neural-X
- **Product**: GEN CUT AI (`Upload. Describe. Get Edited.`)
- **Purpose**: Complete baseline audit of routes, design tokens, components, fake/static data, and backend APIs prior to executing Phases 2–11 of the Professional NLE Application Redesign.

---

## 1. Current Architecture & Routes Audited

### Frontend Routes (`frontend/src/app`)
- **Marketing & Legal**: `/`, `/features`, `/how-it-works`, `/pricing`, `/about`, `/contact`, `/faq`, `/brand`, `/privacy`, `/terms`, `/refund-policy`.
- **Authentication**: `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/two-factor`, `/oauth/google/callback`.
- **Workspace (`/app/*` inside `DashboardShell`)**: `/app` (Dashboard), `/app/projects`, `/app/projects/new` (`/app/new` alias), `/app/projects/[id]/analysis`, `/app/editor` (Launcher), `/app/editor/[projectId]` (Full NLE Studio), `/app/templates`, `/app/brand-kit`, `/app/assets`, `/app/exports`, `/app/billing`, `/app/usage`, `/app/team`, `/app/notifications`, `/app/support`, `/app/settings`.
- **Admin (`/admin/*`)**: `/admin`, `/admin/users`, `/admin/jobs`, `/admin/analytics`.

### Backend APIs Available (Verified Operational)
- **Auth & Users**: `/api/v1/auth/{register,login,logout,refresh,me,verify-email,forgot-password,reset-password,2fa/*,oauth/google/*}`
- **Projects & Uploads**: `/api/v1/projects`, `/api/v1/projects/{id}`, `/analysis`, `/analysis/approve`, `/timeline`, `/revisions/{id}/restore`, `/api/v1/uploads/{storage-status,media,media/file,analyze-reference}`
- **Video Analysis (Step 9B)**: `/api/video/{analyze,{id}/analysis,{id}/metadata,{id}/scenes,{id}/retry}`
- **Speech, Silence & Captions (Step 9C)**: `/api/transcription/{start,{id},{id}/segments,{id}/export,{id}/import}`, `/api/silence/{detect,preview}`
- **AI Editing Brain (Step 9D)**: `/api/ai/edit/{capabilities,suggest,highlights,shorts,apply,{job_id},project/{project_id}}`
- **Render Engine (Step 9E)**: `/api/render/{start,history,{id}/status,{id}/cancel,{id}/retry,{id}/download,{id}}`
- **Infra**: `/api/v1/health`, `/api/ai/{health,system-status,ffmpeg-check}`

---

## 2. Audit Findings: Gaps, Static Data & UX Friction

### A. Visual & Structural Mismatch
1. **Light SaaS vs Dark NLE Split**: `/app/editor/[projectId]` renders in a sleek dark NLE palette (`--studio-bg: #090a0f`, `--studio-panel: #10121a`), whereas `/app` Dashboard, `/app/projects/new`, `/app/assets`, `/app/exports`, and `/app/templates` render in a generic light SaaS card layout (`#ffffff` / `#f7f8fa`).
2. **Cluttered SaaS Sidebar**: `DashboardShell` lists 14 items across 4 groups (`Brand Kit`, `Subscription`, `Team Workspace`, `Help & Support`, static `Notifications` badge `2`) rather than a focused creative studio navigation (`Dashboard`, `New Project`, `My Projects`, `AI Editor`, `Media Library`, `Templates`, `AI Tools`, `Export History`, `Settings`).

### B. Fake / Hardcoded Data & Mix-ins Found
1. `frontend/src/features/analytics/components/dashboard-overview.tsx`: Hardcodes `availableCredits = 114`, `totalCredits = 300`, static `WEEKLY_USAGE` bars, `$79 / month` renewal text, and `INITIAL_NOTIFICATIONS` even when signed into a real backend account.
2. `frontend/src/features/projects/components/project-list-overview.tsx` & `frontend/src/app/app/(workspace)/editor/page.tsx`: Concatenate `WORKSPACE_PROJECTS` seeded demo projects together with real user `remoteProjects`.
3. `frontend/src/app/app/(workspace)/exports/page.tsx`: Falls back to static `EXPORT_HISTORY` if a newly authenticated user has `0` jobs.
4. `frontend/src/features/assets/components/asset-library-panel.tsx`: Uses hardcoded `MEDIA_ASSETS` and stores local file picks only in React state (`"Pending FFprobe"`) instead of calling `uploadsService` or reading real uploaded clips from the user's projects.
5. `frontend/src/app/app/(workspace)/usage/page.tsx` & `notifications/page.tsx`: Render static hardcoded numbers (`186 mins`, `Product Launch Reel — Q4`, mock unread alerts) instead of live backend project/render/AI job telemetry.
6. `frontend/src/lib/constants/brand.ts`: Tagline reads `"Every Frame. Perfectly Crafted."` rather than `"Upload. Describe. Get Edited."`.

### C. Missing End-to-End Automated AI Workflow (Core Product Vision)
- Currently, creating a project in `/app/projects/new` stops at saving DB metadata. Users must manually navigate through multiple disconnected sub-tabs in `/app/editor/[projectId]` (`Run Video Analysis` -> `Speech & STT` -> `AI Assistant` -> `Suggest` -> `Accept` -> `Export`) to get an edited video.
- **Required Solution (Using Existing Real APIs Only)**: Orchestrate a transparent, stage-by-stage **"Generate My Video"** workflow connecting `Upload -> Project Create -> Step 9B Video Analysis -> Step 9C Speech & Captions -> Step 9D Qwen Editing Brain -> Apply AI Timeline -> Step 9E FFmpeg Render -> Live Video Preview + Download + Manual Editor handoff`, tracking real backend job statuses without fabricated progress.

### D. Missing Backend Integrations (Documented, Not Fabricated)
- Billing / credit ledger endpoints (`/api/v1/billing/*` — credits/minutes metering not yet built in Postgres).
- Persistent asset library index table independent of projects (can currently be aggregated cleanly from user `projects.raw_assets`, `reference_asset`, and `ai_processing_jobs` artifacts).
- WebSocket job push stream (`/ws/jobs/{jobId}` — handled reliably via real HTTP polling).
- Legacy `POST /api/v1/jobs` returns `501` (superseded by `/api/render/start`).

---

## 3. Reusable Components & Preservation Plan
- Reuse `Card`, `Badge`, `Button`, `Input`, `Dialog`, `Tabs`, `ListToolbar`, `PaginationBar`, `StepRawUpload`, `StepReferenceVideo`, `TimelineWorkspace`, `AiBrainPanel`, `AiEnginePanel`, `BackendStatusPill`, `BrandLogo`, and `services/*`.
- Preserve all route paths in `ROUTES` so no existing bookmarks or regression tests break (`qa_step9a`–`qa_step9g`, `qa_full_wizard_review.mjs`, `qa_full_regression_routes.mjs`).

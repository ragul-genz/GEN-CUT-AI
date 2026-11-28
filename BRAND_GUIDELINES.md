# GEN CUT AI — Brand Identity Guidelines

> **GEN CUT AI**  
> *Every Frame. Perfectly Crafted.*  
> **A Product by GEN Z Neural-X.**

---

## 1. Parent Lineage & Symbol Concept
GEN CUT AI inherits the signature DNA of **GEN Z Neural-X**: an obsidian black neural sphere encircled by blue and purple orbital energy ribbons.  
For **GEN CUT AI**, this core is evolved with a precision **16:9 cinematic frame aperture** (four razor-sharp corner brackets) and a **diagonal light-blade cut** cleanly bisecting the sphere—representing frame-accurate AI editing and intelligent scene cuts.

---

## 2. Brand Color Palette

| Token | Hex | Usage |
| :--- | :--- | :--- |
| **Neural Obsidian** | `#090A0F` | Central neural sphere, dark studio backgrounds, primary ink |
| **Electric Blue** | `#4B4DFF` | Upper orbital ribbon, primary CTAs, active states |
| **Quantum Purple** | `#6D3DFF` | Lower orbital ribbon, brand gradients (`135deg, #6D3DFF -> #4B4DFF`) |
| **Laser Cyan** | `#38BDF8` | Orbital entry highlight and blade edge |
| **Luminous Violet** | `#A855F7` | Orbital exit accent |
| **Studio Slate** | `#E2E8F0` | Dark-mode cinema frame brackets |

---

## 3. Typography
- **Primary Typeface**: `Inter` (Bold `700`/`800` for wordmarks & headlines, `400`/`500` for body copy).
- **Monospace / Timecode**: `JetBrains Mono` for frame timecodes (`00:00:00:00`), FPS, and technical telemetry.
- **Wordmark Styling**: `GEN CUT` in uppercase geometric tracking (`0.14em`) paired with the `AI` badge chip.

---

## 4. Logo Versions & Reusable Components

### React Components
- [`BrandMark`](file:///d:/GEN%20CUT%20AI/frontend/src/components/shared/brand-mark.tsx) — Icon-only vector emblem (`surface: "light" | "dark" | "mono"`, `framed`, `size`)
- [`BrandLogo`](file:///d:/GEN%20CUT%20AI/frontend/src/components/shared/brand-logo.tsx) — Full logo lockup (`variant: "full" | "stacked" | "icon"`, `surface: "light" | "dark" | "mono"`, `showTagline`, `showAttribution`)

### Static SVG & Favicon Assets
- **Favicon (App Router)**: [icon.svg](file:///d:/GEN%20CUT%20AI/frontend/src/app/icon.svg), [apple-icon.svg](file:///d:/GEN%20CUT%20AI/frontend/src/app/apple-icon.svg)
- **Icon-Only**: [gencut-icon.svg](file:///d:/GEN%20CUT%20AI/frontend/public/brand/gencut-icon.svg)
- **White Background**: [gencut-logo-light.svg](file:///d:/GEN%20CUT%20AI/frontend/public/brand/gencut-logo-light.svg)
- **Dark Background**: [gencut-logo-dark.svg](file:///d:/GEN%20CUT%20AI/frontend/public/brand/gencut-logo-dark.svg)
- **Monochrome**: [gencut-logo-mono.svg](file:///d:/GEN%20CUT%20AI/frontend/public/brand/gencut-logo-mono.svg)
- **Favicon Standalone**: [gencut-favicon.svg](file:///d:/GEN%20CUT%20AI/frontend/public/brand/gencut-favicon.svg)

---

## 5. Usage Rules
- Maintain clear space equal to at least **25% of the emblem height** around the lockup.
- Never stretch, skew, or recolor the orbital ribbons outside the approved blue/purple or monochrome specs.
- Use `surface="dark"` on `#090A0F`–`#12141F` studio/admin surfaces and `surface="light"` on `#FFFFFF`–`#F5F5F7` marketing/dashboard surfaces.
- Interactive brand showcase available at `/brand`.

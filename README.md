# Resume Static Site & JD Tailoring Workbench

A modular, clean, and easily maintainable static resume site, interactive JD tailoring workbench, and ATS-native DOCX/PDF exporter built with **Bun**, **TypeScript**, and **TOML**.

## Project Architecture

```text
resume/
├── content/                      # Edit your resume content here (No HTML needed!)
│   ├── config.toml               # Section order, visibility defaults & [[versions]] targets
│   ├── profile.toml              # Name, title, location, and dynamic [[contacts]]
│   ├── summary.toml              # Summary paragraph & per-version [[variants]]
│   ├── skills.toml               # Technical skills and categories
│   ├── experience.toml           # Work experience and achievements
│   ├── projects.toml             # Projects, repo links, and highlights
│   └── education.toml            # Degrees, institutions, and coursework
├── src/                          # Modular TypeScript compilation engine
│   ├── index.ts                  # CLI entrypoint (--build, --dev)
│   ├── builder.ts                # Compiles all versioned static pages and customize.html
│   ├── export.ts                 # Exports ATS-native DOCX & Word PDFs into dist/
│   ├── server.ts                 # Dev server with SSE live-reload
│   ├── exporters/
│   │   └── docx.ts               # Zero-dependency OpenXML (.docx) resume generator
│   ├── types/
│   │   └── resume.ts             # TypeScript interfaces for all TOML files
│   ├── utils/
│   │   ├── markdown.ts           # Universal inline & block Markdown parser
│   │   ├── loader.ts             # TOML/Markdown loader & schema validator
│   │   ├── versions.ts           # Multi-version TOML tag filtering & resolution
│   │   └── html.ts               # Safe HTML escaping helpers
│   └── components/               # Isolated UI component renderers
│       ├── section.ts            # Shared section header & divider wrapper
│       ├── version-nav.ts        # Print-hidden version switcher bar for static pages
│       ├── header.ts             # Profile & contacts renderer
│       ├── summary.ts            # Summary renderer
│       ├── skills.ts             # Skills renderer
│       ├── experience.ts         # Experience renderer
│       ├── projects.ts           # Projects renderer
│       ├── education.ts          # Education renderer
│       └── customizer-ui.ts      # Client-side JD tailoring workbench controller
├── templates/
│   ├── index.html                # Public landing page template
│   └── customize.html            # Interactive JD Tailoring Workbench template
├── dist/                         # Generated ATS-ready DOCX & native Word PDFs (`bun run export`)
├── assets/                       # Icons & SVGs
├── style.css                     # Custom styling & A4 print CSS
├── index.html                    # Generated General resume (default)
├── sre.html                      # Generated Platform / SRE resume
└── customize.html                # Generated interactive JD tailoring page (works on GH Pages!)
```

## Multi-Version TOML Tagging

Define target pages in `content/config.toml` under `[[versions]]` (e.g., `default` → `index.html`, `sre` → `sre.html`). Each version can optionally override `title` (header headline) and `sections` (ordering/visibility).

Across `summary.toml`, `skills.toml`, `experience.toml`, `projects.toml`, `education.toml`, and `profile.toml`, you can tag entries with `versions`:
- **Omit `versions`**: Included in all static versions (unless `enabled = false`).
- **`versions = ["sre"]`**: Included only in the `sre` build.
- **`enabled = false`**: Hidden from all static builds, while remaining toggleable in `customize.html`.
- **Per-bullet tagging**: Entries in `highlights` / `details` accept either a plain string or an inline TOML table `{ text = "...", versions = ["sre"] }`.

## Universal Markdown Support

Every text field across all `.toml` files supports Markdown syntax:
- **Bold**: `**bold text**` or `__bold text__`
- **Italic**: `*italic text*` or `_italic text_`
- **Inline Code**: `` `code` ``
- **Links**: `[label](https://example.com)`
- **Strikethrough**: `~~text~~`

## JD Tailoring Workbench (`customize.html`)

Accessible locally at `http://localhost:3000/customize.html` or on GitHub Pages at `<your-site>/customize.html`:
- **Built-in TOML Version Presets**: Switch between `General` and `Platform / SRE` directly from the navbar dropdown, or save custom presets in browser storage.
- **Live Headline & Summary Editing**: Tailor your target job title and summary with live Markdown rendering.
- **Section Reordering & Toggling**: Drag-and-drop sections, skills, jobs, projects, and individual bullets.
- **Clean PDF Print**: Click **Print / Export PDF** (`Ctrl+P`)—the studio UI and version switcher automatically hide and output a crisp A4 PDF.

## Quick Commands

### Build Static Web Pages (`index.html`, `sre.html`, `customize.html`)
```bash
bun run build
```

### Export ATS-Ready `.docx` & Native Word `.pdf` (`dist/`)
Generates clean, single-column A4 `.docx` files directly from `content/*.toml` (zero dependencies) and—on Windows with Microsoft Word installed—exports them as native Microsoft Word PDFs (avoiding Chromium `Skia/PDF` ATS parser issues on Indeed/Workday):
```bash
bun run export
```
Outputs:
- `dist/Sirapob_Phasut_Resume.docx` & `dist/Sirapob_Phasut_Resume.pdf`
- `dist/Sirapob_Phasut_Platform_SRE_Resume.docx` & `dist/Sirapob_Phasut_Platform_SRE_Resume.pdf`

### Start Live-Reload Development Server
```bash
bun run dev
```
- General Resume: `http://localhost:3000/`
- Platform / SRE Resume: `http://localhost:3000/sre.html` (or `/sre`)
- Tailoring Workbench: `http://localhost:3000/customize.html` (or `/customize`)

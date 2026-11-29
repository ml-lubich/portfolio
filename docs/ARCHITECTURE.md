# Architecture
## Hero 3D brain

| Concern | Where it lives | What to tune |
|--------|----------------|--------------|
| **Whole brain size** (mesh + lines + hit sphere) | `components/brain/brain-wireframe.tsx` — `useInitialScale()` | Breakpoints `0.46` / `0.48` / `0.54` by initial `innerWidth` (frozen after first read). |
| **Neural orb sprites** (glowing dots only) | `components/brain/constants.ts` — `getBrainOrbViewportTier()` controls active count, `sizeBase` / `sizeAmp`, `uSizeMul`, `trailGlowMul`, and `pointGlowMul`. `brain-wireframe.tsx` applies `uSizeMul` + `uPointGlowMul`; `neural-orbs.tsx` fills point buffers and applies active count + trail glow. |
| **Camera framing** | `components/brain/index.tsx` — `getInitialCam()` | 1:1 with josephheupler.com: `{1.38,48}` / `{1.48,47}` / `{1.62,46}` / desktop `{1.55,44}`. |
| **Hero box** | `components/hero/index.tsx` `.hero-brain-underlay` + phone CSS | `h-[min(92vh,860px)] w-[min(120%,980px)]`; phone `min(54svh,420px)` × `min(132%,470px)`. |
| **Orb motion / graph** | `components/brain/constants.ts` | `ORB_COUNT`, `ORB_SPEED`, `CHAIN_*`, `TRAIL_LENGTH`. |

## Invariant

Do **not** confuse `useInitialScale()` with `uSizeMul` / `uPointGlowMul`. Lowering `uSizeMul` shrinks only the sprite glow; lowering `uPointGlowMul` dims only point-sprite intensity; changing `useInitialScale()` shrinks the entire brain asset.

## Background spectrum (page)

Rainbow wash orbs are **not** part of the WebGL brain. They live in `components/background-orbs.tsx` and section-level ambient divs; changes there do not affect the brain mesh.

`components/background-orbs.tsx` renders the same seven decorative orb nodes during SSR and the first client render. Orb position, color, blur, animation, mobile overrides, and paused/running state are owned by `app/globals.css` through stable classes and `data-orbs-in-view`; do not reintroduce inline visual styles or viewport-based render branches for those properties.

`components/animations/animated-section.tsx` also keeps first-render reveal styling independent of viewport hooks. Entrance visibility and settling are expressed through `data-reveal-*` attributes plus CSS classes so React hydrates stable attributes before IntersectionObserver updates run.

## Games

| Concern | Where it lives |
|--------|----------------|
| **Game logic** | `lib/token-invaders.ts` — pure TS, no DOM; immutable state updates; 10-step `tickGame` pipeline |
| **Canvas renderer** | `components/games/token-invaders-game.tsx` — `"use client"`, RAF loop, ResizeObserver for responsive scaling, keyboard + mobile pointer input |
| **Routes** | `app/games/page.tsx` (hub), `app/games/token-invaders/page.tsx` (server wrapper) |
| **Nav entry** | `components/nav/nav-links.ts` `liveGames` array → `GamesDropdown` in `components/nav/index.tsx` |

Logical coordinate space: 1000×700px. Canvas applies `ctx.scale(clientW/1000, clientH/700)` per frame so all game logic stays in logical coordinates regardless of display size.

## Blog listing performance & URLs

| Concern | Decision |
|--------|-----------|
| **Client payload** | `app/blog/page.tsx` builds `blogPostsForClient = toBlogPostListItems(sortedPosts)` for `BlogPageClient` so MDX bodies are not serialized to the browser. |
| **Cover images** | Listing cards use `next/image` with responsive `sizes` and `priority` only for the visible featured carousel slide. |
| **Motion** | Blog listing and article routes avoid Framer Motion; route-level animation is plain CSS/markup so mobile hydration does not pull in the animation runtime. Grid cards avoid `layout` / `popLayout` animations to reduce main-thread layout work on mobile. |
| **Route prefetch** | Blog cards prefetch on hover/focus only. Touch start does not trigger prefetch, so a mobile tap is not competing with navigation image/JS fetches. |
| **Canonical vs subdomain** | SEO canonicals use the `www` host (Vercel 308-redirects apex to www, so apex URLs would be redirecting canonicals); UI labels strip `www` and show host + path (`getBlogCanonicalUrl()`, `getBlogPublicLabel()` from `lib/site-config.ts`). `blog.*` hosts rewrite to `/blog/*` via `proxy.ts` only. |

## Mobile homepage performance

| Concern | Decision |
|--------|----------|
| **Hero WebGL** | `components/hero/index.tsx` `useDeferBrain`: desktop (incl. reduced-motion and low-core, which keep the slow idle orbit) prefetches the chunk + `brain.bin` and mounts `Brain3D` on an idle slot (1200ms ceiling). Mobile performance mode (phone width, coarse pointer, no hover) downloads and mounts nothing until `window.load` + 2s + an idle slot, or the first `pointerdown`/`touchstart`/`keydown`, whichever is first; the CSS `brain-skeleton` holds the slot (no layout shift). Measured cause: the R3F frame loop was ~27s of main-thread work in a throttled mobile Lighthouse run (TBT 15s, score 35; median 82, TBT ~90ms with the load+2s rule). |
| **Mobile brain rendering and touch** | `Brain3D` passes the mobile mode through to `BrainWireframe`; phones use the full `public/brain.bin` edge set because the decimated mobile mesh made the brain read as disconnected strokes. Desktop rendering stays unchanged. On coarse pointers, the brain wrapper and canvas pass hit-testing through by default so vertical swipes scroll the page (`touch-action: pan-y`). The visible, screen-reader-accessible “Drag to rotate” control temporarily enables canvas touch rotation and can turn it back off. The slow automatic orbit remains active on mobile, including when reduced motion is enabled. |
| **Hero particles** | `ParticleCanvas` is skipped while mobile performance mode is active; the spectrum background remains as the lightweight visual layer. |
| **Lazy sections** | `components/layout/lazy-section.tsx` keeps the desktop `400px` preload margin but uses a tighter `120px` default margin on mobile so below-fold chunks mount closer to the viewport. |
| **Scroll flicker control** | `components/nav/index.tsx` does not render the top scroll-progress strip; `app/layout.tsx` does not mount `ScrollShimmer`; `.nav-shell` in `app/globals.css` uses static gradients/shadows instead of `backdrop-filter` over the WebGL hero. |
| **Phone scrolling** | `app/globals.css` disables ambient-orb motion and 3D/blur section reveals on phone, coarse-pointer, or no-hover devices to reduce scroll-time compositing; desktop keeps its existing styling. |

### Mobile perf budget (Lighthouse mobile, simulated 4x CPU / slow 4G, `next build --webpack` + `next start`)

- Performance score >= 75; TBT <= 300ms; CLS 0; initial JS transfer <= ~600KB.
- No three.js / WebGL / canvas particles before `load` + 2s idle (or first interaction) on phones, coarse pointers and no-hover devices.
- `public/logo.png` is 128px (largest render is 64px); `next.config.mjs` caps `images.deviceSizes` at 1920 so full-bleed `<Image>`s never resolve to 3840w.
- Remaining known cost: shared icon/framer chunk (~210KB) and the idle-loaded chat chunk (recharts); owned by `components/sections` and `components/ai-chat`.
- Pass 2 (3 runs each, median): score 84 -> 85, TBT 91ms -> 62ms, total transfer 1746KB -> 1527KB, LCP 4.5s -> 4.37s. LCP element is the hero role text (observed 166ms; the simulated 4.4s is Lantern graph cost, not an image) and did not move; prioritising/removing the below-fold `priority` portrait made no difference.
  - Chat: `LauncherButton` (`components/ai-chat/launcher.tsx`) ships in the initial bundle; the MLBot chunk loads on first hover/focus/touch/click of it, the hero CTA `mlbot:open`, or scroll past 600px (back-to-top lives in MLBot). Nothing loads at idle. The launcher renders after hydration and stays mounted until MLBot reports mounted, so an early click is not dropped (e2e races hydration otherwise); a click mounts `MLBot initialOpen`.
  - framer-motion: `m` + `LazyMotion domAnimation` in tokscale-stats, terminal-reveal, animated-blog-content, code-particles (full `motion` runtime was the ~210KB shared chunk).
  - Images: `sizes` on misha-desk-laptop (profile-intro, about), misha-loft-window, misha-office-window; `SiteLogoMark` now uses `next/image` (was raw 31KB `/logo.png` for a 40px mark).

## Blog content

| Layer | Location | Notes |
|--------|-----------|--------|
| **Post body** (MDX) | `content/blog/<slug>.mdx` | Frontmatter: title, excerpt, date, category, tags. |
| **Listing metadata** | `data/blog/post-meta.json` | Per-slug `coverImage` and `views` (display strings). Loaded in `lib/mdx.ts` and merged when posts are read. |

## MLBot (`/api/chat`)

| Layer | Location | Notes |
|--------|----------|--------|
| **Route** | `app/api/chat/route.ts` | Node runtime, 60s cap. Rate-limit, then agent loop over OpenRouter SSE. |
| **Cascade** | `MODELS` in the route + `formatCascadeFailure` | Free-first, one lab per slug, paid open-weight backstop. Every failed attempt is kept. |
| **Stream ingest** | `lib/ai/chat-stream.ts` | Stitches `delta` fragments and a terminal `choices[0].message`. |
| **Empty-final recovery** | `finalizeAssistantTurn` | Tools with no following text → grounded fallback from tool JSON. Fallback lists project names, not job titles, when both are present. |
| **Tools** | `lib/ai/profile-tools.ts` | Structured lookups over `data/*`. `searchTerms` stems plurals; a name hit outranks a body hit so “agents” surfaces Case Triage Agent over a role that merely mentions agents. |
| **Panel** | `components/ai-chat/mlbot.tsx` | Renders `event: tool` labels and streamed `text`. |
| **Lazy mount** | `components/ai-chat/mlbot-lazy.tsx` | Root layout renders this, not `MLBot` directly. `MLBot`'s module graph (react-markdown, recharts, its own icons) is code-split via `next/dynamic` and its fetch deferred to `requestIdleCallback` — the panel starts closed, so nothing is lost by not shipping it on first paint. A `mlbot:open` dispatch (the hero CTA) before the idle callback fires mounts immediately instead of waiting, then replays the event so the freshly-mounted panel still opens. |

## Go WTF / TAAG

| Layer | Location | Notes |
|--------|----------|-------|
| **Page** | `app/go-wtf/page.tsx` + `components/tools/taag-generator.tsx` | Browser-side `figlet.js` renderer and TheDraw ANSI API; 332 FIGlet + 1,071 TheDraw fonts, custom font uploads, copy and download. |
| **Font API** | `app/api/taag-fonts/[filename]/route.ts` | Serves only names in `data/figlet-fonts.ts` from the installed figlet.js font bundle. |
| **TheDraw API** | `app/api/thedraw/route.ts` | Renders only names in `data/thedraw-fonts.ts`; `.tdf` uploads are limited to 1 MB and handled in a temporary directory. |
| **CLI and Python API** | `taag-cli` | Homebrew-installable `taag` command, importable Python package, nine bundled FIGlet fonts and custom `.flf` paths. |
| **Attribution** | Site page and CLI README | Credits Patrick Gillespie's figlet.js / TAAG and TDFiglet/tdfonts; source font and package license notices are retained. |

## AI tools

| Layer | Location | Notes |
|--------|-----------|--------|
| **Tools route** | `app/tools/page.tsx` + `app/tools/tools-client.tsx` | Client-side estimator and prompt linter UI; no paid AI call is required for core behavior. |
| **Estimator logic** | `lib/ai-tools/estimator.ts` + `lib/ai-tools/config.ts` | Deterministic ranges for LLM cost, infrastructure, build weeks, complexity, stack, and assumptions. |
| **Prompt linter** | `lib/ai-tools/prompt-linter.ts` | Local deterministic prompt contract audit used by the page and API fallback. |
| **Optional AI critique** | `app/api/prompt-lint/route.ts` | Server-only Hugging Face token use with per-IP in-memory rate limiting; failures fall back to local analysis. |

## Interactive terminal (shell mode)

The terminal section has three modes: **live** (day-in-the-life playback), **snake** (game), and **shell** (interactive REPL).

| Layer | Location | Notes |
|--------|-----------|--------|
| **VFS engine** | `lib/virtual-fs.ts` | Immutable in-memory tree. All ops return a new `VfsState` or an error string — no null returns, no mutations. Initial tree rooted at `/home/misha` with sample project files. |
| **Shell interpreter** | `lib/shell-interpreter.ts` | Pure `runCommand(state, input) → { state, lines, action? }`. Command dispatch via `COMMANDS` record — no if/else routing. Supported: `help ls cd pwd mkdir touch cat echo rm clear whoami date neofetch snake history`. |
| **REPL component** | `components/terminal/interactive-terminal.tsx` | Hidden real `<input>` captures keystrokes; click-to-focus; Up/Down history nav; Tab completion (command names before first space, filenames after). `snake` action propagates to parent via `onSnakeMode` prop. |
| **Terminal orchestrator** | `components/terminal/index.tsx` | `TerminalMode = "live" | "snake" | "shell"`. Shell tab button added alongside snake button. Shell body uses same `h-[460px]` height as snake mode. |

### Invariant

`lib/virtual-fs.ts` is pure (no React imports). `lib/shell-interpreter.ts` is pure (no React imports). All state mutation is in the component layer only.

## Open-Source Showcase

`zero-grep` appears in `data/projects.ts`, `data/oss-demos.ts`, and `data/oss-agent-tools.ts` after its public repository is available. Its project detail cites the checked-in benchmark method and measured scope; do not present selective warm-query wins as a general-purpose speed guarantee. The showcase copies the complete install list from a selectable `<pre><code>` block.

| Layer | Location | Notes |
|--------|-----------|--------|
| **Data** | `data/oss-demos.ts` | Public `ml-lubich` projects only. Each entry's terminal script (`demo: Line[]`) and `stats`. Gradient/accent/tags/detail content are NOT duplicated here — looked up on `data/projects.ts` by matching `id`. |
| **Scheduler** | `lib/demo-terminal.ts` | Pure, no DOM — `Line[]` + a "characters revealed" count in, a render-ready frame out. `cmd`/`code` lines type character-by-character; `out`/`hdr`/`gap` render instantly. |
| **Primitive** | `components/terminal/demo-terminal.tsx` | `"use client"`. Wraps the scheduler with an IntersectionObserver (starts typing once in view) + rAF loop gated by an `active` prop. Under `prefers-reduced-motion: reduce`, skips the scroll gate and typing loop entirely and renders the fully-revealed frame on first paint. |
| **Card** | `components/sections/oss-demo-card.tsx` | Glass card matching `MarqueeCard`'s visual language; header (repo link + install copy), a `DemoTerminal`, and a stats/tags footer. Takes `active` and forwards it straight through — does not own any typing state itself. |
| **Container** | `components/sections/open-source-showcase.tsx` | Features one `OssDemoCard` at a time from a glyph rail. Each `ossInstallAll()` command is its own copy button, with a separate Copy All action. Reuses `DetailPanel` in the same fixed-overlay modal pattern as `projects.tsx`. |
| **Account routing demo** | `data/oss-demos.ts` + `components/sections/oss-demo-sim.tsx` | vgate shows account listing/switching and a small animated SVG route from saved account to Vercel CLI; packet motion stops for reduced-motion users. |
| **Install strings** | `data/oss-demos.ts` `install` + `ossInstallAll()` | Per-card command is the source of truth; the family block is derived from it. |
| **Integration** | `components/sections/projects.tsx` | `<OpenSourceShowcase />` renders at the top of `#projects`, above the existing marquee. |

### Invariant

At most one `DemoTerminal` types at a time — the container's IntersectionObserver-driven `activeId` is the only thing that sets a card's `active` prop to `true`. Do not give a card its own scroll-based `active` state; that would let two terminals type concurrently.

## App-driving demos

`components/sections/mac-app-demos.tsx` rotates through the app-driving demos in `data/mac-demos.ts` only while visible. vgate is a fourth demo, showing saved Vercel account selection and an SVG token route into the CLI; its packet uses transform-only motion and stops under reduced motion. On phones the demo selector is a native horizontal scroll-snap rail, copy and step controls reach 44px touch targets, and the simulated window uses a shorter minimum height to keep the section easy to scan vertically.

## AI engineering lab (`components/ai-viz/`)

| Concern | Decision |
|--------|----------|
| **Mounting** | `app/page.tsx` mounts `AILab` through `next/dynamic` inside a `LazySection` (`#ai-lab`, floors in `__tests__/lazy-section-reservations.test.ts`). Each visual is its own dynamic chunk and only the selected tab is mounted. |
| **Logic vs drawing** | `model.ts` holds every seeded generator, timeline and layout function as pure functions of the clock `t` (SSR-safe, unit tested). `*.tsx` visuals only draw. |
| **Motion** | `use-viz.ts` `useClock` runs rAF only while the node is on screen and the tab is visible, never under `prefers-reduced-motion` (a still frame is rendered instead). The terminal uses `useRunning` the same way. |
| **Theme** | `theme.ts` maps local `--viz-*` tokens onto the site tokens (`--surface-1/2`, `--line-soft`, `--accent-glow`, `--foreground`), so dark and `.light` both work. Accent text is mixed toward the foreground for contrast. |
| **No layout shift** | Every visual draws in a fixed 3:2 box (`viz.tsx`); tab notes share one grid cell. |
| **Honesty** | Every visual shows an "illustrative" label and a screen-reader sentence saying it is a simulation. Do not add real-looking metrics. |

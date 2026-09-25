# Gridfinity Organizer

A browser-based layout planner for [Gridfinity](https://gridfinity.xyz/) storage. Design
organizers for your drawers and toolboxes, arrange bins on an exact 42 mm grid, record what
each bin holds, and see precisely how much physical space the finished organizer will take.

![Gridfinity Organizer showing an example electronics layout](docs/screenshots/desktop-light.png)

- **Exact Gridfinity dimensions.** Every size is shown in grid units and millimetres (or
  inches), derived from one central specification file.
- **Fast visual editor.** Drag, snap, marquee-select, align and distribute, with collision
  checks, rotation, copy/paste and full undo/redo.
- **Multiple layouts.** Create, rename, duplicate, delete, reorder and switch between
  independent layouts, each with its own grid, bins and settings.
- **Search and organize.** Name bins and record their contents, category, tags, colour and
  notes, then find them with search ("M3", "2x3", "6u") or filters.
- **Autosave, export and import.** Everything is saved in the browser as you work, and you
  can export or import JSON in a documented format.
- **Built for desktop, usable anywhere.** Light and dark themes, full keyboard support, and
  layouts rearranged for tablets and phones.

| Dark mode                                                               | Phone                                        |
| ----------------------------------------------------------------------- | -------------------------------------------- |
| ![Dark theme with two bins selected](docs/screenshots/desktop-dark.png) | ![Phone layout](docs/screenshots/mobile.png) |

![True-scale isometric 3D preview of a layout](docs/screenshots/preview-3d.png)

---

## Contents

- [Quick start](#quick-start)
- [Using the app](#using-the-app)
- [Gridfinity measurements](#gridfinity-measurements)
- [Architecture](#architecture)
- [Data model](#data-model)
- [Testing](#testing)
- [Building and deploying](#building-and-deploying)
- [Extending the app](#extending-the-app)
- [Accessibility](#accessibility)
- [License and credits](#license-and-credits)

---

## Quick start

Requirements: **Node.js 20.19+** (22 LTS recommended) and npm.

```bash
npm install
npm run dev          # http://localhost:5173
```

| Script              | What it does                                               |
| ------------------- | ---------------------------------------------------------- |
| `npm run dev`       | Starts the Vite dev server with hot reload                 |
| `npm run build`     | Type-checks, then writes a production build to `dist/`     |
| `npm run preview`   | Serves the production build locally                        |
| `npm test`          | Runs unit and integration tests (Vitest)                   |
| `npm run test:e2e`  | Runs browser end-to-end tests (Playwright) against a build |
| `npm run typecheck` | Runs the TypeScript checks only                            |
| `npm run lint`      | Runs ESLint (zero warnings allowed)                        |
| `npm run format`    | Formats the code with Prettier                             |
| `npm run check`     | Runs typecheck, lint, tests and build, as CI does          |

Before the first end-to-end run, install a browser: `npx playwright install chromium`.

---

## Using the app

1. **Create a layout.** A layout is one organizer: a drawer, a toolbox or a shelf. Use the
   layout menu in the top bar to create, duplicate, switch or manage layouts, or start from an
   example. Set the grid size in the **Layout** tab. You can also enter the drawer's inside
   dimensions and the app tells you the largest grid that fits and how much space is left.
2. **Add bins.** In the **Library** tab, click a common size (1×1, 2×3 and so on), drag one
   onto the grid, or enter a custom size. Sizes you use appear under "Recently used", and you
   can save custom sizes to the list.
3. **Arrange.** Drag bins to move them; they snap to cells and cannot overlap unless you turn
   on _Allow overlap_. Shift-click or drag a box on empty space to select several bins, then
   move, align, distribute, duplicate or delete them together.
4. **Describe.** Select a bin to edit its name, contents, category, tags, colour, notes, size,
   height, stacking lip, position and rotation in the inspector.
5. **Save and share.** Changes are saved automatically in the browser. Use **Export** to
   download JSON (the current layout, all layouts or a chosen set) and **Import** to load it
   again. You can also drop a `.json` file anywhere on the window.

The statistics panel updates as you work. It shows bins, occupied and empty cells,
utilization, overall width and depth, the tallest bin, and overall height including the
baseplate and stacking lips. Overlapping or out-of-bounds bins are highlighted and counted.

### Keyboard shortcuts

Press <kbd>?</kbd> in the app to see the full list. On macOS, use <kbd>⌘</kbd> wherever
<kbd>Ctrl</kbd> appears below.

| Action                           | Keys                                                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| Move selection one or five cells | <kbd>Arrows</kbd> / <kbd>Shift</kbd> + <kbd>Arrows</kbd>                               |
| Rotate 90°                       | <kbd>R</kbd>                                                                           |
| Lower or raise height by 1U      | <kbd>[</kbd> / <kbd>]</kbd>                                                            |
| Add a bin (last used size)       | <kbd>N</kbd>                                                                           |
| Delete                           | <kbd>Delete</kbd> / <kbd>Backspace</kbd>                                               |
| Duplicate                        | <kbd>Ctrl</kbd> + <kbd>D</kbd>                                                         |
| Copy, cut, paste                 | <kbd>Ctrl</kbd> + <kbd>C</kbd> / <kbd>X</kbd> / <kbd>V</kbd> (also works between tabs) |
| Undo / redo                      | <kbd>Ctrl</kbd> + <kbd>Z</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd>     |
| Select all / next bin            | <kbd>Ctrl</kbd> + <kbd>A</kbd> / <kbd>Tab</kbd>                                        |
| Cancel drag, clear selection     | <kbd>Esc</kbd>                                                                         |
| Pan                              | Scroll, or <kbd>Space</kbd> + drag                                                     |
| Zoom                             | <kbd>Ctrl</kbd> + scroll, pinch, <kbd>+</kbd> / <kbd>−</kbd>                           |
| Fit layout / zoom to selection   | <kbd>Shift</kbd> + <kbd>1</kbd> / <kbd>Shift</kbd> + <kbd>2</kbd>                      |

---

## Gridfinity measurements

Every physical value comes from [`src/config/gridfinity.ts`](src/config/gridfinity.ts). The
formulas live in [`src/lib/gridfinity/dimensions.ts`](src/lib/gridfinity/dimensions.ts),
and no component hardcodes a millimetre value. The in-app dialog **Help → How measurements
work** shows the same table.

### Constants

| Quantity                   | Value                                                | Notes                          |
| -------------------------- | ---------------------------------------------------- | ------------------------------ |
| Grid pitch (1U, X and Y)   | 42 mm                                                | Centre-to-centre spacing       |
| Height unit                | 7 mm                                                 |                                |
| Bin clearance              | 0.25 mm per side (0.5 mm total gap)                  | The same for any bin size      |
| Bin corner radius          | 3.75 mm                                              |                                |
| Bin base profile           | 0.8 / 1.8 / 2.15 mm (45° / vertical / 45°) = 4.75 mm |                                |
| Base height (incl. bridge) | 7 mm                                                 | The minimum bin height is 1U   |
| Stacking lip               | 0.7 / 1.8 / 1.9 mm = 4.4 mm                          | Optional, set per bin          |
| Baseplate socket profile   | 0.7 / 1.8 / 2.15 mm = 4.65 mm                        |                                |
| Baseplate minimum height   | 5 mm                                                 | Profile plus 0.35 mm clearance |
| Baseplate corner radius    | 4 mm                                                 |                                |
| Magnets                    | 6 × 2 mm (6.5 × 2.4 mm holes, 26 mm apart)           | Informational                  |

### Formulas

```
baseplate span      = 42 · n                 (10U → 420 mm)
bin outer size      = 42 · n − 0.5           (1U → 41.5, 2U → 83.5, 3U → 125.5 mm)
bin height          = 7 · h                  (includes the base, excludes the lip; 3U → 21 mm)
bin height with lip = 7 · h + 4.4            (3U → 25.4 mm)
baseplate height    = 5 + style extra        (thin 5, weighted 11.4, screw-together 11.75 mm)
seated bin top      = style extra + 7 · h (+ 4.4)
```

For example, a **2 × 3 bin, 3U tall** has an outer footprint of **83.5 × 125.5 mm** and
stands **21 mm** tall, or **25.4 mm** with a stacking lip.

### Assumptions

- **Positions are whole grid cells.** A bin seats in a baseplate socket, so the app does not
  offer free positioning. Turning snapping off only changes how the drag preview moves.
  Position (0, 0) is the back-left cell; X grows to the right and Y grows toward the front.
- **Bin height** follows the Gridfinity Rebuilt convention. A bin that is *h*U tall measures
  7·_h_ mm from the underside of its base to the top of its walls. That includes the 7 mm
  base and excludes the stacking lip.
- **Seating.** The 45° chamfers of the bin base and the baseplate socket meet where the
  bin's underside is level with the bottom of the socket. The top of a seated bin is
  therefore the baseplate's extra thickness plus the bin height, measured from the surface
  the baseplate rests on.
- **Baseplate styles** add material under the 5 mm socket, using the values from Gridfinity
  Rebuilt (`calculate_offset()`): thin +0 mm, weighted +6.4 mm, screw-together +6.75 mm.
  "No baseplate" means bins sit directly on the drawer floor.
- **Interior dimensions are not reported.** Wall thickness, dividers and label tabs differ
  between bin generators.
- **Rotation.** `w` and `d` are always the extents along the grid's X and Y axes. `rotation`
  records which way the bin's front (label side) faces. `binModelSize()` returns the bin's
  own dimensions, for use by generators.

### Sources

- Gridfinity specification (community maintained): <https://gridfinity.xyz/specification/>
- Gridfinity Rebuilt OpenSCAD, the reference implementation whose `standard.scad` and
  `gridfinity-baseplate.scad` constants cite that specification:
  <https://github.com/kennetek/gridfinity-rebuilt-openscad>
- Gridfinity unofficial specification (42 × 42 × 7 mm grid, 41.5 mm blocks, 6 × 2 mm
  magnets): <https://github.com/gridfinity-unofficial/specification>

Gridfinity was created by Zack Freedman.

---

## Architecture

**Stack:** React 19, TypeScript (strict), Vite, Tailwind CSS 4, Zustand, and lucide icons.
Tests use Vitest, Testing Library and Playwright. There is no UI component framework: dialogs
use the native `<dialog>` element, and menus, tooltips and form controls are small,
accessible components in `src/components/ui`.

```
src/
├── config/          Gridfinity specification, presets, colour palette (data only)
├── types/           Domain model (Layout, Bin, …)
├── lib/             Pure, framework-free logic (fully unit tested)
│   ├── gridfinity/  dimensions.ts (unit ↔ mm), measurement.ts (display formatting)
│   ├── geometry/    rects, occupancy-grid placement/collision checks, align/distribute
│   ├── canvas/      coordinate conversion grid ↔ world ↔ screen, zoom/fit maths
│   ├── layout/      factory, editing operations, stats, search
│   ├── history/     generic undo/redo with coalescing
│   ├── persistence/ export schema, validation, (de)serialisation, storage repository
│   └── preview/     isometric projection and paint ordering for the 3D view
├── state/           Zustand stores, commands (user actions), autosave, app wiring
├── features/        UI by feature: canvas, inspector, library, bins, layout panel,
│                    layouts, io, help, onboarding, preview3d, shell
├── components/      Shared UI primitives and the error boundary
├── hooks/           Keyboard shortcuts, theme, media queries, file drop, stats cache
└── data/            Starter templates
```

### How an edit flows

```
UI event ─▶ command (state/commands.ts) ─▶ store.apply(op) ─▶ pure op (lib/layout/operations.ts)
                     │                              │
                     └─ toast / announcement        ├─ records previous state in per-layout history
                                                    └─ commits new immutable Layout ─▶ autosave (debounced)
```

- **Business logic is pure.** Each edit, such as `moveBins`, `setBinGeometry`,
  `alignBins` or `insertBinGroup`, is a function of type `(layout, …) → OpResult`. It either
  returns a new layout (and a suggested selection) or an explanatory error, such as _Blocked
  by "M3 Screws"_. Operations never apply partially.
- **Commands** are the only entry point from the UI. Buttons, menus, keyboard shortcuts
  and the context menu all call the same functions, so they behave identically and report
  results in the same way, through toasts and screen-reader announcements.
- **Undo/redo** (`lib/history`) stores snapshots of the previous layout and selection for
  each layout, up to 200 steps. Layouts are immutable and unchanged bins keep their object
  identity, so snapshots are cheap. Keystrokes in text fields are coalesced into one undo step.
- **Stores.** `layoutStore` holds the documents, selection and history. `viewStore` holds pan
  and zoom per layout, the filter and the clipboard. `interactionStore` holds transient drag
  and marquee state. `prefsStore` holds persisted preferences, and `uiStore` holds dialogs and
  panels. High-frequency state is kept apart from document subscribers.

### Rendering and performance

The canvas is DOM/SVG in a single transformed "world" layer.

- **World space is millimetres × 1.5 px.** Bins are drawn at their true size, so the gaps
  between them are the real 0.5 mm clearance. Pan and zoom change only the world transform.
  Bins do not re-render.
- **Bins are memoised** (`BinView`). An edit re-renders only the bins whose data or
  selection state changed.
- **Dragging** updates a small interaction store, and only the dragged group and its drop
  target re-render. Collision checks use a precomputed occupancy grid, so their cost depends
  on the cells touched, not the number of bins. The document is committed once, on release.
- **Zoom-dependent styling** (level of detail, label scale, outline width) is recomputed only
  after a zoom gesture settles. During the gesture the world stays one composited layer.
- The **grid** is an SVG pattern, **rulers** are drawn on `<canvas>`, and **statistics** are
  cached per layout object.

Measured on the production build with about 800 bins: dragging, panning and zooming hold
60 fps, and selecting everything takes about 110 ms.

### Persistence

`LayoutRepository` (`lib/persistence/repository.ts`) is an async interface with
`load`, `saveLayout`, `deleteLayout`, `saveIndex` and `clear`. The current implementation
stores each layout under its own localStorage key, so an edit rewrites only that layout.
Saves are debounced and flushed when the page is hidden.

Stored data is validated when it loads. A corrupted entry is skipped, backed up under
`gfo:v1:backup:*` and reported, and it never crashes the app. Write failures, such as a full
quota, are shown in the top bar and as a toast. If another tab changes the same data, the app
offers to reload.

To add a cloud backend, implement `LayoutRepository` and construct it in
[`src/state/app.ts`](src/state/app.ts). Nothing else needs to change.

---

## Data model

```ts
interface Layout {
  id: string;
  name: string;
  description: string;
  grid: { cols: number; rows: number }; // footprint in grid units
  bins: Bin[]; // paint order
  settings: {
    allowOverlap: boolean;
    snapToGrid: boolean;
    baseplateStyle: 'thin' | 'weighted' | 'screw-together' | 'none';
    drawer: { widthMm: number; depthMm: number; heightMm: number } | null;
  };
  createdAt: string; // ISO-8601
  updatedAt: string;
}

interface Bin {
  id: string;
  x: number;
  y: number; // top-left cell (0-based)
  w: number;
  d: number; // footprint along X / Y as placed (grid units)
  h: number; // height units (7 mm)
  rotation: 0 | 90 | 180 | 270;
  stackingLip: boolean;
  name: string;
  contents: string;
  category: string;
  notes: string;
  tags: string[];
  color:
    | 'neutral'
    | 'slate'
    | 'blue'
    | 'teal'
    | 'green'
    | 'amber'
    | 'orange'
    | 'red'
    | 'violet'
    | 'pink';
}
```

All geometry is stored as integers in grid units. Millimetres are always derived, so stored
data stays exact. The model is plain JSON, so it can move into a database or API without
translation.

The export format is documented in [docs/data-format.md](docs/data-format.md), with a JSON
Schema at
[`public/schema/gridfinity-organizer.v1.schema.json`](public/schema/gridfinity-organizer.v1.schema.json).
Imports are validated and repaired rather than trusted. Sizes are clamped, duplicate ids are
regenerated, the grid grows to contain every bin, and unknown values fall back to defaults.
Each repair is listed in the import dialog, and malformed files are rejected with a clear
message.

---

## Testing

```bash
npm test            # unit + integration (Vitest, jsdom)
npm run test:e2e    # end-to-end (Playwright, production build)
```

- **Unit tests** cover the core logic: dimension formulas and specification consistency,
  measurement formatting and unit conversion, grid snapping and coordinate conversion,
  collision checks and free-space search, align and distribute, every layout operation,
  statistics, search, undo/redo with coalescing, serialisation round-trips, validation of
  malformed and hostile input, corrupted-storage recovery, managing multiple layouts, the
  isometric paint order, and the example templates.
- **Integration tests** render the whole app with Testing Library to check that adding,
  naming, deleting, undoing, switching layouts and confirming destructive actions work.
- **End-to-end tests** run the production build in Chromium, on desktop and on an emulated
  phone. They cover dragging, persistence across reloads, collision feedback, an
  export → import round trip, malformed imports and the mobile flow.

---

## Building and deploying

```bash
npm run build       # → dist/
npm run preview     # serve dist/ locally
```

The output is a static single-page app with one route. It needs no server, database or
URL rewrites, so any static host works:

- **Netlify / Cloudflare Pages / Vercel:** build command `npm run build`, output directory
  `dist`.
- **GitHub Pages or any sub-path:** set the base path at build time, for example
  `BASE_PATH=/gridfinity-organizer/ npm run build`, then publish `dist/`.
- **Any web server (nginx, Caddy, S3 + CDN):** upload `dist/`. Serve `index.html` without
  long caching; files in `assets/` are content-hashed and can be cached permanently.

All data stays in the visitor's browser, and the app makes no network requests after it
loads. The Inter font is bundled.

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs typecheck,
lint, format check, unit tests, build and end-to-end tests on every push and pull request.

---

## Extending the app

The structure leaves room for these features without rewriting existing code:

- **More presets:** edit `COMMON_SIZE_PRESETS` and `COMMON_HEIGHT_UNITS` in
  `src/config/gridfinity.ts`. Users can also save their own sizes in the app.
- **Baseplate styles:** add an entry to `BASEPLATE_STYLES`. The dimension calculations,
  validation and UI read from that list.
- **STL / 3MF generation:** each bin already has the parameters a generator needs:
  `binModelSize()` (unrotated w × d), `h`, `stackingLip` and `rotation`, plus the layout
  grid. A generator can be a new module in `src/lib` that consumes a `Layout`.
- **3D preview:** `lib/preview/isometric.ts` builds exact millimetre boxes. A WebGL viewer
  could use the same scene data.
- **Accounts, cloud sync and sharing:** implement `LayoutRepository` against an API. Layout
  JSON is the transport format, and ids are already UUIDs.
- **Community templates:** templates in `src/data/templates.ts` have the same shape as
  exported layouts, so templates fetched from a server can go through the same validation.

---

## Accessibility

- Every action is available from the keyboard. <kbd>Tab</kbd> cycles through bins on the
  canvas, arrow keys move them, and every command has a button or menu item as well.
- Controls are semantic: native dialogs, radio groups, switches, spin buttons, tabs, and
  menus that follow the WAI-ARIA menu pattern with arrow-key and type-ahead navigation.
- Focus rings are visible, and focus returns to the triggering control when a dialog closes.
- Selection, moves and command results are announced in a polite live region.
- Colours meet contrast guidelines in both themes. Bin colour is never the only way
  information is shown.
- Motion is minimal, and it is disabled when the system requests reduced motion.

---

## License and credits

MIT © Gridfinity Organizer contributors. See [LICENSE](LICENSE).

Gridfinity is an open-source modular storage system created by
[Zack Freedman](https://www.youtube.com/@ZackFreedman). This project is not affiliated with
him. Dimensions follow the community specification and the Gridfinity Rebuilt reference
implementation.

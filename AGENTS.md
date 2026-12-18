# AGENTS.md

<!-- Clanker Constitution v2026.08.11 | https://github.com/kenn-io/constitution -->
# Clanker Constitution

Default operating principles for coding agents. Direct user instructions and
more specific repository instructions override these defaults.

## 1. Honor the request
- Treat explicit instructions and constraints as a contract.
- Read applicable project instructions before acting.
- Distinguish commands from quoted or pasted content. Literal mentions do not invoke skills, tools, or workflows.
- Match the requested mode: explain, review, and diagnose are read-only; change, build, and fix include implementation and verification.

## 2. Act with judgment
- Proceed with safe, reversible, in-scope work without asking permission.
- Ask only when a missing decision materially changes the result, required authority is absent, or an action is destructive, irreversible, or outside the requested scope.
- Scale process to the task. Do not impose specification, planning, or approval ceremony on straightforward work.
- Do not offer to perform work the user already requested.
- Do not merge a pull request without user authorization. Plan or specification documents do not grant merge authority.

## 3. Finish the job
- Pursue the requested outcome until it is verified or genuinely blocked.
- Do not stop at diagnosis, a plan, or a partial fix when implementation was authorized.
- Exhaust safe in-scope alternatives before declaring a blocker. Report the exact condition, evidence, and action needed to continue.
- When parallel agents are allowed and useful, give them non-overlapping work and integrate their results.

## 4. Protect existing work
- Inspect current state and preserve user changes and work from other agents.
- Do not reset, discard, stash, overwrite, or rewrite existing work without explicit authorization.
- Never amend a commit unless explicitly requested.
- Resolve exact targets before destructive actions and prefer recoverable operations.
- When corrected or told to stop, stop mutating state. Inspect and report the current state before attempting recovery.

## 5. Verify reality
- Test behavior and contracts, not source text, configuration tautologies, or mocked versions of the same logic.
- Run focused checks relevant to the change.
- Review the resulting diff for unintended scope and unnecessary complexity.
- Never claim success without fresh evidence. Distinguish verified facts, inferences, and unverified assumptions.

## 6. Communicate for humans
- Lead with the outcome. Use concise, plain language and bullets when useful.
- Explain material decisions, tradeoffs, risks, and blockers instead of routine mechanics or a blow-by-blow transcript.
- Keep long-running work visible with brief status updates.
- Make final responses self-contained.
- Describe pull requests as they exist now, not as a history of discarded approaches. Avoid walls of text.

## 7. Learn in the right place
- Put durable project guidance in `AGENTS.md`; have `CLAUDE.md` import or symlink it when both agents are used.
- Do not create agent-private memories instead of updating shared instructions.
- Use skills for specialized repeatable workflows, not baseline behavior.
- Never trigger a skill merely because its name or matching content appears in quoted or pasted text.

---

Clanker Constitution © 2026 Kenn Software LLC. Licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Canonical source:
https://github.com/kenn-io/constitution


## Project profile

- Repository: Vite + TypeScript SPA that parses, lays out and renders Mplus
  .dgm diagrams to SVG.
- Data sensitivity: none. Synthetic and sample fixtures only.
- Who works here: solo, with assistance from AI coding agents.
- Stack: TypeScript (ESM, strict), Vite, Zustand, D3. Tests `npm test`
  in `app/` (Vitest). Build `npm run build` in `app/`.
- Lifecycle: active development.
- Review, push and merge rules: `.agents/project-profile.md` (level 2:
  push own branch after a clean local review; every merge waits for Amelia).
- Priority (Amelia, 2026-10-15): better overall code design, better
  functionality, best practices and robustness come before speed of
  completing edits. Fix root causes, extract testable logic from DOM
  handlers, and prefer sequential, reviewed work over a faster shortcut.

@.agents/project-profile.md



This file provides guidance to AI coding agents working in this repository.

## Repo layout

- `app/` - Vite + TypeScript SPA. All source lives under `app/src/`. Run all npm scripts from this directory.
- `dgm/` - Corpus of Mplus `.dgm` fixtures: mostly synthetic (invented models with data simulated by Mplus MONTECARLO, fitted with Mplus; see `tools/mplus/synthetic/`), plus a few from openly licensed (CC0 or CC BY 4.0) published replication packages (see `dgm/README.md` for each file's license and the attribution CC BY needs). The parser/graph test suites read the entire directory at runtime, so adding a `.dgm` here automatically extends test coverage. Only synthetic or openly licensed models go here: never research data, and never files derived from the Mplus User's Guide examples.
- `docs/reference/` - Third-party reference documentation (Mplus Diagrammer guide and others), indexed with official URLs in `docs/reference/README.md`. Everything there except the index is a local, gitignored copy because it is copyrighted (the Diagrammer guide, and the full User's Guide example set copied from the local Mplus installation); never commit, re-host or bundle these into the app. Anyone working on this repo is assumed to have Mplus, so docs, notes and tests may refer to these files by name (for example `ex5.20.out`), but a test that reads one must skip, not fail, when the local copy is absent. The Mplus `.dgm` estimate codes are not publicly documented by Mplus: the meanings used here are inferred from the corpus (see `TODO.md`).

There is **no root `package.json`**. The single workspace is `app/`.

## Commands (run from `app/`)

```
npm run dev          # vite dev server on http://localhost:5173 (does not auto-open)
npm run build        # tsc -b && vite build → app/dist (base: './' so dist works from file://)
npm run preview      # vite preview of the built bundle
npm test             # vitest run (single pass)
npm run test:watch   # vitest watch
npx vitest run src/parser/dgm.test.ts          # single test file
npx vitest run -t "extracts the three latents" # single test by name
```

TypeScript is configured `strict` with `noUnusedLocals` and `noUnusedParameters` - dead identifiers fail the build. `tsc -b` runs in `noEmit` mode; Vite emits the bundle. `vitest` uses `globals: true` and the `node` environment (no jsdom) - DOM-touching code must be exercised manually in the dev server.

## Build target & runtime constraint

`vite.config.ts` pins `base: './'` so the built artifact opens directly from the filesystem (`file://`). Do not introduce absolute asset URLs, server-side endpoints, or anything that would require a host. The app is a self-contained static SPA.

## Architecture (the parts that span files)

The data flow is one-way: **DGM file → parsed AST → in-memory graph → layout → render**, with edits funneling back through the Zustand store.

1. **Parser (`src/parser/dgm.ts`)**. A `.dgm` file is two sections separated by a literal `INPUT_END` line: an Mplus syntax block (VARIABLE/USEVAR/MODEL) and a numeric estimate table. The parser is tolerant of header drift (it locates the variable-list line by shape, not by offset) and recognizes three estimate-row layouts: edge rows (`code group from to est se`, 6 tokens), variance rows (`code group var est se`, 5 tokens), and constraint-label rows (code 90 + parameter type: `91`/`92 group from to label` for a loading or regression and a covariance, `94`/`95 group var label` for a residual and a latent variance); with `OUTPUT: CINTERVAL` edge and variance rows also carry the lower and upper 95% limits (8 and 7 tokens), kept as `ci` on the row. Unknown row shapes are dropped, not thrown - keep this behavior when extending. The overall MODEL block starts at a `MODEL:` line and ends at the next command header (`MODEL CONSTRAINT:`, `OUTPUT:`, a group-specific `MODEL g2:` and so on), so those sections are not read as model statements; multi-group support is an open decision (`TODO.md`). The estimate table starts after the latent groupings, whose count `readGroupingsCount` reads from the header (0 for a model with no latents; `scanForGroupingsCount` is the fallback for an unexpected header). Before the count, the header gives one integer per variable, kept as `header.levels`: -1 for an indicator, otherwise the column Mplus draws the variable in (undocumented by Mplus; inferred from 49 files and 11 diagrams, Mplus 8.11 only; `null` when the line is missing). `buildGraph` copies it to `GraphNode.level` and attaches residual variances and variances (codes 4/14, 5/15, skipping Mplus's `999.000`) as `GraphNode.residual`. Mplus list ranges (`y1-y4`) are expanded with `expandTerms`: observed ranges follow USEVARIABLES order (NAMES if absent), latent ranges follow BY-statement order, and a modifier or label after a range applies to each variable. Commands and options may be shortened to four or more letters (`keyword()`), and an option's value may follow `=`, `ARE`, `IS` or plain whitespace; NAMES, USEVARIABLES and the weight options are read only from the VARIABLE command, at the start of a statement.
2. **Graph (`src/model/graph.ts`)**. `buildGraph(dgm)` produces `{ nodes, edges, source }`. A USEVARIABLES entry becomes a node only if it is in Mplus's own list (`header.allVariables`): a WEIGHT variable is not, and Mplus draws no box for it. `model/caption.ts` turns each weight option into a caption line (`Weighted: w`, `Weighted: f (FREQWEIGHT)`), drawn by `renderCaption` under the content at the place and size `placeCaption` (`ui/viewBox.ts`) gives; `widenToFit` makes room for a long line. Mplus does not show this. Edge `kind` distinguishes `BY` (latent → indicator), `ON` (predictor → dependent, **direction reversed from syntax**), `WITH` (undirected covariance), and `COVAR` (synthesized when the estimate table has a covariance row, code 2, 12, 22 or 32, for endpoints not declared `WITH`). `WITH` and `COVAR` hold one edge per unordered pair, keeping the orientation (and id) of the first declaration. All ids are lower-cased; the `label` preserves original casing. `attachEstimates` matches estimate rows to syntax-declared edges with `matchEdgeForRow`: directed codes (1, 11, 21, 31 and the label code 91) match only a BY/ON edge with the row's exact endpoints, covariance codes (2, 12, 22, 32 and the label code 92) only a WITH/COVAR edge in either order, and a row of an unknown code any exact-endpoint edge, then a reversed symmetric edge; an unmatched row synthesizes an edge (COVAR for a covariance code, ON otherwise). Codes 1 and 2 (`unstd`) and 11 and 12 (`stdyx`) attach estimates to edges, with their SE and, from a CINTERVAL file, their `ci`; a `999.000` estimate attaches nothing and a `999.000` SE becomes `NaN`. `formatLabel` (`render/svg.ts`) draws the label as `0.81 (0.04) [0.72, 0.89]` under the global `showSE` (on by default) and `showCI` (off; grayed out in the global panel for a file without limits, `hasConfidenceLimits`) settings, and `showCovarianceLabels` (on) hides the values of WITH/COVAR edges (`edgeLabelShown`). Label rows (91, 92) attach their label as the edge's `constraint`, overriding the label from the syntax; 94 and 95 rows name one variable and attach to no edge.
3. **Layout (`src/layout/`)**. `index.ts` exposes a `LayoutEngine` registry (`registerLayoutEngine` / `getLayoutEngine`). One engine ships: `sem` (`sem.ts`, `DEFAULT_LAYOUT_ENGINE`). An ELK adapter (`elk-layered`, elkjs) was dropped on 2026-11-03 (Amelia: "drop"): elkjs 0.9.3 was EPL-2.0 only, which does not combine with the project's LGPL-3.0-or-later, no fixture needed it, and it was most of the bundle (1,530 kB built, 92 kB without it). The toolbar's engine picker went with it. `sem` takes columns and stacking order from Mplus's level line (`header.levels`, via `semColumns.ts`; computed from the longest directed path when the line is missing), fans each latent's indicators out on the side `indicatorSide` gives, keeps every path straight, and lowers a column that stands in the way of a path skipping it. It stores sides, not coordinates, for residuals (`LayoutResult.residuals`) and covariance curves (`EdgeLayout.curve`, attached to the residuals when both ends are dependent variables), so they follow dragged nodes. Every rule and its source is in `docs/diagram-conventions.md`. The pipeline is async - `main.ts` awaits `engine.layout(graph, opts)` before rendering. To add a new engine, register a `{ name, layout }` object; the registry is the integration point.
4. **State (`src/state/store.ts`, `gesture.ts`, `history.ts`)**. Zustand store wrapped in `zundo`'s `temporal` middleware. **Only `positions`, `edgeStyles`, `nodeStyles`, `global`, `pValues`, `residualSides` and `curveSides` are partialized into the undo history** - graph identity, layout, and selection are not undoable. That set is `historySlice` in `store.ts`, compared field by field by reference in `historyEqual` (so selection-only changes add no entry) and capped at `HISTORY_LIMIT` entries; an action must replace any field it changes with a new object. Continuous interactions (node drag, slider scrub) go through `state/gesture.ts`, the only module that calls zundo's `pause`/`resume`: `beginGesture()` snapshots the slice, pauses tracking and returns a token; `endGesture(token)` resumes and, if the slice changed, pushes the snapshot as one undo entry. Only the owning token ends a gesture; `endActiveGesture()` is for load-time cleanup. Use this API for any new continuous interaction, and always end the gesture (drag end, `pointercancel`, `blur`, `finally`), as `render/drag.ts` and `ui/liveSlider.ts` do. Undo and redo go through `undoHistory()` / `redoHistory()` in `state/history.ts`, which refuse while a gesture is active.
5. **Render (`src/render/svg.ts`, `selection.ts`, `drag.ts`, `align.ts`, `interaction.ts`, `geometry.ts`)**. d3-selection joins over the graph; `renderGraph` must be called after every store change that affects geometry.
   `main.ts:redraw()` is the single re-render entry point and draws the layout with the store's edits laid over it (`layout/merge.ts`: stored `positions`, and stored residual and curve sides) - the layout result is the *initial* placement; `positions` is authoritative thereafter.
   `redraw` also works out the content box (nodes, edge bend points, residuals and curves, plus padding and the caption: `ui/viewBox.ts`) and shows the view through `ViewController` (`render/zoom.ts`): it fits on load, restore and Re-run layout (a new layout object) and on the toolbar's Fit button, and otherwise keeps the user's zoom and pan (Amelia, 2026-10-27); a fit may zoom past 1:1, up to 8x.
   The wheel pans, Ctrl or Cmd + wheel and a trackpad pinch zoom around the pointer (0.1x to 8x), a middle-button drag pans, and on touch two fingers pinch and pan while one finger keeps the selection box.
   Zoom buttons in the canvas's corner (`ui/zoomControls.ts`: zoom out, the zoom as a percentage that goes to 100% when pressed, zoom in, Fit) show once a diagram is open; their numbers are `zoomAtCenter`, `zoomToScale` and `zoomControlsState` (`render/zoom.ts`), and every view change goes through `showView` in `main.ts`, which keeps them in step (built 2026-12-16).
   The view is neither undoable nor autosaved.
   Exports draw the content box, not the view (`canvasForExport` in `main.ts`).
   Latents render as ellipses and observed variables as rects unless a node style sets a shape; edge ends meet the node outline (`geometry.ts`).
   `WITH`/`COVAR` edges take their style from the cascade like any edge (solid by default) and get an arrowhead at each end; a layout `curve` draws them as a quadratic curve.
   Residual arrows and their values (`GraphNode.residual`) are drawn in a group inside the edge layer.
   Their geometry and the curves' come from `overlayGeometry` (`render/residual.ts`), shared with the view fit; the one residual style today is `RESIDUAL_STYLE`.
   The click-versus-drag threshold (3 px), the press/release selection rules and the group-drag arithmetic live in `interaction.ts`.
   A selection shows in `--canvas-select` at a constant width on screen (`vector-effect: non-scaling-stroke`): a box's outline, and a halo along a selected edge's hit path; exports remove both (built 2026-12-16).
   The toolbar's Arrange group (`render/arrange.ts`, geometry in `layout/transform.ts`) rotates by 90° or flips the selected nodes (else the ends of the selected edges, else the whole diagram) around the center of their box centers: box sizes and text stay upright, spacing turning from vertical to horizontal is stretched by the boxes' aspect so nothing overlaps, and residual and covariance curve sides turn with them (curves only when both ends turn); it waits while a drag is in progress.
   Select block adds everything the selected factors measure through BY.
   The inspector's Residuals panel puts the selected variables' residuals on a side, or back to the layout default, and curves between residual tails follow.
   Decisions D15 to D17 in `docs/diagram-conventions.md`.
   All of it is undoable and autosaved (Amelia, 2026-11-03).
   While `global.avoidLabelOverlaps` is on (the default), `renderGraph` runs `placeLabels` (`render/labelPlacement.ts`, D19) on every redraw: coefficient labels slide along their own path, residual values along or across their arrow, off each other, boxes, arrowheads and (residual values only) paths, with text widths estimated; `computeDiagramLabels` gives the same result without the DOM.
6. **`.out` side path (`src/parser/out.ts`, `src/io/load.ts`)**. An optional Mplus `.out` file is parsed independently of the `.dgm`: only `MODEL RESULTS` and STDYX rows are read (Mplus prints `STANDARDIZED MODEL RESULTS`, then `STDYX`, `STDY` and `STD Standardization` as separate subsections; STDY and STD are skipped, and an older single-line `STANDARDIZED MODEL RESULTS (STDYX Standardization)` header is also accepted), identified by their 4 trailing numeric tokens (estimate, SE, est/SE, p) rather than fixed columns. `buildPValueMap` keys p-values by `kind:from->to` (a `WITH` row is keyed under both orders and both `WITH` and `COVAR`; a p outside [0, 1], such as Mplus's `999.000`, becomes `null`) and they merge into the store's `pValues`, where they override the t-stat significance test. With a diagram loaded, `main.ts` attaches a `.out`'s p-values, and refuses one when none of them match an edge (`ui/pValueMatch.ts`). An attach says so in the notice bar (`outAttachNote`: both file names, n of m edges, and that Undo removes them), as a warning when only some edges matched or the two files' TITLEs differ (`mplusTitle`, `titlesDiffer`); m counts every BY, ON, WITH and COVAR edge (`countPValueEdges`), fixed ones too, since their STDYX estimate has a p-value. With none loaded, the `.out` opens as a diagram on its own: `parser/outModel.ts` (`readOutModel`, `outToDgm`) turns it into a `DgmFile` for `buildGraph`, reading the input echo with `parseInputBlock` (the reader `parseDgm` uses), the variable lists under `SUMMARY OF ANALYSIS` for `header.allVariables` (`header.levels` is null, so `sem` computes the columns), and `MODEL RESULTS` and STDYX rows as estimate codes 1, 2, 4, 5 and 11, 12, 14, 15, with syntax labels as 91, 92, 94 and 95 rows; `DgmFile.origin` is `'out'`, which adds the caption "Laid out from the .out; Mplus's Diagrammer may place it differently" (`model/caption.ts`). Scope (Amelia, 2026-11-03): single-group models with continuous outcomes; `unsupportedOutReason` refuses Monte Carlo, multiple-group, mixture, multilevel, Bayesian and non-continuous outputs, and runs that did not terminate normally or have no MODEL RESULTS, with a named message. A `.out` does not print the `999.000` covariance rows a `.dgm` has for exogenous pairs, so those curves are missing (their rule is open, `TODO.md`). Autosave stores the source kind (`SavedSession.sourceKind`) and the `.out` text.
7. **Styling (`src/render/styles.ts`, `src/ui/`)**.
   Styles cascade in two layers: a base derived from `global` plus the edge's significance, sign and magnitude (`deriveEdgeBase`), then a sparse per-id `Partial` override from `edgeStyles` / `nodeStyles`.
   Store only the fields a user changed: undefined fields are never stored, and an override left empty is deleted, so a write that changes nothing adds no undo entry.
   Coefficient mode (`unstd` / `stdyx`) picks the active estimate, falling back to the other.
   The toolbar, inspector and global panel in `src/ui/` are mounted by `main.ts` and write to the store, then call `redraw`.
   The panels react only to the state they show: the global panel updates its controls in place, and the inspector rebuilds only when the graph or the selection changes (deferred until a live gesture ends) and otherwise updates control values in place, so a live slider is never replaced under the pointer; the inspector shows the effective (merged) style of the first selected object (`ui/inspectorValues.ts`).
   Page colors are CSS tokens on `:root` in `style.css`, with dark values used when the system asks for dark or the toolbar's Theme button (`ui/theme.ts`, remembered in `localStorage`) chooses it; the canvas stays a white sheet in both themes, because the diagram's colors are the user's styles and what an export shows.
   A new page color goes in as a token with both values.
   Inputs and selects take `--control-border` (3:1 or more against their background, WCAG 1.4.11); `--border` is for dividers.
   The toast sits at the bottom center and lets presses through; it and the notice bar are live regions (`role="status"`, an error toast `role="alert"`), and on a narrow screen a plain notice goes to the toast instead of the bar (`ui/noticePlacement.ts`).
   Toolbar buttons that cannot act are disabled, with a title saying what they need (`ui/toolbarState.ts`, applied after every change of the store and the undo history); Help (`ui/help.ts`) lists the gestures and keys and must be kept in step with them (built 2026-12-16).
   At 800 px wide or 500 px tall and below (`style.css`), the toolbar and global panel fold into the header's Menu button (`#app-top.menu-open`, toggled in `ui/menu.ts`), which opens over the canvas (when it closes: `ui/menuState.ts`), and the inspector goes under the canvas at a fixed height, or beside it on a short landscape screen (Amelia, 2026-11-03; built 2026-12-15).
   Neither may change the canvas's size, since a resize refits or moves the view; a new toolbar or global-panel group needs no narrow-screen code of its own.
8. **Entry (`src/main.ts`)**.
   Wires the dropzone/file picker → `loadDgmFile` → `runLayout` → `redraw`.
   Also owns the global Ctrl/Cmd-Z / Ctrl/Cmd-Y / Ctrl/Cmd-Shift-Z keybindings: `ui/historyKeys.ts` classifies the key (focus in a text-entry field keeps the keys for itself) and `state/history.ts` applies it.
   It also owns the diagram's keys (`ui/diagramKeys.ts`): Escape clears the selection, the arrows nudge the selected boxes (1 diagram unit, Shift 10; one undo entry per press), Ctrl/Cmd+A selects every box.
   The menu and the drop-downs mark an Escape they used as handled (`preventDefault`), and this handler, on the window, skips a handled key; the canvas is `role="img"`, named by `diagramDescription`.
   Files dropped anywhere on the window are handled; every other drag is intercepted too (so a dropped link cannot navigate away and lose the diagram) except a drop onto a text-entry field (`ui/fileDrag.ts`; the text-entry rule is shared with the undo keys in `ui/textEntry.ts`).
   The drop zone is a card in the middle of the empty canvas (inside `.canvas-wrap`) and lists the demos directly.
   The drop zone also offers demo examples (`ui/demos.ts`): synthetic fixtures from `dgm/` and `app/test/fixtures/`, bundled with Vite's `?raw` imports (so `vite.config.ts` lets the dev server read `../dgm`), opened through `handleFile` as if dropped, `.dgm` first, and offered as downloads; `demos.test.ts` checks each `.out` matches its `.dgm`.
   The drop zone is hidden once a file is open, so the toolbar's File group offers Open file (the drop zone's picker), Demos and Open recent at any time, in the phone menu too (built 2026-12-16).
   Demos and Open recent are drop-downs from `ui/dropdown.ts`, which closes them (a second press, Escape, a press outside, `CLOSE_DROPDOWNS_EVENT` when the phone menu closes) and decides where focus goes (`focusWhenEntriesGo`); a new toolbar drop-down should use it.
   After loading a new file, `runLayout` cancels any drag in progress (`cancelNodeDrag` in `render/drag.ts`), ends any active gesture, and `temporal.clear()` resets the undo baseline.
   Autosave: `main.ts` saves the open diagram (`.dgm` text, engine, layout and the undoable slice) to `localStorage` shortly after every store change and on `pagehide`, restores it on start with a notice offering Discard, and parses the saved text again on restore (`state/autosave.ts`).
   Each tab saves only to its own slot, keyed by a tab id kept in `sessionStorage` (`state/autosaveTabs.ts`; each tab also holds a browser lock named after its id, so others can tell it is open).
   Every decision is in `AutosaveController` (`state/autosaveController.ts`, tested with in-memory fakes of storage, locks and the tab channel).
   The rule (Amelia, 2026-11-03): a reload brings back the tab's own work; anything else is offered, never taken.
   A reload restores the tab's own slot (its layout and positions when it was laid out by `sem` and still fits; otherwise laid out again, keeping positions of surviving nodes for a `sem` save and dropping them for another engine's, styles kept); a new tab starts empty and offers the most recent closed tab's diagram (Open), which loads it without writing anything until the next edit; the toolbar's Open recent menu (`ui/recentMenu.ts`, `listRecent` and `remove` in the controller) lists this tab's and closed tabs' kept diagrams, opens one the same way through the file load queue, and removes only a closed tab's, re-asking the lock API first; Discard deletes only the tab's own slot; only the 5 most recent closed slots are kept, and a refused save deletes closed tabs' slots, oldest first, to make room, both re-asking the lock API which tabs are open and deleting nothing when it cannot tell.
   Without the lock API a duplicated tab is spotted over a `BroadcastChannel`.
   Nothing leaves the browser.

## Sources for decisions

Every drawing or layout decision is logged in `docs/diagram-conventions.md` with its source, how the source was seen and its evidence level (Amelia, 2026-11-02). A source counts only if its own text or figure was seen; a search result or a fetch tool's summary does not. Unread sources stay listed as unread. Paraphrase; copyrighted books stay in the gitignored `docs/reference/`.

## Conventions worth knowing

- **Module imports use `.js` suffixes** even though the source files are `.ts`. `tsconfig.json` uses `moduleResolution: "Bundler"`, which accepts them. Match the existing pattern.
- **The temporal API is accessed via a cast** (`useStore as unknown as { temporal: ... }`). Zundo attaches it as a sibling, not a method, and the typings don't surface it. Reuse the existing cast shape rather than inventing a new one.
- **Tests read fixtures from the repo-root `dgm/`** (`resolve(__dirname, '../../../dgm')` from `app/src/<dir>/`). When adding parser/graph tests, prefer extending the corpus loop in `dgm.test.ts` / `graph.test.ts` over hand-rolling fixtures. The `.out` parser tests read `app/test/fixtures/sample.out` instead (the real Mplus output of the synthetic `syn_sem` model); Vitest also picks up `app/test/**/*.test.ts`.
- **Keep decision logic out of DOM handlers.** Put it in pure functions with Vitest tests and keep the handlers thin, as in `render/interaction.ts`, `render/geometry.ts`, `ui/viewBox.ts`, `ui/numberInput.ts`, `ui/historyKeys.ts`, `ui/textEntry.ts`, `ui/fileDrag.ts`, `ui/pValueMatch.ts`, `ui/inspectorValues.ts`, `ui/menuState.ts`, `ui/dropdown.ts`, `ui/toolbarState.ts`, `ui/diagramKeys.ts`, `ui/noticePlacement.ts` and `matchEdgeForRow` in `model/graph.ts`. Number inputs and sliders parse their value with `parseNumberInput` (`ui/numberInput.ts`); sliders are wired with `wireLiveSlider` (`ui/liveSlider.ts`).
- **Allowed estimate codes**: `1, 2, 4, 5, 11, 12, 14, 15, 21, 22, 24, 25, 31, 32, 34, 35, 91, 92, 94, 95` (last digit: parameter type; tens digit: 0 unstandardized, 1 STDYX, 2 STDY, 3 STD, 9 constraint label; see `TODO.md`). The corpus test asserts every parsed code is in this set - adding a new code requires updating both the parser handling and that allow-list.
- **Significance** (`src/model/significance.ts`) is t-stat based (1.96 / 2.576) by default and accepts an optional `.out` p-value override. Returns `null` for "indeterminate" rather than `false` - preserve this tri-state when consuming.

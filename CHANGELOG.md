# Changelog

The git history was reset on 2026-10-16 to a single new root commit, so that
no earlier version of any file held the original test corpus (research model
files, replaced by synthetic fixtures). This file records what the earlier 25
commits did, newest first. It names no corpus files or values.

## Since the history reset

User-visible changes after 2026-10-16, grouped by feature.
Dates are those of the merge that brought each one to `main`, read from `git log --first-parent`; `git log` and `TODO.md` have the detail.
Keep this section current as features land.

### Opening files

- **Mplus list ranges** (`y1-y4`) expand on every side Mplus allows, and a model with no latent variables keeps its estimates (2026-11-01).
- **Confidence limits** in a `CINTERVAL` file's estimate rows are read (2026-11-01).
- **Constraint labels** (estimate codes 91, 92, 94 and 95) are read and attached (2026-11-01).
- **Shortened keywords:** commands and options abbreviated to four or more letters are recognized (2026-11-01).
- **Weights:** a WEIGHT variable gets no box, and a weighted model gets a caption naming its weight options (2026-11-02).
- **A `.out` on its own** opens as a diagram for single-group models with continuous outcomes, and other kinds are refused with a named reason (2026-11-04).
- **A `.out` dropped onto a diagram** says in the notice bar what it attached, and warns on a partial match or a different TITLE (2026-11-04).
- **Demo examples** on the start screen open synthetic fixtures (2026-11-04); opening one with a click and no download links is on the review branch of 2026-12-09, not yet on `main`.

### Layout and drawing

- **The `sem` layout engine** follows Mplus's columns (its level line), fans indicators from their factor, keeps paths straight and draws residuals and two-headed covariance curves; it is the only engine since ELK was dropped (2026-11-02, ELK dropped 2026-11-03).
- **Residuals point to the diagram's outer edge** by default, and a curve between residual tails bows sideways clear of the boxes (2026-11-04).
- **Edge labels** show covariance values, the standard error and, as an option, 95% limits; covariance values can be hidden (2026-11-04).
- **Labels slide clear of each other** after layout, on by default ("Avoid label overlaps") (2026-11-04).
- **Dark theme** for the page, chosen by the system or the toolbar's Theme button; the canvas stays white (2026-11-04).

### Editing

- **Rotate and flip** the diagram or a selection, **Select block**, and a Residuals panel that sets residual sides and shows "Mixed" when they differ (2026-11-04).
- **Editable display names** for variables, kept with the styles (2026-11-04).
- **Zoom and pan** with the wheel, Ctrl or Cmd + wheel, a pinch or a middle-button drag; the view fits only on load, Re-run layout and the Fit button (2026-11-04).

### Saving and export

- **Autosave:** each tab keeps its diagram across a reload, a new tab offers a closed tab's diagram rather than taking it, and the toolbar's Open recent menu lists the kept diagrams (2026-11-03; Open recent 2026-11-04).
- **Export** to SVG, PNG and PDF, with provenance shown on the diagram and embedded as metadata (2026-11-04).

### Project

- **License:** LGPL-3.0-or-later for the code, CC0 for the synthetic fixtures (2026-11-03).
- **Published fixtures** from CC0 and CC BY 4.0 replication packages (2026-11-01).
- **GitHub Pages:** every push to `main` is tested, built and published (2026-11-03).
- **AI credit** on the page and in the README (2026-11-03).

## 2026-10-16

- **Test corpus replaced with synthetic fixtures.** The `.dgm` corpus, a
  reference rendering derived from it and the `.out` test fixture were removed.
  `dgm/` now holds invented models fitted by Mplus to simulated data
  (`dgm/README.md`, inputs in `tools/mplus/synthetic/`), and
  `app/test/fixtures/sample.out` is real Mplus output of one of them.
- **`.out` parser reads real Mplus output.** STDYX rows are found when Mplus
  prints `STDYX Standardization` on its own line (it always does in v8);
  STDY and STD rows no longer fold into STDYX.
- **`.gitattributes` added**, pinning LF line endings.
- **Covariance curves reverted.** An attempt to leave WITH/COVAR edges out of
  the layout and draw them as curves made curves cut through nodes; reverted
  pending the SEM-aware layout in the style-preset redesign.
- **Mplus example runs.** User's Guide examples run through MplusAutomation
  with `/diagram` and `OUTPUT: STANDARDIZED` (`tools/mplus/run-ug-examples.R`);
  findings recorded in `TODO.md` (STDY codes, unexpanded list ranges, models
  without latents losing their estimates).
- **Project profile** (`.agents/project-profile.md`): level 2, agents may push
  their own branch after a clean local review; merges wait for Amelia.
- **Reference index** (`docs/reference/README.md`): local, gitignored copies of
  the Mplus Diagrammer guide, User's Guide and example set.
- **Branch review fixes.** Estimate rows match edges by direction; one modifier
  grammar for term lists and standalone statements; touch drag no longer
  freezes; edits that change nothing add no undo step; a failed relayout shows
  an error; window drops intercept only file drags.

## 2026-10-15

- **Node drag and undo restored.** Dragging was broken outright (the code
  called a zundo function that does not exist). A gesture module now gives one
  undo step per drag or slider scrub, with a 3 px click threshold, group drag,
  and arrowheads that meet ellipse and diamond outlines.
- **UI fixes.** Working sliders, a canvas that fits the diagram, clamped number
  inputs, case-insensitive undo/redo keys that leave text fields alone, the
  inspector showing effective styles, safe file drops, an accurate `.out`
  message, re-picking the same file.
- **Parser and model fixes.** Start values (`y2*0.8`), `NAMES ARE` syntax, one
  edge per covariance pair, `.out` p-value keys for COVAR edges, the `999.000`
  placeholder read as no p-value.
- **Docs.** README and AGENTS.md refreshed; module summaries; `TODO.md` added.

## 2026-10-14

- AGENTS.md: estimate-code allow-list corrected; `.out` path documented.

## 2026-09-05 to 2026-09-06

- `.out` parsing, inspector and styles added.
- Governance: Clanker Constitution inlined into AGENTS.md; project profile.
- Em dashes replaced throughout; top-level README added.

## 2026-05-08

- Initial app scaffold: parser, graph, ELK layout, SVG render, interaction.

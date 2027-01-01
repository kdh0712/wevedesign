# Interior design screen, step 1-0 (clickable mock-up) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A throwaway page in 실험실 where the 대표 and staff can try the new design screen's interface (place, swap, recolour, compare, customise) before the real one is built.

**Architecture:** One static page in `public/manager-weve-7519/lab/` with two scripts: plain data and rules (testable in Node) and the app (one three.js scene seen through a perspective camera or an orthographic one). Furniture shapes, wall snapping and automatic placing come unchanged from `m/measure-furniture.js`. No server, no site data, no prices.

**Tech Stack:** HTML/CSS, ES modules, three.js 0.170 from jsdelivr, `node --test`.

**Spec:** `docs/superpowers/specs/2027-01-01-interior-design-screen-design.md` (section 화면, step 1-0)

Only 1-0 is planned here. Steps 1-1 to 1-4 each get their own plan after the 대표 has tried this page, because their feedback decides the layout those steps build on.

## Global Constraints

- All interface text in Korean. No prices, amounts or 견적 anywhere on the page.
- At first only the big view, the left drawer and the right '고른 것' panel show; the rest appears with what is selected.
- Made for a PC window around 1440×900. Editing on a phone is out of scope.
- The page calls no server and loads from no host but `cdn.jsdelivr.net`. Storage keys start with `weve-lab-design-`.
- `m/measure-furniture.js` and the 실측 도면 editor are not changed.
- Colours and type follow the existing lab page (`#faf6ef`, `#fffdf8`, `#171512`, `#785b34`, Pretendard).
- Merge only after before/after screenshots, a preview link and the 대표's yes.

## Review Focus

- A piece dragged onto a wall or out of the house: it stays inside a room and never ends up in a wall.
- A swap to a bigger model beside a wall: the new piece keeps its back to the wall and does not pass through it.
- A stored design from an older version of this page, or storage that is full or blocked: the page opens with the sample instead of a blank screen.
- Typing in a number or name box: single-letter shortcuts and Delete do not fire.
- A cabinet run on a wall with a door or a window: no base cabinet in the doorway, no wall cabinet over the window.

---

### Task 1: Data and rules

**Files:**
- Create: `public/manager-weve-7519/lab/interior-design-data.js`
- Test: `tests/lab-interior-design.test.mjs`

**Interfaces:**
- Consumes: `globalThis.WEVE_FURNITURE` (`KINDS, infoOf, make, boxOf, clash, moveTo, findPlace`).
- Produces: `globalThis.WEVE_DESIGN` =
  - `HOME: { ceil, rooms: [{id, n, x, y, w, h, kitchen?}], ops: [{o:'h'|'v', c, a0, a1, t:'win'|'door'|'pass', sill, h}] }` in mm
  - `spaceOf(roomId)` in the shape `moveTo` takes; `roomAt(x, y)` → nearest room
  - `FAMILIES: [{id, n, kinds: string[]}]`, `familyOf(t)`; model keys are a furniture kind or `<kind>~<letter>` (registered in `KINDS`), `baseOf(t)`
  - `CATALOG: [{tab:'cab'|'furn'|'fix', t, group}]`
  - `MATS: [{id, n, cat:'door'|'top'|'wall'|'floor'|'fabric'|'wood', c, rough, mm, …texture}]`, `slotsOf(t)` → `[{id:'main'|'top'|'wood', n, cat}]`
  - `STYLES: [{id, n, door, top, wall, floor}]`
  - `swap(item, kind, others)`, `cabinetRun(roomId, sides)` → items, `sample()` → `{v:1, cur:'A', vars:[{id, n, items, rooms}]}`, `readState(json)` → state or `sample()`

- [ ] **Step 1: Write the failing tests** — every opening lies on a wall of one or two rooms; every catalogue, family and sample kind exists in `KINDS`; every slot category has at least 5 materials; each sample piece stands inside its room and clashes with no other; `swap` from `sofa3` to `couch` at a wall keeps `boxOf` inside the room and the same `rot`; `moveTo` with a far outside point leaves the piece inside a room; `cabinetRun('kit', ['top','left'])` has exactly one sink and one cooktop, no clash, no base cabinet across a door or passage and no `upper` across a window; `readState('{')`, `readState('{"v":0}')` and a state with an unknown kind all give a usable state.
- [ ] **Step 2: Run** `node --test tests/lab-interior-design.test.mjs` — expected: FAIL (file missing).
- [ ] **Step 3: Implement the data file** (an IIFE that sets `root.WEVE_DESIGN`, like `measure-furniture.js`).
- [ ] **Step 4: Run the tests again** — expected: PASS.
- [ ] **Step 5: Commit.**

### Task 2: The page: one scene, four views

**Files:**
- Create: `public/manager-weve-7519/lab/interior-design.html`, `public/manager-weve-7519/lab/interior-design.js`

**Interfaces:**
- Consumes: everything in Task 1.
- Produces: the page shell (top bar, drawer, view, '고른 것' panel, hint bar) and the scene: home with per-room wall and floor materials, pieces with material slots, cameras 평면 · 3D · 눈높이 · 입면, day and evening light.

- [ ] **Step 1: Build the shell and the scene.** Walls that stand between the camera and the room being looked at are hidden; in 눈높이 the ceiling shows, sunlight comes in through the windows, and WASD or arrows walk without passing through walls.
- [ ] **Step 2: Check in the browser at 1440×900** — all four views show the sample home, no console errors.
- [ ] **Step 3: Commit.**

### Task 3: Placing, changing and swapping

**Files:**
- Modify: both page files.

- [ ] **Step 1: Editing.** Drag a thumbnail into any view (a click places it by itself); drag pieces with wall snapping, guide lines and distances; rotate handle in 15° steps, free with Shift; double-click for a size box; ◀ ▶ for models of the same family and for materials; materials dragged or clicked onto pieces, walls and floors; undo and redo for all of it; the 싱크대 놓을 벽 buttons in a kitchen's summary.
- [ ] **Step 2: Shortcuts** — work with the Korean keyboard state (`event.code`), do nothing while an input has focus; `?` lists them.
- [ ] **Step 3: Check each Review Focus line in the browser, then commit.**

### Task 4: 안, styles and personal screen settings

**Files:**
- Modify: both page files.

- [ ] **Step 1: Designs** — A안/B안 switch, copy to a new 안, side-by-side compare from the same camera; style sets applied at once and saved with a name; a material added from a photo with its real size in mm and its shine; 보여 주기.
- [ ] **Step 2: Personal settings** in `weve-lab-design-ui` — favourites on top of the drawer, folding and resizing both panels, tools pinned to the toolbar, and one button that puts the screen back.
- [ ] **Step 3: Check that a reload keeps both the design and the screen settings, then commit.**

### Task 5: Into 실험실

**Files:**
- Modify: `app/lib/manager-lab.ts`, `tests/manager-lab.test.mjs`

- [ ] **Step 1: Extend the lab test** so the no-server, one-host and key-name checks also read every script file an experiment page loads from its own folder. Run it: PASS for the existing page.
- [ ] **Step 2: Add the experiment** `interior-design` first in `LAB_EXPERIMENTS`, saying in `notYet` that shapes are examples and nothing is linked to a site.
- [ ] **Step 3: Run** `npm test` and `npm run build` — expected: all pass.
- [ ] **Step 4: Take screenshots, commit, push, open the PR, and ask the 대표 to try it.**

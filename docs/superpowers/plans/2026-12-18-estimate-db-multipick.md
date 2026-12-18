# 견적서 'DB에서 추가' 여러 개 고르기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 'DB에서 추가' 창에서 품목을 여러 개 체크해 공종별로 모아 보고 한 번에 견적서(또는 템플릿)에 넣는다.

**Architecture:** 담은 항목 계산은 `app/lib/estimate-db-picks.ts`의 순수 함수로 두고, 지금의 `MaterialPickerModal`에 `multiple`
모드(체크 상자 + 오른쪽 '담은 항목' 목록)를 더한다. 넣을 때는 하나씩 고를 때와 같은 `applyMaterialToLine`으로 줄을 만들어 기존
`onPicked`에 한 번에 넘긴다.

**Tech Stack:** Next.js app router, React, TypeScript, Tailwind, node:test(.ts 직접 import).

**Spec:** `docs/superpowers/specs/2026-12-18-estimate-db-multipick-design.md`

## Global Constraints
- 고치는 기존 파일은 CRLF 그대로, diff는 작게. 새 파일도 CRLF.
- 확인: `npm test`, `npx tsc --noEmit -p .`(`.next/` 생성 타입 오류는 제외), `npm run build`. `npm run lint`는 쓰지 않는다.
- 여러 개 모드는 'DB에서 추가' 네 곳만(견적서 위, 견적 공사별, 템플릿 편집 전체·공사별). 줄 칸 창과 템플릿 'DB에서 다시 선택'은 그대로.
- 문구: 넣기 버튼 `{N}개 견적서에 넣기`, 목록 제목 `담은 항목 {N}개`, 비우기 `모두 비우기`, 상자 배지 `{N}개 담음`,
  모두 선택 `이 목록 모두 선택 ({담은 수}/{보이는 수})`, 닫기 확인 `담은 항목 {N}개를 견적서에 넣지 않고 닫을까요?`,
  여러 개 모드 안내 `품목을 눌러 체크하세요. 다른 공종으로 가서 더 골라도 담은 항목은 그대로 남습니다.`
- 공종 묶음 이름: `material.process || material.category || '기타 공정'`.
- 화면 확인은 manuals 가짜 데이터(`scripts/manuals/mock-data.mjs`)로만, 개발 서버 포트 3000.

## Review Focus
- `_id` 없는 품목(가져온 자료): 키가 분류-공종-품명-규격으로 만들어져 체크·빼기가 맞게 된다 → Task 1 `materialPickKey falls back` 시험.
- 견적 DB에서 담고 전체 DB로 바꾼 뒤 같은 품목: 체크된 채로 보이고 두 번 담기지 않는다 → Task 1 `key ignores library` 시험.
- '공통' 품목의 공통 항목과 '직접 입력'을 함께 담음: 서로 다른 항목으로 담긴다 → Task 1 `common option keys differ` 시험.
- 담은 뒤 'DB 수정'으로 단가를 바꿈: 넣은 줄은 바뀐 단가를 쓴다 → Task 1 `refreshDbPickMaterial` 시험 + Task 2 화면 확인.
- 검색으로 거른 뒤 '이 목록 모두 선택': 보이는 품목만 바뀌고 이미 담은 다른 공종 항목은 그대로 → Task 1 `toggleDbPicks` 시험.

---

### Task 1: 담은 항목 계산 (순수 함수)

**Files:**
- Create: `app/lib/estimate-db-picks.ts`
- Test: `tests/estimate-db-picks.test.mjs`

**Interfaces:**
- Produces (모두 export):
  - `type PickableMaterial = { _id?: string; category?: string; process?: string; name?: string; spec?: string; unit?: string; unitPrice?: number; commonOptions?: string[] }`
  - `type DbPick<M extends PickableMaterial = PickableMaterial> = { key: string; material: M; library: 'estimate' | 'full'; commonOption: string }`
  - `materialPickKey(material: PickableMaterial): string` — `_id`가 있으면 그것, 없으면 `` `${category}-${process}-${name}-${spec}` `` (지금 `pickerMaterialKey`와 같은 값)
  - `dbPickKey(material: PickableMaterial, commonOption?: string): string` — 품목 키와 공통 항목 이름을 `'\u0000'`로 이음(라이브러리는 넣지 않음)
  - `makeDbPick<M>(material: M, library: 'estimate' | 'full', commonOption?: string): DbPick<M>`
  - `pickProcessLabel(material: PickableMaterial): string`
  - `toggleDbPick<M>(picks: DbPick<M>[], pick: DbPick<M>): DbPick<M>[]` — 같은 키가 있으면 빼고, 없으면 끝에 더함
  - `toggleDbPicks<M>(picks: DbPick<M>[], candidates: DbPick<M>[]): DbPick<M>[]` — 후보가 모두 담겨 있으면 후보만 빼고, 아니면 빠진 후보를 순서대로 끝에 더함
  - `dbPickSelectionState(picks: DbPick[], candidates: DbPick[]): 'all' | 'some' | 'none'` (후보 0개면 `'none'`)
  - `groupDbPicks<M>(picks: DbPick<M>[]): { label: string; picks: DbPick<M>[] }[]` — 공종 묶음, 처음 나온 순서
  - `orderedDbPicks<M>(picks: DbPick<M>[]): DbPick<M>[]` — 묶음 순서대로 편 것
  - `refreshDbPickMaterial<M extends PickableMaterial>(pick: DbPick<M>, materials: M[]): M` — `_id`가 같은 품목이 있으면 그것, 없으면 `pick.material`

- [ ] **Step 1: 실패하는 시험 쓰기** (`tests/estimate-db-picks.test.mjs`, `../app/lib/estimate-db-picks.ts` import)
  - `materialPickKey falls back`: `{ category: '철거', process: '철거', name: '폐기물 처리', spec: '1톤' }` → `'철거-철거-폐기물 처리-1톤'`; `{ _id: 'm1', name: 'x' }` → `'m1'`.
  - `key ignores library`: `makeDbPick(m, 'estimate').key === makeDbPick(m, 'full').key`; `toggleDbPick([estimatePick], fullPick)` → `[]`.
  - `common option keys differ`: 공통 품목 `c`에 대해 `dbPickKey(c)`, `dbPickKey(c, '보양 작업')`, `dbPickKey(c, '엘리베이터 보양')`가 모두 다름.
  - `toggleDbPick adds then removes`: `[]` → `[a]` → `[]`; `[a]`에 `b` → `[a, b]`.
  - `toggleDbPicks`: picks `[x, a]`, 후보 `[a, b]` → `[x, a, b]`; 그 결과에 다시 후보 `[a, b]` → `[x]`(다른 공종 `x`는 남음).
  - `dbPickSelectionState`: `[a]`와 후보 `[a, b]` → `'some'`, `[a, b]` → `'all'`, `[]` → `'none'`, 후보 `[]` → `'none'`.
  - `groupDbPicks groups by 공종 in first-seen order`: 담은 순서 철거A, 목공B, 철거C, 공종·분류 없는 D → `[{철거:[A,C]}, {목공:[B]}, {기타 공정:[D]}]`; `process` 없고 `category: '전기'`면 `'전기'`. `orderedDbPicks`는 `[A, C, B, D]`.
  - `refreshDbPickMaterial`: 담을 때 `{ _id: 'm1', unitPrice: 1000 }`, 지금 목록 `[{ _id: 'm1', unitPrice: 1500 }]` → 단가 1500; 목록에 없으면 담을 때 값; `_id` 없는 품목은 담을 때 값.

- [ ] **Step 2: 실패 확인** — Run: `node --test tests/estimate-db-picks.test.mjs` / Expected: 모듈 없음으로 FAIL

- [ ] **Step 3: `app/lib/estimate-db-picks.ts` 구현** — import 없는 순수 함수, 맨 위 한 줄 설명 주석(다른 lib 파일 말투).

- [ ] **Step 4: 통과 확인** — Run: `node --test tests/estimate-db-picks.test.mjs` / Expected: 전부 PASS

- [ ] **Step 5: 커밋** — `git add -- app/lib/estimate-db-picks.ts tests/estimate-db-picks.test.mjs` 후 커밋(한국어 메시지 + Co-Authored-By).

### Task 2: 품명 고르기 창의 여러 개 모드와 '담은 항목' 목록

**Files:**
- Create: `app/manager-weve-7519/estimate/picked-items-panel.tsx`
- Modify: `app/manager-weve-7519/estimate/page.tsx` (`MaterialPickerState`, `openTemplateMaterialPicker`, 'DB에서 추가' 두 곳, `TemplateManager`에 넘기는 `pickFromDb`, `MaterialPickerModal`, `pickerMaterialKey`)
- Modify: `app/manager-weve-7519/estimate/common-options.tsx` (`CommonOptionPicker` 여러 개 모드)
- Modify: `app/manager-weve-7519/estimate/template-manager.tsx` (`pickFromDb` 타입, `addFromDb`/`addFromDbToGroup`)
- Modify: `docs/WEVE_WORKING_RULES.md` (견적 DB 고르기 줄 근처에 한 줄)

**Interfaces:**
- Consumes: Task 1의 `DbPick`, `makeDbPick`, `dbPickKey`, `materialPickKey`, `pickProcessLabel`, `toggleDbPick`, `toggleDbPicks`, `dbPickSelectionState`, `groupDbPicks`, `orderedDbPicks`, `refreshDbPickMaterial`.
- Produces:
  - `MaterialPickerState`에 `multiple?: boolean`.
  - `openTemplateMaterialPicker(onPicked: (lines: EstimateLine[]) => void, options?: { multiple?: boolean })`.
  - `TemplateManagerProps.pickFromDb: (onPicked: (lines: TemplateLine[]) => void, options?: { multiple?: boolean }) => void`.
  - `PickedItemsPanel({ picks, onRemove, onClear, onApply, className }: { picks: DbPick[]; onRemove: (key: string) => void; onClear: () => void; onApply: () => void; className?: string })`.
  - `CommonOptionPicker` 새 선택 props: `picked?: string[]; onTogglePicked?: (option: string) => void; onSetPicked?: (options: string[]) => void; directPicked?: boolean` — `picked`가 있으면 여러 개 모드.
  - `MaterialPickerModal` 새 prop `onApplyPicks: (picks: DbPick<Material>[]) => void`.

- [ ] **Step 1: 여는 쪽 연결**
  - `openTemplateMaterialPicker`가 `multiple: Boolean(options?.multiple)`을 state에 넣는다. `openMaterialPicker`는 넣지 않는다.
  - 견적서 위 `＋ DB에서 추가`와 `GroupedLinesEditor`의 `onAddFromDb`에 `{ multiple: true }`.
  - `template-manager.tsx`: `addFromDb`, `addFromDbToGroup`만 `{ multiple: true }`, `onRepick`은 그대로.
  - page의 `applyPickerPicks(picks)`: `orderedDbPicks(picks)`를 돌며 `refreshDbPickMaterial(pick, materials)`로 품목을 다시 찾고
    `applyMaterialToLine(emptyLine(), material, pick.library)`(공통 항목이면 `name: pick.commonOption`)로 줄을 만들어
    `templatePickRef.current?.(lines)` 후 창을 닫는다. `MaterialPickerModal`에 `onApplyPicks={applyPickerPicks}`.
  - `pickerMaterialKey`는 `materialPickKey`를 부르게 바꾼다(같은 값).

- [ ] **Step 2: `PickedItemsPanel` 만들기** — 제목 `담은 항목 {N}개`와 안내 `공종별로 묶어 보여 줍니다. ✕로 뺄 수 있어요.`,
  `groupDbPicks` 묶음마다 이름과 `{n}개`, 항목마다 이름(`commonOption || material.name || '품명 없음'`), 작은 글씨로
  `[공통 항목이면 '공통', spec, unit, 단가가 있으면 'n,nnn원']`, ✕ 버튼(`aria-label="{이름} 빼기"`). 아래 `{N}개 견적서에 넣기`(0개면 disabled)와
  `모두 비우기`. 0개일 때는 `왼쪽에서 품목을 체크하면 여기에 공종별로 모입니다.` 색과 모서리는 지금 창과 같게.

- [ ] **Step 3: `CommonOptionPicker` 여러 개 모드** — `picked`가 있으면 체크 상자는 `picked`를 보여 주고 `onTogglePicked`를 부른다,
  전체 선택/해제는 `onSetPicked`, '선택 완료' 버튼은 숨기고 뒤로 버튼 이름을 `품명 목록으로`, 안내 문구는
  `체크한 공통 항목이 하나씩 품명이 되어 오른쪽 목록에 담깁니다.`, '직접 입력'은 `directPicked`면 눌린 모양(검은 바탕)으로 담기·빼기.
  `picked`가 없으면 지금과 똑같이 동작.

- [ ] **Step 4: `MaterialPickerModal` 여러 개 모드** (`state.multiple`일 때만; 아니면 지금과 똑같이)
  - 내부 `const [picks, setPicks] = useState<DbPick<Material>[]>([])`. 담을 때 `makeDbPick(material, library, commonOption)`.
  - 품명 단계: 줄 왼쪽에 체크 상자(`aria-label="{품명} 담기"`), 줄을 누르면 토글(공통 항목이 저장된 '공통' 품목은 지금처럼 공통 항목 화면),
    담긴 줄은 `border-[#38a9bd] bg-[#edf8fb]`. 목록 위 오른쪽에 `이 목록 모두 선택 (a/b)` 버튼 — 후보는 `materialResults` 중
    공통 항목이 저장된 '공통' 품목을 뺀 것, `toggleDbPicks`/`dbPickSelectionState` 사용, 후보 0개면 숨김.
  - 분류·공종 상자: 그 상자에 속한 담은 항목 수(`categoryOf(pick.material)`과 `pickProcessLabel`로 셈)가 있으면 오른쪽 위에 `{N}개 담음` 배지와 테두리 강조.
  - 공통 항목 화면: `picked`는 이 품목(`materialPickKey` 같음)의 담긴 공통 항목들, `directPicked`는 `dbPickKey(material)`가 담겼는지.
  - 안내 문구를 Global Constraints의 여러 개 모드 안내로 바꾼다(공통 항목 화면 제외).
  - 바깥 배치: 넓은 화면은 창과 `PickedItemsPanel`(lg:w-80)을 가로로, 좁은 화면은 세로로 쌓고 바깥이 스크롤.
  - 닫기(✕): 담은 것이 있으면 `window.confirm('담은 항목 {N}개를 견적서에 넣지 않고 닫을까요?')`가 참일 때만 닫는다.

- [ ] **Step 5: 규칙 문서** — `docs/WEVE_WORKING_RULES.md` 183번 줄(자재 DB 단가 설명) 바로 뒤에 한 줄: 'DB에서 추가'(견적서·공사별·템플릿)는
  여러 개를 체크해 오른쪽 '담은 항목' 목록(공종별)에 모았다가 한 번에 넣고, 공통 항목은 항목마다 담기며, 줄 칸 창과 'DB에서 다시 선택'은
  하나만 고른다는 것, 그리고 설계서 경로.

- [ ] **Step 6: 확인** — Run: `npx tsc --noEmit -p .` / Expected: `.next/` 밖 오류 없음. `file`로 고친 파일이 모두 CRLF인지,
  `git diff --stat`이 작은지 확인.

- [ ] **Step 7: 커밋** — 고친 파일만 `git add --` 후 커밋.

### Task 3: 화면 확인, 전체 시험, PR

**Files:** 없음(확인용 스크립트는 scratchpad에만)

- [ ] **Step 1: 가짜 데이터로 화면 확인** — 개발 서버(3000)를 켜고 headless Chrome + `mockInitScript`로 견적 페이지를 열어
  `＋ DB에서 추가` → 두 공종에서 품목 3개 이상 체크 → 오른쪽 목록이 공종별로 묶이는지, 상자 배지, ✕ 빼기, 검색 후 '이 목록 모두 선택',
  공통 항목 2개 담기, 담은 채 ✕ 닫기 확인 창, `N개 견적서에 넣기` 뒤 견적서에 N줄이 들어가는지(분류·단가가 하나씩 고를 때와 같은지),
  줄의 품명 칸 창은 체크 없이 예전처럼 하나만 고르는지 확인하고 화면을 찍는다.
- [ ] **Step 2: 전체 시험** — `npm test`(전부 PASS), `npx tsc --noEmit -p .`, 개발 서버를 끈 뒤 `npm run build`(exit 0).
- [ ] **Step 3: PR** — 브랜치 push, `gh pr create`(한국어 본문, 확인한 것 목록, 끝에 Claude Code 표시), Auto-fix 켜기. 병합은 사용자가 말할 때만.

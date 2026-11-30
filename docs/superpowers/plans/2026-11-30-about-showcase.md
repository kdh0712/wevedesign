# ABOUT WEVE 카드 자동 전환과 장면 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 홈페이지 `#about`의 카드 3개가 6초마다 자동 선택되고, 왼쪽에 카드별 SVG 장면(또는 관리자가 올린 사진)이 겹치며 바뀌게 한다.

**Architecture:** 순수 규칙은 `app/lib/about-showcase-rules.ts`, 화면은 클라이언트 컴포넌트 `app/lib/about-showcase.tsx`(그리드·자동 전환·장면 3개), 움직임은 `app/globals.css`의 `about-scene` CSS. 관리자 사진은 기존 홈페이지 설정 흐름(Sanity `siteSettings`, `/api/manager/settings`, `/api/manager/settings-image`)에 필드를 더한다.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind v4, Sanity, node:test

**Spec:** `docs/superpowers/specs/2026-11-30-about-showcase-design.md`. 장면 좌표·시간의 원본은 목업 `about-rotation-mockup.html`(3번째 판, https://claude.ai/artifact/6VNvM6DNgsRFzu7copFRSa)이다.

## Global Constraints

- 전환 간격 6000ms, 장면 겹침 900ms, 장면 viewBox `0 0 400 500`(4:5), 한 칸 배치 기준 폭 1024px 미만(지금 섹션의 `lg`와 같음).
- 그림 아래 기본 설명: `실제 시공 · 수원상가주택 주방`, `고객 진행 현황 화면 예시`, `평면 예시 · 34평`.
- 움직임이 없는 기본 스타일 = 완성된 장면. `prefers-reduced-motion: reduce`이면 자동 전환과 장면 움직임 없음.
- 카드 문구(`strengths`)는 그대로. 기존 디자인 색: 잉크 `#171512`, 보조 글 `#625d54`, 선 `#eadfcd`, 청동 `#8f6f43`.
- CRLF/LF가 섞인 파일은 원래 줄바꿈을 유지한다(`app/page.tsx`는 CRLF).

## Review Focus

- 휴대폰에서 카드를 누른 뒤에도 자동 전환이 계속되어야 한다(마우스 머묾은 `pointerType === 'mouse'`일 때만). → Task 4 확인 단계.
- 섹션이 처음엔 화면 밖에 있다가 스크롤로 들어오면, 그때 1번 장면이 처음부터 그려져야 한다. → Task 4 확인 단계.
- 움직임 줄이기 사용자는 자동으로 넘어가지 않고 완성된 장면을 봐야 한다. → Task 4 확인 단계(헤드리스 크롬 `Emulation.setEmulatedMedia`).
- PATCH의 `clearImages`에 다른 필드 이름(예: `heroImage`)이 와도 지워지면 안 된다. → Task 1 테스트.
- 사진 설명만 있고 사진이 없으면 장면의 기본 설명이 그대로 나와야 한다. → Task 1 테스트.

---

### Task 1: 순수 규칙

**Files:**
- Create: `app/lib/about-showcase-rules.ts`
- Test: `tests/about-showcase.test.mjs`

**Interfaces:**
- Produces:
  - `ABOUT_ROTATE_MS = 6000`
  - `ABOUT_IMAGE_FIELDS = ['aboutImage1', 'aboutImage2', 'aboutImage3'] as const`, `type AboutImageField`
  - `ABOUT_CAPTION_FIELDS = ['aboutImage1Caption', 'aboutImage2Caption', 'aboutImage3Caption'] as const`, `type AboutCaptionField`
  - `ABOUT_SCENE_CAPTIONS` (위 기본 설명 3개)
  - `type AboutSlot = { kind: 'scene'; scene: 0 | 1 | 2; caption: string } | { kind: 'photo'; src: string; caption: string }`
  - `nextAboutIndex(index: number, count?: number): number`
  - `aboutSlots(settings: Partial<Record<AboutImageField | AboutCaptionField, string | null | undefined>>): AboutSlot[]` (항상 3개)
  - `readClearAboutImages(value: unknown): AboutImageField[]`

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
test('nextAboutIndex goes 0 → 1 → 2 → 0 and starts over from anything odd', () => {
  assert.equal(nextAboutIndex(0), 1); assert.equal(nextAboutIndex(2), 0);
  assert.equal(nextAboutIndex(-1), 0); assert.equal(nextAboutIndex(Number.NaN), 0); assert.equal(nextAboutIndex(7), 0);
});
test('aboutSlots: no photos → the three scenes with their captions', () => {
  assert.deepEqual(aboutSlots({}), [
    { kind: 'scene', scene: 0, caption: '실제 시공 · 수원상가주택 주방' },
    { kind: 'scene', scene: 1, caption: '고객 진행 현황 화면 예시' },
    { kind: 'scene', scene: 2, caption: '평면 예시 · 34평' },
  ]);
});
test('aboutSlots: an uploaded photo replaces its scene, with its own trimmed caption (or none)', () => {
  const slots = aboutSlots({ aboutImage2: 'https://cdn.sanity.io/images/p/d/a.jpg', aboutImage2Caption: '  인덕삼성 거실 ', aboutImage3: 'https://cdn.sanity.io/images/p/d/b.jpg' });
  assert.deepEqual(slots[1], { kind: 'photo', src: 'https://cdn.sanity.io/images/p/d/a.jpg', caption: '인덕삼성 거실' });
  assert.deepEqual(slots[2], { kind: 'photo', src: 'https://cdn.sanity.io/images/p/d/b.jpg', caption: '' });
  assert.equal(slots[0].kind, 'scene');
});
test('aboutSlots: a caption without a photo, or a blank photo, keeps the scene', () => {
  const slots = aboutSlots({ aboutImage1: '   ', aboutImage1Caption: '다른 설명' });
  assert.deepEqual(slots[0], { kind: 'scene', scene: 0, caption: '실제 시공 · 수원상가주택 주방' });
});
test('readClearAboutImages keeps only about photo fields, once each', () => {
  assert.deepEqual(readClearAboutImages(['aboutImage1', 'heroImage', 'aboutImage1', 5, 'aboutImage3']), ['aboutImage1', 'aboutImage3']);
  assert.deepEqual(readClearAboutImages('aboutImage1'), []);
  assert.deepEqual(readClearAboutImages(undefined), []);
});
```

- [ ] **Step 2: `npm test` → about-showcase 테스트가 모듈 없음으로 실패하는지 확인**
- [ ] **Step 3: `app/lib/about-showcase-rules.ts` 구현** (Next.js import 없이, 테스트가 직접 불러올 수 있게)
- [ ] **Step 4: `npm test` 통과 확인**
- [ ] **Step 5: 커밋** `홈페이지 소개: 카드 자동 전환과 소개 사진 규칙`

### Task 2: 장면 3개와 자동 전환 화면

**Files:**
- Create: `app/lib/about-showcase.tsx`, `public/about/site-kitchen.webp`(960×1200), `public/about/progress-kitchen.webp`, `public/about/progress-bath.webp`(각 240×296)
- Modify: `app/globals.css`(끝에 `about-scene` 블록), `app/page.tsx` `#about` 섹션(지금 1747–1784행)

**Interfaces:**
- Consumes: Task 1의 `ABOUT_ROTATE_MS`, `nextAboutIndex`, `aboutSlots`, `AboutSlot`
- Produces: `export function AboutShowcase(props: { head: ReactNode; slots: AboutSlot[]; cards: { title: string; body: string; icon: LucideIcon }[]; photoSrc: (src: string) => string }): JSX.Element`

- [ ] **Step 1: 사진 준비** — 수원상가주택 주방(Sanity `p2_kitchen_4`) 4:5 가운데 자르기 960×1200, 진행 현황 썸네일 2장(주방, 인덕삼성 욕실 세면대 `centering (0.5, 0.62)`) 240×296, webp 품질 80.
- [ ] **Step 2: CSS** — `.about-scene`의 자식 클래스 `as-zoom`(1→1.05, 6.6s linear), `as-draw`(stroke-dashoffset 1→0, `pathLength=1`), `as-fade`, `as-rise`(8px 아래에서), `as-ring`(평소 opacity 0, 재생 때 1→2.6배로 퍼지며 사라짐, `forwards`), `as-grow`(scaleX 0→1, 왼쪽 기준), `as-slide`(translateX 192px→0). 지연·길이는 `--d`, `--t` 변수. `.about-scene.is-playing`일 때만 animation. 카드 진행 막대 `about-progress`(6s linear). 움직임 줄이기에서는 모두 none.
- [ ] **Step 3: 컴포넌트** — 목업의 SVG 3개를 JSX로 옮긴다(좌표·문구·지연값 그대로, `id`는 `useId`로 고유하게). 슬롯마다 바깥 div가 겹침(opacity 900ms)을 맡고, 재생할 장면만 `key`를 바꿔 다시 그린다. 사진 슬롯은 `<img>`에 `as-zoom`. 그리드: 데스크톱 `lg:grid-cols-[0.95fr_1.05fr]`, 영역 `media head / media cards`; 1024px 미만 `head / media / cards`(Tailwind 임의값 또는 globals.css). 상태: `active`, `playId`, `holding`(마우스 머묾·키보드 포커스), `visible`(IntersectionObserver threshold 0.35), 문서 숨김, `reduceMotion`(matchMedia 구독). 타이머는 `visible && !holding && !reduceMotion && 문서 보임`일 때만 6초 뒤 `nextAboutIndex`. 보이기 시작할 때 현재 장면을 처음부터 재생. 카드는 `<button aria-pressed>`, 마우스 진입(`pointerType==='mouse'`)이면 선택+머묾, 카드 묶음을 떠나면 머묾 해제, 누르면 선택+처음부터+타이머 다시.
- [ ] **Step 4: `app/page.tsx` 연결** — `#about` 섹션 안쪽을 `<AboutShowcase head={…기존 라벨·제목·설명·안내 박스(data-preview-target 그대로)…} slots={aboutSlots(settings)} cards={strengths} photoSrc={(src) => optimizedImage(src, 1200, 84)} />`로 바꾼다. `SiteSettings` 타입에 `aboutImage1~3`, `aboutImage1Caption~3Caption` 추가.
- [ ] **Step 5: `npx tsc --noEmit`, `npm test` 통과 확인**
- [ ] **Step 6: 커밋** `홈페이지 소개: 카드 3개 자동 전환과 카드별 장면`

### Task 3: 관리자 소개 사진 1·2·3

**Files:**
- Modify: `sanity/schema.ts`(소개 필드 근처 `group: 'sections'`), `app/lib/portfolio-data.ts`(`SiteSettings`, `settingsQuery`), `app/api/manager/settings/route.ts`(GET 쿼리, PATCH `allowedFields`, `clearImages`), `app/api/manager/settings-image/route.ts`(`imageFields`), `app/manager-weve-7519/page.tsx`(기본값·불러오기·업로드 타입·섹션 문구 탭 UI)

**Interfaces:**
- Consumes: Task 1의 `ABOUT_IMAGE_FIELDS`, `ABOUT_CAPTION_FIELDS`, `readClearAboutImages`

- [ ] **Step 1: 스키마** — `aboutImage1~3`(image, hotspot, 제목 '소개 사진 1~3'), `aboutImage1Caption~3Caption`(string, '소개 사진 1~3 설명').
- [ ] **Step 2: 읽기** — `settingsQuery`와 관리자 GET에 `"aboutImageN": aboutImageN.asset->url`, `aboutImageNCaption` 추가.
- [ ] **Step 3: 쓰기** — `settings-image`의 `imageFields`에 세 필드, PATCH `allowedFields`에 설명 세 필드, `readClearAboutImages(body.clearImages)`가 비어 있지 않으면 같은 커밋에서 `.unset(fields)`.
- [ ] **Step 4: 관리자 화면** — '섹션 문구' 탭 소개 문구 아래 '소개 카드 사진' 묶음: 카드 이름(현장을 직접 보는 관리 / 사진으로 확인하는 완성도 / 생활 동선을 먼저 고려)마다 미리보기(없으면 '기본 장면 사용 중'), 파일 올리기(`uploadHomepageImage`), '사진 설명' 입력(저장 버튼으로 저장), [기본 장면으로](확인 후 PATCH `{ clearImages: [field] }`, 성공하면 미리보기 비움).
- [ ] **Step 5: `npx tsc --noEmit`, `npm test` 통과 확인**
- [ ] **Step 6: 커밋** `관리자 홈페이지 설정: 소개 카드 사진 1·2·3과 설명`

### Task 4: 브라우저 확인과 PR

- [ ] **Step 1:** `main-dev`(포트 3001)를 띄우고 `/#about`에서 카드가 6초마다 1→2→3→1로 넘어가고 장면이 처음부터 그려지는지, 콘솔 오류가 없는지 본다.
- [ ] **Step 2:** 마우스 머묾(머무는 동안 안 넘어감), 카드 누르기(그 카드부터 다시), 휴대폰 폭(375px)에서 순서 head → 그림 → 카드, 카드 탭 뒤에도 계속 넘어가는지 확인.
- [ ] **Step 3:** 섹션이 화면 밖일 때 안 넘어가고, 들어오면 1번 장면이 처음부터 그려지는지 확인.
- [ ] **Step 4:** 헤드리스 크롬에서 `prefers-reduced-motion: reduce`로 열어 완성된 장면이 보이고 6초 뒤에도 그대로인지 확인.
- [ ] **Step 5:** 스크린샷으로 증거를 남기고 push, PR(한국어: 무엇이 바뀌나요 / 확인한 것 / 남겨 둔 것). `.claude/launch.json`은 커밋하지 않는다.

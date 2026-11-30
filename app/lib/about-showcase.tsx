'use client';

import { useEffect, useId, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ABOUT_ROTATE_MS, nextAboutIndex, type AboutSceneIndex, type AboutSlot } from './about-showcase-rules';

// Homepage ABOUT WEVE: the three cards take turns every 6 seconds and the picture beside them shows a scene for the
// selected card (spec docs/superpowers/specs/2026-11-30-about-showcase-design.md). The scenes are drawn in SVG; their
// movement lives in globals.css (.about-scene). A scene rests in its finished state and only builds itself while
// `is-playing`, which this component sets once the section is on screen and never under reduced motion.

export type AboutCard = { title: string; body: string; icon: LucideIcon };

type AboutShowcaseProps = {
  /** The label, title, body and note column, kept in the page so the manager preview targets stay where they are. */
  head: ReactNode;
  slots: AboutSlot[];
  cards: AboutCard[];
  /** Turns an uploaded photo URL into the size the picture needs. */
  photoSrc: (src: string) => string;
};

export function AboutShowcase({ head, slots, cards, photoSrc }: AboutShowcaseProps) {
  const mediaRef = useRef<HTMLElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [active, setActive] = useState(0);
  // runs[i] remounts slot i so its scene starts over. It changes only when that slot is picked or rewound, so a scene
  // that is fading out keeps the frame it was on. A new cycle restarts the 6 second wait and the card's bar.
  const [runs, setRuns] = useState<number[]>(() => slots.map(() => 0));
  const [cycle, setCycle] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pageShown, setPageShown] = useState(true);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [hoverHold, setHoverHold] = useState(false);
  const [focusHold, setFocusHold] = useState(false);
  // The server and reduced-motion visitors get the finished scenes; after hydration the scenes run, paused off screen.
  const animate = hydrated && !reduceMotion;
  const hold = hoverHold || focusHold;
  const running = visible && pageShown && !hold && !reduceMotion;
  const count = Math.min(slots.length, cards.length);

  useEffect(() => {
    setHydrated(true);
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduceMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const update = () => setPageShown(document.visibilityState !== 'hidden');
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  useEffect(() => {
    const media = mediaRef.current;
    if (!media || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    // On screen = touching the middle half of the viewport. A share of the picture would never be reached on a phone
    // held sideways, where the 4:5 picture is taller than the screen.
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '-25% 0px -25% 0px', threshold: 0 });
    observer.observe(media);
    return () => observer.disconnect();
  }, []);

  const restart = (index: number) => setRuns((current) => current.map((run, slot) => (slot === index ? run + 1 : run)));

  // Leaving the screen rewinds the current scene to its first frame (paused there), so it plays from the start next time.
  // `active` is read from the render where visibility changed; only that change should rewind.
  useEffect(() => {
    if (!visible) restart(active);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // Whenever the cards start moving again (in view, tab shown, pointer or keyboard gone), the wait starts from zero.
  useEffect(() => {
    if (running) setCycle((value) => value + 1);
  }, [running]);

  useEffect(() => {
    if (!running || count < 2) return;
    const timer = window.setTimeout(() => {
      const next = nextAboutIndex(active, count);
      setActive(next);
      restart(next);
      setCycle((value) => value + 1);
    }, ABOUT_ROTATE_MS);
    return () => window.clearTimeout(timer);
  }, [running, cycle, count, active]);

  const select = (index: number) => {
    setActive(index);
    restart(index);
    setCycle((value) => value + 1);
  };

  const onCardPointerEnter = (index: number) => (event: PointerEvent<HTMLDivElement>) => {
    // Only a mouse holds a card; a tap on a phone selects it and the cards keep moving.
    if (event.pointerType !== 'mouse') return;
    setHoverHold(true);
    if (index !== active) select(index);
  };

  const onCardsPointerLeave = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse') setHoverHold(false);
  };

  // Keyboard focus holds the cards; the focus a mouse click or a tap leaves behind does not.
  const onCardsFocus = (event: FocusEvent<HTMLDivElement>) => {
    setFocusHold(event.target instanceof HTMLElement && event.target.matches(':focus-visible'));
  };

  const onCardsBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusHold(false);
  };

  const caption = slots[active]?.caption || '';

  return (
    <div className={`about-showcase${animate && !visible ? ' is-paused' : ''}`}>
      <div className="about-showcase-head">{head}</div>

      <figure ref={mediaRef} className="about-showcase-media mt-8 lg:mt-0">
        <div className="image-reveal relative aspect-[4/5] overflow-hidden bg-[#efe9df]">
          {slots.slice(0, count).map((slot, index) => {
            const isActive = index === active;
            const label = slot.caption || cards[index]?.title || '';
            const run = runs[index] ?? 0;
            return (
              <div key={index} className={`about-slot${isActive ? ' is-active' : ''}`} aria-hidden={!isActive}>
                {slot.kind === 'photo' ? (
                  <div key={`photo-${run}`} className={`about-scene overflow-hidden${animate ? ' is-playing' : ''}`}>
                    <img src={photoSrc(slot.src)} alt={label} className="as-zoom h-full w-full object-cover" loading="lazy" />
                  </div>
                ) : (
                  <AboutScene key={`scene-${run}`} scene={slot.scene} playing={animate} />
                )}
              </div>
            );
          })}
        </div>
        <figcaption className="mt-2.5 flex min-h-5 items-center gap-2 text-[13px] text-[#625d54]">
          {caption && (
            <>
              <span className="h-px w-3.5 bg-[#8f6f43]" aria-hidden="true" />
              {caption}
            </>
          )}
        </figcaption>
      </figure>

      <div
        className="about-showcase-cards mt-4 grid gap-3 md:mt-6 md:gap-4 lg:mt-10"
        onPointerLeave={onCardsPointerLeave}
        onPointerDown={() => setFocusHold(false)}
        onFocus={onCardsFocus}
        onBlur={onCardsBlur}
      >
        {cards.slice(0, count).map((card, index) => {
          const Icon = card.icon;
          const isActive = index === active;
          const bodyId = `about-card-${uid}-${index}`;
          return (
            // The whole card is the button's click area (its ::after covers the card), and the title stays a heading.
            <div
              key={card.title}
              onPointerEnter={onCardPointerEnter(index)}
              className={`about-card motion-card grid grid-cols-[32px_1fr] gap-3 overflow-hidden border p-4 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#8f6f43] sm:grid-cols-[40px_1fr] sm:gap-4 md:p-5 ${
                isActive ? 'border-[#8f6f43] bg-[#f6ecdc] shadow-[0_10px_24px_-18px_rgba(80,58,28,0.55)]' : 'border-[#eadfcd] bg-[#fffdf8]'
              }`}
            >
              <Icon className={`transition-colors duration-300 ${isActive ? 'text-[#8f6f43]' : 'text-[#b9a78b]'}`} size={22} aria-hidden="true" />
              <div>
                <h3 className={`text-lg font-semibold transition-colors duration-300 md:text-xl ${isActive ? 'text-[#171512]' : 'text-[#6f6a61]'}`}>
                  <button
                    type="button"
                    aria-pressed={isActive}
                    aria-describedby={bodyId}
                    onClick={() => select(index)}
                    className="about-card-button cursor-pointer text-left outline-none"
                  >
                    {card.title}
                  </button>
                </h3>
                <p
                  id={bodyId}
                  className={`mt-1 text-sm leading-6 transition-colors duration-300 md:mt-2 md:text-base md:leading-7 ${isActive ? 'text-[#625d54]' : 'text-[#77716a]'}`}
                >
                  {card.body}
                </p>
              </div>
              {isActive && <span key={cycle} className={`about-card-bar ${running ? 'is-running' : 'is-full'}`} aria-hidden="true" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// --- Scenes -------------------------------------------------------------------------------------------------------
// Coordinates, words and timings come from the approved mockup (viewBox 0 0 400 500). --d is the delay and --t the
// length of an element's movement, both in seconds from the moment the scene starts.

const timing = (delay: number, length?: number) => ({ '--d': `${delay}s`, ...(length ? { '--t': `${length}s` } : {}) }) as CSSProperties;

function useSvgId(name: string) {
  return `about-${name}-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

function AboutScene({ scene, playing }: { scene: AboutSceneIndex; playing: boolean }) {
  if (scene === 0) return <SiteCheckScene playing={playing} />;
  if (scene === 1) return <ProgressLinkScene playing={playing} />;
  return <FloorPlanScene playing={playing} />;
}

const sceneClass = (playing: boolean) => `about-scene${playing ? ' is-playing' : ''}`;

function CheckMark({ x, y, color = '#fff', size = 1 }: { x: number; y: number; color?: string; size?: number }) {
  return (
    <path
      d={`M${x} ${y} l${3 * size} ${3 * size} l${6 * size} ${-6 * size}`}
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function InspectionPin({ x, y, label, width, side, delay }: { x: number; y: number; label: string; width: number; side: 'left' | 'right'; delay: number }) {
  const boxX = side === 'right' ? 14 : -(14 + width);
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle className="as-ring" style={timing(delay)} r={9} fill="none" stroke="#fff" strokeWidth={2} />
      <g className="as-rise" style={timing(delay)}>
        <circle r={6} fill="#8f6f43" stroke="#fff" strokeWidth={2} />
        <rect x={boxX} y={-11} width={width} height={22} rx={4} fill="#fff" fillOpacity={0.95} />
        <CheckMark x={boxX + 7} y={0} color="#8f6f43" />
        <text x={boxX + 21} y={3.5} fontSize={9.5} fontWeight={700} fill="#171512">
          {label}
        </text>
      </g>
    </g>
  );
}

const SITE_STEPS = [
  { x: 32, label: '상담', delay: 0.25 },
  { x: 108, label: '현장 실측', delay: 0.55 },
  { x: 184, label: '디자인·견적', delay: 0.85 },
  { x: 260, label: '공사', delay: 1.15 },
  { x: 336, label: '마감 확인', delay: 1.45 },
];

/** 1. 현장을 직접 보는 관리: inspection marks on a real finished kitchen, and the steps from 상담 to 마감 확인. */
function SiteCheckScene({ playing }: { playing: boolean }) {
  const clip = useSvgId('site-clip');
  const shade = useSvgId('site-shade');
  return (
    <svg className={sceneClass(playing)} viewBox="0 0 400 500" role="img" aria-label="실제 시공 주방 사진 위에 마감 점검 표시가 하나씩 찍히고, 상담부터 마감 확인까지의 단계가 채워지는 장면">
      <defs>
        <clipPath id={clip}>
          <rect width={400} height={500} />
        </clipPath>
        <linearGradient id={shade} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.55" stopColor="#000" stopOpacity={0} />
          <stop offset="1" stopColor="#000" stopOpacity={0.35} />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <image className="as-zoom" href="/about/site-kitchen.webp" width={400} height={500} preserveAspectRatio="xMidYMid slice" />
      </g>
      <rect width={400} height={500} fill={`url(#${shade})`} />

      <InspectionPin x={225} y={82} side="right" width={96} label="조명 점등 확인" delay={1.1} />
      <InspectionPin x={300} y={122} side="left" width={104} label="상부장 문 간격" delay={1.8} />
      <InspectionPin x={78} y={192} side="right" width={90} label="타일 줄눈 확인" delay={2.5} />
      <InspectionPin x={282} y={246} side="left" width={98} label="상판 수평 확인" delay={3.2} />

      <g className="as-rise" style={timing(4.1)}>
        <g transform="translate(16 16)">
          <rect width={150} height={30} rx={15} fill="#171512" fillOpacity={0.8} />
          <circle cx={16} cy={15} r={8} fill="#c9a46a" />
          <CheckMark x={12} y={15} color="#171512" size={0.85} />
          <text x={30} y={19} fontSize={10.5} fontWeight={700} fill="#fff">
            마감 점검 4곳 모두 확인
          </text>
        </g>
      </g>

      <g transform="translate(16 400)">
        <rect width={368} height={86} rx={10} fill="#fff" fillOpacity={0.95} />
        <text x={16} y={22} fontSize={10.5} fontWeight={700} fill="#171512">
          현장 관리 기록
        </text>
        <text x={352} y={22} fontSize={9} fill="#625d54" textAnchor="end">
          담당 실장이 단계마다 현장 확인
        </text>
        <path d="M32 50 H336" stroke="#e7dcc8" strokeWidth={3} strokeLinecap="round" />
        <path className="as-draw" style={timing(0.2, 1.3)} pathLength={1} d="M32 50 H336" stroke="#8f6f43" strokeWidth={3} strokeLinecap="round" />
        {SITE_STEPS.map((step) => (
          <circle key={`base-${step.x}`} cx={step.x} cy={50} r={7} fill="#fff" stroke="#e7dcc8" strokeWidth={2} />
        ))}
        {SITE_STEPS.map((step, index) => {
          const last = index === SITE_STEPS.length - 1;
          return (
            <g key={`done-${step.x}`} className="as-fade" style={timing(step.delay)}>
              <circle cx={step.x} cy={50} r={last ? 9 : 7} fill="#8f6f43" {...(last ? { stroke: '#fff', strokeWidth: 2 } : {})} />
              <CheckMark x={step.x - (last ? 4 : 3.5)} y={50} size={last ? 0.85 : 0.75} />
            </g>
          );
        })}
        {SITE_STEPS.map((step, index) => {
          const last = index === SITE_STEPS.length - 1;
          return (
            <text
              key={`label-${step.x}`}
              x={step.x}
              y={74}
              fontSize={9.5}
              textAnchor="middle"
              fill={last ? '#8f6f43' : '#625d54'}
              fontWeight={last ? 700 : 400}
            >
              {step.label}
            </text>
          );
        })}
      </g>
    </svg>
  );
}

/** 2. 사진으로 확인하는 완성도: a site news message, then the customer progress page with its progress and photos. */
function ProgressLinkScene({ playing }: { playing: boolean }) {
  const screen = useSvgId('progress-screen');
  const photoA = useSvgId('progress-photo-a');
  const photoB = useSvgId('progress-photo-b');
  const backdrop = useSvgId('progress-backdrop');
  return (
    <svg className={sceneClass(playing)} viewBox="0 0 400 500" role="img" aria-label="고객 휴대폰에 현장 소식 알림이 오고, 버튼을 누르면 공사 진행 현황과 현장 사진이 열리는 예시 화면">
      <defs>
        <clipPath id={screen}>
          <rect x={104} y={21} width={192} height={458} rx={26} />
        </clipPath>
        <clipPath id={photoA}>
          <rect x={130} y={330} width={68} height={84} rx={5} />
        </clipPath>
        <clipPath id={photoB}>
          <rect x={202} y={330} width={68} height={84} rx={5} />
        </clipPath>
        <radialGradient id={backdrop} cx="0.5" cy="0.45" r="0.7">
          <stop offset="0" stopColor="#f8f4ec" />
          <stop offset="1" stopColor="#e9e1d3" />
        </radialGradient>
      </defs>
      <rect width={400} height={500} fill={`url(#${backdrop})`} />
      <rect x={97} y={14} width={206} height={472} rx={32} fill="#1c1a17" />
      <g clipPath={`url(#${screen})`}>
        <rect x={104} y={21} width={192} height={458} fill="#eef0f3" />
        <text x={122} y={40} fontSize={9} fontWeight={700} fill="#171512">
          6:05
        </text>
        <rect x={104} y={48} width={192} height={30} fill="#fff" />
        <text x={200} y={67} fontSize={10.5} fontWeight={700} fill="#171512" textAnchor="middle">
          알림
        </text>
        <g className="as-rise" style={timing(0.2)}>
          <circle cx={124} cy={104} r={10} fill="#171512" />
          <text x={124} y={107.5} fontSize={9} fontWeight={800} fill="#fff" textAnchor="middle">
            W
          </text>
          <text x={140} y={102} fontSize={8.5} fontWeight={700} fill="#38342d">
            위브디자인
          </text>
          <rect x={138} y={110} width={148} height={146} rx={10} fill="#fff" />
          <path d="M138 120 a10 10 0 0 1 10 -10 h128 a10 10 0 0 1 10 10 v14 h-148 z" fill="#8f6f43" />
          <text x={148} y={127} fontSize={9.5} fontWeight={700} fill="#fff">
            현장 소식 알림
          </text>
          <g fontSize={9} fill="#2a2722">
            <text x={148} y={152}>안녕하세요, 고객님.</text>
            <text x={148} y={167}>11월 28일 현장 소식이</text>
            <text x={148} y={182}>올라왔습니다. 오늘 작업과</text>
            <text x={148} y={197}>사진을 확인해 주세요.</text>
          </g>
          <rect x={146} y={212} width={132} height={32} rx={6} fill="#f5f2ec" stroke="#ddd4c4" />
          <text x={212} y={232} fontSize={9.5} fontWeight={700} fill="#171512" textAnchor="middle">
            진행 현황 보기
          </text>
          <text x={140} y={268} fontSize={7.5} fill="#8a847a">
            오후 6:05
          </text>
        </g>
        <circle className="as-ring" style={timing(1.35)} cx={212} cy={228} r={12} fill="#8f6f43" fillOpacity={0.35} />

        <g className="as-slide" style={timing(1.75)}>
          <rect x={104} y={21} width={192} height={458} fill="#eef3f5" />
          <text x={122} y={40} fontSize={9} fontWeight={700} fill="#171512">
            6:06
          </text>
          <image href="/weve-mark.webp" x={184} y={50} width={32} height={26} />
          <text x={200} y={94} fontSize={8.5} fontWeight={600} fill="#60717d" textAnchor="middle">
            의왕 ○○아파트 34평
          </text>
          <text x={200} y={111} fontSize={11.5} fontWeight={800} fill="#171512" textAnchor="middle">
            고객님의 공사 진행 현황
          </text>

          <rect x={114} y={124} width={172} height={106} rx={8} fill="#fff" stroke="#d5dde2" />
          <text x={124} y={145} fontSize={8.5} fontWeight={600} fill="#60717d">
            전체 진행률
          </text>
          <text className="as-fade" style={timing(2.4)} x={276} y={149} fontSize={20} fontWeight={800} fill="#171512" textAnchor="end">
            72<tspan fontSize={11}>%</tspan>
          </text>
          <rect x={124} y={157} width={152} height={8} rx={4} fill="#d5dde2" />
          <rect className="as-grow" style={timing(2.3)} x={124} y={157} width={109.4} height={8} rx={4} fill="#38a9bd" />
          <text x={124} y={181} fontSize={7.5} fill="#38434b">
            <tspan fontWeight={600} fill="#60717d">
              공사 기간
            </tspan>
            {'  11.02 ~ 12.12'}
          </text>
          <rect x={124} y={190} width={74} height={32} rx={6} fill="#eaf6f8" />
          <text x={130} y={202} fontSize={7} fontWeight={600} fill="#60717d">
            지금 공정
          </text>
          <text x={130} y={215} fontSize={8.5} fontWeight={700} fill="#171512">
            주방 상판
          </text>
          <rect x={202} y={190} width={74} height={32} rx={6} fill="#f3f6f8" />
          <text x={208} y={202} fontSize={7} fontWeight={600} fill="#60717d">
            다음 공정
          </text>
          <text x={208} y={215} fontSize={8.5} fontWeight={700} fill="#171512">
            입주 청소
          </text>

          <rect x={114} y={240} width={172} height={232} rx={8} fill="#fff" stroke="#d5dde2" />
          <circle cx={125} cy={256} r={3} fill="#38a9bd" />
          <text x={133} y={259.5} fontSize={9.5} fontWeight={700} fill="#171512">
            현황 사진
          </text>
          <rect x={122} y={268} width={156} height={196} rx={6} fill="none" stroke="#d5dde2" />
          <text x={130} y={286} fontSize={8.5} fontWeight={700} fill="#171512">
            11월 28일 (토)
          </text>
          <text x={270} y={286} fontSize={7} fontWeight={600} fill="#60717d" textAnchor="end">
            담당 한 실장
          </text>
          <g fontSize={8.5} fill="#38434b">
            <text x={130} y={304}>주방 상판 설치를 마치고</text>
            <text x={130} y={318}>욕실 줄눈 작업을 했습니다.</text>
          </g>
          <g className="as-rise" style={timing(3.1)}>
            <image href="/about/progress-kitchen.webp" x={130} y={330} width={68} height={84} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${photoA})`} />
          </g>
          <g className="as-rise" style={timing(3.4)}>
            <image href="/about/progress-bath.webp" x={202} y={330} width={68} height={84} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${photoB})`} />
          </g>
          <text className="as-fade" style={timing(3.9)} x={200} y={436} fontSize={7.5} fill="#60717d" textAnchor="middle">
            사진을 누르면 크게 볼 수 있습니다
          </text>
        </g>
      </g>
      <rect x={176} y={470} width={48} height={3} rx={1.5} fill="#fff" fillOpacity={0.5} />
    </svg>
  );
}

const PLAN_ROOMS: { x: number; y: number; label: string; size?: number }[] = [
  { x: 65, y: 149, label: '침실3' },
  { x: 65, y: 229, label: '욕실' },
  { x: 142, y: 118, label: '현관' },
  { x: 230, y: 140, label: '주방·식당' },
  { x: 332, y: 134, label: '팬트리' },
  { x: 332, y: 194, label: '드레스룸' },
  { x: 332, y: 240, label: '욕실' },
  { x: 70, y: 350, label: '침실2' },
  { x: 202, y: 350, label: '거실' },
  { x: 332, y: 370, label: '안방' },
  { x: 350, y: 437, label: '발코니', size: 8.5 },
];

// Gaps in the walls for doors, open plan and windows, painted in the paper colour.
const PLAN_OPENINGS = [
  [128, 96, 30, 8],
  [171, 165, 8, 50],
  [180, 256, 100, 8],
  [115, 256, 55, 8],
  [106, 205, 8, 22],
  [106, 160, 8, 22],
  [116, 272, 8, 22],
  [281, 272, 8, 22],
  [281, 115, 8, 28],
  [298, 256, 24, 8],
  [298, 206, 24, 8],
  [35, 417, 70, 6],
  [135, 417, 135, 6],
  [300, 417, 65, 6],
];

/** 3. 생활 동선을 먼저 고려: a 34평 plan draws itself, then two daily routes, the storage and the south light. */
function FloorPlanScene({ playing }: { playing: boolean }) {
  const grid = useSvgId('plan-grid');
  const hatch = useSvgId('plan-hatch');
  const sun = useSvgId('plan-sun');
  return (
    <svg className={sceneClass(playing)} viewBox="0 0 400 500" role="img" aria-label="34평 평면도 위에 장보기 동선과 아침 준비 동선, 수납 자리, 남향 햇빛이 차례로 표시되는 예시">
      <defs>
        <pattern id={grid} width={10} height={10} patternUnits="userSpaceOnUse">
          <path d="M10 0 H0 V10" fill="none" stroke="#e9e2d5" strokeWidth={0.5} />
        </pattern>
        <pattern id={hatch} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={6} stroke="#8f6f43" strokeWidth={1.3} />
        </pattern>
        <linearGradient id={sun} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#f0c050" stopOpacity={0.55} />
          <stop offset="1" stopColor="#f0c050" stopOpacity={0} />
        </linearGradient>
      </defs>
      <rect width={400} height={500} fill="#fbf8f2" />
      <rect width={400} height={500} fill={`url(#${grid})`} />

      <text x={24} y={44} fontSize={17} fontWeight={700} fill="#171512">
        평면 검토
      </text>
      <text x={24} y={63} fontSize={10} fill="#625d54">
        34평 · 동선과 수납, 빛의 방향을 먼저 봅니다
      </text>
      <text x={376} y={40} fontSize={8.5} fontWeight={700} letterSpacing={2} fill="#8f6f43" textAnchor="end">
        WEVE DESIGN
      </text>
      <g transform="translate(366 66)">
        <path d="M0 -12 L5 2 L0 -1 L-5 2 Z" fill="#171512" />
        <text y={12} fontSize={8} fontWeight={700} fill="#171512" textAnchor="middle">
          N
        </text>
      </g>

      <g className="as-rise" style={timing(4.1, 0.9)}>
        <polygon points="35,420 105,420 95,330 45,330" fill={`url(#${sun})`} />
        <polygon points="135,420 270,420 250,300 155,300" fill={`url(#${sun})`} />
        <polygon points="300,420 365,420 355,330 310,330" fill={`url(#${sun})`} />
      </g>

      <g className="as-fade" style={timing(3.3, 0.5)}>
        <rect x={163} y={104} width={10} height={50} fill={`url(#${hatch})`} stroke="#8f6f43" strokeWidth={0.8} />
        <rect x={287} y={102} width={91} height={56} fill={`url(#${hatch})`} fillOpacity={0.6} stroke="#8f6f43" strokeWidth={0.8} />
        <rect x={287} y={162} width={91} height={14} fill={`url(#${hatch})`} stroke="#8f6f43" strokeWidth={0.8} />
      </g>

      <path className="as-draw" style={timing(0.1, 1.3)} pathLength={1} d="M20 100 H380 V420 H20 Z" fill="none" stroke="#2a2722" strokeWidth={5} />
      <path
        className="as-draw"
        style={timing(0.3, 1.2)}
        pathLength={1}
        d="M110 100 V260 M20 190 H110 M175 100 V260 M20 260 H380 M120 260 V420 M285 100 V420 M285 160 H380 M285 210 H380"
        fill="none"
        stroke="#2a2722"
        strokeWidth={2.4}
      />

      <g className="as-fade" style={timing(1.2)}>
        <g fill="#fbf8f2">
          {PLAN_OPENINGS.map(([x, y, width, height]) => (
            <rect key={`${x}-${y}`} x={x} y={y} width={width} height={height} />
          ))}
        </g>
        <g fill="none" stroke="#2a2722" strokeWidth={0.9}>
          <path d="M35 417.5 H105 M35 422.5 H105 M135 417.5 H270 M135 422.5 H270 M300 417.5 H365 M300 422.5 H365" />
          <path d="M128 100 V130 A30 30 0 0 0 158 100" />
          <path d="M110 160 H132 A22 22 0 0 0 110 182" />
          <path d="M110 205 H132 A22 22 0 0 0 110 227" />
          <path d="M120 272 H142 A22 22 0 0 1 120 294" />
          <path d="M285 272 H263 A22 22 0 0 0 285 294" />
        </g>
        <rect x={20} y={420} width={360} height={26} fill="none" stroke="#9c9486" strokeWidth={0.9} strokeDasharray="4 3" />
      </g>
      <g className="as-fade" style={timing(1.35)} fill="#6b6358" textAnchor="middle">
        {PLAN_ROOMS.map((room) => (
          <text key={`${room.label}-${room.x}-${room.y}`} className="as-halo" x={room.x} y={room.y} fontSize={room.size ?? 10.5}>
            {room.label}
          </text>
        ))}
      </g>

      <path
        className="as-draw"
        style={timing(1.6, 1.1)}
        pathLength={1}
        d="M142 128 V180 H240 L300 136"
        fill="none"
        stroke="#8f6f43"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g className="as-fade" style={timing(2.6)} fill="#8f6f43" textAnchor="middle">
        <circle cx={142} cy={128} r={4} />
        <path d="M300 136 l-10 1 l5 8 z" />
        <text className="as-halo" x={212} y={198} fontSize={9} fontWeight={700}>
          장보기 동선 7.3m
        </text>
        <text className="as-halo" x={212} y={210} fontSize={8}>
          현관 → 팬트리 → 주방
        </text>
      </g>
      <path
        className="as-draw"
        style={timing(2.5, 0.9)}
        pathLength={1}
        d="M335 345 L312 312 V188"
        fill="none"
        stroke="#8f6f43"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g className="as-fade" style={timing(3.3)} fill="#8f6f43" textAnchor="middle">
        <circle cx={335} cy={345} r={4} />
        <path d="M312 184 l-5 9 h10 z" />
        <text className="as-halo" x={342} y={292} fontSize={9} fontWeight={700}>
          아침 준비
        </text>
        <text className="as-halo" x={342} y={304} fontSize={8}>
          4.9m
        </text>
      </g>
      <g className="as-fade" style={timing(4.5)}>
        <circle cx={160} cy={433} r={5} fill="#f0c050" />
        <text className="as-halo" x={170} y={437} fontSize={9} fontWeight={700} fill="#a27c22">
          남향 채광
        </text>
      </g>

      <g fontSize={8.5} fill="#625d54">
        <path d="M24 478 H44" stroke="#8f6f43" strokeWidth={3} strokeLinecap="round" />
        <text x={50} y={481}>
          동선
        </text>
        <rect x={84} y={472} width={14} height={12} fill={`url(#${hatch})`} stroke="#8f6f43" strokeWidth={0.8} />
        <text x={104} y={481}>
          수납
        </text>
        <rect x={140} y={472} width={14} height={12} fill="#f0c050" fillOpacity={0.5} />
        <text x={160} y={481}>
          햇빛
        </text>
        <path d="M290 476 H385 M290 472 V480 M321.6 474 V480 M353.2 474 V480 M384.8 472 V480" stroke="#625d54" strokeWidth={1} fill="none" />
        <g fontSize={7.5} textAnchor="middle">
          <text x={290} y={491}>
            0
          </text>
          <text x={321.6} y={491}>
            1
          </text>
          <text x={353.2} y={491}>
            2
          </text>
          <text x={384.8} y={491}>
            3m
          </text>
        </g>
      </g>
    </svg>
  );
}

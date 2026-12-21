'use client';

import {
  Handshake,
  LandPlot,
  Rows3,
  Sprout,
  Truck,
  Warehouse,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';

type JourneyStage = {
  number: string;
  title: string;
  description: string;
  image: string;
  label: readonly string[];
  icon: LucideIcon;
};

export const journeyStages = [
  {
    number: '01',
    title: 'Land leasing',
    description:
      'Find, list and lease suitable land for cultivation through a transparent process.',
    image: '/assets/terraces.jpg',
    label: ['Land', 'leasing'],
    icon: LandPlot,
  },
  {
    number: '02',
    title: 'Crop planning',
    description: 'Plan each crop around the season, the soil and what the market will need.',
    image: '/assets/paddy-sunrise.jpg',
    label: ['Crop', 'planning'],
    icon: Sprout,
  },
  {
    number: '03',
    title: 'Cultivation',
    description: 'Bring steady care and field knowledge to every stage of growth.',
    image: '/assets/hands-harvest.jpg',
    label: ['Cultivation'],
    icon: Rows3,
  },
  {
    number: '04',
    title: 'Harvest',
    description: 'Gather what the land has produced at the height of the season.',
    image: '/assets/hero-harvest.jpg',
    label: ['Harvest'],
    icon: Wheat,
  },
  {
    number: '05',
    title: 'Trade',
    description: 'Connect fresh produce with buyers through a fair, transparent exchange.',
    image: '/assets/produce-tomatoes.jpg',
    label: ['Trade'],
    icon: Handshake,
  },
  {
    number: '06',
    title: 'Transport',
    description: 'Move each harvest safely along the road to where it is needed.',
    image: '/assets/rural-lorry.jpg',
    label: ['Transport'],
    icon: Truck,
  },
  {
    number: '07',
    title: 'Storage & distribution',
    description: 'Keep produce protected and moving on to its next home.',
    image: '/assets/warehouse.jpg',
    label: ['Storage &', 'distribution'],
    icon: Warehouse,
  },
] as const satisfies readonly JourneyStage[];

const STAGE_COUNT = journeyStages.length;
const TOTAL_LABEL = String(STAGE_COUNT).padStart(2, '0');
const CENTER = 360;
const OUTER_RADIUS = 348;
const INNER_RADIUS = 153.5;
const SLICE_ANGLE = 360 / STAGE_COUNT;
const SEGMENT_GAP = 2.1;
const ACTIVE_OFFSET = 10;
const LABEL_RADIUS = 276;

/*
 * Each stage keeps the same slot at nine o'clock. The wheel turns behind it,
 * so the active photograph arrives in the left-hand selection point.
 */
const BASE_ROTATION = 270 - SLICE_ANGLE / 2;
const START_HOLD = 0.045;
const END_HOLD = 0.1;
const ROTATION_SPAN = 1 - START_HOLD - END_HOLD;

const segments = journeyStages.map((stage, index) => {
  const start = -90 + index * SLICE_ANGLE + SEGMENT_GAP / 2;
  const end = -90 + (index + 1) * SLICE_ANGLE - SEGMENT_GAP / 2;
  const middle = -90 + (index + 0.5) * SLICE_ANGLE;
  const middleRadians = (middle * Math.PI) / 180;
  const [labelX, labelY] = pointOnCircle(LABEL_RADIUS, middle);

  return {
    path: annularSector(start, end),
    middleRadians,
    clipId: `journey-segment-clip-${index}`,
    labelX,
    labelY,
    delay: `${170 + index * 70}ms`,
    offsetX: Math.cos(middleRadians) * ACTIVE_OFFSET,
    offsetY: Math.sin(middleRadians) * ACTIVE_OFFSET,
    stage,
  };
});

function annularSector(startAngle: number, endAngle: number) {
  const [outerStartX, outerStartY] = pointOnCircle(OUTER_RADIUS, startAngle);
  const [outerEndX, outerEndY] = pointOnCircle(OUTER_RADIUS, endAngle);
  const [innerEndX, innerEndY] = pointOnCircle(INNER_RADIUS, endAngle);
  const [innerStartX, innerStartY] = pointOnCircle(INNER_RADIUS, startAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;

  return [
    `M ${outerStartX} ${outerStartY}`,
    `A ${OUTER_RADIUS} ${OUTER_RADIUS} 0 ${largeArc} 1 ${outerEndX} ${outerEndY}`,
    `L ${innerEndX} ${innerEndY}`,
    `A ${INNER_RADIUS} ${INNER_RADIUS} 0 ${largeArc} 0 ${innerStartX} ${innerStartY}`,
    'Z',
  ].join(' ');
}

function pointOnCircle(radius: number, angle: number) {
  const radians = (angle * Math.PI) / 180;
  return [
    Number((CENTER + radius * Math.cos(radians)).toFixed(2)),
    Number((CENTER + radius * Math.sin(radians)).toFixed(2)),
  ] as const;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function progressForStage(index: number) {
  if (index <= 0) return 0;
  return START_HOLD + (index / (STAGE_COUNT - 1)) * ROTATION_SPAN;
}

function rotationForProgress(progress: number) {
  const rotationProgress = clamp((progress - START_HOLD) / ROTATION_SPAN, 0, 1);
  return {
    rotation: BASE_ROTATION - rotationProgress * (STAGE_COUNT - 1) * SLICE_ANGLE,
    // The visible progress uses the same normalised value as the rotation, so
    // the fill and active dot complete exactly when stage 07 reaches the slot.
    progress: rotationProgress,
    stage: clamp(Math.floor(rotationProgress * (STAGE_COUNT - 1) + 0.002), 0, STAGE_COUNT - 1),
  };
}

export function JourneyWheel() {
  const sectionRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(0);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);
  const scrollAnimationRef = useRef<number | null>(null);
  const settleWheelRef = useRef<(() => void) | null>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isCompact, setIsCompact] = useState(false);
  const [isReducedMotion, setIsReducedMotion] = useState(false);
  const [isEntered, setIsEntered] = useState(false);
  const [imagesReady, setImagesReady] = useState(false);

  const commitStage = useCallback((next: number) => {
    const previous = activeRef.current;
    if (next === previous) return;
    activeRef.current = next;
    setActiveIndex(next);
  }, []);

  const stopScrollAnimation = useCallback(() => {
    if (scrollAnimationRef.current !== null) {
      window.cancelAnimationFrame(scrollAnimationRef.current);
      scrollAnimationRef.current = null;
    }
    document.documentElement.style.removeProperty('scroll-behavior');
  }, []);

  /*
   * Native smooth scrolling varies with distance and can take well over a
   * second across the whole track. A bounded easing keeps stage navigation
   * inside the same 500-700ms window as the copy and wheel transitions.
   */
  const animateScrollTo = useCallback(
    (target: number) => {
      stopScrollAnimation();

      const start = window.scrollY;
      const distance = target - start;

      if (Math.abs(distance) < 2 || typeof window.requestAnimationFrame !== 'function') {
        window.scrollTo({ top: target, behavior: 'instant' });
        return;
      }

      const duration = 650;
      const startedAt = performance.now();
      const root = document.documentElement;
      root.style.scrollBehavior = 'auto';

      const step = (time: number) => {
        const progress = clamp((time - startedAt) / duration, 0, 1);
        const eased =
          progress < 0.5
            ? 4 * progress * progress * progress
            : 1 - Math.pow(-2 * progress + 2, 3) / 2;

        window.scrollTo(0, start + distance * eased);

        if (progress < 1) {
          scrollAnimationRef.current = window.requestAnimationFrame(step);
          return;
        }

        scrollAnimationRef.current = null;
        root.style.removeProperty('scroll-behavior');
        // Land exactly on the requested stage instead of waiting for the
        // easing tail to cross the final threshold.
        settleWheelRef.current?.();
      };

      scrollAnimationRef.current = window.requestAnimationFrame(step);
    },
    [stopScrollAnimation],
  );

  /* Hand control back to the user as soon as they scroll or navigate by key. */
  useEffect(() => {
    const cancel = () => stopScrollAnimation();
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(event.key)) {
        cancel();
      }
    };

    window.addEventListener('wheel', cancel, { passive: true });
    window.addEventListener('touchstart', cancel, { passive: true });
    window.addEventListener('keydown', handleKey);

    return () => {
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchstart', cancel);
      window.removeEventListener('keydown', handleKey);
      stopScrollAnimation();
    };
  }, [stopScrollAnimation]);

  /* Follow the responsive and motion preferences without reloading the page. */
  useEffect(() => {
    const compactQuery =
      typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 900px)') : null;
    const reduceQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    const syncPreferences = () => {
      setIsCompact(compactQuery?.matches ?? false);
      setIsReducedMotion(reduceQuery?.matches ?? false);
    };

    syncPreferences();
    compactQuery?.addEventListener('change', syncPreferences);
    reduceQuery?.addEventListener('change', syncPreferences);

    return () => {
      compactQuery?.removeEventListener('change', syncPreferences);
      reduceQuery?.removeEventListener('change', syncPreferences);
    };
  }, []);

  /* Entrance reveal, plus a small image warm-up window before the wheel arrives. */
  useEffect(() => {
    const sticky = stickyRef.current;
    const track = trackRef.current;

    if (!sticky || !track) return;

    if (typeof IntersectionObserver === 'undefined') {
      const fallback = window.setTimeout(() => {
        setIsEntered(true);
        setImagesReady(true);
      }, 0);
      return () => window.clearTimeout(fallback);
    }

    const entranceObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsEntered(true);
          entranceObserver.disconnect();
        }
      },
      { threshold: 0.08 },
    );

    const imageObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setImagesReady(true);
          imageObserver.disconnect();
        }
      },
      { rootMargin: '900px 0px' },
    );

    entranceObserver.observe(sticky);
    imageObserver.observe(track);

    return () => {
      entranceObserver.disconnect();
      imageObserver.disconnect();
    };
  }, []);

  /* Desktop: ease the wheel towards the scroll position instead of snapping to it. */
  useEffect(() => {
    if (isCompact || isReducedMotion) return;

    const section = sectionRef.current;
    const track = trackRef.current;
    const wheel = wheelRef.current;

    if (!section || !track || !wheel) return;

    let frame = 0;
    let lastTime = 0;
    let currentProgress = 0;
    let targetProgress = 0;

    const applyProgress = (progress: number) => {
      const { rotation, stage, progress: visibleProgress } = rotationForProgress(progress);
      wheel.style.setProperty('--journey-rotation', `${rotation}deg`);
      section.style.setProperty('--journey-progress', `${visibleProgress}`);
      commitStage(stage);
    };

    const measure = () => {
      const trackRect = track.getBoundingClientRect();
      const stickyHeight = stickyRef.current?.offsetHeight ?? window.innerHeight;
      const scrollDistance = Math.max(1, trackRect.height - stickyHeight);
      targetProgress = clamp(-trackRect.top / scrollDistance, 0, 1);
    };

    measure();
    currentProgress = targetProgress;
    applyProgress(currentProgress);

    settleWheelRef.current = () => {
      measure();
      currentProgress = targetProgress;
      applyProgress(currentProgress);
      lastTime = 0;
    };

    const tick = (time: number) => {
      frame = 0;
      measure();

      if (!lastTime) lastTime = time;
      const delta = Math.min(64, Math.max(0, time - lastTime));
      lastTime = time;

      const difference = targetProgress - currentProgress;
      if (Math.abs(difference) < 0.00025) {
        currentProgress = targetProgress;
        applyProgress(currentProgress);
        lastTime = 0;
        return;
      }

      /* A short time constant keeps the wheel fluid without feeling disconnected. */
      const ease = 1 - Math.exp(-delta / 110);
      currentProgress += difference * ease;
      applyProgress(currentProgress);
      frame = window.requestAnimationFrame(tick);
    };

    const schedule = () => {
      if (frame) return;
      lastTime = 0;
      frame = window.requestAnimationFrame(tick);
    };

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);

    return () => {
      settleWheelRef.current = null;
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
    };
  }, [commitStage, isCompact, isReducedMotion]);

  /* Mobile and reduced motion: a shorter, directly controlled presentation. */
  useEffect(() => {
    if (!isCompact && !isReducedMotion) return;

    const section = sectionRef.current;
    const wheel = wheelRef.current;

    if (!section || !wheel) return;

    const rotation = BASE_ROTATION - activeIndex * SLICE_ANGLE;
    wheel.style.setProperty('--journey-rotation', `${rotation}deg`);
    section.style.setProperty(
      '--journey-progress',
      `${activeIndex / Math.max(1, STAGE_COUNT - 1)}`,
    );
  }, [activeIndex, isCompact, isReducedMotion]);

  const goToStage = useCallback(
    (index: number) => {
      const next = clamp(index, 0, STAGE_COUNT - 1);

      if (isCompact || isReducedMotion) {
        commitStage(next);
        return;
      }

      const track = trackRef.current;
      if (!track) return;

      const stickyHeight = stickyRef.current?.offsetHeight ?? window.innerHeight;
      const scrollDistance = Math.max(0, track.offsetHeight - stickyHeight);
      const target =
        window.scrollY +
        track.getBoundingClientRect().top +
        progressForStage(next) * scrollDistance;

      animateScrollTo(target);
    },
    [animateScrollTo, commitStage, isCompact, isReducedMotion],
  );

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!isCompact && !isReducedMotion) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    swipeStartRef.current = { x: event.clientX, y: event.clientY };
    didSwipeRef.current = false;
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;

    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;

    if (Math.abs(deltaX) > 44 && Math.abs(deltaX) > Math.abs(deltaY) * 1.3) {
      didSwipeRef.current = true;
      goToStage(activeRef.current + (deltaX < 0 ? 1 : -1));
    }
  };

  const handleSegmentClick = (index: number) => {
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    goToStage(index);
  };

  const handleSegmentKeyDown = (event: KeyboardEvent<SVGGElement>, index: number) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      goToStage(index);
    }
  };

  const activeStage = journeyStages[activeIndex] ?? journeyStages[0];

  const renderStageCopy = (index: number) => {
    const stage = journeyStages[index] ?? journeyStages[0];
    const StageIcon = stage.icon;

    return (
      <div className="journey-stage-copy">
        <div className="journey-stage-icon" aria-hidden="true">
          <StageIcon />
        </div>
        <div className="journey-stage-body">
          <div className="journey-stage-index">
            <strong>{stage.number}</strong>
            <span>/ {TOTAL_LABEL}</span>
          </div>
          <h3 className="journey-stage-title">{stage.title}</h3>
          <p className="journey-stage-description">{stage.description}</p>
        </div>
      </div>
    );
  };

  return (
    <section
      className={[
        'journey-section',
        isEntered ? 'is-entered' : '',
        isCompact ? 'is-compact' : '',
        isReducedMotion ? 'is-reduced' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      id="journey"
      ref={sectionRef}
      style={
        {
          '--journey-track-height': `${100 + (STAGE_COUNT - 1) * 58}svh`,
        } as CSSProperties
      }
    >
      <div className="journey-track" ref={trackRef}>
        <div className="journey-sticky" ref={stickyRef}>
          <div className="journey-backdrop" aria-hidden="true">
            <svg
              className="journey-curves"
              viewBox="0 0 1440 900"
              preserveAspectRatio="xMidYMid slice"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="journey-curve-ivory" x1="0" y1="0" x2="1" y2="1">
                  <stop stopColor="#fffdf5" stopOpacity="0.84" />
                  <stop offset="1" stopColor="#f2e8d6" stopOpacity="0.28" />
                </linearGradient>
                <linearGradient id="journey-curve-sage" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="#f2e8d6" stopOpacity="0.72" />
                  <stop offset="1" stopColor="#faf5eb" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M-120 118C188-70 410 168 720 78S1210-46 1560 160V-100H-120Z"
                fill="url(#journey-curve-ivory)"
              />
              <path
                d="M-120 452C170 276 410 530 706 424S1208 256 1560 490V620C1176 454 1000 596 708 584S214 436-120 640Z"
                fill="url(#journey-curve-sage)"
                opacity="0.68"
              />
              <path
                d="M-120 742C192 614 426 808 744 718S1192 576 1560 760V930H-120Z"
                fill="url(#journey-curve-ivory)"
                opacity="0.56"
              />
            </svg>

            <svg
              className="journey-landscape"
              viewBox="0 0 1440 330"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="journey-hill-far" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="#dce7cf" stopOpacity="0.62" />
                  <stop offset="1" stopColor="#faf5eb" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="journey-hill-mid" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="#c6d7b2" stopOpacity="0.54" />
                  <stop offset="1" stopColor="#faf5eb" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="journey-hill-near" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="#acc592" stopOpacity="0.36" />
                  <stop offset="1" stopColor="#faf5eb" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M0 212C138 158 254 166 378 200S612 258 748 212 968 140 1108 164 1288 214 1440 182V330H0Z"
                fill="url(#journey-hill-far)"
              />
              <path
                d="M0 252C150 194 266 230 408 260S650 300 800 248 1038 186 1188 226 1342 270 1440 244V330H0Z"
                fill="url(#journey-hill-mid)"
              />
              <path
                d="M0 292C158 252 302 294 450 310S710 328 862 290 1082 242 1238 276 1372 306 1440 294V330H0Z"
                fill="url(#journey-hill-near)"
              />
              <g fill="none" stroke="#789663" strokeWidth="1.2" opacity="0.16">
                <path d="M-40 274C180 240 338 296 540 294S880 248 1084 272 1328 302 1480 268" />
                <path d="M-40 302C162 268 330 322 548 318S904 276 1102 296 1342 322 1480 298" />
                <path d="M84 260C108 238 132 232 160 232M384 286C410 266 438 258 470 260" />
              </g>
            </svg>

            <svg
              className="journey-foliage journey-foliage-top"
              viewBox="0 0 560 420"
              aria-hidden="true"
            >
              <path d="M558-24C447 20 390 104 416 198c104-24 158-106 133-222Z" fill="#63854b" />
              <path
                d="M564 18c-86 42-126 109-108 188 76-20 118-78 108-188Z"
                fill="#89a665"
                opacity="0.86"
              />
              <path
                d="M472 54c-54 26-82 72-74 122 47-13 72-46 74-122Z"
                fill="#b0c388"
                opacity="0.78"
              />
              <path
                d="M500 94c31 32 45 74 33 118"
                fill="none"
                stroke="#4e703c"
                strokeLinecap="round"
                strokeWidth="2.2"
                opacity="0.5"
              />
            </svg>

            <svg
              className="journey-foliage journey-foliage-bottom"
              viewBox="0 0 380 320"
              aria-hidden="true"
            >
              <path d="M366 344c-82-20-130-76-120-151 82 20 126 76 120 151Z" fill="#6d8c53" />
              <path
                d="M332 344c-52-43-64-99-32-157 57 43 70 101 32 157Z"
                fill="#93ad6f"
                opacity="0.82"
              />
              <path
                d="M286 344c-32-41-30-87 8-129 34 44 31 90-8 129Z"
                fill="#b4c78d"
                opacity="0.65"
              />
              <path
                d="M356 234c-44 18-70 50-76 96"
                fill="none"
                stroke="#4d703b"
                strokeLinecap="round"
                strokeWidth="2"
                opacity="0.42"
              />
            </svg>
          </div>

          <div className="journey-layout">
            <div className="journey-heading-block" id="about">
              <p className="journey-eyebrow">What is AgriTech?</p>
              <h2 className="journey-heading" aria-label="Every step has a place.">
                <span className="journey-heading-line">
                  <span>Every step</span>
                </span>
                <span className="journey-heading-line">
                  <span>
                    has a <em className="journey-heading-emphasis">place.</em>
                    <svg
                      className="journey-heading-leaf"
                      viewBox="0 0 58 58"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <path d="M9 47c5-18 15-29 35-35-1 20-11 32-28 36" fill="#6f8f4d" />
                      <path d="M39 35c5-12 12-20 21-26-1 15-8 24-21 26" fill="#9eb66d" />
                      <path
                        d="M9 47c11-10 20-16 33-23"
                        fill="none"
                        stroke="var(--journey-forest)"
                        strokeLinecap="round"
                        strokeWidth="1.7"
                      />
                    </svg>
                  </span>
                </span>
              </h2>
              <p className="journey-intro">
                Agriculture is a journey made by many hands. AgriTech is designed to support the
                connections that carry it forward.
              </p>
            </div>

            <div
              className="journey-visual"
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={() => {
                swipeStartRef.current = null;
              }}
            >
              <div className="journey-wheel-frame">
                <svg
                  className="journey-orbit"
                  viewBox="0 0 720 720"
                  aria-hidden="true"
                  focusable="false"
                >
                  <circle className="journey-orbit-track" cx="360" cy="360" r="353" />
                  <circle
                    className="journey-orbit-progress"
                    cx="360"
                    cy="360"
                    r="356"
                    pathLength="100"
                    transform="rotate(-90 360 360)"
                  />
                  <circle className="journey-orbit-detail" cx="360" cy="360" r="359" />
                </svg>

                <div className="journey-wheel" ref={wheelRef}>
                  <svg
                    className="journey-wheel-svg"
                    viewBox="0 0 720 720"
                    role="group"
                    aria-label="Agricultural journey wheel"
                  >
                    <defs>
                      <radialGradient id="journey-label-shade" cx="50%" cy="50%" r="50%">
                        <stop offset="0" stopColor="#032f17" stopOpacity="0.5" />
                        <stop offset="0.62" stopColor="#032f17" stopOpacity="0.24" />
                        <stop offset="1" stopColor="#032f17" stopOpacity="0" />
                      </radialGradient>
                      {segments.map((segment) => (
                        <clipPath id={segment.clipId} key={segment.clipId}>
                          <path d={segment.path} />
                        </clipPath>
                      ))}
                    </defs>

                    <circle className="journey-wheel-bed" cx="360" cy="360" r="350" />

                    {journeyStages.map((stage, index) => {
                      const segment = segments[index];
                      if (!segment) return null;

                      const Icon = stage.icon;
                      const active = index === activeIndex;
                      const offsetX = active ? segment.offsetX : 0;
                      const offsetY = active ? segment.offsetY : 0;

                      return (
                        <g
                          className={['journey-card', 'journey-segment', active ? 'is-active' : '']
                            .filter(Boolean)
                            .join(' ')}
                          key={stage.title}
                          style={
                            {
                              transform: `translate(${offsetX.toFixed(2)}px, ${offsetY.toFixed(2)}px)`,
                              '--segment-delay': segment.delay,
                            } as CSSProperties
                          }
                          onClick={() => handleSegmentClick(index)}
                          onKeyDown={(event) => handleSegmentKeyDown(event, index)}
                          role="button"
                          tabIndex={0}
                          aria-label={`Stage ${stage.number}: ${stage.title}${
                            active ? ', current stage' : ''
                          }`}
                        >
                          <path className="journey-segment-base" d={segment.path} />
                          {imagesReady ? (
                            <image
                              className="journey-segment-photo"
                              href={stage.image}
                              x="0"
                              y="0"
                              width="720"
                              height="720"
                              preserveAspectRatio="xMidYMid slice"
                              clipPath={`url(#${segment.clipId})`}
                            />
                          ) : null}
                          <path
                            className="journey-segment-shade"
                            d={segment.path}
                            clipPath={`url(#${segment.clipId})`}
                          />
                          {index === 0 ? (
                            <g
                              className="journey-land-overlay"
                              clipPath={`url(#${segment.clipId})`}
                            >
                              <path
                                className="journey-land-boundary"
                                d="M68 300 148 274 199 320 177 382 96 399 55 352Z"
                              />
                              <g className="journey-land-pin">
                                <path d="M151 278c-9 0-16 7-16 16 0 13 16 27 16 27s16-14 16-27c0-9-7-16-16-16Z" />
                                <circle cx="151" cy="294" r="5" />
                              </g>
                            </g>
                          ) : null}
                          <path className="journey-segment-focus" d={segment.path} />

                          <g transform={`translate(${segment.labelX} ${segment.labelY})`}>
                            <g className="journey-wheel-icon">
                              <Icon
                                x="-19"
                                y="-72"
                                width="38"
                                height="38"
                                strokeWidth={1.7}
                                aria-hidden="true"
                                focusable="false"
                              />
                            </g>
                            <g className="journey-label">
                              <ellipse
                                className="journey-label-shade"
                                cx="0"
                                cy="3"
                                rx="84"
                                ry="42"
                              />
                              <text
                                className="journey-label-number"
                                x="0"
                                y="-14"
                                textAnchor="middle"
                              >
                                {stage.number}
                              </text>
                              <text
                                className="journey-label-name"
                                x="0"
                                y={stage.label.length > 1 ? 8 : 18}
                                textAnchor="middle"
                              >
                                {stage.label.map((line, lineIndex) => (
                                  <tspan x="0" dy={lineIndex === 0 ? 0 : '1.06em'} key={line}>
                                    {line}
                                  </tspan>
                                ))}
                              </text>
                            </g>
                          </g>
                        </g>
                      );
                    })}

                    {segments.map((segment, index) => {
                      const active = index === activeIndex;
                      return (
                        <g
                          className={['journey-segment-highlight', active ? 'is-active' : '']
                            .filter(Boolean)
                            .join(' ')}
                          key={`highlight-${segment.stage.title}`}
                          style={
                            {
                              transform: active
                                ? `translate(${segment.offsetX.toFixed(2)}px, ${segment.offsetY.toFixed(
                                    2,
                                  )}px)`
                                : undefined,
                            } as CSSProperties
                          }
                          aria-hidden="true"
                        >
                          <path className="journey-segment-halo" d={segment.path} />
                          <path className="journey-segment-edge" d={segment.path} />
                        </g>
                      );
                    })}
                  </svg>
                </div>

                <div className="journey-core">
                  <BrandLogo className="journey-core-logo" />
                  <span className="journey-core-caption">From field to table</span>
                </div>
              </div>
            </div>

            <div className="journey-active-block">
              <div className="journey-stage-viewport" aria-live="polite" aria-atomic="true">
                {renderStageCopy(activeIndex)}
              </div>

              <div className="journey-progress">
                <div
                  className="journey-progress-track"
                  role="group"
                  aria-label="Agricultural journey progress"
                >
                  <span className="journey-progress-line" aria-hidden="true" />
                  <span className="journey-progress-fill" aria-hidden="true" />
                  {journeyStages.map((stage, index) => (
                    <button
                      className={[
                        'journey-marker',
                        index === activeIndex ? 'is-active' : '',
                        index < activeIndex ? 'is-complete' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      key={stage.title}
                      type="button"
                      style={{ left: `${(index / (STAGE_COUNT - 1)) * 100}%` }}
                      onClick={() => goToStage(index)}
                      aria-label={`Go to stage ${stage.number}: ${stage.title}`}
                      aria-current={index === activeIndex ? 'step' : undefined}
                      title={`${stage.number} — ${stage.title}`}
                    />
                  ))}
                </div>
                <span className="journey-progress-total">
                  <strong>{activeStage.number}</strong>
                  <span> / {TOTAL_LABEL}</span>
                </span>
              </div>

              <p className="journey-hint">
                <span className="journey-hint-desktop">Scroll to travel the journey</span>
                <span className="journey-hint-compact">Swipe or tap a stage</span>
                <svg
                  className="journey-hint-chevron"
                  viewBox="0 0 18 10"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="m2 2 7 6 7-6" />
                </svg>
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

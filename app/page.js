'use client';
import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * PROJECT: Song
 * - Sakura theme (in globals.css)
 * - Seoul (KST) & Türkiye clocks
 * - Trip phases (TR time): pretrip → Turkey arrival (Sep 30) → Cappadocia (Oct 2) → Alanya (Oct 4+)
 * - ONE image at a time with smooth crossfade
 * - Auto-advance every minute; tap/click = next
 * - Test any time with ?mock=2025-09-23T06:03:00%2B09:00
 */

// ===== IMPORTANT DATES =======================================================
// Oct 5, 2025 00:00 in KST for the original countdown
const ARRIVAL_UTC = new Date('2025-10-04T15:00:00Z'); // KST midnight in UTC

// ✅ Countdown target: Oct 4, 2025 00:00 Türkiye time (UTC+03)
const COUNTDOWN_TARGET_UTC = new Date('2025-10-03T21:00:00Z'); // TR midnight in UTC

// Türkiye phase boundaries (use UTC equivalents of TR local midnights)
const TR_ARRIVE_UTC     = new Date('2025-09-29T21:00:00Z'); // 2025-09-30 00:00 +03
const TR_CAPPADOCIA_UTC = new Date('2025-10-01T21:00:00Z'); // 2025-10-02 00:00 +03
const TR_ALANYA_UTC     = new Date('2025-10-03T21:00:00Z'); // 2025-10-04 00:00 +03

// ===== TIME-OF-DAY BLOCKS (by KST hour) =====================================
function timeBlockFromHour(h) {
  if (h >= 7 && h < 8) return 'morning';
  if (h >= 8 && h < 9) return 'travelAM';
  if (h >= 9 && h < 18) return 'work';
  if (h >= 18 && h < 19) return 'travelPM';
  return 'night';
}

// ===== DEFAULT IMAGE SETS (fallbacks) =======================================
const IMAGE_SETS = {
  morning:  [
    '/song/korea/morning/m1.png',
    '/song/korea/morning/m2.png',
    '/song/korea/morning/m3.png',
    '/song/korea/morning/m4.png',
    '/song/korea/morning/m5.png'
  ],
  travelAM: [
    '/song/korea/travelam/t1.png',
    '/song/korea/travelam/t2.png',
    '/song/korea/travelam/t3.png'
  ],
  work: [
    '/song/korea/work/w1.png',
    '/song/korea/work/w2.png',
    '/song/korea/work/w3.png',
    '/song/korea/work/w4.png',
    '/song/korea/work/w5.png',
  ],
  travelPM: [
    '/song/korea/travelpm/t1.png',
    '/song/korea/travelpm/t2.png',
    '/song/korea/travelpm/t3.png'
  ],
  night: [
    '/song/korea/night/n1.png',
    '/song/korea/night/n2.png',
    '/song/korea/night/n3.png',
    '/song/korea/night/n4.png',
    '/song/korea/night/n5.png'
  ],
  arrival: ['/song/korea/arrival/a1.png'],
};

// ===== PHASE OVERRIDES (fill later as you add assets) =======================
const PHASE_SETS = {
  pretrip:       { morning:[], travelAM:[], work:[], travelPM:[], night:[], arrival:[] },
  turkeyArrival: { morning:[], travelAM:[], work:[], travelPM:[], night:[], arrival:[] },
  cappadocia:    { morning:[], travelAM:[], work:[], travelPM:[], night:[], arrival:[] },
  alanya:        { morning:[], travelAM:[], work:[], travelPM:[], night:[], arrival:[] },
};

// ===== HELPERS ===============================================================
function readMockFromURL() {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search);
  let m = q.get('mock');
  if (!m) return null;
  m = m.replace(' ', '+'); // if '+' became space
  if (!/[zZ]|[+-]\d{2}:\d{2}$/.test(m)) m += '+09:00'; // assume KST if no tz
  const d = new Date(m);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmtInZone(dt, tz) {
  return dt.toLocaleString('en-US', {
    timeZone: tz,
    weekday: 'short',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function getKstHour(dt) {
  return Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Seoul',
      hour: '2-digit',
      hour12: false,
    }).format(dt)
  );
}

function daysHoursFromMs(ms) {
  const abs = Math.abs(ms);
  const days = Math.floor(abs / 86400000);
  const hours = Math.floor((abs % 86400000) / 3600000);
  return { days, hours };
}

function wiggleFromCountdown(diffMs) {
  const twoWeeksMs = 14 * 86400000;
  const clamped = Math.max(0, Math.min(1, 1 - Math.max(0, diffMs) / twoWeeksMs));
  const amplitudePx = 2 + clamped * 10;     // 2px → 12px
  const rotationDeg = 0.6 + clamped * 1.2;  // 0.6deg → 1.8deg
  const duration = 8 - clamped * 4;         // 8s → 4s
  return { amplitudePx, rotationDeg, duration };
}

function phaseFromNow(nowUtc) {
  const t = nowUtc.getTime();
  if (t < TR_ARRIVE_UTC.getTime())     return 'pretrip';
  if (t < TR_CAPPADOCIA_UTC.getTime()) return 'turkeyArrival';
  if (t < TR_ALANYA_UTC.getTime())     return 'cappadocia';
  return 'alanya';
}

// Wiggle offsets for a given image index
function wiggleForIndex(i, amplitudePx, rotationDeg) {
  const rnd  = Math.sin(i * 9999.73) * 0.5 + 0.5;
  const rnd2 = Math.cos(i * 5555.19) * 0.5 + 0.5;
  const signX = i % 2 === 0 ? 1 : -1;
  const signY = i % 3 === 0 ? -1 : 1;
  return {
    dx:  signX * (0.4 + rnd)  * amplitudePx,
    dy:  signY * (0.4 + rnd2) * amplitudePx,
    rot: (i % 2 ? -1 : 1)     * rotationDeg,
  };
}

// ===== PAGE ==================================================================
export default function Page() {
  const [now, setNow] = useState(new Date());
  const [mounted, setMounted] = useState(false);
  const [usingMock, setUsingMock] = useState(false);

  // logical index in the current activeImages
  const [idx, setIdx] = useState(0);
  const prevMinuteRef = useRef(null);

  // crossfade layers
  const [showA, setShowA] = useState(true);
  const [imgA, setImgA] = useState({ src: null, i: 0 });
  const [imgB, setImgB] = useState({ src: null, i: 0 });

  // Tick logic – advances from mocked start or from real time.
  const mockStartRef = useRef(null);
  const realStartRef = useRef(null);

  useEffect(() => {
    setMounted(true);

    const mock = readMockFromURL();
    if (mock) {
      mockStartRef.current = mock;
      realStartRef.current = Date.now();
      setUsingMock(true);
      setNow(mock);
    } else {
      setUsingMock(false);
      setNow(new Date());
    }

    const id = setInterval(() => {
      if (mockStartRef.current) {
        const elapsed = Date.now() - realStartRef.current;
        setNow(new Date(mockStartRef.current.getTime() + elapsed));
      } else {
        setNow(new Date());
      }
    }, 1000);

    return () => clearInterval(id);
  }, []);

  // auto-advance every minute
  useEffect(() => {
    const minute = new Date(now).getMinutes();
    if (prevMinuteRef.current === null) prevMinuteRef.current = minute;
    if (minute !== prevMinuteRef.current) {
      prevMinuteRef.current = minute;
      advance(1); // smooth step
    }
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  // Countdown (to KST Oct 5)
  // For the visual countdown badge (Türkiye Oct 4)
const diffTrMs  = useMemo(() => COUNTDOWN_TARGET_UTC.getTime() - now.getTime(), [now]);
const { days, hours } = useMemo(() => daysHoursFromMs(diffTrMs), [diffTrMs]);

// For arrival mode + wiggle ramp (KST Oct 5 as before)
const diffKstMs = useMemo(() => ARRIVAL_UTC.getTime() - now.getTime(), [now]);

  // Determine phase (TR) and block (KST)
  const phase = useMemo(() => phaseFromNow(now), [now]);
  const kstHour = useMemo(() => getKstHour(now), [now]);
  const block = diffKstMs <= 0 ? 'arrival' : timeBlockFromHour(kstHour);

  // Active image list: phase override → fallback
  const phaseImages = (PHASE_SETS[phase] && PHASE_SETS[phase][block]) || [];
  const fallbackImages = IMAGE_SETS[block] || [];
  const activeImages = (phaseImages.length ? phaseImages : fallbackImages);

  // Reset index & layers when phase+block change
  const phaseBlockKey = `${phase}:${block}`;
const lastPhaseBlockRef = useRef(null); // start null so it runs on first load

useEffect(() => {
  const needSeed =
    lastPhaseBlockRef.current !== phaseBlockKey || (!imgA.src && !imgB.src);

  if (!needSeed) return;

  lastPhaseBlockRef.current = phaseBlockKey;
  setIdx(0);

  if (activeImages.length > 0) {
    const initSrc = activeImages[0];
    setImgA({ src: initSrc, i: 0 });
    setImgB({ src: initSrc, i: 0 });
    setShowA(true);
  } else {
    setImgA({ src: null, i: 0 });
    setImgB({ src: null, i: 0 });
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [phaseBlockKey, activeImages, imgA.src, imgB.src]);

  // Wiggle params (shared)
  const { amplitudePx, rotationDeg, duration } = useMemo(
    () => wiggleFromCountdown(diffKstMs),
    [diffKstMs]
  );
  const wiggleA = wiggleForIndex(imgA.i, amplitudePx, rotationDeg);
  const wiggleB = wiggleForIndex(imgB.i, amplitudePx, rotationDeg);

  // Smooth advance (click or minute tick)
  function advance(step = 1) {
    if (!activeImages.length) return;
    const len = activeImages.length;
    const nextIndex = (idx + step + len) % len;
    const nextSrc = activeImages[nextIndex];

    // put next image into the hidden layer, then flip visibility for crossfade
    if (showA) {
      setImgB({ src: nextSrc, i: nextIndex });
    } else {
      setImgA({ src: nextSrc, i: nextIndex });
    }
    setIdx(nextIndex);

    // wait a frame so the hidden layer has the new src, then fade
    requestAnimationFrame(() => setShowA((v) => !v));
  }

  return (
    <main className="main">
      <section className="stage">
        <div>
          <h1>Song</h1>
          <p className="sub">A little page for you, changing with your journey.</p>
        </div>

        <div className="images">
          {/* Crossfade layers */}
          <div
            className={`layer ${showA ? 'visible' : 'hidden'}`}
            onClick={() => advance(1)}
            onTouchStart={() => advance(1)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') advance(1); }}
            title="Tap/click to show the next image"
          >
            {imgA.src ? (
              <img
                key={`A-${imgA.src}-${imgA.i}`}
                src={imgA.src}
                alt={`${phase} • ${block}`}
                className="wiggle one"
                style={{
                  '--dx': `${wiggleA.dx}px`,
                  '--dy': `${wiggleA.dy}px`,
                  '--rot': `${wiggleA.rot}deg`,
                  animationDuration: `${duration.toFixed(2)}s`,
                }}
              />
            ) : (
              <p style={{ opacity: 0.8 }}>
                Drop images into <code>/public/song</code> and set them in <code>IMAGE_SETS</code>.
              </p>
            )}
          </div>

          <div
            className={`layer ${!showA ? 'visible' : 'hidden'}`}
            onClick={() => advance(1)}
            onTouchStart={() => advance(1)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') advance(1); }}
            title="Tap/click to show the next image"
          >
            {imgB.src && (
              <img
                key={`B-${imgB.src}-${imgB.i}`}
                src={imgB.src}
                alt={`${phase} • ${block}`}
                className="wiggle one"
                style={{
                  '--dx': `${wiggleB.dx}px`,
                  '--dy': `${wiggleB.dy}px`,
                  '--rot': `${wiggleB.rot}deg`,
                  animationDuration: `${duration.toFixed(2)}s`,
                }}
              />
            )}
          </div>
        </div>

        <div className="infobar">
          <span className="badge">{mounted ? `Seoul: ${fmtInZone(now, 'Asia/Seoul')}` : 'Seoul time…'}</span>
          <span className="badge">{mounted ? `Alanya: ${fmtInZone(now, 'Europe/Istanbul')}` : 'Alanya time…'}</span>

          <span className="badge">
            {diffTrMs > 0
              ? `⏳ ${days} day${days !== 1 ? 's' : ''} ${hours}h until Oct 4 (KST)`
              : `🎉 It’s Oct 4 in Seoul — Welcome!`}
          </span>

          <span className="badge">Phase: {phase}</span>
          <span className="badge">Mode: {block}</span>
          {usingMock && <span className="badge">Mock time active</span>}
        </div>
      </section>
    </main>
  );
}

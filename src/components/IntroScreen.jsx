import { useEffect, useRef, useState } from 'react';
import VxLogoAnimated from './VxLogoAnimated.jsx';

const INTRO_DURATION_MS = 3150;
const EXIT_TRANSITION_MS = 440;

export default function IntroScreen({ onComplete }) {
  const [isExiting, setIsExiting] = useState(false);
  const doneRef = useRef(false);
  const exitTimerRef = useRef(null);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setIsExiting(true);
    exitTimerRef.current = window.setTimeout(() => {
      onComplete();
    }, EXIT_TRANSITION_MS);
  };

  useEffect(() => {
    const autoTimer = window.setTimeout(() => {
      finish();
    }, INTRO_DURATION_MS);

    return () => {
      window.clearTimeout(autoTimer);
      if (exitTimerRef.current) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  return (
    <section
      className={`intro-screen ${isExiting ? 'is-exiting' : ''}`}
      aria-label="VARISAIX Intro Animation"
    >
      <div className="intro-aura" aria-hidden="true" />

      <button
        type="button"
        className="intro-skip"
        onClick={finish}
        aria-label="Skip intro animation"
      >
        Skip
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12h14" />
          <path d="m13 6 6 6-6 6" />
        </svg>
      </button>

      <div className="intro-stage">
        <div className="vx-mark-wrap">
          <VxLogoAnimated animated />
        </div>

        <div className="vx-wordmark-block">
          <h1 className="vx-wordmark">
            VARISAI<span className="vx-wordmark-x">X</span>
          </h1>
          <p className="vx-subtitle">Live Token Queue</p>
        </div>
      </div>

      <div className="intro-progress-track" aria-hidden="true">
        <div className="intro-progress-fill" />
      </div>
    </section>
  );
}

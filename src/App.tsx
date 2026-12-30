import { useEffect, useRef } from 'react';
import { startGame } from './game/engine';

export default function App() {
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    return startGame(el);
  }, []);

  return (
    <main id="game" ref={rootRef}>
      <canvas id="c" role="img" />
      <div id="flash" />
      <div id="gain" aria-hidden="true">
        <b id="g1" />
        <span id="g2" />
      </div>
      <svg
        id="mark"
        viewBox="0 0 60 60"
        fill="none"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M15 14.5 46 45.5M45.5 14 14.5 46" stroke="#0a3f43" strokeWidth="17" />
        <path d="M15 14.5 46 45.5M45.5 14 14.5 46" stroke="#fff4dc" strokeWidth="13.5" />
        <path d="M15 14.5 46 45.5M45.5 14 14.5 46" stroke="#f5361d" strokeWidth="8.5" />
      </svg>
      <svg id="ring" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <circle cx="20" cy="20" r="17" stroke="#0a3f43" strokeWidth="4.5" opacity=".6" />
        <circle
          id="rc"
          cx="20"
          cy="20"
          r="17"
          stroke="#ffcf3a"
          strokeWidth="3"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray="100"
          strokeDashoffset="100"
          transform="rotate(-90 20 20)"
        />
      </svg>
      <svg id="holdHalo" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="30" fill="#ffcf3a" opacity=".16" />
        <circle cx="40" cy="40" r="24" stroke="#0a3f43" strokeWidth="6" opacity=".42" />
        <circle cx="40" cy="40" r="24" stroke="#ffcf3a" strokeWidth="3" opacity=".88" />
        <circle cx="40" cy="40" r="11" fill="#fff4dc" opacity=".32" />
      </svg>

      <div id="hud">
        <h1 id="title" className="col set" />
        <div id="verdict" className="col">
          <div id="big" className="set" />
          <div id="row" className="row">
            <span id="lab" />
            <b id="num" />
            <small id="unit" />
          </div>
          <div id="sub" />
        </div>

        <div id="score" className="fresh">
          <p id="lv">
            <span id="lp" />
            <b id="ln">1</b>
            <span id="lq" />
            <span id="pips" />
            <span id="pace">
              <svg viewBox="0 0 20 26" aria-hidden="true">
                <path d="M10 .8c.6 4.3 7.8 7.2 7.8 15.3 0 5-3.5 8.7-7.8 8.7s-7.8-3.5-7.8-8.2c0-3.7 2.2-6 3.3-8.6.9 1.1 1.5 2.1 1.9 3.5C9.7 9 10.5 5 10 .8z" />
              </svg>
              <span id="pn" />
            </span>
          </p>
          <p id="tally">
            <span id="hearts" role="img">
              {[0, 1, 2].map((i) => (
                <svg key={i} viewBox="0 0 24 22" aria-hidden="true">
                  <path
                    className="f"
                    d="M12 20.6C5.8 16 2 12.3 2 7.7 2 4.4 4.5 2 7.5 2c1.9 0 3.5.9 4.5 2.5C13 2.9 14.6 2 16.5 2 19.5 2 22 4.4 22 7.7c0 4.6-3.8 8.3-10 12.9z"
                  />
                  <path className="c" d="M12.5 4.2 10 8.6l3.8 2.6-3 5.2" />
                </svg>
              ))}
            </span>
            <b id="pts">0</b>
            <span id="chain" className="no">
              <span id="ks" />
              <b id="kn">0</b>
            </span>
          </p>
        </div>

        <p id="goal" hidden>
          <span id="gl" /> <b id="gn" />
        </p>
        <p id="rec" hidden>
          <span id="kbs" />
          <b id="kb">0</b>
          <span id="kbs2" />
          <b id="kb2">0</b>
        </p>

        <svg id="aim" viewBox="0 0 138 24" aria-hidden="true">
          <path d="M27 12H111" stroke="#0a3f43" strokeWidth="9" strokeLinecap="round" opacity=".55" />
          <g id="stops" fill="#fff4dc">
            <circle cx="36" cy="12" r="2.6" />
            <circle cx="69" cy="12" r="2.6" />
            <circle cx="102" cy="12" r="2.6" />
          </g>
          <g fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
            <path id="al" d="M12 4.5 4.5 12 12 19.5" stroke="#fff4dc" />
            <path id="ar" d="M126 4.5 133.5 12 126 19.5" stroke="#fff4dc" />
          </g>
          <g id="knob">
            <circle id="ripple" cx="69" cy="12" r="11" fill="none" stroke="#fff4dc" strokeWidth="2" />
            <circle cx="69" cy="12" r="9.5" fill="#fff4dc" stroke="#0a3f43" strokeWidth="2" />
          </g>
        </svg>

        <div id="prompt">
          <div id="holdCue" className="off" data-mode="touch" aria-hidden="true">
            <svg id="cueTouch" viewBox="0 0 56 56" fill="none">
              <g id="ctHalo">
                <circle cx="24" cy="17" r="14.5" fill="#ffcf3a" opacity=".24" />
                <circle cx="24" cy="17" r="11.2" stroke="#ffcf3a" strokeWidth="2.4" opacity=".88" />
              </g>
              <g id="ctPad">
                <circle cx="24" cy="17.8" r="7.4" fill="#0a3f43" />
                <circle cx="24" cy="16.5" r="7.2" fill="#23a397" stroke="#fff4dc" strokeWidth="2" />
                <circle id="ctPadOn" cx="24" cy="16.5" r="6.2" fill="#ffcf3a" opacity="0" />
                <ellipse
                  cx="21.8"
                  cy="14"
                  rx="2.4"
                  ry="1.3"
                  transform="rotate(-24 21.8 14)"
                  fill="#ffffff"
                  opacity=".68"
                />
              </g>
              <g id="ctFinger">
                <path
                  d="M20.2 33.2V17.4C20.2 14.3 22 12.6 24.3 12.6C26.7 12.6 28.4 14.3 28.4 17.4V25.6C29.9 24.4 32.3 24.5 33.6 26.2C35.2 25.2 37.6 25.7 38.7 27.6C40.5 27.1 42.6 28.4 42.8 30.8L43.2 37.6C43.5 43.2 39.2 48.2 32.6 48.5L26.8 48.7C21.5 48.9 17.4 45.2 16 40.2L13.7 32.7C12.9 30.2 14.2 28.1 16.4 27.8C18.2 27.5 19.6 28.9 20.2 31.1Z"
                  fill="#fff1d6"
                  stroke="#0a3f43"
                  strokeWidth="2.6"
                  strokeLinejoin="round"
                />
                <path
                  d="M20.2 34.4C20.4 37.8 22.8 40.4 26.6 40.8"
                  stroke="#e4c29a"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <ellipse cx="24.3" cy="16.2" rx="2.3" ry="2.7" fill="#ffffff" opacity=".82" />
              </g>
            </svg>
            <svg id="cueMouse" viewBox="0 0 56 56" fill="none">
              <ellipse cx="28" cy="50" rx="15" ry="4" fill="#0a3f43" opacity=".48" />
              <g id="cmGlow">
                <circle cx="21" cy="18" r="13" fill="#ffcf3a" opacity=".42" />
                <circle cx="21" cy="18" r="9.5" stroke="#ffcf3a" strokeWidth="2.2" opacity=".82" />
              </g>
              <g id="cmBody">
                <path
                  d="M14.5 23C14.5 11.5 20 8 28 8C36 8 41.5 11.5 41.5 23V34.5C41.5 44 35.8 48.5 28 48.5C20.2 48.5 14.5 44 14.5 34.5V23Z"
                  fill="#fff4dc"
                  stroke="#0a3f43"
                  strokeWidth="2.8"
                />
                <path
                  d="M16 33.5C16 42.2 21.2 46.8 28 46.8C34.8 46.8 40 42.2 40 33.5V27H16V33.5Z"
                  fill="#ead6b7"
                />
                <path d="M28 8.6C35 8.8 40.2 12 40.2 23V25.2H28V8.6Z" fill="#fff4dc" />
                <g id="cmLeft">
                  <path d="M27.6 8.6C20.6 8.8 15.8 12 15.8 23V25.2H27.6V8.6Z" fill="#fff4dc" />
                  <path
                    id="cmLeftOn"
                    d="M27.6 8.6C20.6 8.8 15.8 12 15.8 23V25.2H27.6V8.6Z"
                    fill="#ffcf3a"
                    opacity="0"
                  />
                  <path
                    d="M19.2 14.2C20.6 12.1 22.8 11.1 25 10.9"
                    stroke="#ffffff"
                    strokeWidth="2"
                    strokeLinecap="round"
                    opacity=".75"
                  />
                </g>
                <path
                  d="M15.2 25.5H40.8M28 8.5V25.5"
                  stroke="#0a3f43"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <rect
                  x="25.6"
                  y="13.2"
                  width="4.8"
                  height="9.4"
                  rx="2.4"
                  fill="#0b4a4e"
                  stroke="#0a3f43"
                  strokeWidth="1.4"
                />
                <rect x="27.1" y="15.1" width="1.8" height="3.2" rx=".9" fill="#8dffb4" opacity=".7" />
                <path
                  d="M19.5 36.2C20.8 40.8 24 43.2 28 43.5"
                  stroke="#ffffff"
                  strokeWidth="2"
                  strokeLinecap="round"
                  opacity=".52"
                />
              </g>
            </svg>
          </div>
          <div id="hint" />
        </div>
      </div>

      <section id="end" className="end" role="dialog" aria-modal="true" aria-labelledby="et" tabIndex={-1}>
        <div id="shade" />
        <div id="sum">
          <h2 id="et" />
          <p id="es" />
          <p id="el" />
          <strong id="ep" />
          <p id="er" />
          <p id="eb" hidden />
          <div id="ek">
            <div>
              <b id="k1" />
              <span id="t1" />
            </div>
            <div>
              <b id="k2" />
              <span id="t2" />
            </div>
          </div>
          <p id="em">
            <span id="m1" />
            <span id="m2" />
            <span id="m3" />
          </p>
        </div>
        <div id="act">
          <button type="button" id="again" className="btn" />
        </div>
      </section>

      <div id="top">
        <div id="bar">
          <button id="mute" type="button" aria-pressed="false">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
              <path className="w" d="M15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.6a7.6 7.6 0 0 1 0 10.8" />
              <path className="x" d="M16 9.5l5 5M21 9.5l-5 5" />
            </svg>
          </button>
        </div>
      </div>

      <div id="live" role="status" aria-live="polite" />
      <div id="nogl" hidden />
    </main>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { diffFromStem } from '../../core';

/**
 * The landing page mascot: an ink doodle of a verb that walks along and changes form as it goes.
 *
 * Performance rules for this drawing:
 * - CSS keyframes only (no JS animation loop), animating transform and opacity only.
 * - Every animation uses steps(), so poses change about 11 times a second, like hand-drawn animation.
 *   Between steps nothing changes, so nothing is repainted.
 * - Animations pause while the drawing is off-screen (IntersectionObserver).
 * - With prefers-reduced-motion, the global rule in index.css removes every animation and the still pose shows
 *   the infinitive.
 * JS runs once on mount, to measure where the highlighter goes under each form's changed letters.
 */

const STEM = 'geh';
const FORMS = [
  { caption: 'Infinitiv', form: 'gehen', marked: false },
  { caption: 'Präsens · er', form: 'geht', marked: true },
  { caption: 'Präteritum · er', form: 'ging', marked: true },
  { caption: 'Perfekt · er ist', form: 'gegangen', marked: true },
] as const;
/** Seconds each form stays on the belly; the squash animation runs once per form. */
const FORM_SECONDS = 3;

/** Index of the first changed letter, using the same rule as the verb tables (core/util/forms.ts). */
function changedFrom(form: string): number {
  const [first] = diffFromStem(form, STEM);
  return first && !first.changed ? first.text.length : 0;
}

const CSS = `
.vc[data-paused] * { animation-play-state: paused; }
.vc-ground { animation: vc-ground .9s steps(10) infinite; }
.vc-leg { animation: vc-stride .9s steps(5) infinite; }
.vc-leg-a { transform-origin: 134px 200px; }
.vc-leg-b { transform-origin: 188px 200px; animation-delay: -.45s; }
.vc-bob { animation: vc-bob .45s steps(3) infinite; }
.vc-squash { transform-origin: 160px 212px; animation: vc-squash ${FORM_SECONDS}s steps(2) infinite; }
.vc-arm { transform-origin: 74px 142px; animation: vc-swing .9s steps(5) infinite; }
.vc-wave { transform-origin: 247px 132px; animation: vc-wave 1.2s steps(4) infinite alternate; }
.vc-eyes { transform-origin: 160px 94px; animation: vc-blink 4.2s steps(1) infinite; }
.vc-form { opacity: 0; animation: vc-form ${FORM_SECONDS * FORMS.length}s steps(1) infinite; }
.vc-form-0 { opacity: 1; }
@keyframes vc-ground { to { transform: translateX(-64px); } }
@keyframes vc-stride { 0%, 100% { transform: rotate(14deg); } 50% { transform: rotate(-14deg); } }
@keyframes vc-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
@keyframes vc-squash {
  0% { transform: scale(1.08, .9); }
  6% { transform: scale(.96, 1.05); }
  12%, 100% { transform: scale(1); }
}
@keyframes vc-swing { 0%, 100% { transform: rotate(-10deg); } 50% { transform: rotate(10deg); } }
@keyframes vc-wave { from { transform: rotate(-12deg); } to { transform: rotate(10deg); } }
@keyframes vc-blink { 0% { transform: scaleY(1); } 94% { transform: scaleY(.1); } 97% { transform: scaleY(1); } }
@keyframes vc-form { 0% { opacity: 1; } ${100 / FORMS.length}%, 100% { opacity: 0; } }
`;

/** Pebbles under the ground line, one every 64 units; scrolling them by 64 loops seamlessly. */
const PEBBLES = Array.from({ length: 7 }, (_, i) => i * 64);

type Band = { x: number; width: number } | null;

export function VerbCritter({ className = '' }: { className?: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const textRefs = useRef<(SVGTextElement | null)[]>([]);
  const [bands, setBands] = useState<Band[]>([]);
  const [onScreen, setOnScreen] = useState(true);

  // Measure each form once so the highlighter sits exactly under its changed letters (system fonts, no reflow later).
  useLayoutEffect(() => {
    setBands(
      FORMS.map(({ form, marked }, i) => {
        const el = textRefs.current[i];
        if (!marked || !el || typeof el.getSubStringLength !== 'function') return null;
        try {
          const total = el.getComputedTextLength();
          const before = el.getSubStringLength(0, changedFrom(form));
          return { x: 160 - total / 2 + before - 2, width: total - before + 6 };
        } catch {
          return null;
        }
      }),
    );
  }, []);

  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setOnScreen(entry.isIntersecting);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 320 300"
      className={`vc text-ink ${className}`}
      data-paused={onScreen ? undefined : ''}
      role="img"
      aria-label="A doodled verb walking along. The word on its belly changes from gehen to geht, ging and gegangen."
    >
      <style>{CSS}</style>
      <defs>
        <clipPath id="vc-ground-clip">
          <rect x="18" y="270" width="286" height="24" />
        </clipPath>
      </defs>
      <g fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        {/* Ground: a pencil line, with pebbles that scroll past to make the walk go somewhere. */}
        <path d="M18 274 C 90 269, 170 278, 238 271 S 296 272, 304 270" strokeWidth="2" />
        <g clipPath="url(#vc-ground-clip)">
          <g className="vc-ground" strokeWidth="1.5" opacity="0.6">
            {PEBBLES.map((x) => (
              <path key={x} d={`M${x + 4} 284 l9 -1 M${x + 34} 280 l3 0`} />
            ))}
          </g>
        </g>

        {/* Legs start under the body, so the body can bob without a gap at the hips. */}
        <g className="vc-leg vc-leg-a">
          <path d="M134 196 C 132 222, 128 246, 124 262" />
          <path className="fill-ink" d="M120 260 C 130 256, 144 258, 146 265 C 147 270, 134 271, 124 269 C 118 268, 116 263, 120 260 Z" />
        </g>
        <g className="vc-leg vc-leg-b">
          <path d="M188 196 C 191 226, 194 246, 198 262" />
          <path className="fill-ink" d="M194 260 C 204 256, 218 258, 220 265 C 221 270, 208 271, 198 269 C 192 268, 190 263, 194 260 Z" />
        </g>

        <g className="vc-bob">
          <g className="vc-squash">
            {/* Arms: one swinging with the walk, one waving hello. */}
            <g className="vc-arm">
              <path d="M74 142 C 58 150, 46 164, 40 180" />
              <path d="M40 180 C 36 184, 34 188, 38 190 M40 180 C 42 186, 44 190, 47 189" strokeWidth="2.5" />
            </g>
            <g className="vc-wave">
              <path d="M247 132 C 264 124, 276 112, 282 96" />
              <path d="M282 96 C 280 90, 284 86, 288 88 M282 96 C 288 92, 294 94, 292 99" strokeWidth="2.5" />
            </g>

            {/* Body: a lumpy bean, filled with paper so the legs stay behind it. */}
            <path
              className="fill-surface"
              d="M72 96 C 68 62, 104 48, 162 50 C 222 52, 254 64, 250 98 L 248 178 C 248 206, 220 214, 158 212 C 100 210, 72 204, 74 174 Z"
            />
            {/* A second, offset stroke: the pen went round twice. */}
            <path d="M80 70 C 100 54, 140 52, 170 53" strokeWidth="1.5" opacity="0.5" />

            {/* Face, looking where it's going. */}
            <path d="M118 78 C 124 74, 132 74, 138 77" strokeWidth="2.5" />
            <path d="M178 75 C 184 72, 192 72, 198 76" strokeWidth="2.5" />
            <g className="vc-eyes">
              <ellipse cx="128" cy="94" rx="8" ry="10" className="fill-surface" />
              <ellipse cx="188" cy="92" rx="8" ry="10" className="fill-surface" />
              <circle cx="131" cy="96" r="3.5" className="fill-ink" stroke="none" />
              <circle cx="191" cy="94" r="3.5" className="fill-ink" stroke="none" />
            </g>
            <path d="M146 116 C 152 124, 166 125, 174 115" strokeWidth="2.5" />

            {/* The verb, one form at a time, with the highlighter under the letters that changed. */}
            {FORMS.map(({ caption, form }, i) => {
              const band = bands[i];
              return (
                <g
                  key={form}
                  className={`vc-form vc-form-${i}`}
                  stroke="none"
                  style={{ animationDelay: `${-((FORMS.length - i) % FORMS.length) * FORM_SECONDS}s` }}
                >
                  <text x="160" y="146" textAnchor="middle" className="fill-muted" fontSize="13">
                    {caption}
                  </text>
                  {band ? <rect x={band.x} y="168" width={band.width} height="15" rx="2" className="fill-signal/60" /> : null}
                  <text
                    ref={(el) => {
                      textRefs.current[i] = el;
                    }}
                    x="160"
                    y="182"
                    textAnchor="middle"
                    className="fill-ink font-display"
                    fontSize="32"
                    fontStyle="italic"
                  >
                    {form}
                  </text>
                </g>
              );
            })}
            <path d="M112 192 C 136 196, 182 196, 208 191" strokeWidth="1.5" opacity="0.4" />
          </g>
        </g>
      </g>
    </svg>
  );
}

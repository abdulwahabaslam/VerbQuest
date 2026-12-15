import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/**
 * Three small scenes that each play once when scrolled into view. The resting styles are the final state, so with
 * prefers-reduced-motion (index.css removes all animations) or without IntersectionObserver the scene just shows.
 * Like the mascot, they animate transform and opacity only, in steps.
 */

const CSS = `
.ts[data-state="waiting"] .ts-in { opacity: 0; }
.ts[data-state="playing"] .ts-drop { animation: ts-drop .5s steps(4) backwards; animation-delay: calc(var(--n, 0) * 350ms + 150ms); }
.ts[data-state="playing"] .ts-hop { animation: ts-hop 1.1s steps(8) backwards; animation-delay: 700ms; }
.ts[data-state="playing"] .ts-fade { animation: ts-fade .6s steps(3) backwards; animation-delay: 300ms; }
.ts[data-state="playing"] .ts-draw { animation: ts-draw .8s steps(6) backwards; animation-delay: 1.5s; }
.ts-hop, .ts-drop { display: inline-block; }
@keyframes ts-drop {
  from { opacity: 0; transform: translateY(-0.7em) rotate(-6deg); }
  70% { opacity: 1; transform: translateY(0.08em) scale(1.08, 0.92); }
}
@keyframes ts-hop {
  from { opacity: 0; transform: translate(-1.5em, -1.4em) rotate(-20deg); }
  45% { opacity: 1; transform: translate(-0.5em, -1.1em) rotate(-8deg); }
  80% { transform: translate(0, 0.1em) scale(1.15, 0.85); }
}
@keyframes ts-fade { from { opacity: 0; } }
@keyframes ts-draw { from { transform: scaleX(0); } }
`;

type SceneState = 'resting' | 'waiting' | 'playing';

function Scene({ title, children, caption }: { title: string; children: ReactNode; caption: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [state, setState] = useState<SceneState>('resting');

  useEffect(() => {
    const el = ref.current;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!el || reduced || typeof IntersectionObserver === 'undefined') return;
    setState('waiting');
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setState('playing');
        observer.disconnect();
      },
      { threshold: 0.6 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <article ref={ref} className="ts card flex flex-col p-6" data-state={state}>
      <h3 className="text-xl font-medium">{title}</h3>
      <div className="mt-6 flex min-h-[7.5rem] flex-col justify-center font-display text-2xl italic" aria-hidden>
        {children}
      </div>
      <p className="mt-6 text-muted">{caption}</p>
    </article>
  );
}

/** One letter or word that drops into place; `n` orders the drops within a scene. */
function Drop({ n, mark = false, children }: { n: number; mark?: boolean; children: ReactNode }) {
  return (
    <span className={`ts-in ts-drop ${mark ? 'changed' : ''}`} style={{ '--n': n } as CSSProperties}>
      {children}
    </span>
  );
}

export function TwistScenes() {
  return (
    <div className="mt-8 grid gap-5 md:grid-cols-3">
      <style>{CSS}</style>

      <Scene
        title="The vowel moves"
        caption={
          <>
            Strong verbs swap their vowel: <em>e</em>, <em>i</em>, <em>a</em>, <em>o</em>. The verb tables mark
            what changed.
          </>
        }
      >
        <p>
          spr<Drop n={0} mark>e</Drop>chen
        </p>
        <p>
          er spr<Drop n={1} mark>i</Drop>cht · er spr<Drop n={2} mark>a</Drop>ch
        </p>
        <p>
          er hat gespr<Drop n={3} mark>o</Drop>chen
        </p>
      </Scene>

      <Scene
        title="The prefix walks off"
        caption={
          <>
            In separable verbs the prefix jumps to the end of the sentence: <em>aufstehen</em> becomes{' '}
            <em>Ich stehe um sieben auf.</em>
          </>
        }
      >
        <p className="text-muted">
          <span className="ts-in ts-fade line-through decoration-1">auf</span>stehen
        </p>
        <p className="relative mt-2 self-start">
          Ich stehe um sieben <span className="ts-in ts-hop changed">auf</span>.
          <span className="ts-in ts-draw absolute -bottom-1 left-0 h-0.5 w-full origin-left rounded bg-ink/40" />
        </p>
      </Scene>

      <Scene
        title="haben or sein"
        caption={
          <>
            Most verbs build the Perfekt with <em>haben</em>. Verbs of movement or change, like <em>gehen</em>,
            use <em>sein</em>.
          </>
        }
      >
        <p>
          Ich <Drop n={0} mark>habe</Drop> Brot gegessen.
        </p>
        <p className="mt-2">
          Ich <Drop n={2} mark>bin</Drop> nach Hause gegangen.
        </p>
      </Scene>
    </div>
  );
}

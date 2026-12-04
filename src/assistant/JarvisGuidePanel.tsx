import { useEffect, useId, useRef, useState, type Dispatch } from 'react';
import { ChevronLeft, ChevronRight, Crosshair, Pause, Play, Square, Volume2 } from 'lucide-react';
import { GUIDES, type GuideAction, type GuideId, type GuideState } from './jarvisGuideModel';

const guideIds = Object.keys(GUIDES) as GuideId[];
const control = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded border border-slate-600 bg-slate-900 px-2.5 text-sm font-medium text-slate-100 hover:border-cyan-300 hover:bg-cyan-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 disabled:border-slate-700 disabled:bg-slate-900 disabled:text-slate-400';
const primary = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded border border-cyan-300 bg-cyan-950 px-3 text-sm font-semibold text-cyan-100 hover:bg-cyan-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200 disabled:border-slate-700 disabled:bg-slate-900 disabled:text-slate-400';

export function JarvisGuidePanel({ state, dispatch, onShowTarget, onReadStep, reading }: {
  state: GuideState;
  dispatch: Dispatch<GuideAction>;
  onShowTarget: (target: string) => boolean;
  onReadStep?: (text: string) => void;
  reading: boolean;
}) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const starter = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef<'step' | 'starter' | null>(null);
  const [targetFeedback, setTargetFeedback] = useState<{ current: GuideId; index: number; found: boolean } | null>(null);
  const guide = state.current ? GUIDES[state.current] : null;
  const step = guide?.steps[state.index];
  const nextStep = guide?.steps[state.index + 1];
  const queued = state.queue.map(id => GUIDES[id].label);
  const completed = state.completion ? GUIDES[state.completion].label : null;
  const phase = guide && step
    ? (state.paused ? 'Paused' : 'In progress') + ' · Step ' + (state.index + 1) + ' of ' + guide.steps.length
    : state.current ? 'Guide unavailable' : completed ? 'Completed: ' + completed : 'No active guide';
  const feedback = targetFeedback?.current === state.current && targetFeedback?.index === state.index
    ? targetFeedback : null;

  useEffect(() => {
    if (moveFocus.current === 'step' && step) {
      heading.current?.focus({ preventScroll: true });
      moveFocus.current = null;
    } else if (moveFocus.current === 'starter' && !state.current) {
      starter.current?.focus({ preventScroll: true });
      moveFocus.current = null;
    }
  }, [state.current, step]);

  function pick(id: GuideId) {
    if (state.current) {
      dispatch({ type: 'queue', id });
      return;
    }
    setTargetFeedback(null);
    moveFocus.current = 'step';
    dispatch({ type: 'start', id });
  }

  function show() {
    if (!step || !state.current || state.paused) return;
    let found = false;
    try { found = onShowTarget(step.target); }
    catch { /* An unavailable target must not break guidance. */ }
    setTargetFeedback({ current: state.current, index: state.index, found });
  }

  function stop() {
    setTargetFeedback(null);
    moveFocus.current = 'starter';
    dispatch({ type: 'stop' });
  }

  const starters = <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Guide starter prompts">
    {guideIds.map((id, index) => {
      const alreadyQueued = state.queue.includes(id);
      const current = state.current === id;
      return <button key={id} ref={index === 0 ? starter : undefined} type="button" className={control}
        disabled={current || alreadyQueued}
        aria-label={(current ? 'Current guide: ' : alreadyQueued ? 'Queued guide: ' : state.current ? 'Queue guide: ' : 'Start guide: ') + GUIDES[id].label}
        onClick={() => pick(id)}>
        {GUIDES[id].label}
        {alreadyQueued && <span className="text-xs text-cyan-200">· Queued</span>}
      </button>;
    })}
  </div>;

  return <section id="mission-jump-guide" tabIndex={-1} aria-labelledby={titleId} data-jarvis-guide-tray
    className={'advis-guide min-w-0 border-y border-cyan-500/20 bg-slate-950 px-4 py-3 text-slate-100 sm:px-6 ' +
      (step ? 'sticky top-0 z-30 shadow-md shadow-black/50 [@media(max-height:600px)]:static' : '')}>
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h3 id={titleId} className="text-sm font-semibold text-cyan-100">Jarvis Guide</h3>
      <p role="status" className={'min-w-0 break-words text-xs font-medium tabular-nums ' +
        (state.paused ? 'text-amber-200' : 'text-cyan-200')}>{phase}</p>
    </div>

    {guide && step ? <>
      <div className="mt-2 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:gap-4">
        <div className="min-w-0">
          <h4 ref={heading} tabIndex={-1} className="break-words rounded text-base font-semibold leading-tight text-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-200">
            {step.title}
          </h4>
          <p className="mt-1 min-w-0 break-words text-sm leading-snug text-slate-200">{step.instruction}</p>
        </div>
        <button type="button" className={primary} disabled={state.paused} onClick={show}>
          <Crosshair size={16} aria-hidden="true" /> Show me
        </button>
      </div>
      {feedback && <p role={feedback.found ? 'status' : 'alert'}
        className={'mt-1 text-sm ' + (feedback.found ? 'text-cyan-100' : 'text-amber-200')}>
        {feedback.found ? 'Location highlighted. You’re still in control.' : 'This control isn’t visible here. You can still follow the step or move on.'}
      </p>}
      {(nextStep || queued.length > 0) && <div className="mt-2 flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-slate-300">
        {nextStep && <p className="break-words"><span className="font-semibold text-cyan-200">Next step:</span> {nextStep.title}</p>}
        {queued.length > 0 && <p className="break-words"><span className="font-semibold text-cyan-200">Queued:</span> {queued.join(' · ')}</p>}
      </div>}
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Guide controls">
        <button type="button" className={control} disabled={state.paused || state.index === 0} onClick={() => {
          setTargetFeedback(null);
          dispatch({ type: 'previous' });
        }}>
          <ChevronLeft size={15} aria-hidden="true" /> Previous
        </button>
        <button type="button" className={control} disabled={state.paused} onClick={() => {
          setTargetFeedback(null);
          if (!nextStep && queued.length === 0) moveFocus.current = 'starter';
          dispatch({ type: 'next' });
        }}>
          {nextStep ? 'Next' : 'Finish'} <ChevronRight size={15} aria-hidden="true" />
        </button>
        <button type="button" className={control} onClick={() => {
          setTargetFeedback(null);
          dispatch({ type: state.paused ? 'resume' : 'pause' });
        }}>
          {state.paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
          {state.paused ? 'Resume' : 'Pause'}
        </button>
        {onReadStep && <button type="button" className={control} disabled={state.paused} onClick={() => onReadStep(step.title + '. ' + step.instruction)}>
          <Volume2 size={14} aria-hidden="true" />
          {reading ? 'Stop reading' : 'Read step'}
        </button>}
        <button type="button" className={control} aria-label="Stop guide and clear queue" onClick={stop}>
          <Square size={13} aria-hidden="true" /> Stop
        </button>
      </div>
      <details className="mt-1">
        <summary className="min-h-10 cursor-pointer rounded py-2 text-sm font-medium text-cyan-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200">Queue another guide</summary>
        {starters}
      </details>
    </> : state.current ? <>
      <p role="alert" className="mt-2 text-sm text-amber-200">This step isn’t available. Stop the guide and choose a starter to try again.</p>
      <button type="button" className={control + ' mt-2'} aria-label="Stop guide and clear queue" onClick={stop}>Stop guide</button>
    </> : <>
      <p className="mt-1 text-sm text-slate-300">Choose a starter. Jarvis shows where to go; you make the changes.</p>
      {starters}
    </>}
  </section>;
}

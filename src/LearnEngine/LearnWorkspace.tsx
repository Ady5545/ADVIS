import { ChevronLeft, ChevronRight, Cpu, RotateCcw, X } from 'lucide-react';
import type { LearningSession } from './LearnTypes';
import { ChemistryHUD } from './ChemistryHUD';

interface LearnWorkspaceProps {
  session: LearningSession;
  onClose: () => void;
  onUpdateSession: (updated: LearningSession) => void;
}

export function LearnWorkspace({ session, onClose, onUpdateSession }: LearnWorkspaceProps) {
  const index = session.currentStepIndex;
  const count = session.steps.length;
  const step = session.steps[index];
  const last = index >= count - 1;
  const changeStep = (offset: number) => {
    const next = index + offset;
    if (next >= 0 && next < count) onUpdateSession({ ...session, currentStepIndex: next });
  };

  return <section className="advis-lesson-deck fixed inset-0 z-40 pointer-events-none" aria-label="Learning workspace">
    <header className="advis-lesson-header advis-deck-fragment">
      <Cpu size={20} aria-hidden="true" />
      <div className="min-w-0">
        <h1 className="break-words text-base font-semibold text-cyan-100">{session.context.entity || 'ADVIS Learn'}</h1>
        <p className="break-words text-xs text-slate-300">{session.context.topic || 'Learning workspace'}</p>
      </div>
      <button type="button" className="advis-lesson-button" aria-label="Close lesson" onClick={onClose}>
        <X size={20} aria-hidden="true" />
      </button>
    </header>

    {step && <>
      <div className="advis-lesson-side advis-lesson-left">
        <div className="advis-lesson-readout">
          <p className="text-xs text-cyan-200">Step {index + 1} of {count}</p>
          <div className="advis-lesson-ticks" aria-hidden="true">
            {session.steps.map((_, j) => <span key={j} data-active={j === index} />)}
          </div>
          <div aria-live="polite">
            <h2 key={index} className="advis-deck-fragment mt-2 break-words text-base font-semibold text-cyan-100">{step.title}</h2>
          </div>
          <details className="advis-lesson-disclosure">
            <summary>Step explanation</summary>
            <p className="advis-deck-fragment break-words text-sm leading-relaxed text-slate-200">{step.explanation}</p>
          </details>
          {step.reasoning && <details className="advis-lesson-disclosure">
            <summary>Why this happens</summary>
            <p className="advis-deck-fragment whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">{step.reasoning}</p>
          </details>}
        </div>
      </div>
      <div className="advis-lesson-side advis-lesson-right">
        <details className="advis-lesson-disclosure advis-lesson-readout">
          <summary>Molecular analysis</summary>
          <div className="advis-deck-fragment mt-2"><ChemistryHUD entityName={session.context.entity || ''} currentPhase={step.visualStateId} /></div>
        </details>
      </div>
    </>}

    <nav className="advis-lesson-rail" aria-label="Lesson navigation">
      <button type="button" className="advis-lesson-button" aria-label="Previous step" disabled={!step || index === 0} onClick={() => changeStep(-1)}>
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <button type="button" className="advis-lesson-button" disabled={!step} onClick={() => window.dispatchEvent(new CustomEvent('ADVIS_LEARN_REPLAY_STEP'))}>
        <RotateCcw size={16} aria-hidden="true" /> Replay step
      </button>
      <button type="button" className="advis-lesson-button advis-lesson-primary" onClick={last ? onClose : () => changeStep(1)}>
        {last ? 'Finish lesson' : 'Next step'}{!last && <ChevronRight size={17} aria-hidden="true" />}
      </button>
    </nav>
  </section>;
}

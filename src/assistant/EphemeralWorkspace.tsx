import { useEffect, useId, useReducer, useRef } from 'react';
import { useConsoleAccessibility } from './consoleAccessibility';
import { createEphemeralSession, MAX_NOTE_LENGTH, MAX_NOTES, reduceEphemeralSession, type SessionNotice } from './ephemeralWorkspaceModel';

type WorkspaceMode = 'private' | 'guest';

const control = 'min-h-10 rounded-lg border px-3 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 disabled:opacity-50';
const noteLimit = MAX_NOTE_LENGTH.toLocaleString('en-IN');
const messages: Record<SessionNotice, string> = {
  blank: 'Write a note before adding it.',
  'too-long': 'Shorten the note to ' + noteLimit + ' characters or fewer.',
  full: 'The scratchpad is full. Remove a note to make room.',
  saved: 'Note added to this session.',
  removed: 'Note removed.',
  cleared: 'Session cleared. The draft and all notes were removed.',
};

export function EphemeralWorkspace({ mode }: { mode: WorkspaceMode }) {
  return <TemporaryScratchpad key={mode} mode={mode} />;
}

function TemporaryScratchpad({ mode }: { mode: WorkspaceMode }) {
  const { reducedMotion } = useConsoleAccessibility();
  const [session, dispatch] = useReducer(reduceEphemeralSession, undefined, createEphemeralSession);
  const draft = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const hasContent = session.draft.length > 0 || session.notes.length > 0;
  const tooLong = session.draft.length > MAX_NOTE_LENGTH;

  useEffect(() => {
    const clear = () => dispatch({ type: 'clear-session' });
    const onRestore = (event: PageTransitionEvent) => { if (event.persisted) clear(); };
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', onRestore);
    return () => {
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', onRestore);
    };
  }, []);

  return <main data-advis-reduced={reducedMotion} aria-labelledby={id + '-title'} className="advis-scratchpad h-dvh overflow-y-auto px-4 py-8 sm:px-8 sm:py-12">
    <div className="mx-auto grid max-w-2xl gap-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-cyan-300">ADVIS · Temporary tools</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <h1 id={id + '-title'} className="text-3xl font-semibold">{mode === 'guest' ? 'Guest workspace' : 'Private workspace'}</h1>
          <button className={control + ' border-amber-400/80 text-amber-100 hover:bg-amber-900/30'}
            type="button" disabled={!hasContent} onClick={() => { dispatch({ type: 'clear-session' }); draft.current?.focus(); }}>
            Clear session
          </button>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-slate-300">
          {mode === 'guest' ? 'Use this scratchpad without loading the owner’s workspace.' : 'Make scratch notes without loading your usual workspace.'}
          {' '}This page has no assistant replies, voice, or device tools. It doesn’t save or send your text.
        </p>
      </header>
      <section aria-labelledby={id + '-scratchpad'} className="advis-sheet advis-ephemeral-sheet min-w-0 p-4 sm:p-6">
        <h2 id={id + '-scratchpad'} className="text-xl font-semibold">Scratchpad</h2>
        <form className="mt-4 grid gap-2" noValidate onSubmit={event => {
          event.preventDefault();
          dispatch({ type: 'save-note' });
          draft.current?.focus();
        }}>
          <label htmlFor={id + '-draft'} className="text-sm font-medium">New note</label>
          <textarea ref={draft} id={id + '-draft'} rows={5} autoComplete="off" autoCorrect="off" spellCheck={false}
            aria-describedby={id + '-limit'} aria-invalid={tooLong}
            className="min-w-0 w-full rounded-lg border border-cyan-700 bg-slate-950 px-3 py-2 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
            value={session.draft} onChange={event => dispatch({ type: 'change-draft', draft: event.target.value })}
            onKeyDown={event => {
              if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey) || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (!event.repeat) dispatch({ type: 'save-note' });
            }} />
          <p id={id + '-limit'} className="text-xs text-slate-300">Up to {noteLimit} characters per note. Ctrl+Enter or Command+Enter to add.</p>
          <div>
            <button type="submit" aria-keyshortcuts="Control+Enter Meta+Enter"
              className={control + ' border-cyan-400/60 bg-cyan-950/60 text-cyan-100 hover:bg-cyan-900/60'}>Add note</button>
          </div>
        </form>
        <p role="status" className={'mt-3 min-h-5 text-sm ' + (tooLong ? 'text-amber-100' : 'text-cyan-100')}>
          {tooLong ? messages['too-long'] : session.notice ? messages[session.notice] : ''}
        </p>
        <h3 className="mt-4 text-sm font-semibold">Notes in this session ({session.notes.length}/{MAX_NOTES})</h3>
        {session.notes.length === 0 ? <p className="mt-2 text-sm text-slate-300">No notes yet.</p> :
          <ul className="mt-2 grid gap-2" aria-label="Scratch notes">
            {session.notes.map((note, index) => <li key={note.id} className="advis-ephemeral-note min-w-0 rounded-lg bg-slate-950 p-3">
              <p className="whitespace-pre-wrap break-words text-sm">{note.text}</p>
              <button className={control + ' mt-2 border-slate-600 text-slate-200 hover:bg-slate-800'}
                type="button" aria-label={'Remove note ' + (index + 1)} onClick={() => {
                  dispatch({ type: 'remove-note', id: note.id });
                  draft.current?.focus();
                }}>Remove</button>
            </li>)}
          </ul>}
      </section>
      <p className="text-xs leading-relaxed text-slate-300">
        Notes and drafts are temporary. Use Clear session before handing over the device.
        This is not private browsing: your browser can still record that you visited, and extensions may be able to see the page.
      </p>
    </div>
  </main>;
}

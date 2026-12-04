import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { BookOpen } from 'lucide-react';
import {
  addDecision, JOURNAL_KEY, makeDecision, MAX_DECISION_LENGTH, MAX_REASONS_LENGTH, readDecisions, removeDecision,
  type DecisionEntry,
} from './decisionJournalModel';

const control = 'min-h-10 rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50';
const input = 'min-h-10 w-full min-w-0 rounded-lg border border-cyan-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const localDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const calendarDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

export function DecisionJournal() {
  const baseId = useId();
  const decisionInput = useRef<HTMLInputElement>(null);
  const removeTrigger = useRef<HTMLButtonElement | null>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const [entries, setEntries] = useState<DecisionEntry[]>([]);
  const [ready, setReady] = useState(false);
  const [decision, setDecision] = useState('');
  const [reasons, setReasons] = useState('');
  const [revisitOn, setRevisitOn] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);

  useEffect(() => {
    if (confirmId) confirmButton.current?.focus();
  }, [confirmId]);

  useEffect(() => {
    function reload() {
      try {
        setEntries(readDecisions(window.localStorage));
        setReady(true);
        setFeedback(previous => previous?.error ? null : previous);
      } catch (error) {
        setReady(false);
        setFeedback({
          message: error instanceof Error && error.message.startsWith('The saved decision journal')
            ? error.message : 'Could not read this browser’s storage. Your saved decisions were not changed.',
          error: true,
        });
      }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === JOURNAL_KEY || event.key === null) reload();
    };
    reload();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    let entry: DecisionEntry;
    try {
      const id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      entry = makeDecision({ decision, reasons, revisitOn }, Date.now(), id);
    } catch (error) {
      setFeedback({ message: error instanceof Error ? error.message : 'Could not create the decision.', error: true });
      return;
    }
    try {
      setEntries(addDecision(window.localStorage, entry));
      setDecision('');
      setReasons('');
      setRevisitOn('');
      setFeedback({ message: 'Decision saved on this browser.' });
    } catch (error) {
      const message = error instanceof Error && /^(Remove an older|The saved decision journal)/.test(error.message)
        ? error.message : 'Could not save to this browser. Your draft is still here.';
      setFeedback({ message, error: true });
    }
  }

  function remove(id: string) {
    if (!ready || confirmId !== id) return;
    try {
      setEntries(removeDecision(window.localStorage, id));
      setConfirmId(null);
      decisionInput.current?.focus();
      setFeedback({ message: 'Decision removed.' });
    } catch {
      setFeedback({ message: 'Could not remove the decision. Existing records were not changed.', error: true });
    }
  }

  return <section aria-labelledby={baseId + '-title'} className="min-w-0 rounded-xl border border-slate-700 p-4">
    <h3 id={baseId + '-title'} className="mb-2 flex items-center gap-2 text-base font-semibold">
      <BookOpen size={17} aria-hidden="true" className="text-cyan-300" /> Decision Journal
    </h3>
    <p className="mb-3 text-sm text-slate-300">Saved only in this browser, not synced. Revisit dates are notes, not alerts.</p>
    <form onSubmit={save} className="grid gap-2">
      <label className="text-sm" htmlFor={baseId + '-decision'}>Decision</label>
      <input ref={decisionInput} className={input} id={baseId + '-decision'} required maxLength={MAX_DECISION_LENGTH} placeholder="What did you decide?" value={decision} onChange={e => setDecision(e.target.value)} />
      <label className="text-sm" htmlFor={baseId + '-reasons'}>Why you decided</label>
      <textarea className={input} id={baseId + '-reasons'} required maxLength={MAX_REASONS_LENGTH} rows={3} value={reasons} onChange={e => setReasons(e.target.value)} />
      <label className="text-sm" htmlFor={baseId + '-revisit'}>Revisit date (optional)</label>
      <input className={input} id={baseId + '-revisit'} type="date" max="9999-12-31" value={revisitOn} onChange={e => setRevisitOn(e.target.value)} />
      <button type="submit" className={control + ' justify-self-start'} disabled={!ready}>Save decision</button>
    </form>
    {feedback && <p role={feedback.error ? 'alert' : 'status'} className={'mt-3 text-sm ' + (feedback.error ? 'text-amber-200' : 'text-cyan-100')}>{feedback.message}</p>}
    {ready && entries.length === 0 && <p className="mt-4 text-sm text-slate-300">No decisions saved.</p>}
    {entries.length > 0 && <ul aria-label="Saved decisions" className="mt-4 grid gap-3">
      {entries.map(entry => <li key={entry.id} className="min-w-0 border-t border-slate-700 pt-3">
        <h4 className="break-words text-sm font-semibold text-slate-100">{entry.decision}</h4>
        <p className="mt-1 break-words whitespace-pre-wrap text-sm text-slate-300">{entry.reasons}</p>
        <p className="mt-2 text-xs text-slate-300">Saved {localDate.format(entry.createdAt)}
          {entry.revisitOn && <> · Revisit <time dateTime={entry.revisitOn}>{calendarDate.format(new Date(entry.revisitOn + 'T00:00:00Z'))}</time></>}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={control} disabled={!ready} onClick={event => {
            removeTrigger.current = event.currentTarget;
            setConfirmId(confirmId === entry.id ? null : entry.id);
          }} aria-expanded={confirmId === entry.id} aria-label={'Remove ' + entry.decision}>Remove</button>
          {confirmId === entry.id && <>
            <button ref={confirmButton} type="button" className={control} disabled={!ready} onClick={() => remove(entry.id)} aria-label={'Confirm remove ' + entry.decision}>Confirm remove</button>
            <button type="button" className={control} onClick={() => { setConfirmId(null); removeTrigger.current?.focus(); }}>Keep decision</button>
          </>}
        </div>
      </li>)}
    </ul>}
  </section>;
}

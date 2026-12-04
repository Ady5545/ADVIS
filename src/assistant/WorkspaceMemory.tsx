import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { BookOpen, Download } from 'lucide-react';
import {
  deleteMemory, exportMemory, inspectProjectMemory, localMemoryDate, makeMemory, MAX_MEMORY_SOURCE,
  MAX_MEMORY_SUBJECT, MAX_MEMORY_WORDING, MAX_PROJECT_LENGTH, projectLabel, readProjectMemory,
  saveMemory, WORKSPACE_MEMORY_KEY, type MemoryDraft, type MemoryKind, type WorkspaceMemoryEntry,
} from './workspaceMemoryModel';
import { lookupProjectMemory, MAX_MEMORY_LOOKUP_QUERY } from './projectMemoryLookup';

const control = 'min-h-10 rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50';
const input = 'min-h-10 w-full min-w-0 rounded-lg border border-cyan-700 bg-slate-950 px-3 py-2 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const blank: MemoryDraft = { kind: 'fact', subject: '', wording: '', sourceLabel: '', expiresOn: '' };
const formatDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const readFailure = 'Could not read browser storage. Saved workspace memories were not changed.';

function messageFor(error: unknown, fallback: string) {
  return error instanceof Error && /^(Enter |Choose a valid|Limit the|Saved workspace|This memory changed|Remove an older memory)/.test(error.message)
    ? error.message : fallback;
}

export function WorkspaceMemory({ recallDraft }: { recallDraft?: { wording: string } | null } = {}) {
  const base = useId();
  const subjectInput = useRef<HTMLInputElement>(null);
  const pendingRecall = useRef('');
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const confirmDelete = useRef<HTMLButtonElement>(null);
  const [projectDraft, setProjectDraft] = useState('');
  const [project, setProject] = useState('');
  const currentProject = useRef('');
  const [rows, setRows] = useState<WorkspaceMemoryEntry[]>([]);
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState<MemoryDraft>(blank);
  const [editing, setEditing] = useState<WorkspaceMemoryEntry>();
  const [confirm, setConfirm] = useState<WorkspaceMemoryEntry>();
  const [selected, setSelected] = useState<string[]>([]);
  const [lookupDraft, setLookupDraft] = useState('');
  const [lookup, setLookup] = useState<{ project: string; query: string } | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [today, setToday] = useState(() => localMemoryDate(new Date()));
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);

  useEffect(() => {
    if (!project) return;
    const onStorage = (event: StorageEvent) => {
      if (currentProject.current !== project || (event.key !== WORKSPACE_MEMORY_KEY && event.key !== null)) return;
      try {
        setRows(readProjectMemory(window.localStorage, project));
        setReady(true);
        // A change in another tab must not substitute newly edited wording into a prior selection.
        setSelected([]);
      } catch (error) {
        setRows([]);
        setLookup(null);
        setReady(false);
        setSelected([]);
        setFeedback({ message: messageFor(error, readFailure), error: true });
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [project]);

  useEffect(() => {
    if (!lookup) return;
    let timer: number;
    const refreshDate = () => {
      window.clearTimeout(timer);
      const now = new Date();
      setToday(localMemoryDate(now));
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(refreshDate, Math.max(1, midnight.getTime() - now.getTime()));
    };
    refreshDate();
    window.addEventListener('focus', refreshDate);
    document.addEventListener('visibilitychange', refreshDate);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refreshDate);
      document.removeEventListener('visibilitychange', refreshDate);
    };
  }, [lookup]);

  useEffect(() => { if (confirm) confirmDelete.current?.focus(); }, [confirm]);

  useEffect(() => {
    if (!recallDraft) return;
    pendingRecall.current = recallDraft.wording;
    if (project) {
      setEditing(undefined);
      setDraft({ ...blank, wording: pendingRecall.current });
      pendingRecall.current = '';
      setFeedback({ message: 'Review the wording, add a subject and save when ready.' });
    } else {
      setFeedback({ message: 'Open a memory project first. This draft has not been saved.' });
    }
  }, [recallDraft]);

  function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLookup(null);
    setLookupDraft('');
    setLookupError('');
    try {
      const label = projectLabel(projectDraft);
      const saved = readProjectMemory(window.localStorage, label);
      currentProject.current = label;
      setProject(label);
      setProjectDraft(label);
      setRows(saved);
      setReady(true);
      setEditing(undefined);
      setConfirm(undefined);
      setSelected([]);
      const wording = pendingRecall.current;
      pendingRecall.current = '';
      setDraft(wording ? { ...blank, wording } : blank);
      setFeedback(wording ? { message: 'Review the wording, add a subject and save when ready.' } : null);
    } catch (error) {
      setFeedback({ message: messageFor(error, readFailure), error: true });
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = lookupDraft.trim();
    if (!ready || !query || query.length > MAX_MEMORY_LOOKUP_QUERY || currentProject.current !== project) return;
    try {
      const saved = readProjectMemory(window.localStorage, project);
      if (selected.length) {
        const prior = new Map(rows.filter(row => row.project === project).map(row => [row.id, JSON.stringify(row)]));
        // Refreshing should not retain a preview selection whose underlying wording changed.
        const unchanged = new Set(saved.filter(row => JSON.stringify(row) === prior.get(row.id)).map(row => row.id));
        setSelected(ids => ids.filter(id => unchanged.has(id)));
      }
      setRows(saved);
      setToday(localMemoryDate(new Date()));
      setLookup({ project, query });
      setLookupError('');
    } catch {
      setLookup(null);
      setLookupError('Could not read the current project memories. No results are shown.');
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    try {
      const id = editing?.id ?? crypto.randomUUID?.() ??
        Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      const memory = makeMemory(project, draft, Date.now(), id, editing);
      setRows(saveMemory(window.localStorage, project, memory, editing));
      setSelected(ids => ids.filter(selectedId => selectedId !== id));
      setEditing(undefined);
      setDraft(blank);
      setFeedback({ message: 'Memory saved in this project on this browser.' });
    } catch (error) {
      setFeedback({ message: messageFor(error, 'Could not save this memory. The draft has not been cleared.'), error: true });
    }
  }

  function edit(entry: WorkspaceMemoryEntry) {
    setEditing(entry);
    setDraft({ kind: entry.kind, subject: entry.subject, wording: entry.wording, sourceLabel: entry.sourceLabel, expiresOn: entry.expiresOn ?? '' });
    setFeedback(null);
    subjectInput.current?.focus();
  }

  function remove(entry: WorkspaceMemoryEntry) {
    if (!ready) return;
    try {
      setRows(deleteMemory(window.localStorage, project, entry));
      setSelected(ids => ids.filter(id => id !== entry.id));
      if (editing?.id === entry.id) { setEditing(undefined); setDraft(blank); }
      setConfirm(undefined);
      subjectInput.current?.focus();
      setFeedback({ message: 'Memory deleted from this project.' });
    } catch (error) {
      setFeedback({ message: messageFor(error, 'Could not remove this memory. No change was saved.'), error: true });
    }
  }

  function download() {
    if (!ready) return;
    try {
      const file = new Blob([exportMemory(window.localStorage, project, Date.now())], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'advis-workspace-memory.json';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setFeedback({ message: messageFor(error, 'Could not export this project’s memories.'), error: true });
    }
  }

  const scopedRows = rows.filter(row => row.project === project);
  const view = project && ready
    ? inspectProjectMemory(scopedRows, project, selected, localMemoryDate(new Date()))
    : { expired: [], conflicts: [], entries: [] };
  const lookupResults = ready && lookup?.project === project && currentProject.current === project
    ? lookupProjectMemory(scopedRows, project, lookup.query, today)
    : null;
  const expiredIds = new Set(view.expired.map(row => row.id));
  const conflictIds = new Set(view.conflicts.flat().map(row => row.id));

  return <section aria-labelledby={base + '-title'} className="min-w-0 rounded-xl border border-slate-700 p-4">
    <h3 id={base + '-title'} className="mb-2 flex items-center gap-2 text-base font-semibold">
      <BookOpen size={17} className="text-cyan-300" aria-hidden="true" /> Workspace memory
    </h3>
    <p className="mb-3 text-sm text-slate-300">Saved only in this browser. Exact project labels separate entries in this tool; they are not access controls. Nothing here is synced or sent to chat.</p>
    <form className="grid gap-2" onSubmit={open}>
      <label className="grid min-w-0 gap-1 text-sm">Memory project label
        <input className={input} required maxLength={MAX_PROJECT_LENGTH} value={projectDraft}
          onChange={e => setProjectDraft(e.target.value)} />
      </label>
      <button type="submit" className={control + ' justify-self-start'}>Open memory project</button>
    </form>
    {feedback && <p role={feedback.error ? 'alert' : 'status'} className={'mt-3 text-sm ' + (feedback.error ? 'text-amber-200' : 'text-cyan-100')}>{feedback.message}</p>}
    {ready && <div className="mt-4 grid min-w-0 gap-3 border-t border-slate-700 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="min-w-0 break-words text-sm font-semibold">Current memory project: {project}</h4>
        <button type="button" className={control + ' inline-flex items-center gap-2'} onClick={download}>
          <Download size={15} aria-hidden="true" /> Export project memory
        </button>
      </div>
      <section aria-labelledby={base + '-lookup'} className="min-w-0 rounded-lg border border-cyan-500/25 p-3">
        <h4 id={base + '-lookup'} className="text-sm font-semibold text-cyan-100">Find in this project</h4>
        <p id={base + '-lookup-help'} className="mb-2 mt-1 text-xs text-slate-300">
          Searches the subject, current wording and source label. Expired and conflicting entries are excluded. Your search is not saved or sent.
        </p>
        <form className="grid gap-2" onSubmit={search}>
          <label className="text-sm" htmlFor={base + '-lookup-query'}>Project memory search</label>
          <input className={input} id={base + '-lookup-query'} type="search" value={lookupDraft}
            autoComplete="off" maxLength={MAX_MEMORY_LOOKUP_QUERY} aria-describedby={base + '-lookup-help'}
            onChange={event => { setLookupDraft(event.target.value); setLookup(null); setLookupError(''); }} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={control} disabled={!lookupDraft.trim()}>Search project memory</button>
            {(lookupDraft || lookupResults || lookupError) && <button type="button" className={control}
              onClick={() => { setLookupDraft(''); setLookup(null); setLookupError(''); }}>Clear search</button>}
          </div>
        </form>
        {lookupError && <p role="alert" className="mt-2 text-sm text-amber-200">{lookupError}</p>}
        {lookupResults && <>
          <p role="status" className="mt-2 text-sm text-slate-300">{lookupResults.total === 0
            ? 'No matching active memories in this project.'
            : `Showing ${lookupResults.matches.length} of ${lookupResults.total} ${lookupResults.total === 1 ? 'matching memory' : 'matching memories'}.`}</p>
          {lookupResults.matches.length > 0 && <ul aria-label="Project memory search results" className="mt-2 grid gap-2">
            {lookupResults.matches.map(result => <li key={result.id} className="min-w-0 border-t border-slate-700 pt-2">
              <p className="break-words text-sm font-semibold text-slate-100">{result.subject}</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-100">{result.wording}</p>
              <p className="mt-1 break-words text-xs text-slate-300">Source label (self-reported): {result.sourceLabel || 'None provided'}
                <span> · Saved <time dateTime={new Date(result.createdAt).toISOString()}>{formatDate.format(result.createdAt)}</time></span>
                {result.updatedAt !== result.createdAt && <span> · Updated <time dateTime={new Date(result.updatedAt).toISOString()}>{formatDate.format(result.updatedAt)}</time></span>}
              </p>
            </li>)}
          </ul>}
        </>}
      </section>
      <form className="grid gap-2" onSubmit={save}>
        <label className="text-sm" htmlFor={base + '-kind'}>Memory kind</label>
        <select id={base + '-kind'} className={input} value={draft.kind}
          onChange={e => setDraft({ ...draft, kind: e.target.value as MemoryKind, expiresOn: '' })}>
          <option value="fact">Fact</option><option value="preference">Preference</option>
        </select>
        <label className="grid min-w-0 gap-1 text-sm">Memory subject
          <input className={input} ref={subjectInput} required maxLength={MAX_MEMORY_SUBJECT} value={draft.subject}
            onChange={e => setDraft({ ...draft, subject: e.target.value })} />
        </label>
        <label className="text-sm" htmlFor={base + '-wording'}>Memory wording</label>
        <textarea id={base + '-wording'} className={input} required rows={3} maxLength={MAX_MEMORY_WORDING} value={draft.wording}
          onChange={e => setDraft({ ...draft, wording: e.target.value })} />
        <label className="grid min-w-0 gap-1 text-sm">Source label you provide (optional)
          <input className={input} maxLength={MAX_MEMORY_SOURCE} value={draft.sourceLabel}
            onChange={e => setDraft({ ...draft, sourceLabel: e.target.value })} />
        </label>
        {draft.kind === 'preference' && <label className="grid min-w-0 gap-1 text-sm">Preference active through (optional)
          <input className={input} type="date" max="9999-12-31" value={draft.expiresOn}
            onChange={e => setDraft({ ...draft, expiresOn: e.target.value })} />
        </label>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={control}>{editing ? 'Save memory changes' : 'Save memory'}</button>
          {editing && <button type="button" className={control} onClick={() => { setEditing(undefined); setDraft(blank); subjectInput.current?.focus(); }}>Cancel memory edit</button>}
        </div>
      </form>
      {view.conflicts.length > 0 && <p role="status" className="text-sm text-amber-200">
        {view.conflicts.length === 1 ? 'One memory conflict' : view.conflicts.length + ' memory conflicts'}. Compare the marked candidates and edit or remove them before adding that subject to the preview.
      </p>}
      {scopedRows.length === 0 && <p className="text-sm text-slate-300">No memories in this project.</p>}
      {scopedRows.length > 0 && <ul aria-label="Saved project memories" className="grid gap-3">
        {scopedRows.map(entry => <li key={entry.id} className="min-w-0 border-t border-slate-700 pt-3">
          <h5 className="break-words text-sm font-semibold">{entry.subject} · {entry.kind === 'fact' ? 'Fact' : 'Preference'}</h5>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{entry.wording}</p>
          <p className="mt-1 break-words text-xs text-slate-300">Source label (self-reported): {entry.sourceLabel || 'None provided'}
            <span> · Saved {formatDate.format(entry.createdAt)}</span>
          </p>
          {entry.expiresOn && <p className="mt-1 text-xs text-slate-300">
            {expiredIds.has(entry.id) ? 'Expired after ' : 'Active through '}<time dateTime={entry.expiresOn}>{entry.expiresOn}</time>
          </p>}
          {entry.originalWording !== entry.wording && <details className="mt-1 text-sm text-slate-300">
            <summary className="cursor-pointer">Original wording</summary>
            <p className="mt-1 whitespace-pre-wrap break-words">{entry.originalWording}</p>
          </details>}
          {conflictIds.has(entry.id) && <p className="mt-1 text-sm text-amber-200">Conflicting candidate</p>}
          <label className="mt-2 flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" aria-label={'Include ' + entry.subject + ' in context preview'}
              disabled={expiredIds.has(entry.id) || conflictIds.has(entry.id)}
              checked={selected.includes(entry.id) && !expiredIds.has(entry.id) && !conflictIds.has(entry.id)}
              onChange={e => setSelected(ids => e.target.checked ? [...ids, entry.id] : ids.filter(id => id !== entry.id))} />
            Include in context preview
          </label>
          <div className="mt-1 flex flex-wrap gap-2">
            <button type="button" className={control} aria-label={'Edit memory ' + entry.subject} onClick={() => edit(entry)}>Edit</button>
            <button type="button" className={control} aria-expanded={confirm?.id === entry.id} aria-label={'Delete memory ' + entry.subject}
              onClick={e => { deleteTrigger.current = e.currentTarget; setConfirm(confirm?.id === entry.id ? undefined : entry); }}>Delete</button>
            {confirm?.id === entry.id && <>
              <button type="button" ref={confirmDelete} className={control} aria-label={'Confirm delete memory ' + entry.subject} onClick={() => remove(confirm)}>Confirm delete</button>
              <button type="button" className={control} onClick={() => { setConfirm(undefined); deleteTrigger.current?.focus(); }}>Keep memory</button>
            </>}
          </div>
        </li>)}
      </ul>}
      <section aria-labelledby={base + '-preview'} className="min-w-0 border-t border-slate-700 pt-3">
        <h4 id={base + '-preview'} className="text-sm font-semibold">Context preview</h4>
        <p className="mt-1 text-sm text-slate-300">Review explicitly selected entries from this project only. The preview does not send them to chat.</p>
        {view.entries.length > 0
          ? <ul aria-label="Selected project context" className="mt-2 grid gap-2 text-sm">
            {view.entries.map(entry => <li className="min-w-0 whitespace-pre-wrap break-words" key={entry.id}><strong>{entry.subject}:</strong> {entry.wording}</li>)}
          </ul>
          : <p className="mt-2 text-sm text-slate-300">No memories selected for preview.</p>}
      </section>
    </div>}
  </section>;
}

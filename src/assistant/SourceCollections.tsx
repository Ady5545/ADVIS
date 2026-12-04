import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Bookmark, ExternalLink } from 'lucide-react';
import {
  addSource, groupSources, makeSource, MAX_SOURCE_LABEL, MAX_SOURCE_NOTES, MAX_SOURCE_TITLE,
  MAX_SOURCE_URL, readSources, removeSource, SOURCE_COLLECTIONS_KEY, type SavedSource,
} from './sourceCollectionModel';

const control = 'min-h-10 rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50';
const input = 'min-h-10 min-w-0 w-full rounded-lg border border-cyan-700 bg-slate-950 px-3 py-2 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const initial = { project: '', collection: '', title: '', url: '', notes: '' };

function messageFor(error: unknown, fallback: string) {
  return error instanceof Error && /^(Enter |Limit notes|Saved sources|Remove an older source)/.test(error.message)
    ? error.message : fallback;
}

export function SourceCollections() {
  const base = useId();
  const titleInput = useRef<HTMLInputElement>(null);
  const removeTrigger = useRef<HTMLButtonElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const [rows, setRows] = useState<SavedSource[]>([]);
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState(initial);
  const [project, setProject] = useState('');
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState('');
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);

  useEffect(() => {
    function reload() {
      try {
        setRows(readSources(window.localStorage));
        setReady(true);
      } catch (error) {
        setReady(false);
        setFeedback({ message: messageFor(error, 'Could not read this browser’s storage. Existing sources were not changed.'), error: true });
      }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === SOURCE_COLLECTIONS_KEY || event.key === null) reload();
    };
    reload();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => { if (confirm) confirmButton.current?.focus(); }, [confirm]);

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    try {
      const id = crypto.randomUUID?.() ??
        Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      const entry = makeSource(draft, id);
      setRows(addSource(window.localStorage, entry));
      setDraft({ ...initial, project: entry.project, collection: entry.collection });
      setProject('');
      setQuery('');
      setFeedback({ message: 'Source saved on this browser.' });
    } catch (error) {
      setFeedback({ message: messageFor(error, 'Could not save to this browser. Your source draft is still here.'), error: true });
    }
  }

  function remove(id: string) {
    if (!ready || confirm !== id) return;
    try {
      setRows(removeSource(window.localStorage, id));
      setConfirm('');
      titleInput.current?.focus();
      setFeedback({ message: 'Source removed.' });
    } catch {
      setFeedback({ message: 'Could not remove the source. Existing data was not changed.', error: true });
    }
  }

  const projects = groupSources(rows);
  const projectFilter = projects.some(group => group.project.toLowerCase() === project) ? project : '';
  const visible = groupSources(rows, projectFilter, query);
  return <section aria-labelledby={base + '-heading'} className="min-w-0 rounded-xl border border-slate-700 p-4">
    <h3 id={base + '-heading'} className="mb-2 flex items-center gap-2 text-base font-semibold">
      <Bookmark size={17} className="text-cyan-300" aria-hidden="true" /> Source collections
    </h3>
    <p className="mb-3 text-sm text-slate-300">Saved in this browser. Project labels group links here; nothing is synced or fetched.</p>
    <form className="grid gap-2" onSubmit={add}>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        {(['project', 'collection'] as const).map(field => <label key={field} className="grid min-w-0 gap-1 text-sm">
          {field === 'project' ? 'Project label' : 'Collection name'}
          <input className={input} required maxLength={MAX_SOURCE_LABEL} value={draft[field]}
            onChange={event => setDraft({ ...draft, [field]: event.target.value })} />
        </label>)}
      </div>
      <label className="grid min-w-0 gap-1 text-sm">Source title
        <input ref={titleInput} className={input} required maxLength={MAX_SOURCE_TITLE} value={draft.title}
          onChange={event => setDraft({ ...draft, title: event.target.value })} />
      </label>
      <label className="grid min-w-0 gap-1 text-sm">Source URL
        <input data-advis-guide-target="source-url" className={input} type="url" required maxLength={MAX_SOURCE_URL} value={draft.url}
          onChange={event => setDraft({ ...draft, url: event.target.value })} />
      </label>
      <label className="grid min-w-0 gap-1 text-sm">Source notes (optional)
        <textarea className={input} maxLength={MAX_SOURCE_NOTES} rows={2} value={draft.notes}
          onChange={event => setDraft({ ...draft, notes: event.target.value })} />
      </label>
      <button data-advis-guide-target="source-save" type="submit" className={control + ' justify-self-start'} disabled={!ready}>Save source</button>
    </form>
    {feedback && <p role={feedback.error ? 'alert' : 'status'} className={'mt-3 text-sm ' + (feedback.error ? 'text-amber-200' : 'text-cyan-100')}>{feedback.message}</p>}
    {ready && rows.length === 0 && <p className="mt-4 text-sm text-slate-300">No sources saved.</p>}
    {rows.length > 0 && <div className="mt-4 grid gap-3 border-t border-slate-700 pt-3">
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm">Filter by project
          <select className={input} value={projectFilter} onChange={event => setProject(event.target.value)}>
            <option value="">All projects</option>
            {projects.map(group => <option key={group.project.toLowerCase()} value={group.project.toLowerCase()}>{group.project}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm">Search saved sources
          <input className={input} type="search" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
      </div>
      {visible.length === 0 && <p className="text-sm text-slate-300">No sources match these filters.</p>}
      {visible.map(group => <div key={group.project.toLowerCase()} className="min-w-0">
        <h4 className="break-words text-sm font-semibold text-slate-100">{group.project}</h4>
        {group.collections.map(collection => <div key={collection.name.toLowerCase()} className="mt-2 min-w-0 border-b border-slate-800 pb-3">
          <h5 className="break-words text-sm font-medium text-cyan-100">{collection.name}</h5>
          <ul className="mt-2 grid gap-3" aria-label={group.project + ': ' + collection.name}>
            {collection.sources.map(entry => <li key={entry.id} className="min-w-0">
              <a href={entry.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
                className="inline-flex max-w-full items-start gap-1 rounded break-words text-sm text-cyan-200 underline focus-visible:outline focus-visible:outline-cyan-300">
                <span className="min-w-0 break-words">{entry.title}<span className="sr-only"> (opens in a new tab)</span></span>
                <ExternalLink size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              </a>
              <p className="break-all text-xs text-slate-300">{entry.url}</p>
              {entry.notes && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-300">{entry.notes}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={control} disabled={!ready} aria-expanded={confirm === entry.id}
                  aria-label={'Remove source ' + entry.title} onClick={event => {
                    removeTrigger.current = event.currentTarget;
                    setConfirm(confirm === entry.id ? '' : entry.id);
                  }}>Remove</button>
                {confirm === entry.id && <>
                  <button ref={confirmButton} type="button" className={control} disabled={!ready}
                    aria-label={'Confirm remove source ' + entry.title} onClick={() => remove(entry.id)}>Confirm remove</button>
                  <button type="button" className={control} onClick={() => { setConfirm(''); removeTrigger.current?.focus(); }}>Keep source</button>
                </>}
              </div>
            </li>)}
          </ul>
        </div>)}
      </div>)}
    </div>}
  </section>;
}

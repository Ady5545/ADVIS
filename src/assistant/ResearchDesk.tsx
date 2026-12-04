import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BookOpen } from 'lucide-react';
import { searchResearch, type ResearchLanguage, type ResearchResult } from './researchDeskModel';

const button = 'min-h-10 rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50';
const input = 'min-h-10 w-full min-w-0 rounded-lg border border-cyan-700 bg-slate-950 px-3 py-2 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function ResearchDesk({ open, draft }: { open: boolean; draft: { query: string } | null }) {
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState<ResearchLanguage>('en');
  const [result, setResult] = useState<ResearchResult | null>(null);
  const [state, setState] = useState<'idle' | 'searching' | 'finished' | 'offline' | 'cancelled' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const current = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!draft) return;
    current.current?.abort();
    current.current = null;
    setQuery(draft.query);
    setResult(null);
    setState('idle');
    setMessage('');
  }, [draft]);

  // Don't leave an in-flight lookup attached to a closed Command Center.
  useEffect(() => {
    if (open) return () => {
      current.current?.abort();
    };
    current.current = null;
    setResult(null);
    setQuery('');
    setState('idle');
    setMessage('');
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!open || current.current) return;
    if (!navigator.onLine) {
      setResult(null);
      setState('offline');
      setMessage('You’re offline. The topic is still here; reconnect to search Wikipedia.');
      return;
    }
    const request = new AbortController();
    current.current = request;
    setResult(null);
    setState('searching');
    setMessage('');
    let timedOut = false;
    const timer = window.setTimeout(() => { timedOut = true; request.abort(); }, 12_000);
    try {
      const response = await searchResearch(query, language, request.signal);
      if (current.current !== request || request.signal.aborted) return;
      setResult(response);
      setState('finished');
    } catch (error) {
      if (current.current !== request || (request.signal.aborted && !timedOut)) return;
      setMessage(timedOut ? 'Wikipedia did not respond in time. You can try again.' :
        error instanceof Error && !(error instanceof TypeError) ? error.message : 'Could not reach Wikipedia. Check the connection and try again.');
      setState('error');
    } finally {
      window.clearTimeout(timer);
      if (current.current === request) current.current = null;
    }
  }

  function cancel() {
    if (!current.current) return;
    const request = current.current;
    current.current = null;
    request.abort();
    setState('cancelled');
    setMessage('Search stopped. Your topic is still here.');
  }

  return <section id="mission-jump-research" tabIndex={-1} aria-labelledby="research-title" className="min-w-0 rounded-xl border border-slate-700 p-4">
    <h3 id="research-title" className="mb-2 flex items-center gap-2 text-base font-semibold">
      <BookOpen size={17} aria-hidden="true" className="text-cyan-300" /> Research Desk
    </h3>
    <p className="mb-3 text-sm text-slate-300">Look up public Wikipedia articles without a model key. Only the topic you submit is sent to Wikipedia. This is an encyclopedia lookup, not a general web search or an AI answer. Topics and results aren’t saved by ADVIS.</p>
    <form onSubmit={submit} className="grid gap-2">
      <label className="grid gap-1 text-sm">Public research topic
        <input className={input} value={query} onChange={e => setQuery(e.target.value)} required minLength={2} maxLength={160} placeholder="e.g., How does a gyroscope work?" />
      </label>
      <label className="grid gap-1 text-sm">Source language
        <select className={input} value={language} onChange={e => setLanguage(e.target.value === 'hi' ? 'hi' : 'en')}>
          <option value="en">English Wikipedia</option>
          <option value="hi">हिन्दी विकिपीडिया</option>
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <button className={button} type="submit" disabled={state === 'searching' || query.trim().length < 2}>Search Wikipedia</button>
        {state === 'searching' && <button className={button} type="button" onClick={cancel}>Cancel search</button>}
      </div>
    </form>
    {state === 'searching' && <p role="status" className="mt-3 text-sm text-cyan-100">Searching Wikipedia…</p>}
    {message && <p role={state === 'error' ? 'alert' : 'status'} className="mt-3 break-words text-sm text-amber-100">{message}</p>}
    {result && <>
      <p role="status" className="mt-3 break-words text-sm text-slate-300">
        {result.hits.length ? result.hits.length + ' sources for' : 'No articles found for'} “{result.query}” · {result.language === 'en' ? 'English Wikipedia' : 'Hindi Wikipedia'}
        {' · Retrieved ' + date.format(result.retrievedAt)}
      </p>
      {result.hits.length > 0 && <ul aria-label="Wikipedia sources" className="mt-2 grid gap-2">
        {result.hits.map(hit => <li key={hit.id} className="min-w-0 border-t border-slate-700 pt-2">
          <a className="break-words text-sm font-semibold text-cyan-100 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
            href={hit.url} target="_blank" rel="noopener noreferrer">{hit.title}</a>
          {hit.excerpt && <p className="mt-1 break-words text-sm text-slate-300">{hit.excerpt}</p>}
        </li>)}
      </ul>}
    </>}
  </section>;
}

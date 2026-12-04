import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FileText } from 'lucide-react';
import {
  makeTemplate, MAX_TEMPLATE_PROMPT, MAX_TEMPLATE_TITLE, readTemplates, removeTemplate,
  saveTemplate, TEMPLATES_KEY, type PromptTemplate,
} from './promptTemplateModel';

const control = 'min-h-10 rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50';
const input = 'min-h-10 min-w-0 w-full rounded-lg border border-cyan-700 bg-slate-950 px-3 py-2 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
type Feedback = { message: string; error?: boolean };
const readFailure = 'Could not read this browser’s storage. Saved templates were not changed.';
function messageFor(error: unknown, fallback: string) {
  return error instanceof Error && /^(Enter |Saved prompt templates|This template changed|Remove a template)/.test(error.message)
    ? error.message : fallback;
}

export function PromptTemplates({ onUse }: { onUse: (text: string) => void }) {
  const baseId = useId();
  const titleInput = useRef<HTMLInputElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const removeTrigger = useRef<HTMLButtonElement>(null);
  const [entries, setEntries] = useState<PromptTemplate[]>([]);
  const [ready, setReady] = useState(false);
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [editing, setEditing] = useState<PromptTemplate>();
  const [confirming, setConfirming] = useState<PromptTemplate>();
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  useEffect(() => {
    function reload() {
      try {
        setEntries(readTemplates(window.localStorage));
        setReady(true);
      } catch (error) {
        setReady(false);
        setFeedback({ message: messageFor(error, readFailure), error: true });
      }
    }
    const onStorage = (event: StorageEvent) => { if (event.key === TEMPLATES_KEY || event.key === null) reload(); };
    reload();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (confirming) confirmButton.current?.focus();
  }, [confirming]);

  function resetForm() {
    setEditing(undefined);
    setTitle('');
    setPrompt('');
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready) return;
    try {
      const id = editing?.id ?? crypto.randomUUID?.() ??
        Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      const entry = makeTemplate(title, prompt, id);
      setEntries(saveTemplate(window.localStorage, entry, editing));
      resetForm();
      setFeedback({ message: 'Template saved on this browser.' });
    } catch (error) {
      const fallback = 'Could not save to this browser. Your template draft is still here.';
      setFeedback({ message: messageFor(error, fallback), error: true });
    }
  }

  function deleteEntry(entry: PromptTemplate) {
    if (!ready) return;
    try {
      setEntries(removeTemplate(window.localStorage, entry));
      setConfirming(undefined);
      if (editing?.id === entry.id) resetForm();
      titleInput.current?.focus();
      setFeedback({ message: 'Template removed.' });
    } catch (error) {
      setFeedback({ message: messageFor(error, 'Could not remove this template. Existing data was not changed.'), error: true });
    }
  }

  return <section aria-labelledby={baseId + '-title'} className="min-w-0 rounded-xl border border-slate-700 p-4">
    <h3 id={baseId + '-title'} className="mb-2 flex items-center gap-2 text-base font-semibold">
      <FileText size={17} aria-hidden="true" className="text-cyan-300" /> Prompt templates
    </h3>
    <p className="mb-3 text-sm text-slate-300">Saved in this browser only. Use a template to add it to your draft without sending it.</p>
    <form onSubmit={save} className="grid gap-2">
      <label htmlFor={baseId + '-name'} className="text-sm">Template name</label>
      <input ref={titleInput} className={input} id={baseId + '-name'} required maxLength={MAX_TEMPLATE_TITLE} value={title} onChange={e => setTitle(e.target.value)} />
      <label htmlFor={baseId + '-prompt'} className="text-sm">Prompt text</label>
      <textarea className={input} id={baseId + '-prompt'} required maxLength={MAX_TEMPLATE_PROMPT} rows={3} value={prompt} onChange={e => setPrompt(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={control} disabled={!ready}>{editing ? 'Save template changes' : 'Save template'}</button>
        {editing && <button type="button" className={control} onClick={() => { resetForm(); setFeedback(null); titleInput.current?.focus(); }}>Cancel editing</button>}
      </div>
    </form>
    {feedback && <p role={feedback.error ? 'alert' : 'status'} className={'mt-3 text-sm ' + (feedback.error ? 'text-amber-200' : 'text-cyan-100')}>{feedback.message}</p>}
    {ready && entries.length === 0 && <p className="mt-4 text-sm text-slate-300">No templates saved.</p>}
    {entries.length > 0 && <ul aria-label="Saved prompt templates" className="mt-4 grid gap-3">
      {entries.map(entry => <li key={entry.id} className="min-w-0 border-t border-slate-700 pt-3">
        <h4 className="break-words text-sm font-semibold text-slate-100">{entry.title}</h4>
        <details className="mt-1 text-sm text-slate-300">
          <summary className="cursor-pointer rounded focus-visible:outline focus-visible:outline-cyan-300">Preview prompt</summary>
          <p className="mt-1 break-words whitespace-pre-wrap">{entry.prompt}</p>
        </details>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={control} disabled={!ready} aria-label={'Use ' + entry.title}
            onClick={() => onUse(entry.prompt)}>Use</button>
          <button type="button" className={control} disabled={!ready} aria-label={'Edit ' + entry.title}
            onClick={() => { setEditing(entry); setTitle(entry.title); setPrompt(entry.prompt); setFeedback(null); titleInput.current?.focus(); }}>Edit</button>
          <button type="button" className={control} disabled={!ready} aria-expanded={confirming?.id === entry.id}
            aria-label={'Remove ' + entry.title} onClick={event => {
              removeTrigger.current = event.currentTarget;
              setConfirming(previous => previous?.id === entry.id ? undefined : entry);
            }}>Remove</button>
          {confirming?.id === entry.id && <>
            <button ref={confirmButton} type="button" className={control} disabled={!ready}
              aria-label={'Confirm remove ' + entry.title} onClick={() => deleteEntry(confirming)}>Confirm remove</button>
            <button type="button" className={control} onClick={() => { setConfirming(undefined); removeTrigger.current?.focus(); }}>Keep template</button>
          </>}
        </div>
      </li>)}
    </ul>}
  </section>;
}

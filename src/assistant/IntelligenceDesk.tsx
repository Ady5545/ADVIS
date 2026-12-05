import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BookOpen, ChevronDown, Cpu, Download, FileText, PenLine } from 'lucide-react';
import { FILE_EVIDENCE_LIMITS, parseEvidenceFile, selectFileEvidence, type EvidenceDocument, type EvidenceSource } from './fileEvidence';
import {
  checkLocalModel, formatIntelligenceExport, generateLocalResponse, readLocalModelStatus,
  type IntelligenceDraft, type IntelligenceLanguage, type IntelligenceMode, type IntelligenceResult,
  type IntelligenceTone, type ModelStatus,
} from './intelligenceDeskModel';

const button = 'advis-control inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm font-medium text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-50';
const field = 'advis-field min-h-11 w-full min-w-0 rounded-lg border border-cyan-700 bg-slate-950 px-3 py-2 text-sm leading-relaxed text-white placeholder:text-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-60';
const emptyPrompts: Record<IntelligenceMode, string> = { answer: '', draft: '', file: '' };
const modeLabels = { answer: 'Ask', draft: 'Write', file: 'Read a file' };
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
type Selection = ReturnType<typeof selectFileEvidence> & { question: string };
type ResultSnapshot = { result: IntelligenceResult; sources: EvidenceSource[]; question: string; original: string };

function downloadText(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function IntelligenceDesk({ open, ownerPaired, requested, draft }: {
  open: boolean; ownerPaired: boolean; requested: boolean; draft: IntelligenceDraft | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<IntelligenceMode>('answer');
  const [prompts, setPrompts] = useState({ ...emptyPrompts });
  const [language, setLanguage] = useState<IntelligenceLanguage>('en');
  const [tone, setTone] = useState<IntelligenceTone>('clear');
  const [status, setStatus] = useState<ModelStatus | null>(null);
  const [model, setModel] = useState('');
  const [modelCheck, setModelCheck] = useState<{ model: string; completion: boolean } | null>(null);
  const [busy, setBusy] = useState<'check' | 'generate' | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [original, setOriginal] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [editedDraft, setEditedDraft] = useState('');
  const [document, setDocument] = useState<EvidenceDocument | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [reading, setReading] = useState(false);
  const [snapshot, setSnapshot] = useState<ResultSnapshot | null>(null);
  const request = useRef<AbortController | null>(null);
  const fileVersion = useRef(0);
  const prompt = prompts[mode];
  const checkedSelection = modelCheck?.model === model ? modelCheck : null;
  const ready = checkedSelection?.completion === true;
  const currentSelection = selection?.question === prompts.file.trim() ? selection : null;

  function stop(message = 'Stopped. Your inputs and reviewed draft are still here.') {
    const active = request.current;
    request.current = null;
    active?.abort();
    setBusy(null);
    if (active) setNotice(message);
  }

  useEffect(() => {
    if (open && (requested || draft)) setExpanded(true);
  }, [open, requested, draft]);

  useEffect(() => {
    if (!draft) return;
    stop();
    setMode(draft.mode);
    setPrompts(previous => ({ ...previous, [draft.mode]: draft.prompt }));
    setSelection(null);
    setSnapshot(null);
    setError('');
    setNotice(draft.truncated ? 'The command exceeded 4,000 characters. Review the shortened request before continuing.' : 'Review your request, then run it when you are ready.');
  }, [draft]);

  useEffect(() => {
    if (!open || !expanded) {
      stop();
      fileVersion.current++;
      setReading(false);
    }
  }, [open, expanded]);

  useEffect(() => () => { request.current?.abort(); fileVersion.current++; }, []);

  useEffect(() => {
    if (ownerPaired) return;
    stop();
    fileVersion.current++;
    setStatus(null); setModel(''); setModelCheck(null); setPrompts({ ...emptyPrompts }); setDocument(null);
    setSelection(null); setSnapshot(null); setOriginal(''); setEditedDraft(''); setDraftTitle('');
    setReading(false);
  }, [ownerPaired]);

  async function checkModels(selection?: string) {
    if (!open || !ownerPaired || request.current) return;
    const active = new AbortController();
    request.current = active;
    setBusy('check'); setError(''); setNotice(''); setModelCheck(null);
    const timeout = window.setTimeout(() => active.abort(), 12_000);
    try {
      let chosen = selection;
      if (selection === undefined) {
        const next = await readLocalModelStatus(active.signal);
        if (request.current !== active || active.signal.aborted) return;
        setStatus(next);
        chosen = next.models.some(item => item.id === model) ? model : next.models[0]?.id ?? '';
      }
      setModel(chosen ?? '');
      if (!chosen) return;
      const completion = await checkLocalModel(chosen, active.signal);
      if (request.current === active && !active.signal.aborted) setModelCheck({ model: chosen, completion });
    } catch (failure) {
      if (request.current !== active) return;
      setError(active.signal.aborted ? 'The model check timed out. Start Ollama on this computer and check again.' : failure instanceof Error ? failure.message : 'Could not check the local model.');
    } finally {
      window.clearTimeout(timeout);
      if (request.current === active) { request.current = null; setBusy(null); }
    }
  }

  async function readFile(file: File) {
    const version = ++fileVersion.current;
    setReading(true); setError(''); setNotice('');
    try {
      if (file.size > FILE_EVIDENCE_LIMITS.maxBytes) throw new Error('Choose a text file no larger than 128 KiB.');
      const parsed = parseEvidenceFile(file.name, new Uint8Array(await file.arrayBuffer()));
      if (fileVersion.current !== version) return;
      setDocument(parsed); setSelection(null); setSnapshot(null);
      setPrompts(previous => ({ ...previous, file: previous.file.trim() ? previous.file : 'Summarize this file' }));
      setNotice('File read in this tab. Preview the excerpts before asking the local model.');
    } catch (failure) {
      if (fileVersion.current === version) setError((failure instanceof Error ? failure.message : 'The file could not be read.') + (document ? ' The previous file is still selected.' : ''));
    } finally { if (fileVersion.current === version) setReading(false); }
  }

  function previewEvidence() {
    if (!document) return;
    setError(''); setNotice('');
    const question = prompts.file.trim();
    const next = selectFileEvidence(document, question);
    setSelection({ ...next, question });
    if (!next.sources.length) setNotice('No matching excerpts found. Try specific words from the file, or ask for a summary.');
  }

  async function generate(event: FormEvent) {
    event.preventDefault();
    if (!open || !ownerPaired || request.current || !ready || !prompt.trim()) return;
    if (mode === 'file' && !currentSelection?.sources.length) {
      setError('Preview matching excerpts before asking about this file.'); return;
    }
    const active = new AbortController();
    request.current = active;
    const sources = mode === 'file' ? currentSelection!.sources : [];
    const sourceText = mode === 'draft' ? original : '';
    const question = prompt.trim();
    setBusy('generate'); setError(''); setNotice('');
    const timeout = window.setTimeout(() => active.abort(), 100_000);
    try {
      const result = await generateLocalResponse({ model, mode, prompt: question, language, tone,
        ...(sourceText.trim() ? { sourceText } : {}),
        ...(mode === 'file' ? { evidence: sources.map(({ id, label, text }) => ({ id, label, text })) } : {}),
      }, active.signal);
      if (request.current !== active || active.signal.aborted) return;
      setSnapshot({ result, sources, question, original: sourceText });
      setNotice(mode === 'draft' ? 'A proposed draft is ready. Review it before moving it into your editor.' : 'Response ready. Review the answer before relying on it.');
    } catch (failure) {
      if (request.current !== active) return;
      setError(active.signal.aborted ? 'The local model took too long. Try a shorter request or a smaller model.' : failure instanceof Error ? failure.message : 'The local model did not finish the request.');
    } finally {
      window.clearTimeout(timeout);
      if (request.current === active) { request.current = null; setBusy(null); }
    }
  }

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setNotice('Copied to clipboard.'); }
    catch { setError('Clipboard access was denied. Use Download, or select and copy the text.'); }
  }

  function clearDesk() {
    stop(''); fileVersion.current++;
    setPrompts({ ...emptyPrompts }); setDocument(null); setSelection(null); setSnapshot(null);
    setOriginal(''); setEditedDraft(''); setDraftTitle(''); setError(''); setReading(false);
    setNotice('Desk cleared. Your original files have not changed.');
  }

  const selectedModel = status?.models.find(item => item.id === model);
  const exportDraft = `${draftTitle.trim() ? '# ' + draftTitle.trim() + '\n\n' : ''}${editedDraft}\n`;

  return <section id="mission-jump-intelligence" tabIndex={-1} aria-labelledby="intelligence-title"
    className="advis-desk mx-4 my-5 min-w-0 rounded-2xl border sm:mx-6">
    <div className="advis-desk-heading flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
      <div className="min-w-0">
        <h3 id="intelligence-title" className="flex items-center gap-2 text-xl font-semibold tracking-tight text-cyan-50"><Cpu size={19} aria-hidden="true" /> Intelligence Desk</h3>
        <p className="mt-1 text-sm text-slate-300">Think, write and read files with a model on your computer.</p>
      </div>
      <button type="button" className={button + ' advis-desk-toggle'} aria-expanded={expanded} aria-controls="intelligence-content" onClick={() => setExpanded(value => !value)}>
        {expanded ? 'Collapse desk' : 'Open desk'} <ChevronDown size={16} aria-hidden="true" className={expanded ? 'rotate-180' : ''} />
      </button>
    </div>
    {expanded && <div id="intelligence-content" className="border-t border-cyan-800/50 p-4 sm:p-5">
      {!ownerPaired ? <div className="space-y-3 text-sm text-slate-200">
        <p>Open the owner setup link printed by your local ADVIS process to use this desk. No model API key is required.</p>
        <p>Run <code>npm run start:private</code> after building ADVIS. Keep Ollama and a downloaded text model on the same computer.</p>
        <p className="text-slate-300">The hosted page cannot connect to your private model or read your files.</p>
      </div> : <>
        <div className="advis-task-tabs mb-5 grid grid-cols-3 gap-1 rounded-xl p-1" role="group" aria-label="Intelligence task">
          {(['answer', 'draft', 'file'] as const).map(item => <button key={item} type="button" className={button + ' min-w-0 px-2'}
            aria-pressed={mode === item} onClick={() => { if (item === mode) return; stop(); fileVersion.current++; setReading(false); setMode(item); setSnapshot(null); setError(''); setNotice(''); }}>
            {item === 'answer' ? <BookOpen size={16} aria-hidden="true" /> : item === 'draft' ? <PenLine size={16} aria-hidden="true" /> : <FileText size={16} aria-hidden="true" />}
            {modeLabels[item]}
          </button>)}
        </div>
        <div className="advis-model-connection mb-5 grid gap-3 rounded-xl border p-3 sm:grid-cols-[1fr_auto] sm:p-4">
          <div className="min-w-0 space-y-2">
            <h4 className="text-sm font-semibold text-cyan-100">Local model connection</h4>
            <p className="max-w-prose text-sm text-slate-300">Your requests go to Ollama on this computer. ADVIS does not switch these requests to a cloud model.</p>
            <p role="status" className="break-words text-sm text-cyan-100">
              {busy === 'check' ? 'Checking local models…' : !status ? 'Connection not checked.' : status.state === 'ready'
                ? `${status.models.length} downloaded ${status.models.length === 1 ? 'model' : 'models'} found.`
                : status.state === 'no_models' ? 'No downloaded local models found. Download a text model in Ollama, then check again.'
                  : status.message || 'Ollama is unavailable. Start it on this computer, then check again.'}
            </p>
            {status && <p className="text-xs text-slate-400">Checked {date.format(status.checkedAt)}</p>}
          </div>
          <button type="button" onClick={() => void checkModels()} disabled={!!busy} className={button + ' self-start'}>Check local models</button>
          {status?.state === 'ready' && <label className="grid min-w-0 gap-1 text-sm sm:col-span-2">Model
            <select aria-label="Model" aria-describedby="advis-model-detail" className={field} value={model} disabled={!!busy} onChange={event => void checkModels(event.target.value)}>
              {status.models.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}
            </select>
            <span id="advis-model-detail" className="text-xs text-slate-400" role="status">
              {busy === 'check' ? 'Checking whether the selected model can generate text…' : checkedSelection
                ? checkedSelection.completion ? 'Text generation supported.' : 'This model cannot generate text. Choose another installed model.'
                : 'Text capability not confirmed. Check local models to retry.'}
              {selectedModel && ` ${(selectedModel.sizeBytes / 1_000_000_000).toFixed(2)} GB on disk.`}
            </span>
          </label>}
          <details className="text-sm text-slate-300 sm:col-span-2"><summary className="cursor-pointer text-cyan-100">Connection help</summary>
            <p className="mt-2 max-w-prose">Use Ollama’s standard local connection with a downloaded model. Cloud models are excluded. A model is never downloaded or started by the Check button.</p>
            <a href="https://docs.ollama.com/quickstart" target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-cyan-200 underline underline-offset-4">Ollama setup guide</a>
          </details>
        </div>


        <form onSubmit={generate} className="grid min-w-0 gap-4">
          {mode === 'file' && <div className="min-w-0 space-y-2">
            <label className="grid gap-1 text-sm">Choose a text file
              <input type="file" className={field + ' file:mr-2 file:text-cyan-100'} accept=".txt,.md,.csv,text/plain,text/markdown,text/csv" disabled={!!busy || reading}
                onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void readFile(file); }} />
            </label>
            <p className="text-xs leading-relaxed text-slate-300">UTF-8 TXT, Markdown or CSV · up to 128 KiB · line references. PDF and spreadsheet interpretation are not available in this slice.</p>
            {reading && <p role="status" className="text-sm text-cyan-100">Reading the selected file in this tab…</p>}
            {document && <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-y border-cyan-800/60 py-3">
              <p className="min-w-0 break-words text-sm"><strong>{document.name}</strong> · {document.lineCount.toLocaleString()} lines</p>
              <button type="button" className={button} disabled={!!busy} onClick={() => { fileVersion.current++; setReading(false); setDocument(null); setSelection(null); setSnapshot(null); setNotice('File removed from this desk.'); }}>Remove file</button>
            </div>}
          </div>}

          <label className="grid min-w-0 gap-1 text-sm">{mode === 'answer' ? 'Your question' : mode === 'draft' ? 'What should ADVIS write or improve?' : 'Question about this file'}
            <textarea className={field + ' min-h-28 resize-y'} value={prompt} maxLength={4000} required disabled={!!busy}
              placeholder={mode === 'answer' ? 'Explain how a gyroscope keeps its orientation.' : mode === 'draft' ? 'Write a clear project update for my team.' : 'What are the next steps, and who owns them?'}
              onChange={event => { setPrompts(previous => ({ ...previous, [mode]: event.target.value })); if (mode === 'file') setSelection(null); }} />
          </label>
          {mode === 'draft' && <label className="grid gap-1 text-sm">Original text to improve (optional)
            <textarea className={field + ' min-h-28 resize-y'} value={original} maxLength={12000} disabled={!!busy} onChange={event => setOriginal(event.target.value)} placeholder="Paste a draft here. It stays unchanged when a new version is generated." />
          </label>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1 text-sm">Response language
              <select className={field} value={language} disabled={!!busy} onChange={event => setLanguage(event.target.value as IntelligenceLanguage)}>
                <option value="en">English</option><option value="hi">हिन्दी</option><option value="hinglish">Hinglish</option>
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-sm">Tone
              <select className={field} value={tone} disabled={!!busy} onChange={event => setTone(event.target.value as IntelligenceTone)}>
                <option value="clear">Clear and direct</option><option value="formal">Formal</option><option value="friendly">Friendly</option>
              </select>
            </label>
          </div>

          {mode === 'file' && <>
            <button type="button" className={button + ' justify-self-start'} disabled={!document || !prompt.trim() || !!busy || reading} onClick={previewEvidence}>Preview matching excerpts</button>
            {currentSelection && currentSelection.sources.length > 0 && <div className="min-w-0">
              <p role="status" className="mb-2 text-sm text-slate-300">{currentSelection.sources.length} {currentSelection.sources.length === 1 ? 'excerpt' : 'excerpts'} selected{currentSelection.partial ? ' · Partial coverage: the rest of the file will not be sent.' : ' · These excerpts cover the file.'} Only these excerpts and your question go to the local model.</p>
              <ul aria-label="Selected file evidence" className="grid gap-2">
                {currentSelection.sources.map(source => <li key={source.id} className="min-w-0 border-t border-cyan-800/60 pt-2">
                  <details><summary className="cursor-pointer break-words text-sm font-medium text-cyan-100">[{source.id}] {source.label}</summary>
                    <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-200">{source.text}</pre>
                  </details>
                </li>)}
              </ul>
            </div>}
          </>}

          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className={button + ' advis-primary'} disabled={!ready || !!busy || !prompt.trim() || reading || (mode === 'file' && !currentSelection?.sources.length)}>
              {busy === 'generate' ? 'Generating locally…' : mode === 'draft' ? 'Generate proposed draft' : mode === 'file' ? 'Answer from these excerpts' : 'Ask local model'}
            </button>
            {busy && <button type="button" className={button} onClick={() => stop()}>Stop</button>}
          </div>
          {!ready && <p className="text-sm text-slate-300">Check local models and select one to generate. You can still preview a file or edit a draft here.</p>}
        </form>

        {busy === 'generate' && <p role="status" className="mt-4 text-sm text-cyan-100">Waiting for {model}. Loading a model can take a moment. Stop remains available.</p>}
        {error && <p role="alert" className="mt-4 break-words text-sm text-amber-200">{error}</p>}
        {notice && <p role="status" className="mt-4 break-words text-sm text-cyan-100">{notice}</p>}

        {snapshot && snapshot.result.mode === mode && <section className="advis-intelligence-result mt-6 min-w-0 rounded-xl border p-4 sm:p-5" aria-labelledby="intelligence-result-title">
          <h4 id="intelligence-result-title" className="text-base font-semibold text-cyan-100">{mode === 'draft' ? 'Proposed draft' : 'Local model response'}</h4>
          <p className="mt-1 break-words text-xs text-slate-300">{snapshot.result.model} · {date.format(snapshot.result.generatedAt)}</p>
          <p className="mt-3 break-words text-sm text-slate-300">Request: {snapshot.question}</p>
          <pre className="mt-4 max-w-prose whitespace-pre-wrap break-words font-sans text-[15px] leading-7 text-slate-100">{snapshot.result.text}</pre>
          {snapshot.result.citations.length > 0 && <div className="mt-5">
            <h5 className="font-semibold text-cyan-100">Source references</h5>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">These quotes occur in your selected excerpts. Review whether they support the answer; matching a quote does not prove the model’s interpretation.</p>
            <ul className="mt-3 grid gap-4" aria-label="Answer source references">
              {snapshot.result.citations.map(citation => <li key={citation.id} className="min-w-0">
                <p className="break-words text-sm font-medium text-cyan-100">[{citation.id}] {snapshot.sources.find(source => source.id === citation.id)?.label}</p>
                <blockquote className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200">“{citation.quote}”</blockquote>
              </li>)}
            </ul>
          </div>}
          {mode === 'draft' && snapshot.original && <details className="mt-4 text-sm"><summary className="cursor-pointer text-cyan-100">Compare with original</summary>
            <pre className="mt-2 whitespace-pre-wrap break-words font-sans leading-relaxed text-slate-300">{snapshot.original}</pre>
          </details>}
          <div className="mt-4 flex flex-wrap gap-2">
            {mode === 'draft' ? <button type="button" className={button} onClick={() => { setEditedDraft(snapshot.result.text); setNotice('Draft moved to the editor. Review and edit before copying or downloading.'); }}>{editedDraft ? 'Replace editor with this draft' : 'Use this draft in editor'}</button>
              : <><button type="button" className={button} onClick={() => void copy(formatIntelligenceExport(snapshot.result, snapshot.sources))}>Copy answer with sources</button>
                <button type="button" className={button} onClick={() => downloadText(formatIntelligenceExport(snapshot.result, snapshot.sources), 'advis-answer.md')}><Download size={16} aria-hidden="true" /> Download answer</button></>}
          </div>
          {mode === 'answer' && <p className="mt-3 text-xs text-slate-300">This model response has no live web research or automatic memory context. Use Research Desk when you need public sources.</p>}
        </section>}

        {mode === 'draft' && <section className="mt-6 grid min-w-0 gap-3 border-t border-cyan-700 pt-5" aria-labelledby="draft-editor-title">
          <h4 id="draft-editor-title" className="text-base font-semibold text-cyan-100">Your reviewed draft</h4>
          <p className="text-sm text-slate-300">Edit freely. Generating another proposal leaves this editor intact.</p>
          <label className="grid gap-1 text-sm">Title (optional)<input className={field} value={draftTitle} maxLength={140} onChange={event => setDraftTitle(event.target.value)} /></label>
          <label className="grid gap-1 text-sm">Draft text<textarea className={field + ' min-h-48 resize-y'} value={editedDraft} maxLength={24000} onChange={event => setEditedDraft(event.target.value)} placeholder="Use a proposed draft above, or write directly here." /></label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={!editedDraft.trim()} onClick={() => void copy(exportDraft)}>Copy reviewed draft</button>
            <button type="button" className={button} disabled={!editedDraft.trim()} onClick={() => downloadText(exportDraft, 'advis-draft.md')}><Download size={16} aria-hidden="true" /> Download draft</button>
            <button type="button" className={button} disabled={!editedDraft.trim() || !!busy || editedDraft.length > 12000} onClick={() => { setOriginal(editedDraft); setNotice('The editor text is now the original for your next revision.'); }}>Use editor as original</button>
          </div>
          <p className="text-xs text-slate-300">Copy and download only. ADVIS does not send this draft or overwrite the original.</p>
        </section>}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-cyan-800/60 pt-4">
          <p className="max-w-prose text-xs leading-relaxed text-slate-300">This desk stays in this tab’s memory until you reload, lock, or clear it. Copy or download work you want to keep. Closing the desk stops requests.</p>
          <button type="button" className={button} disabled={!!busy} onClick={clearDesk}>Clear desk</button>
        </div>
      </>}
    </div>}
  </section>;
}

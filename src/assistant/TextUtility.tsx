import { useId, useRef, useState } from 'react';
import { Clipboard } from 'lucide-react';
import { formatPastedText, MAX_TEXT_LENGTH, TEXT_FORMATS, type TextFormat } from './textUtilityModel';

const field = 'min-w-0 w-full rounded-lg border border-cyan-700 bg-slate-950 px-3 py-2 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const button = 'min-h-10 rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50';

export function TextUtility({ onUse }: { onUse: (text: string) => void }) {
  const id = useId();
  const [source, setSource] = useState('');
  const [format, setFormat] = useState<TextFormat>('normalize-spacing');
  const [feedback, setFeedback] = useState('');
  const [copying, setCopying] = useState(false);
  const revision = useRef(0);
  const tooLong = source.length > MAX_TEXT_LENGTH;
  const output = tooLong ? '' : formatPastedText(source, format);

  function resetFeedback() {
    revision.current++;
    setFeedback('');
  }

  async function copyResult() {
    if (!output || copying) return;
    const requestRevision = revision.current;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(output);
      if (requestRevision === revision.current) setFeedback('Result copied.');
    } catch {
      if (requestRevision === revision.current) setFeedback('Could not copy. Select the result to copy it manually.');
    } finally {
      setCopying(false);
    }
  }

  return <section aria-labelledby={id + '-title'} className="min-w-0 rounded-xl border border-slate-700 p-4">
    <h3 id={id + '-title'} className="mb-2 flex items-center gap-2 text-base font-semibold">
      <Clipboard size={17} aria-hidden="true" className="text-cyan-300" /> Text utility
    </h3>
    <p id={id + '-help'} className="mb-3 text-sm text-slate-300">
      Paste text to format it in this panel. The utility doesn’t read your clipboard or send text.
    </p>
    <div className="grid gap-2">
      <label htmlFor={id + '-source'} className="text-sm">Paste text</label>
      <textarea id={id + '-source'} rows={4} className={field} value={source}
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
        aria-describedby={id + '-help'} aria-invalid={tooLong}
        onChange={event => { setSource(event.target.value); resetFeedback(); }} />
      <label htmlFor={id + '-format'} className="text-sm">Formatting</label>
      <select id={id + '-format'} className={field} value={format} onChange={event => {
        const option = TEXT_FORMATS.find(item => item.value === event.target.value);
        if (option) { setFormat(option.value); resetFeedback(); }
      }}>
        {TEXT_FORMATS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
      <label htmlFor={id + '-result'} className="text-sm">Result</label>
      <textarea id={id + '-result'} rows={4} className={field} value={output} readOnly spellCheck={false} />
      <p role="status" className="text-sm text-slate-300">
        {tooLong ? 'Text is over 20,000 characters. Shorten it to generate a result.' :
          feedback || (source.trim() && !output && format === 'extract-bullets' ? 'No list items found.' : '')}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={!output || copying} onClick={copyResult}>Copy result</button>
        <button type="button" className={button} disabled={!output} onClick={() => onUse(output)}>Use in draft</button>
        <button type="button" className={button} disabled={!source} onClick={() => { setSource(''); resetFeedback(); }}>Clear text</button>
      </div>
    </div>
  </section>;
}

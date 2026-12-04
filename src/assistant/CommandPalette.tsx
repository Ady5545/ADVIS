import './missionMotion.css';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUpRight, Pin, Search, X } from 'lucide-react';
import { PIN_KEY, readPins, searchCommands, togglePin, type CommandId } from './commandPaletteModel';

const button = 'inline-flex min-h-10 items-center rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:opacity-50';
const pinFailure = 'Pins could not be saved in this browser.';

export function CommandPalette({ open, onClose, onCommand }: {
  open: boolean;
  onClose: () => void;
  onCommand: (id: CommandId) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [pins, setPins] = useState<CommandId[]>([]);
  const [pinError, setPinError] = useState('');
  const [activeId, setActiveId] = useState<CommandId | null>(null);
  const results = searchCommands(query, pins);
  const active = results.find(command => command.id === activeId) ?? results[0];

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      setQuery('');
      setActiveId(null);
      element.showModal();
      field.current?.focus();
    } else if (!open && element.open) {
      element.close();
    }
  }, [open]);

  useEffect(() => {
    function sync() {
      try {
        setPins(readPins(window.localStorage));
        setPinError('');
      } catch { setPinError('Saved pins could not be read in this browser.'); }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === PIN_KEY || event.key === null) sync();
    }
    sync();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  function select(id: CommandId) {
    close();
    onCommand(id);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active) select(active.id);
  }

  function selectWithArrow(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') || !results.length) return;
    event.preventDefault();
    const current = results.findIndex(command => command.id === active?.id);
    const change = event.key === 'ArrowDown' ? 1 : -1;
    const next = results[(current + change + results.length) % results.length];
    setActiveId(next.id);
    dialog.current?.querySelector<HTMLElement>('[data-command-result="' + next.id + '"]')
      ?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }

  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); close(); }} onKeyDown={event => {
    // Inline search consumes Escape to clear nonempty text on some browsers.
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }} aria-labelledby="command-palette-title" data-advis-motion-panel="palette"
    className="advis-sheet fixed m-auto max-h-[90dvh] w-[min(94vw,34rem)] max-w-none overflow-y-auto p-4 sm:p-5">
    <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h2 id="command-palette-title" className="advis-sheet-title">Command palette</h2>
      <button type="button" className={button} onClick={close} aria-label="Close command palette">
        <X size={17} aria-hidden="true" />
      </button>
    </header>
    <form onSubmit={submit}>
      <label htmlFor="command-palette-search" className="mb-1 block text-sm text-slate-200">Find a page or tool</label>
      <div className="flex items-stretch gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-cyan-300" />
          <input ref={field} id="command-palette-search" type="search" value={query}
            onChange={event => { setQuery(event.target.value); setActiveId(null); }} onKeyDown={selectWithArrow}
            autoComplete="off" spellCheck={false} placeholder="Try stopwatch"
            aria-controls="command-palette-results" aria-describedby="command-palette-keys"
            className="min-h-10 w-full min-w-0 rounded-lg border border-cyan-700 bg-slate-950 py-2 pl-9 pr-2 text-sm text-white placeholder:text-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300" />
        </div>
        <button type="submit" className={button} disabled={!active} aria-label="Open selected command">Open</button>
      </div>
    </form>
    <p id="command-palette-keys" className="advis-palette-keys mt-2 text-xs">
      <kbd>↑</kbd><kbd>↓</kbd> Select <span aria-hidden="true">·</span> <kbd>Enter</kbd> Open
    </p>
    {pinError && <p role="status" className="advis-mission-reveal mt-3 text-sm text-amber-200">{pinError}</p>}
    <p role="status" className="sr-only">{active
      ? results.length + (results.length === 1 ? ' result. ' : ' results. ') + 'Selected: ' + active.label
      : 'No matching commands.'}</p>
    {results.length === 0 && <p className="mt-4 text-sm text-slate-300">No matching commands.</p>}
    <ul id="command-palette-results" aria-label="Navigation commands" className="advis-palette-results mt-4 grid gap-1.5">
      {results.map(command => {
        const pinned = pins.includes(command.id);
        const selected = command.id === active?.id;
        return <li key={command.id} data-command-result={command.id} className="advis-palette-row flex min-w-0 items-stretch gap-2">
            <button type="button" className={button + ' advis-palette-result min-w-0 flex-1 justify-between gap-2 text-left'}
              aria-current={selected ? 'true' : undefined} onFocus={() => setActiveId(command.id)}
              onClick={() => select(command.id)}>
              <span className="min-w-0 break-words">{command.label}</span>
              <ArrowUpRight size={15} aria-hidden="true" className="advis-palette-direction shrink-0" />
            </button>
            <button type="button" className={button + ' advis-palette-pin shrink-0'}
              onFocus={() => setActiveId(command.id)}
              aria-label={`Pin ${command.label}`} aria-pressed={pinned}
              title={pinned ? `Unpin ${command.label}` : `Pin ${command.label}`}
              onClick={() => {
                try {
                  setPins(togglePin(window.localStorage, command.id));
                  setPinError('');
                } catch { setPinError(pinFailure); }
              }}>
              <Pin size={16} aria-hidden="true" />
            </button>
          </li>;
      })}
    </ul>
  </dialog>;
}

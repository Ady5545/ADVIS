import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Pin, Search, X } from 'lucide-react';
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
  const results = searchCommands(query, pins);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      setQuery('');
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
    if (results[0]) select(results[0].id);
  }

  function handleKeys(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.nativeEvent.isComposing || event.defaultPrevented) return;
    // Search inputs use Escape to clear text in some browsers.
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const buttons = Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>('[data-command-result]') ?? []);
    if (!buttons.length) return;
    const current = buttons.findIndex(button => button === event.target);
    if (event.target === field.current && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      buttons[event.key === 'ArrowDown' ? 0 : buttons.length - 1].focus();
    } else if (current >= 0) {
      event.preventDefault();
      if (event.key === 'ArrowUp' && current === 0) field.current?.focus();
      else if (event.key === 'ArrowDown' && current === buttons.length - 1) field.current?.focus();
      else {
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
          : current + (event.key === 'ArrowDown' ? 1 : -1);
        buttons[next].focus();
      }
    }
  }

  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); close(); }} onKeyDown={handleKeys} aria-labelledby="command-palette-title"
    className="fixed m-auto max-h-[90dvh] w-[min(94vw,30rem)] max-w-none overflow-y-auto rounded-2xl border border-cyan-500/50 bg-slate-950 p-4 text-slate-100 shadow-2xl backdrop:bg-black/70 sm:p-5">
    <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h2 id="command-palette-title" className="text-xl font-semibold tracking-tight text-cyan-100">Command palette</h2>
      <button type="button" className={button} onClick={close} aria-label="Close command palette">
        <X size={17} aria-hidden="true" />
      </button>
    </header>
    <form onSubmit={submit}>
      <label htmlFor="command-palette-search" className="mb-1 block text-sm text-slate-200">Find a page or tool</label>
      <div className="flex items-stretch gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-cyan-300" />
          <input ref={field} id="command-palette-search" type="search" value={query} onChange={event => setQuery(event.target.value)}
            autoComplete="off" spellCheck={false} placeholder="Try stopwatch"
            className="min-h-10 w-full min-w-0 rounded-lg border border-cyan-700 bg-slate-950 py-2 pl-9 pr-2 text-sm text-white placeholder:text-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300" />
        </div>
        <button type="submit" className={button} disabled={results.length === 0} aria-label="Open best matching command">Open</button>
      </div>
    </form>
    <p className="mt-2 text-xs text-slate-400">Use ↑ and ↓ to browse. Enter opens a command.</p>
    {pinError && <p role="status" className="mt-3 text-sm text-amber-200">{pinError}</p>}
    {results.length === 0 ? <p role="status" className="mt-4 text-sm text-slate-300">No matching commands.</p> :
      <ul aria-label="Navigation commands" className="mt-4 grid gap-1.5">
        {results.map(command => {
          const pinned = pins.includes(command.id);
          return <li key={command.id} className="flex min-w-0 items-center gap-2">
            <button type="button" data-command-result className={button + ' min-w-0 flex-1 break-words text-left'}
              onClick={() => select(command.id)}>{command.label}</button>
            <button type="button" className={button + ' shrink-0 aria-pressed:border-cyan-200 aria-pressed:bg-cyan-900'}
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
      </ul>}
  </dialog>;
}

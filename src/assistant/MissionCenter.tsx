import { WorkspaceMemory } from './WorkspaceMemory';
import { useEffect, useReducer, useRef, useState, type FormEvent } from 'react';
import { Bell, Radio, Monitor, X } from 'lucide-react';
import { LocalTimers } from './LocalTimers';
import { DecisionJournal } from './DecisionJournal';
import { SchedulerInbox } from './SchedulerInbox';
import { PromptTemplates } from './PromptTemplates';
import { CalendarPreview } from './CalendarPreview';
import { DailyBrief } from './DailyBrief';
import { ResearchDesk } from './ResearchDesk';
import { IntelligenceDesk } from './IntelligenceDesk';
import type { IntelligenceDraft } from './intelligenceDeskModel';
import { SourceCollections } from './SourceCollections';
import { TextUtility } from './TextUtility';
import { JarvisGuidePanel } from './JarvisGuidePanel';
import { JarvisTargetPointer } from './JarvisTargetPointer';
import { GUIDES, guideReducer, initialGuideState, type GuideAction, type GuideId } from './jarvisGuideModel';
import {
  completeReminder, createReminder, describeBriefing, dueReminders, parseBriefing, parseLocalTime,
  readReminders, snoozeReminder, writeReminders, REMINDER_KEY,
  type Briefing, type Reminder, type ReminderProposal, type Repeat,
} from './missionModel';

const control = 'advis-control min-h-11 rounded-lg border border-cyan-400/40 bg-cyan-950/30 px-3 py-2 text-sm text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const input = 'advis-field min-h-10 w-full rounded-lg border border-cyan-700 bg-slate-950 px-3 py-2 text-sm text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300';
const date = (value: string | number) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

const repeatLabel = (repeat: Repeat) => typeof repeat === 'object' ? 'Every ' + repeat.everyDays + ' days' :
  ({ daily: 'Daily', weekdays: 'Weekdays', monthly: 'Monthly' })[repeat];

export function MissionCenter({ open, onOpen, onClose, onDevices, reminderDraft, onUseDraft, section, guideRequest, researchDraft, intelligenceDraft, ownerPaired, recallDraft, pairingError, onLock, layoutSettings }: {
  open: boolean; onOpen: () => void; onClose: () => void; onDevices: () => void;
  reminderDraft: (ReminderProposal & { request: string }) | null;
  onUseDraft: (text: string) => void;
  section: string | null;
  guideRequest: { id: GuideId | null } | null;
  researchDraft: { query: string } | null;
  intelligenceDraft: IntelligenceDraft | null;
  ownerPaired: boolean;
  recallDraft: { wording: string } | null;
  pairingError?: string;
  onLock: () => void;
  layoutSettings: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [guidance, guideDispatch] = useReducer(guideReducer, initialGuideState);
  const currentGuideTarget = guidance.current && !guidance.paused
    ? GUIDES[guidance.current].steps[guidance.index]?.target ?? null : null;
  useEffect(() => {
    if (!open) { guideDispatch({ type: 'stop' }); return; }
    if (guideRequest?.id) guideDispatch({ type: 'start', id: guideRequest.id });
  }, [open, guideRequest]);

  function showGuideTarget(targetId: string) {
    const root = dialog.current;
    if (!root?.open) return false;
    const matches = [...root.querySelectorAll<HTMLElement>('[data-advis-guide-target]')]
      .filter(node => node.getAttribute('data-advis-guide-target') === targetId);
    const target = matches.length === 1 ? matches[0] : null;
    if (!target || !target.getClientRects().length || target.closest('[aria-hidden=true], [hidden], [inert]')) return false;
    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    // Focus is the only interaction. Nothing can click or submit a target.
    if (!target.matches(':disabled, [aria-disabled=true]')) target.focus({ preventScroll: true });
    const bounds = target.getBoundingClientRect();
    const center = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    return center === target || !!(center && target.contains(center));
  }
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const voiceSource = useRef<'guide' | 'briefing' | null>(null);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [ready, setReady] = useState(false);
  const [reminderError, setReminderError] = useState('');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [repeat, setRepeat] = useState<'once' | 'custom' | 'daily' | 'weekdays' | 'monthly'>('once');
  const [days, setDays] = useState('2');
  const [request, setRequest] = useState('');
  const [proposalNotice, setProposalNotice] = useState('');

  useEffect(() => {
    if (!reminderDraft) return;
    setTitle(reminderDraft.title);
    setDue(reminderDraft.due);
    setRepeat('once');
    setRequest(reminderDraft.request);
    setReminderError('');
    setProposalNotice(reminderDraft.note ?? 'Check the details below, then confirm. Nothing has been saved yet.');
  }, [reminderDraft]);
  const [briefRequest, setBriefRequest] = useState<{ mode: 'today' | 'wrap' } | null>(null);
  const [calendarRevision, invalidateCalendar] = useReducer((revision: number) => revision + 1, 0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { if (!ownerPaired) { setBriefRequest(null); stopSpeech(); } }, [ownerPaired]);
  const [brief, setBrief] = useState<Briefing | null>(null);
  const [briefError, setBriefError] = useState('');
  const [speaking, setSpeaking] = useState<'guide' | 'briefing' | null>(null);
  const speechAvailable = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

  function stopSpeech() {
    if (!utterance.current) return;
    utterance.current = null;
    voiceSource.current = null;
    window.speechSynthesis.cancel();
    setSpeaking(null);
  }
  function speak(source: 'guide' | 'briefing', words: string) {
    if (!speechAvailable) return;
    const wasReading = voiceSource.current === source;
    stopSpeech();
    if (wasReading) return;
    const voice = new SpeechSynthesisUtterance(words);
    voice.onend = voice.onerror = () => {
      if (utterance.current !== voice) return;
      utterance.current = null;
      voiceSource.current = null;
      setSpeaking(null);
    };
    utterance.current = voice;
    voiceSource.current = source;
    setSpeaking(source);
    try { window.speechSynthesis.speak(voice); }
    catch { stopSpeech(); }
  }

  function dispatchGuide(action: GuideAction) {
    if (voiceSource.current === 'guide' && ['previous', 'next', 'pause', 'stop'].includes(action.type)) stopSpeech();
    guideDispatch(action);
  }

  useEffect(() => {
    const el = dialog.current;
    if (open && el && !el.open) el.showModal();
    if (!open && el?.open) el.close();
    if (!open) stopSpeech();
  }, [open]);
  useEffect(() => {
    if (!open || !dialog.current) return;
    const briefMode = section === 'brief-today' ? 'today' : section === 'brief-wrap' ? 'wrap' : null;
    if (briefMode) setBriefRequest({ mode: briefMode });
    const target = section ? document.getElementById('mission-jump-' + (briefMode ? 'daily' : section)) : null;
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    } else dialog.current.scrollTop = 0;
  }, [open, section]);

  useEffect(() => {
    function read() {
      try {
        setReminders(readReminders(window.localStorage));
        setReady(true);
        setReminderError('');
      } catch {
        setReady(false);
        setReminderError('Browser storage could not be read. Existing reminders were not changed.');
      }
    }
    const sync = (event: StorageEvent) => { if (event.key === REMINDER_KEY || event.key === null) read(); };
    const tick = () => setNow(Date.now());
    read();
    const timer = window.setInterval(tick, 1000);
    window.addEventListener('focus', tick);
    window.addEventListener('storage', sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      window.removeEventListener('storage', sync);
      if (utterance.current) {
        utterance.current = null;
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function editReminders(change: (items: Reminder[]) => Reminder[]) {
    try {
      const storage = window.localStorage;
      const next = change(readReminders(storage));
      writeReminders(storage, next);
      setReminders(next);
      setReminderError('');
      return true;
    } catch (err) {
      setReminderError(err instanceof Error && /^(?:Remove an old|Could not calculate|Only a pending)/.test(err.message) ? err.message : 'Could not save to this browser.');
      return false;
    }
  }

  function add(e: FormEvent) {
    e.preventDefault();
    try {
      const rule = repeat === 'once' ? undefined : repeat === 'custom' ? { everyDays: Number(days) } : repeat;
      const item = createReminder(title, parseLocalTime(due), Date.now(), crypto.randomUUID(), rule, request);
      if (editReminders(items => [...items, item])) {
        setTitle('');
        setDue('');
        setRepeat('once');
        setRequest('');
        setProposalNotice('');
        setNow(Date.now());
      }
    } catch (err) { setReminderError(err instanceof Error ? err.message : 'This reminder could not be added.'); }
  }

  const dueItems = dueReminders(reminders, now);
  const summary = brief && describeBriefing(brief, now);
  const itemOrder = [...reminders].sort((a, b) => Number(a.handledAt !== null) - Number(b.handledAt !== null) || a.dueAt - b.dueAt);
  return <>
    {!open && dueItems.length > 0 && <button type="button" onClick={onOpen}
      className="advis-reminder-alert fixed right-3 top-28 z-30 flex min-h-11 items-center gap-2 rounded-lg border border-amber-300/50 bg-slate-950 px-3 py-2 text-sm text-amber-100 lg:top-16">
      <Bell size={15} aria-hidden="true" /> {dueItems.length === 1 ? '1 reminder due' : dueItems.length + ' reminders due'}
    </button>}
    <dialog ref={dialog} onClose={onClose} onCancel={event => {
      if (guidance.current || guidance.queue.length) {
        event.preventDefault();
        dispatchGuide({ type: 'stop' });
      }
    }} aria-labelledby="mission-title"
      className="advis-mission custom-scrollbar fixed m-auto max-h-[92dvh] w-[min(96vw,64rem)] max-w-none overflow-auto rounded-2xl border p-0 text-slate-100 shadow-2xl backdrop:bg-black/75">
      <div className="advis-mission-heading border-b px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="mission-title" className="m-0 text-2xl font-semibold tracking-tight text-cyan-50 sm:text-[28px]">Command Center</h2>
            <p className="mt-1 text-sm text-slate-300">Local intelligence, research and your everyday tools.</p>
          </div>
          <button type="button" aria-label="Close Command Center" onClick={onClose} className={control}><X size={18} /></button>
        </div>
      </div>
      <IntelligenceDesk open={open} ownerPaired={ownerPaired} requested={section === 'intelligence'} draft={intelligenceDraft} />
      <JarvisGuidePanel state={guidance} dispatch={dispatchGuide} onShowTarget={showGuideTarget}
        reading={speaking === 'guide'} onReadStep={speechAvailable ? text => speak('guide', text) : undefined} />
      <JarvisTargetPointer rootRef={dialog} target={open ? currentGuideTarget : null} />
      <div className="advis-tool-grid grid gap-4 p-4 sm:gap-5 sm:p-6 md:grid-cols-2">
        <section id="mission-jump-reminders" tabIndex={-1} aria-labelledby="mission-reminders" className="min-w-0 rounded-xl border border-slate-700 p-4">
          <h3 id="mission-reminders" className="mb-2 flex items-center gap-2 text-base font-semibold"><Bell size={17} className="text-cyan-300" /> Reminders</h3>
          <p className="mb-3 text-sm text-slate-300">Saved in this browser. Overdue reminders appear when you reopen ADVIS; no background notifications yet.</p>
          <form onSubmit={add} className="grid gap-2">
            {proposalNotice && <p role="status" className="rounded-lg border border-cyan-700 px-3 py-2 text-sm text-cyan-100">{proposalNotice}</p>}
            <label className="text-sm" htmlFor="mission-reminder-title">Reminder</label>
            <input data-advis-guide-target="reminder-title" className={input} id="mission-reminder-title" value={title} onChange={e => setTitle(e.target.value)} required maxLength={140} placeholder="Check Admission Pitara" />
            <label className="text-sm" htmlFor="mission-reminder-time">When (device time)</label>
            <input data-advis-guide-target="reminder-time" className={input} id="mission-reminder-time" type="datetime-local" value={due} onChange={e => setDue(e.target.value)} required />
            <label className="text-sm" htmlFor="mission-reminder-repeat">Repeat</label>
            <select className={input} id="mission-reminder-repeat" value={repeat} onChange={e => setRepeat(e.target.value as typeof repeat)}>
              <option value="once">Does not repeat</option><option value="daily">Daily</option>
              <option value="weekdays">Weekdays</option><option value="monthly">Monthly</option>
              <option value="custom">Every N days</option>
            </select>
            {repeat === 'custom' && <>
              <label className="text-sm" htmlFor="mission-repeat-days">Days between reminders</label>
              <input className={input} id="mission-repeat-days" value={days} onChange={e => setDays(e.target.value)} type="number" min="1" max="365" required />
            </>}
            {repeat !== 'once' && <p className="text-xs text-slate-300">After you mark an occurrence done, ADVIS schedules the next one using this device’s calendar. Missed occurrences don’t pile up.</p>}
            <div className="flex flex-wrap gap-2">
              <button data-advis-guide-target="reminder-submit" type="submit" className={control} disabled={!ready}>{request ? 'Confirm reminder' : 'Add reminder'}</button>
              {request && <button type="button" className={control} onClick={() => { setTitle(''); setDue(''); setRepeat('once'); setRequest(''); setProposalNotice(''); setReminderError(''); }}>Discard draft</button>}
            </div>
          </form>
          {reminderError && <p role="alert" className="mt-2 text-sm text-amber-200">{reminderError}</p>}
          {itemOrder.length === 0 ? <p className="mt-4 text-sm text-slate-400">No reminders saved.</p> : <ul aria-label="Saved reminders" className="mt-4 grid gap-2">
            {itemOrder.map(item => <li key={item.id} className="grid gap-2 border-t border-slate-700 pt-2">
              <span className="break-words text-sm font-medium">{item.title}</span>
              <span className="text-xs text-slate-300">{date(item.dueAt)} · {item.handledAt !== null ? 'Done' : item.dueAt <= now ? 'Due' : 'Scheduled'}{item.repeat && ' · ' + repeatLabel(item.repeat)}</span>
              {item.request && <details className="text-xs text-slate-300"><summary className="cursor-pointer">Original request</summary><p className="mt-1 break-words">{item.request}</p></details>}
              <div className="flex flex-wrap gap-2">
                {item.handledAt === null && <button type="button" className={control} onClick={() => editReminders(items => items.map(row => row.id === item.id ? completeReminder(row, Date.now()) : row))}>Mark done</button>}
                {item.handledAt === null && item.dueAt <= now && <button type="button" className={control}
                  onClick={() => editReminders(items => items.map(row => row.id === item.id ? snoozeReminder(row, Date.now(), 10) : row))}>Snooze 10 min</button>}
                <button type="button" className={control} aria-label={'Remove ' + item.title} onClick={() => editReminders(items => items.filter(row => row.id !== item.id))}>Remove</button>
              </div>
            </li>)}
          </ul>}
        </section>
        <div className="grid min-w-0 content-start gap-5">
          <div id="mission-jump-inbox" tabIndex={-1}><SchedulerInbox key={ownerPaired ? 'paired' : 'locked'} open={open} ownerPaired={ownerPaired} onBrief={mode => {
            setBriefRequest({ mode });
            document.getElementById('mission-jump-daily')?.focus();
          }} /></div>
          <section aria-labelledby="owner-workspace-title" className="min-w-0 rounded-xl border border-slate-700 p-4">
            <h3 id="owner-workspace-title" className="mb-2 text-base font-semibold">Owner workspace</h3>
            <p className="mb-3 text-sm text-slate-300">{ownerPaired ? 'This tab is paired to the local ADVIS process.' : 'This tab is not paired. Use the local terminal’s one-time setup link to unlock owner data.'}</p>
            {pairingError && <p role="alert" className="mb-3 text-sm text-amber-200">{pairingError}</p>}
            <div className="flex flex-wrap gap-2">
              <a className={control} href="/?mode=private" target="_blank" rel="noopener noreferrer">Private scratchpad</a>
              <a className={control} href="/?mode=guest" target="_blank" rel="noopener noreferrer">Guest scratchpad</a>
              {ownerPaired && <button type="button" className={control} onClick={onLock}>Lock owner workspace</button>}
            </div>
          </section>
          {ownerPaired && <div id="mission-jump-memory" tabIndex={-1}><WorkspaceMemory recallDraft={recallDraft} /></div>}
          {layoutSettings}
          <div id="mission-jump-calendar" tabIndex={-1}>
            {ownerPaired ? <CalendarPreview now={now} onChange={() => { setBriefRequest(null); invalidateCalendar(); stopSpeech(); }} />
              : <p className="text-sm text-slate-300">Pair the local owner tab to import a calendar.</p>}
          </div>
          <div id="mission-jump-daily" tabIndex={-1}><DailyBrief key={String(ownerPaired) + calendarRevision}
            ownerPaired={ownerPaired} request={briefRequest}
            onSpeak={speechAvailable ? text => speak('briefing', text) : undefined}
            speaking={speaking === 'briefing'} /></div>
          <div id="mission-jump-timers" tabIndex={-1}><LocalTimers now={now} /></div>
          <div id="mission-jump-templates" tabIndex={-1}><PromptTemplates onUse={onUseDraft} /></div>
          <div id="mission-jump-decisions" tabIndex={-1}><DecisionJournal /></div>
          <TextUtility onUse={onUseDraft} />
          <ResearchDesk open={open} draft={researchDraft} />
          <SourceCollections />
          <section id="mission-jump-briefing" tabIndex={-1} aria-labelledby="mission-traffic" className="rounded-xl border border-slate-700 p-4">
            <h3 id="mission-traffic" className="mb-2 flex items-center gap-2 text-base font-semibold"><Radio size={17} className="text-cyan-300" /> Admission Pitara</h3>
            <p className="mb-3 text-sm text-slate-300">Import an aggregate report to read or hear a briefing. This does not connect to a live feed or upload your file.</p>
            <label htmlFor="mission-traffic-file" className="block text-sm">Import traffic JSON</label>
            <input id="mission-traffic-file" className={input + ' mt-1 file:mr-2 file:text-cyan-100'} type="file" accept=".json,application/json" onChange={async event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (!file) return;
              try {
                if (file.size > 32000) throw new Error('This aggregate report must be smaller than 32 kB.');
                stopSpeech();
                setBrief(parseBriefing(await file.text()));
                setBriefError('');
              } catch (err) {
                setBriefError((err instanceof Error ? err.message : 'The report could not be imported.') + (brief ? ' The previous report is still shown.' : ''));
              }
            }} />
            {briefError && <p role="alert" className="mt-2 text-sm text-amber-200">{briefError}</p>}
            {brief && summary && <div className="mt-4 rounded-lg border border-cyan-800 bg-cyan-950/20 p-3 text-sm">
              <p className="font-semibold"><span className="mr-2 text-2xl text-cyan-200">{brief.count.toLocaleString()}</span>{summary.metric}</p>
              <p className="mt-1 text-slate-300 break-words">Source: {brief.source}</p>
              <p className="text-slate-300">{date(brief.windowStart)} to {date(brief.windowEnd)}</p>
              <p className="text-slate-300">Observed {date(brief.observedAt)} · Imported snapshot{summary.stale ? ' · Stale' : ''}</p>
              {summary.comparison && <p className="mt-2">{summary.comparison}</p>}
              {speechAvailable && <button type="button" className={control + ' mt-3'} onClick={() => speak('briefing', summary.spoken)}>
                {speaking === 'briefing' ? 'Stop briefing' : 'Read briefing aloud'}
              </button>}
            </div>}
          </section>
          <section aria-labelledby="mission-devices" className="rounded-xl border border-slate-700 p-4">
            <h3 id="mission-devices" className="mb-2 flex items-center gap-2 text-base font-semibold"><Monitor size={17} className="text-cyan-300" /> My devices</h3>
            <p data-advis-guide-target="devices-setup" tabIndex={-1} className="mb-3 text-sm text-slate-300">Open your private device list. A laptop needs the installed companion and permission to share its display.</p>
            <button data-advis-guide-target="devices-open" type="button" className={control} onClick={onDevices}>Open Devices</button>
          </section>
        </div>
      </div>
    </dialog>
  </>;
}

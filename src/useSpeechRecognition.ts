import { useEffect, useRef, useState } from 'react';
import { wakeCommand, type VoiceLanguage } from './assistant/voiceModel';

type CaptureMode = 'off' | 'manual' | 'wake';
export type VoiceCaptureStatus =
  'unavailable' | 'off' | 'starting' | 'listening' | 'armed' | 'awaiting-command' | 'paused' | 'offline' | 'error';
type NativeResult = { isFinal: boolean; 0?: { transcript: string } };
type NativeResults = { resultIndex: number; results: ArrayLike<NativeResult> };
type NativeRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: NativeResults) => void) | null;
};
type NativeConstructor = new () => NativeRecognition;
type NativeWindow = Window & { SpeechRecognition?: NativeConstructor; webkitSpeechRecognition?: NativeConstructor };
type CaptureSession = { recognizer: NativeRecognition; running: boolean };
const WAIT_FOR_RELEASE_MS = 650;
const WAIT_FOR_START_MS = 15000;
const MANUAL_LIMIT_MS = 12000;
const WAKE_WINDOW_MS = 8000;

// The browser exposes one recognition locale; mixed-language accuracy depends on its engine.
export const captureLocale = (language: VoiceLanguage) => language === 'en-IN' ? 'en-IN' as const : 'hi-IN' as const;

export function capturedWords(event: NativeResults) {
  const words: string[] = [];
  for (let i = Math.max(0, event.resultIndex); i < event.results.length; i++) {
    const result = event.results[i];
    const transcript = result?.isFinal && result[0]?.transcript.trim();
    if (transcript) words.push(transcript);
  }
  return words.join(' ');
}

export function captureFailure(code: string): { status: 'error' | 'offline'; message: string } {
  const reasons: Record<string, string> = {
    'not-allowed': 'Microphone permission denied.',
    'service-not-allowed': 'This browser is blocking its speech recognition service.',
    'audio-capture': 'The microphone is unavailable.',
    'language-not-supported': 'This browser does not support the selected recognition language.',
    'network': 'The speech recognition service is offline or cannot be reached.',
    'no-speech': 'No speech was detected.',
    'start-timeout': 'The browser did not start the microphone.',
    'start-failed': 'Voice capture could not start.',
    'capture-failed': 'Voice capture ended unexpectedly.',
  };
  return {
    status: code === 'network' ? 'offline' : 'error',
    message: (Object.prototype.hasOwnProperty.call(reasons, code) ? reasons[code] : reasons['capture-failed']) + ' Your draft is still here.',
  };
}

export function useSpeechRecognition(
  canListen: boolean,
  language: VoiceLanguage,
  onTranscript: (text: string) => void,
) {
  const native = typeof window === 'undefined' ? undefined : window as NativeWindow;
  const ctor = native?.SpeechRecognition || native?.webkitSpeechRecognition;
  const [mode, setMode] = useState<CaptureMode>('off');
  const [phase, setPhase] = useState<VoiceCaptureStatus>('off');
  const [error, setError] = useState('');
  const sessionRef = useRef<CaptureSession | null>(null);
  const releaseRef = useRef<Promise<void> | null>(null);
  const requestedMode = useRef<CaptureMode>('off');
  const allowed = useRef(canListen);
  const transcript = useRef(onTranscript);
  allowed.current = canListen;
  transcript.current = onTranscript;

  function release(session: CaptureSession) {
    if (sessionRef.current !== session) return;
    sessionRef.current = null;
    const { recognizer } = session;
    recognizer.onstart = recognizer.onresult = recognizer.onerror = null;
    recognizer.onend = null;
    // Switching modes can otherwise try to start while the browser still owns the old mic.
    if (!session.running) return;
    let resolve!: () => void;
    const pending = new Promise<void>(done => { resolve = done; });
    releaseRef.current = pending;
    const finish = () => {
      window.clearTimeout(watchdog);
      recognizer.onend = null;
      if (releaseRef.current === pending) releaseRef.current = null;
      resolve();
    };
    const watchdog = window.setTimeout(finish, WAIT_FOR_RELEASE_MS);
    recognizer.onend = finish;
    try { recognizer.abort(); } catch { finish(); }
  }

  function setCaptureMode(next: CaptureMode) {
    requestedMode.current = next;
    if (sessionRef.current) release(sessionRef.current);
    setMode(next);
  }

  function stop() {
    setCaptureMode('off');
    setPhase('off');
  }

  function select(next: 'manual' | 'wake') {
    if (requestedMode.current === next) { stop(); return; }
    if (!ctor) {
      setError('Voice capture is unavailable here. You can still type.');
      return;
    }
    if (document.hidden) return;
    setError('');
    setPhase('starting');
    setCaptureMode(next);
  }

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) stop(); };
    const onOffline = () => {
      const wasCapturing = requestedMode.current !== 'off';
      stop();
      if (wasCapturing) {
        const failure = captureFailure('network');
        setPhase(failure.status);
        setError(failure.message);
      }
    };
    const onOnline = () => {
      setPhase(current => current === 'offline' ? 'off' : current);
      setError(current => current === captureFailure('network').message ? '' : current);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  useEffect(() => {
    if (!ctor || !canListen || mode === 'off' || requestedMode.current !== mode) return;
    if (document.hidden) { stop(); return; }
    let recognizer: NativeRecognition;
    function report(code: string) {
      const failure = captureFailure(code);
      setCaptureMode('off');
      setError(failure.message);
      setPhase(failure.status);
    }
    try {
      recognizer = new ctor();
      recognizer.continuous = mode === 'wake';
      recognizer.interimResults = false;
      recognizer.lang = captureLocale(language);
    } catch { report('start-failed'); return; }

    const session = { recognizer, running: false };
    sessionRef.current = session;
    let awaiting = false;
    let received = false;
    let didStart = false;
    let clock: number | undefined;
    let retry: number | undefined;
    let wakeTimeout: number | undefined;
    const current = () => sessionRef.current === session && requestedMode.current === mode &&
      allowed.current && !document.hidden;
    function start() {
      if (!current()) return;
      if (releaseRef.current) { void releaseRef.current.then(start); return; }
      setPhase('starting');
      received = false;
      didStart = false;
      session.running = true;
      clock = window.setTimeout(() => { if (current()) report('start-timeout'); }, WAIT_FOR_START_MS);
      try { recognizer.start(); }
      catch {
        session.running = false;
        if (current()) report('start-failed');
      }
    }
    recognizer.onstart = () => {
      if (!current()) return;
      didStart = true;
      window.clearTimeout(clock);
      setPhase(mode === 'manual' ? 'listening' : awaiting ? 'awaiting-command' : 'armed');
      if (mode === 'manual') {
        clock = window.setTimeout(() => { if (current()) report('no-speech'); }, MANUAL_LIMIT_MS);
      }
    };
    recognizer.onresult = event => {
      if (!current() || received) return;
      const words = capturedWords(event);
      if (!words) return;
      const command = mode === 'manual' || awaiting ? words : wakeCommand(words);
      if (command === null) return;
      if (command === '') {
        awaiting = true;
        setPhase('awaiting-command');
        window.clearTimeout(wakeTimeout);
        wakeTimeout = window.setTimeout(() => {
          awaiting = false;
          if (current() && didStart && session.running) setPhase('armed');
        }, WAKE_WINDOW_MS);
        return;
      }
      received = true;
      awaiting = false;
      window.clearTimeout(wakeTimeout);
      transcript.current(command);
      // Both modes only stage text. Never submit a recognized utterance.
      if (mode === 'manual') { stop(); return; }
      setPhase('armed');
      window.clearTimeout(clock);
      clock = window.setTimeout(() => { if (current()) report('capture-failed'); }, WAIT_FOR_START_MS);
      try { recognizer.stop(); } catch { report('capture-failed'); }
    };
    recognizer.onerror = event => {
      if (!current() || (event.error === 'no-speech' && mode === 'wake')) return;
      report(event.error);
    };
    recognizer.onend = () => {
      session.running = false;
      window.clearTimeout(clock);
      if (!current()) return;
      if (!didStart) { report('start-failed'); return; }
      if (mode === 'manual') { report('no-speech'); return; }
      setPhase('starting');
      retry = window.setTimeout(start, 500);
    };
    start();
    return () => {
      window.clearTimeout(clock);
      window.clearTimeout(retry);
      window.clearTimeout(wakeTimeout);
      release(session);
    };
  }, [ctor, canListen, language, mode]);

  const supported = Boolean(ctor);
  const status: VoiceCaptureStatus = !supported ? 'unavailable' : !canListen && mode !== 'off' ? 'paused' : phase;
  return {
    mode,
    active: status === 'listening' || status === 'armed' || status === 'awaiting-command',
    awake: status === 'awaiting-command',
    error, select, stop, status, supported, recognitionLanguage: captureLocale(language),
  };
}

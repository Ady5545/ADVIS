import { useEffect, useRef, useState } from 'react';
import { wakeCommand, type VoiceLanguage } from './assistant/voiceModel';

export function useSpeechRecognition(
  canListen: boolean,
  language: VoiceLanguage,
  onTranscript: (text: string) => void,
) {
  const ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const [mode, setMode] = useState<'off' | 'manual' | 'wake'>('off');
  const [active, setActive] = useState(false);
  const [awake, setAwake] = useState(false);
  const [error, setError] = useState('');
  const recognition = useRef<any>(null);
  const transcriptRef = useRef(onTranscript);
  transcriptRef.current = onTranscript;

  function stop() {
    const current = recognition.current;
    recognition.current = null;
    if (current) {
      current.onstart = current.onend = current.onerror = current.onresult = null;
      try { current.abort(); } catch { /* already stopped */ }
    }
    setMode('off');
    setActive(false);
    setAwake(false);
  }

  function select(next: 'manual' | 'wake') {
    if (mode === next) { stop(); return; }
    if (!ctor) { setError('Voice capture is unavailable here. You can still type.'); return; }
    stop();
    setError('');
    setMode(next);
  }

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    setActive(false);
    setAwake(false);
    if (!ctor || !canListen || mode === 'off') return;
    let disposed = false;
    let awaiting = false;
    let received = false;
    let retry: number | undefined;
    let timeout: number | undefined;
    let wakeTimeout: number | undefined;
    let current: any;
    try { current = new ctor(); }
    catch { setError('Voice capture is unavailable here. You can still type.'); stop(); return; }
    recognition.current = current;
    current.continuous = mode === 'wake';
    current.interimResults = false;
    // Recognition exposes one locale. Mixed mode uses Hindi recognition; TTS can switch by script.
    current.lang = language === 'en-IN' ? 'en-IN' : 'hi-IN';
    const start = () => {
      if (disposed) return;
      try { current.start(); }
      catch { setError('Voice capture could not start. Your draft is still here.'); stop(); }
    };
    current.onstart = () => setActive(true);
    current.onresult = (event: any) => {
      if (received) return;
      let words = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) words += ' ' + event.results[i][0].transcript;
      }
      words = words.trim();
      if (!words) return;
      const command = mode === 'manual' || awaiting ? words : wakeCommand(words);
      if (command === null) return;
      if (!command) {
        awaiting = true;
        setAwake(true);
        window.clearTimeout(wakeTimeout);
        wakeTimeout = window.setTimeout(() => { awaiting = false; setAwake(false); }, 8000);
        return;
      }
      transcriptRef.current(command);
      awaiting = false;
      setAwake(false);
      received = true;
      // End this capture. Wake mode can remain armed but never submits the draft.
      if (mode === 'manual') stop();
      else try { current.stop(); } catch { stop(); }
    };
    current.onerror = (event: any) => {
      if (event.error === 'no-speech' && mode === 'wake') return;
      setError(event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Microphone permission denied. Your draft is still here.'
        : 'Voice capture ended. Your draft is still here.');
      stop();
    };
    current.onend = () => {
      setActive(false);
      if (mode === 'manual') { stop(); return; }
      received = false;
      retry = window.setTimeout(start, 500);
    };
    if (document.hidden) stop();
    else start();
    if (mode === 'manual') timeout = window.setTimeout(stop, 12000);
    return () => {
      disposed = true;
      window.clearTimeout(retry);
      window.clearTimeout(timeout);
      window.clearTimeout(wakeTimeout);
      current.onstart = current.onend = current.onerror = current.onresult = null;
      if (recognition.current === current) {
        recognition.current = null;
        try { current.abort(); } catch { /* already stopped */ }
      }
    };
  }, [ctor, canListen, language, mode]);

  return { mode, active: canListen && active, awake: canListen && awake, error, select, stop };
}

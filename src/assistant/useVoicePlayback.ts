import { useEffect, useRef, useState } from 'react';
import { speechSegments, type VoicePreferences } from './voiceModel';

export function useVoicePlayback() {
  const [pending, setPending] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);

  const stop = () => stopRef.current?.();
  useEffect(() => () => stopRef.current?.(), []);

  function play(text: string, prefs: VoicePreferences, rate: number) {
    stop();
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) return;
    const segments = speechSegments(text, prefs);
    if (!segments.length) return;
    let timer: number | undefined;
    let current: SpeechSynthesisUtterance | null = null;
    let index = 0;
    const finish = (cancel: boolean) => {
      if (stopRef.current !== stopThis) return;
      stopRef.current = null;
      window.clearTimeout(timer);
      if (cancel) synth.cancel();
      current = null;
      setPending(false);
      setSpeaking(false);
      window.dispatchEvent(new CustomEvent('advis-speech-end'));
    };
    const stopThis = () => finish(true);
    stopRef.current = stopThis;
    setPending(true);
    const next = () => {
      if (stopRef.current !== stopThis) return;
      if (index === segments.length) { finish(false); return; }
      const segment = segments[index++];
      const u = new SpeechSynthesisUtterance(segment.text);
      current = u;
      u.rate = rate;
      u.pitch = 0.95;
      const voices = synth.getVoices();
      const voice = voices.find(v => v.lang.toLowerCase() === segment.lang.toLowerCase())
        ?? voices.find(v => v.lang.split('-')[0] === segment.lang.split('-')[0]);
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? segment.lang;
      u.onstart = () => {
        if (stopRef.current !== stopThis || current !== u) return;
        window.clearTimeout(timer);
        setSpeaking(true);
        if (index === 1) window.dispatchEvent(new CustomEvent('advis-speech-start'));
        timer = window.setTimeout(stopThis, Math.max(10000, segment.text.length * 170));
      };
      u.onend = () => {
        if (stopRef.current !== stopThis || current !== u) return;
        window.clearTimeout(timer);
        next();
      };
      u.onerror = () => { if (current === u) finish(false); };
      timer = window.setTimeout(stopThis, 4000);
      try {
        if (synth.paused) synth.resume();
        synth.speak(u);
      } catch { finish(true); }
    };
    next();
  }

  return { pending, speaking, stop, play };
}

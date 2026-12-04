import React, { useState, useRef, useEffect } from 'react';
import { Command, Mic, Send, Paperclip, Settings, Square, X } from 'lucide-react';
import { SystemState } from './App';
import { coreStatusText, type CoreStatus } from './useCoreStatus';

import { HandTrackingData } from './useHandTracking';
import type { useSpeechRecognition } from './useSpeechRecognition';
import { BUTLER_TONES, validButlerTone } from './assistant/butlerPersona.mjs';
import { pronunciationPreviewText, recognitionLocale, type AnswerLength, type VoiceLanguage, type VoicePreferences } from './assistant/voiceModel';

export function InputArea({ onSend, systemState, coreStatus, onOpenMissionCenter, onOpenPalette, draft: input, setDraft: setInput, voice, voicePrefs, setVoicePrefs, onStopSpeech, speechPending, speechError, quiet, onToggleQuiet, canPreviewSpeech, onPreviewSpeech, setView, handTracking }: {
  onSend: (text: string, file?: {name: string, content: string, isImage?: boolean, mimeType?: string} | null) => void, 
  systemState: SystemState,
  coreStatus: CoreStatus,
  onOpenMissionCenter: () => void,
  onOpenPalette: () => void,
  draft: string,
  setDraft: (text: string) => void,
  voice: ReturnType<typeof useSpeechRecognition>,
  voicePrefs: VoicePreferences,
  setVoicePrefs: (prefs: VoicePreferences) => void,
  onStopSpeech: () => void,
  speechPending: boolean,
  speechError: string,
  quiet: boolean,
  onToggleQuiet: () => void,
  canPreviewSpeech: boolean,
  onPreviewSpeech: () => void,
  setView: (v: string) => void,
  handTracking?: HandTrackingData
}) {
  const [attachedFile, setAttachedFile] = useState<{name: string, content: string, isImage?: boolean, mimeType?: string} | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    function focusCommand(e: KeyboardEvent) {
      if (e.key !== '/' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, button, a, [contenteditable]')) return;
      if (textInputRef.current?.disabled || textInputRef.current?.closest('[inert]') || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      textInputRef.current?.focus();
    }
    window.addEventListener('keydown', focusCommand);
    return () => window.removeEventListener('keydown', focusCommand);
  }, []);

  const handleSend = () => {
    const finalMessage = input.trim();
    if (!busy && (finalMessage || attachedFile)) {
      onSend(finalMessage, attachedFile);
      setInput('');
      setAttachedFile(null);
    }
  };

  const busy = systemState === 'THINKING' || systemState === 'SEARCHING' || systemState === 'ANALYZING';
  const toggleMic = () => {
    onStopSpeech();
    voice.select('manual');
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      if (file.type.startsWith('image/')) {
        reader.onload = (event) => {
          setAttachedFile({
            name: file.name,
            content: event.target?.result as string,
            isImage: true,
            mimeType: file.type
          });
        };
        reader.readAsDataURL(file);
      } else {
        reader.onload = (event) => {
          setAttachedFile({
            name: file.name,
            content: event.target?.result as string || '',
            isImage: false,
            mimeType: file.type
          });
        };
        reader.readAsText(file);
      }
    }
    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="absolute bottom-2 md:bottom-8 left-1/2 -translate-x-1/2 w-full max-w-2xl px-2 md:px-4 pointer-events-auto flex flex-col gap-2 z-20">
      {attachedFile && (
        <div className="self-start flex items-center gap-2 bg-cyan-950/60 border border-cyan-500/50 rounded-lg px-3 py-1 text-xs font-mono text-cyan-300">
          <Paperclip size={12} />
          <span>{attachedFile.name}</span>
          <button type="button" aria-label="Remove attachment" onClick={() => setAttachedFile(null)} className="hover:text-red-400 ml-2">
            <X size={14} />
          </button>
        </div>
      )}
      <div className="relative group">
        <div className="absolute -inset-1 bg-gradient-to-r from-cyan-500/20 via-cyan-400/10 to-cyan-500/20 rounded-xl blur opacity-50 group-hover:opacity-75 transition duration-500"></div>
        <div className="relative flex items-center gap-2 bg-black/60 backdrop-blur-xl border border-cyan-500/30 rounded-xl p-2 shadow-[0_0_30px_rgba(0,255,255,0.1)]">
          
          <button 
            onClick={() => fileInputRef.current?.click()}
            type="button"
            aria-label="Attach a file"
            className="p-3 text-cyan-400/50 hover:text-cyan-400 transition-colors"
          >
            <Paperclip size={20} />
          </button>
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileSelect} 
            className="hidden" 
            accept=".txt,.md,.json,.csv,.js,.ts,.html,.css,image/*"
          />
          
          <textarea
            id="advis-command-draft"
            rows={1}
            ref={textInputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSend();
              }
            }}
            aria-label="Ask ADVIS"
            placeholder="Ask ADVIS…"
            className="max-h-28 min-w-0 flex-1 resize-none overflow-y-auto bg-transparent border-none outline-none [field-sizing:content] text-cyan-50 placeholder-cyan-500/30 tracking-widest text-sm font-mono"
          />
          
          <div className="relative flex items-center justify-center">
            <button 
              onClick={toggleMic}
            type="button"
            aria-label={voice.mode === 'manual' ? 'Stop microphone' : 'Start dictation'}
              disabled={busy}
              aria-pressed={voice.mode === 'manual'}
              className={`relative z-10 p-3 rounded-lg transition-all duration-300 ${
                systemState === 'LISTENING' 
                  ? 'bg-cyan-500/20 text-cyan-400 shadow-[0_0_15px_rgba(0,255,255,0.5)] animate-pulse' 
                  : 'text-cyan-400/50 hover:text-cyan-400 hover:bg-cyan-500/10'
              }`}
            >
              <Mic size={20} />
            </button>
          </div>

          {speechPending && <button type="button" aria-label="Stop speech" aria-keyshortcuts="Escape" title="Stop speech (Escape)" onClick={onStopSpeech} className="rounded-lg p-3 text-cyan-100 hover:bg-cyan-500/20 focus-visible:outline">
            <Square size={18} />
          </button>}
          <button
            onClick={handleSend}
            type="button"
            aria-label="Send command"
            disabled={(!input.trim() && !attachedFile) || busy}
            className="p-3 bg-cyan-500/20 text-cyan-400 rounded-lg hover:bg-cyan-500/40 hover:shadow-[0_0_15px_rgba(0,255,255,0.5)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send size={20} />
          </button>
          
        </div>
      </div>
      
      {voice.error && <p role="alert" className="px-2 text-xs text-amber-200">{voice.error}</p>}
      {speechError && <p role="status" className="px-2 text-xs text-amber-200">{speechError}</p>}
      <div className="flex flex-wrap items-center gap-2 px-2 text-xs text-cyan-100">
        <button type="button" aria-pressed={voice.mode === 'wake'} disabled={busy && voice.mode !== 'wake'}
          title="Foreground only. Your browser may process audio online. ADVIS prepares a draft and never sends it automatically."
          className="rounded border border-cyan-400/40 px-2 py-1 hover:bg-cyan-500/20 focus-visible:outline disabled:opacity-60"
          onClick={() => { onStopSpeech(); voice.select('wake'); }}>
          Wake word: {voice.mode === 'wake' ? 'On' : 'Off'}
        </button>
        {!voice.supported && !voice.error && <span className="text-amber-100">Dictation unavailable in this browser.</span>}
        {voice.mode !== 'off' && voice.status !== 'listening' && <span role="status">{
          voice.status === 'armed' ? 'Mic active: say “Hey ADVIS”'
            : voice.status === 'awaiting-command' ? 'Mic active: say your draft'
            : voice.status === 'starting' ? 'Starting microphone…' : voice.status === 'paused' ? 'Microphone paused' : ''
        }</span>}
        <details>
          <summary className="cursor-pointer rounded px-2 py-1 focus-visible:outline">Voice settings</summary>
          <div className="absolute bottom-full left-2 z-20 mb-2 grid max-h-[55dvh] w-[min(16rem,85vw)] gap-2 overflow-auto rounded-lg border border-cyan-400/50 bg-slate-950 p-3 shadow-lg">
            <label>Reply language<select aria-label="Language" className="mt-1 w-full rounded bg-slate-900 p-1" value={voicePrefs.language}
               onChange={e => { voice.stop(); onStopSpeech(); setVoicePrefs({ ...voicePrefs, language: e.target.value as VoiceLanguage }); }}>
              <option value="en-IN">English</option><option value="hi-IN">हिन्दी</option><option value="mixed">English + हिन्दी</option>
            </select></label>
            <label>Dictation language<select aria-label="Dictation language" className="mt-1 w-full rounded bg-slate-900 p-1"
              value={voicePrefs.recognitionLanguage ?? 'auto'} onChange={e => {
                voice.stop();
                const value = e.target.value;
                setVoicePrefs({ ...voicePrefs, recognitionLanguage: value === 'en-IN' || value === 'hi-IN' ? value : undefined });
              }}>
              <option value="auto">Match reply ({recognitionLocale(voicePrefs)})</option>
              <option value="en-IN">English (India)</option><option value="hi-IN">हिन्दी (भारत)</option>
            </select></label>
            <label>Butler tone<select className="mt-1 w-full rounded bg-slate-900 p-1" value={voicePrefs.tone ?? 'dry'}
              onChange={e => {
                const tone = e.target.value;
                if (validButlerTone(tone)) { onStopSpeech(); setVoicePrefs({ ...voicePrefs, tone }); }
              }}>
              {BUTLER_TONES.map(tone => <option key={tone.value} value={tone.value}>{tone.label}</option>)}
            </select></label>
            {voicePrefs.tone === 'adaptive' && <p className="text-cyan-200/80">
              Uses the words in each message or dictation transcript, not how your voice sounds. If the tone is unclear, ADVIS stays direct.
            </p>}
            <label>Answer length<select aria-label="Answer length" className="mt-1 w-full rounded bg-slate-900 p-1" value={voicePrefs.length}
               onChange={e => setVoicePrefs({ ...voicePrefs, length: e.target.value as AnswerLength })}>
              <option value="short">Short</option><option value="normal">Normal</option><option value="detailed">Detailed</option>
            </select></label>
            <label>Pronunciations<textarea aria-label="Pronunciations" rows={2} maxLength={1500} placeholder="ADVIS=Ad-viss" className="mt-1 w-full rounded bg-slate-900 p-1" value={voicePrefs.pronunciations}
              onChange={e => setVoicePrefs({ ...voicePrefs, pronunciations: e.target.value })} /></label>
            <button type="button" disabled={!canPreviewSpeech || !pronunciationPreviewText(voicePrefs) || busy}
              className="rounded border border-cyan-400/40 px-2 py-1 text-left disabled:opacity-50" onClick={onPreviewSpeech}>
              Preview pronunciation
            </button>
            <p className="text-cyan-200/80">One term=spoken form per line. Dictation uses one browser locale, may process audio online, and never sends your draft.</p>
          </div>
        </details>
        <button type="button" aria-pressed={quiet} aria-label="Quiet layout" onClick={onToggleQuiet}
          className="rounded border border-cyan-400/40 px-2 py-1 hover:bg-cyan-500/20 focus-visible:outline">
          Quiet layout: {quiet ? 'On' : 'Off'}
        </button>
      </div>
            <div className="flex justify-between items-center mt-2 px-2">
        <div className="flex min-w-0 flex-wrap gap-2 text-[10px] font-mono tracking-wider items-center sm:gap-4">
          <span role="status" className={coreStatus === 'configured' ? "text-cyan-200" : "text-amber-300"}>{coreStatusText[coreStatus]}</span>
          <div role="status" className="flex items-center gap-2 border border-cyan-500/30 px-2 py-1 rounded bg-black/40">
             {speechPending && systemState !== 'SPEAKING' && <span className="text-cyan-100">STARTING SPEECH…</span>}
             {!speechPending && systemState === 'ONLINE' && <><div className="w-1.5 h-1.5 rounded-full bg-cyan-500/50 animate-pulse"></div><span className="text-cyan-500/70">IDLE</span></>}
             {systemState === 'LISTENING' && <><div className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(0,255,255,0.8)] animate-pulse"></div><span className="text-cyan-400 font-bold">LISTENING...</span></>}
             {systemState === 'THINKING' && <><div className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-bounce"></div><span className="text-orange-400">THINKING...</span></>}
             {systemState === 'SEARCHING' && <><div className="w-1.5 h-1.5 rounded-full bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.8)] animate-pulse"></div><span className="text-blue-400 font-bold">SEARCHING...</span></>}
             {systemState === 'ANALYZING' && <><div className="w-1.5 h-1.5 rounded-full bg-purple-400 shadow-[0_0_8px_rgba(192,132,252,0.8)] animate-pulse"></div><span className="text-purple-400 font-bold">ANALYZING VISUAL DATA...</span></>}
             {systemState === 'SPEAKING' && <><div className="w-1.5 h-1.5 rounded-full bg-cyan-300 animate-pulse"></div><span className="text-cyan-300">SPEAKING...</span></>}
             {systemState === 'OFFLINE' && <span className="text-amber-200">OFFLINE</span>}
             {systemState === 'ERROR' && <><div className="w-1.5 h-1.5 rounded-full bg-red-500"></div><span className="text-red-500">ERROR</span></>}
             {systemState === 'BOOTING' && <><div className="w-1.5 h-1.5 rounded-full bg-cyan-800"></div><span className="text-cyan-800">BOOTING...</span></>}
             {systemState === 'CONNECTING' && <><div className="w-1.5 h-1.5 rounded-full bg-cyan-800"></div><span className="text-cyan-800">CONNECTING...</span></>}
          </div>
          {handTracking && handTracking.state !== 'OFF' && (
            <div className="flex items-center gap-2 border border-cyan-500/30 px-2 py-1 rounded bg-black/40">
              {handTracking.state === 'SEARCHING' && <><div className="w-1.5 h-1.5 rounded-full bg-cyan-600 animate-pulse"></div><span className="text-cyan-600">VISION: SEARCHING</span></>}
              {handTracking.state === 'TRACKING' && (
                <>
                  <div className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(0,255,255,0.8)]"></div>
                  <span className="text-cyan-400 font-bold">
                    {handTracking.gesture === 'FIST' ? 'CONTROL LOCKED' : (handTracking.gesture === 'NONE' ? 'VISION ACTIVE' : 'INTERACTION ACTIVE')}
                  </span>
                </>
              )}
              {handTracking.state === 'LOST' && <><div className="w-1.5 h-1.5 rounded-full bg-red-900"></div><span className="text-red-900">VISION: LOST</span></>}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={onOpenMissionCenter} className="min-h-9 rounded-md border border-cyan-400/40 px-2.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-cyan-300">
            Command Center
          </button>
        <button type="button" onClick={onOpenPalette} aria-label="Open command palette"
          aria-keyshortcuts="Control+k Meta+k" title="Command palette (Ctrl or ⌘ + K)" className="grid min-h-9 min-w-8 place-items-center rounded text-cyan-300 hover:bg-cyan-500/10 focus-visible:outline">
          <Command size={16} aria-hidden="true" />
        </button>
        <button
          onClick={() => setView('settings')}
            type="button"
            aria-label="Open settings"
          className="text-cyan-500/50 hover:text-cyan-400 transition-colors"
        >
          <Settings size={16} />
        </button>
        </div>
      </div>
    </div>
  );
}

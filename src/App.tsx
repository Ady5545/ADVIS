import { ownerWorkspaceFetch, lockOwnerWorkspace } from './assistant/ownerWorkspace';
import { useWorkspaceLayout, WorkspaceLayoutSettings } from './assistant/WorkspaceLayoutSettings';
import React, { useState, useEffect, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { EffectComposer, Bloom, ChromaticAberration, Noise } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import * as THREE from 'three';
import { HologramCore } from './HologramCore';
import { ChatPanel } from './ChatPanel';
import { InputArea } from './InputArea';
import { AdvisWordmark, Sidebar } from './Sidebar';
import { MemoryManager } from './MemoryManager';
import { SystemPanels } from './SystemPanels';
import { coreStatusText, useCoreStatus } from './useCoreStatus';
import { CoreOptics } from './assistant/CoreOptics';
import { instrumentReadout } from './assistant/consoleInstrument';
import './assistant/consoleInstrument.css';
import './assistant/flightDeck.css';
import { MissionCenter } from './assistant/MissionCenter';
import { parseLocalGuideIntent } from './assistant/jarvisGuideIntent';
import type { GuideId } from './assistant/jarvisGuideModel';
import { CommandPalette } from './assistant/CommandPalette';
import { isReminderRequest, proposeReminder, routeMissionIntent, type ReminderProposal } from './assistant/missionModel';
import { Background } from './Background';
import { CalendarDays, ChevronRight, Compass, ListChecks } from 'lucide-react';
import { useSpeechRecognition } from './useSpeechRecognition';
import { butlerGreeting, localButlerReply } from './assistant/butlerPersona.mjs';
import { useVoicePlayback } from './assistant/useVoicePlayback';
import { pronunciationPreviewText, readVoicePreferences, recognitionLocale } from './assistant/voiceModel';
import { useConsoleAccessibility } from './assistant/consoleAccessibility';
import './assistant/consoleAccessibility.css';
import { playStateTransitionSound } from './audioEffects';
import { ViewModal } from './ViewModal';
import { DeviceNetwork } from './DeviceNetwork';
import { MobileNav } from './MobileNav';
import { Fingerprint, Lock } from 'lucide-react';
import { motion, MotionConfig } from 'framer-motion';
import { useHandTracking, HandTrackingData } from './useHandTracking';
import { MediaPipeAdapter } from './MediaPipeAdapter';
import { GestureProvider, GestureFrameUpdater, useGestureEngine } from './GestureContext';
import { SpatialObjectEngine, SpatialMode } from './SpatialObjectEngine';
import { SPATIAL_LIBRARY } from './SpatialLibrary';
import { EngineeringHUD } from './EngineeringHUD';

function CameraRig({ isSpatial, reducedMotion }: { isSpatial?: boolean; reducedMotion?: boolean }) {
  const gestureState = useGestureEngine();

  useFrame((state) => {
    const lerpSpeed = reducedMotion ? 1 : isSpatial ? 0.35 : 0.05;
    state.camera.position.x += (gestureState.cameraTarget.x - state.camera.position.x) * lerpSpeed;
    state.camera.position.y += (gestureState.cameraTarget.y - state.camera.position.y) * lerpSpeed;
    state.camera.position.z += (gestureState.cameraTarget.z - state.camera.position.z) * lerpSpeed;
    state.camera.lookAt(0, 0, 0);

    // Defensive cleanup for any helper object named like an orientation gizmo.
    state.scene.traverse((object) => {
      const name = (object.name || '').toLowerCase();
      if (
        name.includes('gizmo') ||
        name.includes('axeshelper') ||
        name.includes('orientationhelper') ||
        name.includes('camerahelper')
      ) {
        object.visible = false;
      }
    });
  });
  return null;
}

export type SystemState = 'BOOTING' | 'ONLINE' | 'LISTENING' | 'THINKING' | 'SPEAKING' | 'OFFLINE' | 'ERROR' | 'CONNECTING' | 'ONLINE_ACTIVE' | 'SEARCHING' | 'ANALYZING';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  image?: { content: string, mimeType: string };
}

import { LearningSession } from './LearnEngine/LearnTypes';
import { buildChemistryLesson } from './LearnEngine/LessonBuilder';
const LearnWorkspace = React.lazy(() => import('./LearnEngine/LearnWorkspace').then(({ LearnWorkspace }) => ({ default: LearnWorkspace })));
const ChemistryVisuals = React.lazy(() => import('./LearnEngine/ChemistryVisuals').then(({ ChemistryVisuals }) => ({ default: ChemistryVisuals })));

import { HolographicCursor } from './HolographicCursor';

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: Error | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("AppErrorBoundary caught an error:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ position: 'fixed', inset: 0, zIndex: 99999, background: '#110000', color: '#ff4444', padding: '30px', fontFamily: 'monospace', overflow: 'auto' }}>
          <h1 style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '10px' }}>⚠️ REACT RENDER ERROR CAUGHT</h1>
          <pre style={{ background: '#220000', padding: '15px', borderRadius: '8px', border: '1px solid #ff4444' }}>
            {this.state.error?.toString()}
            {"\n\n"}
            {this.state.error?.stack}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App({ ownerWorkspace = { paired: false } }: { ownerWorkspace?: { paired: boolean; error?: string } }) {
  const coreStatus = useCoreStatus();
  const { quiet, setQuiet, reducedMotion } = useConsoleAccessibility();
  const [networkOffline, setNetworkOffline] = useState(() => !navigator.onLine);
  const [missionOpen, setMissionOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [missionSection, setMissionSection] = useState<string | null>(null);
  const [guideRequest, setGuideRequest] = useState<{ id: GuideId | null } | null>(null);
  function closeMission() {
    setMissionOpen(false);
    setGuideRequest(null);
  }
  function openMission(section: string | null = null) {
    setMissionSection(section);
    setMissionOpen(true);
  }
  useEffect(() => {
    function openFromKeyboard(event: KeyboardEvent) {
      if (!document.querySelector('dialog[open]') && !event.defaultPrevented && !event.isComposing && (event.metaKey || event.ctrlKey)
          && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
      }
    }
    window.addEventListener('keydown', openFromKeyboard);
    return () => window.removeEventListener('keydown', openFromKeyboard);
  }, []);
  const [recallDraft, setRecallDraft] = useState<{ wording: string } | null>(null);
  const [reminderDraft, setReminderDraft] = useState<(ReminderProposal & { request: string }) | null>(null);
  const [turnState, setSystemState] = useState<SystemState>('ONLINE');
  const [draft, setDraft] = useState('');
  const [voicePrefs, setVoicePrefs] = useState(readVoicePreferences);
  const banterTurns = useRef(0);
  const playback = useVoicePlayback();
  const inFlight = useRef(false);
  const voice = useSpeechRecognition((turnState === 'ONLINE' || turnState === 'OFFLINE') && !playback.pending, recognitionLocale(voicePrefs),
    (text) => setDraft(prev => prev.trimEnd() ? prev.trimEnd() + ' ' + text : text));
  const systemState: SystemState = playback.speaking ? 'SPEAKING'
    : voice.active && (voice.mode === 'manual' || voice.awake) ? 'LISTENING'
    : turnState === 'ONLINE' && networkOffline ? 'OFFLINE' : turnState;
  const audioLevel = playback.wordActive ? 0.6 : playback.speaking ? 0.15 : 0;

  useEffect(() => {
    const sync = () => setNetworkOffline(!navigator.onLine);
    window.addEventListener('offline', sync);
    window.addEventListener('online', sync);
    return () => {
      window.removeEventListener('offline', sync);
      window.removeEventListener('online', sync);
    };
  }, []);
  useEffect(() => {
    if (coreStatus === 'configured' && !networkOffline) {
      setSystemState(state => state === 'OFFLINE' ? 'ONLINE' : state);
    }
  }, [coreStatus, networkOffline]);

  useEffect(() => {
    if (!playback.pending && voice.mode === 'off') return;
    const interrupt = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      playback.stop();
      voice.stop();
    };
    window.addEventListener('keydown', interrupt);
    return () => window.removeEventListener('keydown', interrupt);
  }, [playback.pending, voice.mode]);

  useEffect(() => {
    try { localStorage.setItem('advis.voice.v1', JSON.stringify(voicePrefs)); } catch { /* session-only */ }
  }, [voicePrefs]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hologramIntensity, setHologramIntensity] = useState(1);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [themeColor, setThemeColor] = useState('#22d3ee');
  const [speechRate, setSpeechRate] = useState(1.05);

  useEffect(() => {
    document.documentElement.style.setProperty('--primary', themeColor);
  }, [themeColor]);

  useEffect(() => {
    if (soundEnabled && !quiet) playStateTransitionSound(systemState);
    if (!soundEnabled) playback.stop();
  }, [systemState, soundEnabled, quiet]);

  const [currentView, setCurrentView] = useState<string>('home');
  const [currentConversationId, setCurrentConversationId] = useState<string>('');
  const containerRef = useRef<HTMLDivElement>(null);
  const idleProjectionRef = useRef<HTMLDivElement>(null);
  const [idleProjectionFrame, setIdleProjectionFrame] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  
  const [strictSecurity, setStrictSecurity] = useState<boolean>(false);
  const [cvEnabled, setCvEnabled] = useState<boolean>(false);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const workspaceLayout = useWorkspaceLayout(activeProjectId ? 'project:' + activeProjectId : 'personal', !ownerWorkspace.paired);
  const [activeLearningSession, setActiveLearningSession] = useState<LearningSession | null>(null);
  const [recentActions, setRecentActions] = useState<Array<{ type: string; target?: string | null; name?: string | null; timestamp: number }>>([]);

  const pushRecentAction = (type: string, target?: string | null, name?: string | null) => {
    setRecentActions(prev => [...prev.slice(-9), { type, target, name, timestamp: Date.now() }]);
  };

  const [showMemoryManager, setShowMemoryManager] = useState<boolean>(false);
  const handTracking = useHandTracking(cvEnabled);
  
  // Spatial Object Engine State Management
  const [currentSpatialObject, setCurrentSpatialObject] = useState<string | string[] | null>(null);
  const isSpatialWorkspace = !!(currentSpatialObject || activeLearningSession);
  React.useLayoutEffect(() => {
    if (!containerRef.current || !idleProjectionRef.current || isSpatialWorkspace || quiet) return;
    const update = () => {
      const shell = containerRef.current?.getBoundingClientRect();
      const frame = idleProjectionRef.current?.getBoundingClientRect();
      if (!shell || !frame) return;
      const next = { left: frame.left - shell.left, top: frame.top - shell.top, width: frame.width, height: frame.height };
      setIdleProjectionFrame(previous =>
        previous && previous.left === next.left && previous.top === next.top &&
        previous.width === next.width && previous.height === next.height ? previous : next);
    };
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    observer?.observe(containerRef.current);
    observer?.observe(idleProjectionRef.current);
    window.addEventListener('resize', update);
    update();
    return () => { observer?.disconnect(); window.removeEventListener('resize', update); };
  }, [isSpatialWorkspace, quiet]);
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);
  const [hoveredComponentId, setHoveredComponentId] = useState<string | null>(null);
  const [isExploded, setIsExploded] = useState<boolean>(false);
  const [isPresentationMode, setIsPresentationMode] = useState<boolean>(false);
  const [presentationStep, setPresentationStep] = useState<number>(0);
  const [spatialMode, setSpatialMode] = useState<SpatialMode>('INSPECTION');
  const [isUserInteracting, setIsUserInteracting] = useState<boolean>(false);
  const [showLabels, setShowLabels] = useState<boolean>(false);
  const [isEngineeringMode, setIsEngineeringMode] = useState<boolean>(false);
  const [componentTransforms, setComponentTransforms] = useState<Record<string, { position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number] }>>({});
  const [explodedFactor, setExplodedFactor] = useState<number>(0);
  const [xrayEnabled, setXrayEnabled] = useState<boolean>(false);

  useEffect(() => {
    if (currentView !== 'home' || missionOpen || paletteOpen || currentSpatialObject || activeLearningSession) voice.stop();
  }, [currentView, missionOpen, paletteOpen, currentSpatialObject, activeLearningSession]);

  const [blueprintEnabled, setBlueprintEnabled] = useState<boolean>(false);
  const [highlightedComponentId, setHighlightedComponentId] = useState<string | null>(null);
  const [measurementMode, setMeasurementMode] = useState<boolean>(false);

  const handleUpdateComponentTransform = (id: string, transform: { position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number] }) => {
    setComponentTransforms(prev => ({
      ...prev,
      [id]: transform
    }));
  };

  const changeSpatialMode = (newMode: SpatialMode) => {
    setSpatialMode(newMode);
    if (newMode === 'INSPECTION') {
      setIsExploded(false);
      setIsPresentationMode(false);
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } else if (newMode === 'SHOWCASE') {
      setIsExploded(false);
      setIsPresentationMode(false);
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } else if (newMode === 'EXPLODED') {
      setIsExploded(true);
      setIsPresentationMode(false);
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } else if (newMode === 'DEMO') {
      setIsExploded(false);
      setIsPresentationMode(true);
      setPresentationStep(0);
    }
  };
  
  const [barnDoorActive, setBarnDoorActive] = useState<boolean>(false);
  
  const [biometricActive, setBiometricActive] = useState<boolean>(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  const requireBiometric = (action: () => void) => {
    if (strictSecurity) {
      setPendingAction(() => action);
      setBiometricActive(true);
    } else {
      action();
    }
  };

  const handleCleanSlate = async () => {
    if (!ownerWorkspace.paired) return;
    setMessages([]);
    try {
      await ownerWorkspaceFetch('/api/advis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: "clear chat", mode: "normal", deviceId: localStorage.getItem('advis_device_id'), conversationId: currentConversationId })
      });
      if (soundEnabled) playback.play("Clean slate protocol engaged, sir. All records expunged.", voicePrefs, speechRate);
    } catch (e: any) {
      console.warn("clean slate warn:", e.message);
    }
  };

  const lastProcessedGestureRef = useRef<string>('NONE');

  useEffect(() => {
    const currentGesture = handTracking.gesture;
    if (currentGesture !== lastProcessedGestureRef.current) {
      if (currentGesture === 'OPEN PALM') {
        playback.stop();
        voice.stop();
      } else if (currentGesture === 'CLAP') {
        // Primary reset gesture: CLAP - resets the spatial environment intentionally
        setSelectedComponentId(null);
        setHoveredComponentId(null);
        setIsExploded(false);
        setIsPresentationMode(false);
        setPresentationStep(0);
        
        if (soundEnabled && !inFlight.current) playback.play("Spatial environment reset initiated.", voicePrefs, speechRate);
      }
      lastProcessedGestureRef.current = currentGesture;
    }
  }, [handTracking.gesture, systemState, soundEnabled, speechRate]);

  useEffect(() => {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    const unlock = () => {
      cleanup();
      try {
        const silent = new SpeechSynthesisUtterance('');
        silent.volume = 0;
        window.speechSynthesis.speak(silent);
      } catch { /* text remains available */ }
    };
    const events = ['click', 'touchstart', 'keydown'];
    const cleanup = () => events.forEach(event => window.removeEventListener(event, unlock, true));
    events.forEach(event => window.addEventListener(event, unlock, true));
    return cleanup;
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const handleMouseMove = (e: MouseEvent) => {
      if (containerRef.current) { containerRef.current.style.setProperty('--mouse-x', `${e.clientX}px`); containerRef.current.style.setProperty('--mouse-y', `${e.clientY}px`); }
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [reducedMotion]);


  useEffect(() => {
    const handleSwipe = (e: Event) => {
      const swipeEvent = e as CustomEvent;
      if (swipeEvent.detail && swipeEvent.detail.direction) {
         console.log('ADVIS SWIPE:', swipeEvent.detail.direction);
         // For now just log the swipe, but it could be used for pagination or switching workspaces.
      }
    };
    window.addEventListener('advis-swipe', handleSwipe);
    return () => window.removeEventListener('advis-swipe', handleSwipe);
  }, []);

  useEffect(() => {
    // Generate or retrieve device ID
    let id = localStorage.getItem('advis_device_id') || localStorage.getItem('jarvis_device_id');
    if (!id) {
      id = 'dev_' + Math.random().toString(36).substr(2, 9);
    }
    localStorage.setItem('advis_device_id', id);
    
    // Each browser/device starts in its own conversation. Shared memory remains
    // cloud-backed, while transcripts are opened deliberately from History.
    const conversationKey = `advis_active_conversation_${id}`;
    let conversationId = localStorage.getItem(conversationKey);
    if (!conversationId) {
      conversationId = `conv_${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2)}`;
      localStorage.setItem(conversationKey, conversationId);
    }
    setCurrentConversationId(conversationId);
    const greetedAt = Date.now();
    setMessages([{ role: 'assistant', content: butlerGreeting(greetedAt, voicePrefs), timestamp: greetedAt }]);

    // Fast cinematic initial boot sequence (~1000ms)
    const bootTimer = setTimeout(() => {
      setSystemState(prev => prev === 'BOOTING' ? 'ONLINE' : prev);
    }, 1000);

    // Deterministic safety fallback: guarantee exit from BOOTING state within 1200ms
    const safetyTimer = setTimeout(() => {
      setSystemState((prev) => (prev === 'BOOTING' ? 'ONLINE' : prev));
    }, 1200);

    return () => {
      clearTimeout(bootTimer);
      clearTimeout(safetyTimer);
    };
  }, []);

  const conversationStorageKey = () => `advis_active_conversation_${localStorage.getItem('advis_device_id') || 'default'}`;

  const fetchHistory = async (conversationId: string) => {
    const res = await ownerWorkspaceFetch(`/api/history/${encodeURIComponent(conversationId)}`);
    if (!res.ok) throw new Error('Conversation history could not be loaded');
    const data = await res.json();
    return Array.isArray(data) ? data.map((m: any) => ({ ...m, timestamp: Number(m.timestamp) || Date.now() })) : [];
  };

  const handleOpenConversation = async (conversationId: string) => {
    try {
      const history = await fetchHistory(conversationId);
      setCurrentConversationId(conversationId);
      localStorage.setItem(conversationStorageKey(), conversationId);
      setMessages(history.length ? history : [{ role: 'assistant', content: 'This conversation is empty. Continue whenever you are ready.', timestamp: Date.now() }]);
      setCurrentView('home');
    } catch (error) {
      console.warn('Conversation restore failed:', error);
    }
  };

  const handleNewConversation = () => {
    const conversationId = `conv_${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : Math.random().toString(36).slice(2)}`;
    setCurrentConversationId(conversationId);
    localStorage.setItem(conversationStorageKey(), conversationId);
    const greetedAt = Date.now();
    setMessages([{ role: 'assistant', content: butlerGreeting(greetedAt, voicePrefs), timestamp: greetedAt }]);
    setCurrentView('home');
  };

  const handleSendMessage = async (text: string, file?: {name: string, content: string, isImage?: boolean, mimeType?: string} | null): Promise<string> => {
    if ((!text.trim() && !file) || inFlight.current) return "";
    playback.stop();
    voice.stop();
    
    const requestedGuide = file ? undefined : parseLocalGuideIntent(text);
    if (requestedGuide !== undefined) {
      setGuideRequest({ id: requestedGuide });
      openMission('guide');
      return 'Opening Jarvis Guide. You stay in control of the clicks.';
    }
    if (!file && isReminderRequest(text)) {
      setReminderDraft({ ...proposeReminder(text, Date.now()), request: text.trim().slice(0, 240) });
      openMission('reminders');
      return 'Review the reminder draft in Command Center.';
    }

    if (ownerWorkspace.paired && !file && /^remember that\s+\S/i.test(text.trim())) {
      setRecallDraft({ wording: text });
      openMission('memory');
      return 'Review the memory draft and choose its project before saving.';
    }
    if (!file && /^(?:\/daily-brief|brief me|morning briefing)[.!?]?$/i.test(text.trim())) {
      openMission('brief-today');
      return 'Opening your local briefing.';
    }
    if (!file && /^(?:\/wrap-up|wrap up today|nightly wrap-up)[.!?]?$/i.test(text.trim())) {
      openMission('brief-wrap');
      return 'Opening your local wrap-up.';
    }
    const missionIntent = file ? null : routeMissionIntent(text);
    if (missionIntent) {
      setSystemState('ONLINE');
      if (missionIntent === 'devices') setCurrentView('devices');
      else openMission();
      return missionIntent === 'devices' ? 'Opening Devices.' : 'Opening Command Center.';
    }

    // Handle only explicit small talk locally. Never invent facts or intercept task requests.
    const localReply = file ? null : localButlerReply(text, Date.now(), voicePrefs, banterTurns.current);
    if (localReply !== null) {
      if (/^\s*(?:tell me a joke|make me laugh|मुझे एक चुटकुला सुनाओ)[.!?।]*\s*$/iu.test(text)) banterTurns.current++;
      const at = Date.now();
      setMessages(rows => [...rows, { role: 'user', content: text, timestamp: at },
        { role: 'assistant', content: localReply, timestamp: at }]);
      if (soundEnabled) playback.play(localReply, voicePrefs, speechRate);
      return localReply;
    }

    const lowerText = text.toLowerCase().trim();
    if (lowerText === 'open engineering mode' || lowerText.includes('open engineering mode')) {
      setIsEngineeringMode(true);
      setSystemState('ONLINE');
      setMessages(prev => [
        ...prev,
        { role: 'user', content: text, timestamp: Date.now() },
        { role: 'assistant', content: 'Engineering Mode activated. Spatial telemetry and diagnostics HUD online.', timestamp: Date.now() }
      ]);
      return "Engineering Mode activated. Spatial telemetry and diagnostics HUD online.";
    }
    
    if (!ownerWorkspace.paired) {
      const reply = 'This tab is not paired to the private ADVIS workspace. Local tools still work in Command Center.';
      setMessages(prev => [...prev, { role: 'assistant', content: reply, timestamp: Date.now() }]);
      return reply;
    }

    inFlight.current = true;
    
    let displayMessage = text;
    if (file && !file.isImage) {
      displayMessage += `\n\n[Attached File: ${file.name}]\n${file.content}`;
    }

    const newMessage: ChatMessage = { role: 'user', content: displayMessage, timestamp: Date.now() };
    if (file && file.isImage) {
      newMessage.image = { content: file.content, mimeType: file.mimeType || 'image/jpeg' };
    }

    setMessages(prev => [...prev, newMessage]);
    
    const isTimeSensitive = displayMessage.toLowerCase().match(/(weather|news|time|stock|score|latest|current|today)/);
    if (newMessage.image) {
      setSystemState('ANALYZING');
    } else if (isTimeSensitive) {
      setSystemState('SEARCHING');
    } else {
      setSystemState('THINKING');
    }
    
    try {
      const deviceId = localStorage.getItem('advis_device_id') || 'default';

      const activeWorkspace = activeLearningSession
        ? 'CHEMISTRY'
        : (currentSpatialObject
          ? (isEngineeringMode ? 'ENGINEERING' : 'SPATIAL')
          : 'HUD');

      const butlerContext = {
        activeProjectId,
        activeWorkspace,
        activeSpatialObject: currentSpatialObject,
        activeScientificVisualization: activeLearningSession?.context?.entity || activeLearningSession?.context?.topic || null,
        selectedComponentId,
        hoveredComponentId,
        spatialMode,
        showLabels,
        isEngineeringMode,
        systemState,
        recentActions,
        recentConversation: []
      };

      const res = await ownerWorkspaceFetch('/api/advis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          message: displayMessage, 
          image: newMessage.image, 
          mode: 'normal',
          replyPreferences: { length: voicePrefs.length, language: voicePrefs.language, tone: voicePrefs.tone },
          deviceId,
          conversationId: currentConversationId,
          currentSpatialObject,
          selectedComponentId,
          hoveredComponentId,
          activeProjectId,
          butlerContext
        })
      });
      if (!res.ok) throw new Error('ADVIS Core did not respond');
      const data = await res.json();

      if (data.activeProjectId) {
        setActiveProjectId(data.activeProjectId);
        pushRecentAction('PROJECT_SWITCH', data.activeProjectId, 'Project');
      }

      if (data.learnAction) {
        const { subject, intent, learnMode } = data.learnAction;
        pushRecentAction('START_LEARNING_SESSION', subject || 'CHEMISTRY', subject);
        setActiveLearningSession(buildChemistryLesson(subject || 'UNKNOWN', intent || 'UNKNOWN', learnMode || 'TEACH_ME'));
      }
      
      if (data.spatialAction) {
        const action = data.spatialAction;
        
        if (action.type === 'DISPLAY_SCIENTIFIC') {
          const targetFormula = action.formula || action.assetId || 'UNKNOWN';
          pushRecentAction('DISPLAY_SCIENTIFIC', targetFormula, action.name || targetFormula);
          setCurrentSpatialObject(null);
          setActiveLearningSession(buildChemistryLesson(targetFormula, 'SHOW_STRUCTURE', 'SHOW_ME'));
        } else if (action.type === 'DISPLAY' || action.type === 'PRESENT') {
          const idsToCheck = action.objectIds || (action.objectId ? [action.objectId] : []);
          pushRecentAction('DISPLAY', idsToCheck[0] || 'MODEL', action.name || idsToCheck[0]);
          for (const oid of idsToCheck) {
            const modelInfo = SPATIAL_LIBRARY[oid as keyof typeof SPATIAL_LIBRARY];
            if (modelInfo && modelInfo.modelStatus === 'UNAVAILABLE') {
              setSystemState('ONLINE');
              const reason = `Model ${modelInfo.name} currently unavailable. The high-fidelity asset is not present in the local repository.`;
              setMessages(prev => [...prev, { role: 'assistant', content: reason, timestamp: Date.now() }]);
              return reason;
            }
          }
        }

        if (action.type === 'DISPLAY') {
          if (action.objectIds) {
            setCurrentSpatialObject(action.objectIds);
          } else if (action.objectId) {
            setCurrentSpatialObject(action.objectId);
          }
          setSelectedComponentId(null);
          setHoveredComponentId(null);
          if (action.mode) {
            changeSpatialMode(action.mode);
          } else {
            changeSpatialMode('INSPECTION');
          }
        } else if (action.type === 'SHOWCASE') {
          changeSpatialMode('SHOWCASE');
        } else if (action.type === 'INSPECTION') {
          changeSpatialMode('INSPECTION');
        } else if (action.type === 'DEMO') {
          changeSpatialMode('DEMO');
        } else if (action.type === 'EXPLODE') {
          changeSpatialMode(action.value ? 'EXPLODED' : 'INSPECTION');
        } else if (action.type === 'LABEL') {
          setShowLabels(action.value);
        } else if (action.type === 'PRESENT') {
          if (action.objectIds) {
            setCurrentSpatialObject(action.objectIds);
          } else if (action.objectId) {
            setCurrentSpatialObject(action.objectId);
          }
          setSelectedComponentId(null);
          setHoveredComponentId(null);
          changeSpatialMode('DEMO');
        } else if (action.type === 'CLOSE') {
          pushRecentAction('CLOSE', null, null);
          setCurrentSpatialObject(null);
          setSelectedComponentId(null);
          setHoveredComponentId(null);
          setActiveLearningSession(null);
          changeSpatialMode('INSPECTION');
        } else if (action.type === 'ENGINEERING_TRANSFORM') {
          if (!selectedComponentId) {
            const primaryObjKey = Array.isArray(currentSpatialObject) ? currentSpatialObject[0] : currentSpatialObject;
            const objMeta = primaryObjKey ? SPATIAL_LIBRARY[primaryObjKey as keyof typeof SPATIAL_LIBRARY] : null;
            if (objMeta && objMeta.components && objMeta.components.length > 0) {
              setSelectedComponentId(objMeta.components[0].id);
            }
          }
          
          const targetCompId = selectedComponentId || (() => {
            const primaryObjKey = Array.isArray(currentSpatialObject) ? currentSpatialObject[0] : currentSpatialObject;
            const objMeta = primaryObjKey ? SPATIAL_LIBRARY[primaryObjKey as keyof typeof SPATIAL_LIBRARY] : null;
            return objMeta?.components?.[0]?.id;
          })();

          if (targetCompId) {
            const primaryObjKey = Array.isArray(currentSpatialObject) ? currentSpatialObject[0] : currentSpatialObject;
            const objMeta = primaryObjKey ? SPATIAL_LIBRARY[primaryObjKey as keyof typeof SPATIAL_LIBRARY] : null;
            const comp = objMeta?.components?.find(c => c.id === targetCompId);
            
            if (comp) {
              const currentTransform = componentTransforms[targetCompId] || {
                position: [...comp.position] as [number, number, number],
                rotation: [...(comp.rotation || [0, 0, 0])] as [number, number, number],
                scale: [1, 1, 1]
              };

              let nextTransform = { 
                position: [...currentTransform.position] as [number, number, number], 
                rotation: [...currentTransform.rotation] as [number, number, number], 
                scale: [...currentTransform.scale] as [number, number, number] 
              };

              if (action.actionType === 'MOVE') {
                const axisIdx = action.axis === 'x' ? 0 : action.axis === 'y' ? 1 : 2;
                nextTransform.position[axisIdx] += action.delta;
              } else if (action.actionType === 'ROTATE') {
                const axisIdx = action.axis === 'x' ? 0 : action.axis === 'y' ? 1 : 2;
                nextTransform.rotation[axisIdx] += action.angle;
              } else if (action.actionType === 'SCALE') {
                nextTransform.scale = [action.factor, action.factor, action.factor];
              } else if (action.actionType === 'RESET') {
                nextTransform = {
                  position: [...comp.position] as [number, number, number],
                  rotation: [...(comp.rotation || [0, 0, 0])] as [number, number, number],
                  scale: [1, 1, 1]
                };
              }

              setComponentTransforms(prev => ({
                ...prev,
                [targetCompId]: nextTransform
              }));
            }
          }
        }
      }
      
      const reply = typeof data.reply === 'string' ? data.reply : '';
      const isHiddenReply = reply === '[LOADING_HOLOGRAM]';
      if (reply && !isHiddenReply) {
        setMessages(prev => [...prev, { role: 'assistant', content: reply, timestamp: Date.now() }]);
        if (soundEnabled && data.status !== 'offline') playback.play(reply, voicePrefs, speechRate);
      }
      setSystemState(data.status === 'offline' ? 'OFFLINE' : data.status === 'error' ? 'ERROR' : 'ONLINE');
      return reply || "ADVIS completed the remote request.";
    } catch (e) {
      console.warn('handleSendMessage error:', e);
      setMessages(prev => [...prev, { role: 'assistant', content: 'Core unavailable. You can still open Command Center or try your message again.', timestamp: Date.now() }]);
      setSystemState('OFFLINE');
      return "ADVIS could not process that request.";
    } finally {
      inFlight.current = false;
    }
  };

  useEffect(() => {
    const handleRemotePrompt = async (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      const requestText = String(detail.text || "").trim();
      if (!requestText || typeof detail.respond !== "function") return;

      // Device-pairing and tab signals do not grant authority over this owner session.
      await detail.respond("Private workspace chat is not available through the device prompt relay.");
    };

    const handleRemoteControl = (event: Event) => {
      const action = (event as CustomEvent).detail || {};
      if (action.action === "DISPLAY_MODEL") {
        const modelId = String(action.modelId || "");
        if (Object.prototype.hasOwnProperty.call(SPATIAL_LIBRARY, modelId)) {
          setCurrentSpatialObject(modelId);
          setActiveLearningSession(null);
          setSelectedComponentId(null);
          setHoveredComponentId(null);
          changeSpatialMode("INSPECTION");
          setCurrentView("home");
        }
      } else if (action.action === "CLOSE_MODEL") {
        setCurrentSpatialObject(null);
        setSelectedComponentId(null);
        setHoveredComponentId(null);
        setActiveLearningSession(null);
        changeSpatialMode("INSPECTION");
        setCurrentView("home");
      } else if (action.action === "SET_MODE") {
        const mode = String(action.mode || "").toUpperCase();
        if (["INSPECTION", "SHOWCASE", "DEMO", "EXPLODED"].includes(mode)) {
          changeSpatialMode(mode as SpatialMode);
          setCurrentView("home");
        }
      } else if (action.action === "OPEN_VIEW") {
        const view = String(action.view || "");
        if (["home", "memory", "history", "projects", "devices", "status", "settings"].includes(view)) {
          setCurrentView(view);
        }
      } else if (action.action === "SPEAK") {
        const text = String(action.text || "").slice(0, 500);
        if (text && soundEnabled && !inFlight.current) playback.play(text, voicePrefs, speechRate);
      }
    };

    window.addEventListener("advis-remote-prompt", handleRemotePrompt as EventListener);
    window.addEventListener("advis-remote-control-approved", handleRemoteControl as EventListener);
    return () => {
      window.removeEventListener("advis-remote-prompt", handleRemotePrompt as EventListener);
      window.removeEventListener("advis-remote-control-approved", handleRemoteControl as EventListener);
    };
  }, [handleSendMessage, speechRate]);



  const stageReadout = instrumentReadout(systemState, playback.pending);

  return (
    <AppErrorBoundary>
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'never'}>
      <GestureProvider handTracking={handTracking} isSpatial={!!currentSpatialObject || !!activeLearningSession}>
        <div ref={containerRef} data-advis-quiet={quiet} data-advis-reduced={reducedMotion} className="advis-shell relative w-full overflow-hidden text-white font-sans">
        {!reducedMotion && <div
          className="pointer-events-none absolute inset-0 z-0 opacity-30 transition-opacity duration-300"
          style={{
            background: `radial-gradient(600px circle at var(--mouse-x, 0px) var(--mouse-y, 0px), color-mix(in srgb, var(--primary) 10%, transparent), transparent 40%)`
          }}
        />}
        {!quiet && <Background systemState={systemState} themeColor={themeColor} reducedMotion={reducedMotion} />}
        
        
        {/* Learn Engine Layer */}
        {activeLearningSession && (
          <React.Suspense fallback={<div role="status" className="absolute left-4 top-4 z-40 text-sm text-cyan-200">Opening lesson…</div>}>
            <LearnWorkspace
              session={activeLearningSession}
              onClose={() => setActiveLearningSession(null)}
              onUpdateSession={setActiveLearningSession}
            />
          </React.Suspense>
        )}
        
        {/* MediaPipe CV Tracking Adapter */}
        <MediaPipeAdapter enabled={cvEnabled} />

        {/* Keep user-opened visualizations available in quiet mode. */}
        {(!quiet || isSpatialWorkspace) && <div data-advis-projection={isSpatialWorkspace ? 'spatial' : 'idle'}
        className={`advis-canvas absolute z-0 pointer-events-none ${isSpatialWorkspace ? 'inset-0' : ''}`}
        style={isSpatialWorkspace ? undefined : idleProjectionFrame ?? { visibility: 'hidden' }}>
          <Canvas
            camera={{ position: [0, 0, 15], fov: 45 }}
            eventSource={containerRef as any}
            eventPrefix="client"
          >
            <ambientLight intensity={1.5} />
            <directionalLight position={[10, 10, 10]} intensity={2} />
            <pointLight position={[-10, -10, -10]} intensity={1} color="#67e8f9" />
            <pointLight position={[0, 5, -5]} intensity={1.5} color="#0ea5e9" />
            <GestureFrameUpdater handTracking={handTracking} isSpatial={!!currentSpatialObject || !!activeLearningSession} />
            <CameraRig isSpatial={!!currentSpatialObject || !!activeLearningSession} reducedMotion={reducedMotion} />
            {!quiet && <group scale={isSpatialWorkspace ? 1 : 1.53}>
              <HologramCore systemState={systemState} audioLevel={audioLevel} bass={0} treble={0}
                reducedMotion={reducedMotion} hologramIntensity={hologramIntensity} themeColor="#0088ff"
                isSpatial={isSpatialWorkspace} />
            </group>}
          
            <React.Suspense fallback={null}>
              {activeLearningSession && activeLearningSession.steps && activeLearningSession.steps[activeLearningSession.currentStepIndex] && (
                 <ChemistryVisuals visualStateId={activeLearningSession.steps[activeLearningSession.currentStepIndex].visualStateId} />
              )}
              
              <SpatialObjectEngine
                reducedMotion={reducedMotion}
                onNarrate={text => { if (soundEnabled && !inFlight.current) playback.play(text, voicePrefs, speechRate); }}
                currentSpatialObject={currentSpatialObject}
                selectedComponentId={selectedComponentId}
                hoveredComponentId={hoveredComponentId}
                isExploded={isExploded}
                isPresentationMode={isPresentationMode}
                presentationStep={presentationStep}
                spatialMode={spatialMode}
                onInteractionStateChange={setIsUserInteracting}
                setSelectedComponentId={setSelectedComponentId}
                setHoveredComponentId={setHoveredComponentId}
                handTracking={handTracking}
                setPresentationStep={setPresentationStep}
                setMessages={setMessages}
                soundEnabled={soundEnabled}
                showLabels={showLabels}
                componentTransforms={componentTransforms}
                explodedFactor={explodedFactor}
                xrayEnabled={xrayEnabled}
                blueprintEnabled={blueprintEnabled}
                highlightedComponentId={highlightedComponentId}
              />
            </React.Suspense>
            
            {!reducedMotion && <EffectComposer>
              <Bloom 
                luminanceThreshold={0.5} 
                mipmapBlur 
                intensity={0.1 * hologramIntensity} 
              />
              <ChromaticAberration 
                blendFunction={BlendFunction.NORMAL} 
                offset={new THREE.Vector2(0.0005, 0.0005)} 
                radialModulation={false}
                modulationOffset={0}
              />
              <Noise opacity={0.012} />
            </EffectComposer>}
          </Canvas>
      </div>}

      {/* UI Layer */}
      <div className="advis-console advis-flight-deck absolute inset-0 z-10 pointer-events-none" inert={isSpatialWorkspace}>
        <header className={`advis-flight-header ${isSpatialWorkspace ? 'advis-console-hidden' : ''}`}>
          <AdvisWordmark />
          <span className="advis-flight-title">Flight Deck</span>
          <span className={`advis-flight-model ${coreStatus === 'configured' ? '' : 'advis-flight-model-limited'}`}>
            <i aria-hidden="true" />{coreStatusText[coreStatus]}
          </span>
        </header>
        <div className={`advis-mobile-rail ${(currentSpatialObject || activeLearningSession) ? 'advis-console-hidden' : ''}`}>
          <MobileNav currentView={currentView} setView={setCurrentView} />
        </div>
        <div className={`advis-workbench ${(currentSpatialObject || activeLearningSession) ? 'advis-console-hidden' : ''}`}>
          <aside className="advis-desktop-rail">
            <Sidebar currentView={currentView} setView={setCurrentView} />
            {!quiet && workspaceLayout.layout.showSidePanels && <div className="advis-telemetry">
              <SystemPanels side="left" handTracking={handTracking} coreStatus={coreStatus} />
              <div className="advis-flight-aux" aria-label="Local system readout">
                <SystemPanels side="right" handTracking={handTracking} coreStatus={coreStatus} />
              </div>
            </div>}
          </aside>

          <section aria-labelledby="advis-core-title" className="advis-stage" data-stage-signal={stageReadout.signal}>
            <header className="advis-stage-caption">
              <h1 id="advis-core-title"><span>ADVIS</span> <span>Core</span></h1>
              <p>Your personal assistant and spatial workspace.</p>
            </header>
            {!quiet && <>
              <div ref={idleProjectionRef} className="advis-core-viewport" aria-hidden="true"><CoreOptics /></div>
              <div className="advis-flight-floor" aria-hidden="true" />
              <div className="advis-aperture" aria-hidden="true"><i /><i /><i /><i /></div>
            </>}
            <span className="advis-stage-state"><i aria-hidden="true" />{stageReadout.label}</span>
          </section>

          <nav className="advis-stage-access advis-flight-missions" aria-label="Quick access">
            <h2>Mission tools</h2>
            <button type="button" onClick={() => openMission('reminders')}>
              <CalendarDays size={16} aria-hidden="true" /><span>Reminders</span><ChevronRight size={13} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => openMission('daily')}>
              <ListChecks size={16} aria-hidden="true" /><span>Daily Briefing</span><ChevronRight size={13} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => openMission('guide')}>
              <Compass size={16} aria-hidden="true" /><span>Jarvis Guide</span><ChevronRight size={13} aria-hidden="true" />
            </button>
          </nav>

          <section aria-labelledby="advis-conversation-title" className="advis-conversation">
            <header className="advis-conversation-header">
              <h2 id="advis-conversation-title">Conversation</h2>
              <span aria-hidden="true">◇</span>
            </header>
            {workspaceLayout.layout.showConversation ? <ChatPanel messages={messages} systemState={systemState} reducedMotion={reducedMotion} /> :
              <button type="button" className="advis-restore-conversation"
                onClick={() => workspaceLayout.setLayout({ ...workspaceLayout.layout, showConversation: true })}>Show conversation</button>}
          </section>

        </div>

        <div className={`advis-composer-dock ${(currentSpatialObject || activeLearningSession) ? 'advis-console-hidden' : ''}`}>
          <InputArea 
            onSend={handleSendMessage} 
            systemState={systemState}
            coreStatus={coreStatus}
            onOpenMissionCenter={() => openMission()}
            onOpenPalette={() => setPaletteOpen(true)}
            draft={draft}
            setDraft={setDraft}
            voice={voice}
            voicePrefs={voicePrefs}
            setVoicePrefs={setVoicePrefs}
            onStopSpeech={playback.stop}
            speechPending={playback.pending}
            setView={setCurrentView}
            speechError={playback.error}
            quiet={quiet}
            onToggleQuiet={() => setQuiet(!quiet)}
            canPreviewSpeech={soundEnabled && playback.supported}
            onPreviewSpeech={() => { voice.stop(); playback.play(pronunciationPreviewText(voicePrefs), voicePrefs, speechRate); }}
            handTracking={handTracking}
          />
        </div>
      </div>

      {playback.pending && (currentSpatialObject || activeLearningSession) && (
        <button type="button" onClick={playback.stop} className="fixed bottom-4 right-4 z-[80] rounded-lg border border-cyan-400 bg-black px-4 py-2 text-cyan-100">
          Stop speech
        </button>
      )}

      {/* Hand Loss State Notification */}
      {cvEnabled && handTracking.state === 'LOST' && (
        <div className="fixed top-24 left-1/2 transform -translate-x-1/2 z-[45] font-mono text-xs text-amber-500 bg-black/90 border border-amber-500/30 px-5 py-3 rounded-xl flex items-center gap-3 backdrop-blur-md shadow-[0_0_25px_rgba(245,158,11,0.2)] animate-pulse pointer-events-none">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping" />
          <span className="font-bold tracking-widest uppercase">INTERACTION PAUSED — HAND POSITION LOST</span>
        </div>
      )}
      
      {currentSpatialObject && (
        <div className="advis-spatial-panel advis-spatial-primary fixed top-8 left-8 z-40 pointer-events-auto flex flex-col gap-3 max-w-[340px] font-mono text-cyan-400 animate-fade-in mix-blend-screen bg-slate-950/80 p-3.5 rounded-lg border border-cyan-500/30 backdrop-blur-md shadow-2xl">
          <div className="flex flex-col border-l-2 border-cyan-400 pl-3 py-0.5">
            <div className="font-bold tracking-[0.2em] text-cyan-300 uppercase flex items-center justify-between text-[10px]">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 bg-cyan-400 rounded-full animate-ping"></span>
                SPATIAL WORKSPACE
              </div>
              <div className={`px-2 py-0.5 rounded text-[8px] font-bold tracking-wider uppercase border transition-all ${
                isUserInteracting 
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 animate-pulse shadow-[0_0_8px_rgba(245,158,11,0.4)]' 
                  : 'bg-cyan-500/10 text-cyan-400/80 border-cyan-500/30'
              }`}>
                {isUserInteracting ? '● INTERACTING' : '○ VIEWING'}
              </div>
            </div>
            <div className="text-white font-bold text-lg mt-1 tracking-wide shadow-cyan-500/50 drop-shadow-md">
              {Array.isArray(currentSpatialObject)
                ? currentSpatialObject.map(id => SPATIAL_LIBRARY[id]?.name || id).join(' + ')
                : (SPATIAL_LIBRARY[currentSpatialObject || '']?.name || currentSpatialObject)}
            </div>
            <div className="text-[10px] text-cyan-400/70 italic mt-0.5 uppercase tracking-widest">
              {Array.isArray(currentSpatialObject)
                ? 'Engineering Showcase'
                : (SPATIAL_LIBRARY[currentSpatialObject || '']?.category || 'Engineering')}
            </div>
          </div>

          {/* PRESENTATION MODE SELECTOR (4 STATES) */}
          <div className="flex flex-col gap-1.5 mt-0.5">
            <div className="text-[9px] uppercase tracking-wider text-cyan-400/60 font-bold">Presentation State</div>
            <div className="grid grid-cols-2 gap-1.5 text-[9px] font-bold uppercase">
              {/* 1. INSPECTION MODE */}
              <button
                onClick={() => changeSpatialMode('INSPECTION')}
                className={`px-2.5 py-1.5 rounded border transition-all text-left flex items-center justify-between cursor-pointer ${
                  spatialMode === 'INSPECTION'
                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200 shadow-[0_0_10px_rgba(6,182,212,0.3)]'
                    : 'border-cyan-500/20 bg-slate-900/40 hover:bg-cyan-950/40 text-cyan-400/70'
                }`}
                title="1. Inspection Mode: Manual gesture inspection, zero auto-rotation, stable pointing"
              >
                <span>1. Inspection</span>
                {spatialMode === 'INSPECTION' && <span className="text-[8px] text-cyan-300 font-extrabold">✓</span>}
              </button>

              {/* 2. SHOWCASE MODE */}
              <button
                onClick={() => changeSpatialMode('SHOWCASE')}
                className={`px-2.5 py-1.5 rounded border transition-all text-left flex items-center justify-between cursor-pointer ${
                  spatialMode === 'SHOWCASE'
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200 shadow-[0_0_10px_rgba(16,185,129,0.3)]'
                    : 'border-cyan-500/20 bg-slate-900/40 hover:bg-cyan-950/40 text-cyan-400/70'
                }`}
                title="2. Showcase Mode: Slow cinematic automatic rotation"
              >
                <span>2. Showcase</span>
                {spatialMode === 'SHOWCASE' && <span className="text-[8px] text-emerald-300 font-extrabold">Auto</span>}
              </button>

              {/* 3. EXPLODED ANALYSIS MODE */}
              <button
                onClick={() => changeSpatialMode('EXPLODED')}
                className={`px-2.5 py-1.5 rounded border transition-all text-left flex items-center justify-between cursor-pointer ${
                  spatialMode === 'EXPLODED'
                    ? 'bg-purple-500/25 border-purple-400 text-purple-200 shadow-[0_0_10px_rgba(168,85,247,0.3)]'
                    : 'border-cyan-500/20 bg-slate-900/40 hover:bg-cyan-950/40 text-cyan-400/70'
                }`}
                title="3. Exploded Analysis Mode: Disassemble components into exploded offset view"
              >
                <span>3. Exploded</span>
                {spatialMode === 'EXPLODED' && <span className="text-[8px] text-purple-300 font-extrabold">Parts</span>}
              </button>

              {/* 4. DEMO MODE */}
              <button
                onClick={() => changeSpatialMode('DEMO')}
                className={`px-2.5 py-1.5 rounded border transition-all text-left flex items-center justify-between cursor-pointer ${
                  spatialMode === 'DEMO'
                    ? 'bg-amber-500/25 border-amber-400 text-amber-200 shadow-[0_0_10px_rgba(245,158,11,0.3)]'
                    : 'border-cyan-500/20 bg-slate-900/40 hover:bg-cyan-950/40 text-cyan-400/70'
                }`}
                title="4. Demo Mode: Guided narrative component demonstration"
              >
                <span>4. Demo</span>
                {spatialMode === 'DEMO' && <span className="text-[8px] text-amber-300 font-extrabold">Guided</span>}
              </button>
            </div>
          </div>

          {/* EXIT BUTTON */}
          <div className="flex flex-col gap-1.5 pt-1 border-t border-cyan-500/20 mt-1">
            <button
              onClick={() => setIsEngineeringMode(true)}
              className="w-full py-1.5 px-3 rounded border border-cyan-500/40 bg-cyan-950/40 hover:bg-cyan-900/50 text-cyan-200 text-[10px] font-bold tracking-wider uppercase transition-all flex items-center justify-center gap-2 cursor-pointer shadow-[0_0_10px_rgba(6,182,212,0.2)]"
            >
              <span>⚡ Open Engineering Mode</span>
            </button>
            <div className="flex justify-between items-center">
              <span className="text-[9px] text-cyan-400/50 uppercase tracking-widest font-mono">ADVIS 3D V2</span>
              <button 
                onClick={() => {
                  setCurrentSpatialObject(null);
                  setSelectedComponentId(null);
                  setHoveredComponentId(null);
                  changeSpatialMode('INSPECTION');
                }}
                className="px-2.5 py-1 rounded border border-red-500/40 bg-red-950/30 hover:bg-red-900/50 hover:border-red-400 text-red-400 text-[9px] transition-all font-bold uppercase cursor-pointer backdrop-blur-sm"
                title="Close spatial projection"
              >
                Exit Spatial Mode
              </button>
            </div>
          </div>

          {spatialMode === 'DEMO' && (() => {
            const primaryObjId = Array.isArray(currentSpatialObject) ? currentSpatialObject[0] : currentSpatialObject;
            const obj = primaryObjId ? SPATIAL_LIBRARY[primaryObjId] : null;
            const compCount = obj?.components.length || 1;
            return (
              <div className="mt-1">
                <div className="text-[9px] text-amber-400/80 uppercase tracking-widest font-bold mb-1 flex justify-between">
                  <span>Demonstration Active</span>
                  <span>Step {presentationStep + 1} / {compCount + 1}</span>
                </div>
                <div className="w-full bg-slate-900 rounded-full h-1 overflow-hidden border border-amber-500/20">
                  <div 
                    className="bg-amber-400 h-full transition-all duration-1000 ease-in-out shadow-[0_0_8px_rgba(245,158,11,0.6)]" 
                    style={{ width: `${Math.max(5, ((presentationStep + 1) / (compCount + 1)) * 100)}%` }}
                  ></div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* SELECTED COMPONENT DETAIL VIEW HUD CARD */}
      {currentSpatialObject && selectedComponentId && (() => {
        const primaryObjId = Array.isArray(currentSpatialObject) ? currentSpatialObject[0] : currentSpatialObject;
        const obj = primaryObjId ? SPATIAL_LIBRARY[primaryObjId] : null;
        const comp = obj?.components.find(c => c.id === selectedComponentId);
        if (!comp) return null;
        const specs = comp.specifications || obj?.educationalInformation?.specifications || {
          "Component ID": comp.id,
          "Shape": comp.shape.toUpperCase(),
          "Position": comp.position.join(', '),
          "Offset": comp.explodedOffset.join(', ')
        };
        return (
          <div className="advis-spatial-panel advis-spatial-detail fixed top-8 right-8 z-40 pointer-events-auto flex flex-col gap-3 w-80 font-mono text-cyan-400 animate-fade-in mix-blend-screen bg-slate-950/85 p-4 rounded-xl border border-cyan-400/40 backdrop-blur-md shadow-[0_0_30px_rgba(6,182,212,0.25)]">
            <div className="flex items-center justify-between border-b border-cyan-500/30 pb-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 bg-cyan-400 rounded-full animate-ping" />
                <span className="text-[10px] font-bold tracking-[0.2em] text-cyan-300 uppercase">COMPONENT SPECIFICATION</span>
              </div>
              <button
                onClick={() => setSelectedComponentId(null)}
                className="text-cyan-400/60 hover:text-cyan-200 text-xs px-1.5 py-0.5 rounded border border-cyan-500/30 hover:border-cyan-400 transition-all cursor-pointer"
                title="Deselect Component"
              >
                ✕
              </button>
            </div>

            <div className="text-white font-bold text-base tracking-wide mt-1">
              {comp.name}
            </div>
            <div className="text-[10px] text-cyan-300/80 leading-relaxed font-sans font-light">
              {comp.description}
            </div>

            <div className="mt-1 flex flex-col gap-1.5">
              <div className="text-[9px] uppercase tracking-wider text-cyan-400/60 font-bold">Technical Specifications</div>
              <div className="bg-slate-900/60 rounded-lg p-2.5 border border-cyan-500/20 flex flex-col gap-1 text-[10px]">
                {Object.entries(specs).slice(0, 5).map(([k, v]) => (
                  <div key={k} className="flex justify-between items-center border-b border-cyan-500/10 last:border-0 py-0.5">
                    <span className="text-cyan-400/70 text-[9px]">{k}:</span>
                    <span className="text-cyan-200 font-bold text-[9px]">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>

            <button
              onClick={() => setSelectedComponentId(null)}
              className="mt-1 w-full py-1.5 bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-300 text-[10px] font-bold uppercase tracking-widest rounded transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <span>CLEAR SELECTION</span>
            </button>
          </div>
        );
      })()}

      <HolographicCursor handTracking={handTracking} isSpatial={!!currentSpatialObject || !!activeLearningSession} />
      <DeviceNetwork visible={currentView === 'devices'} onClose={() => setCurrentView('home')} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onCommand={id => {
        setPaletteOpen(false);
        if (id === 'devices' || id === 'settings') setCurrentView(id);
        else openMission(id === 'center' ? null : id);
      }} />
      <MissionCenter
        open={missionOpen}
        reminderDraft={reminderDraft}
        section={missionSection}
        guideRequest={guideRequest}
        ownerPaired={ownerWorkspace.paired}
        recallDraft={recallDraft}
        pairingError={ownerWorkspace.error}
        onLock={() => void lockOwnerWorkspace().catch(() => { /* the tab is cleared in finally */ })}
        layoutSettings={<WorkspaceLayoutSettings workspaceLabel={activeProjectId ? 'Active project' : 'Personal workspace'} {...workspaceLayout} />}
        onUseDraft={text => {
          setDraft(current => current.trim() ? current.trimEnd() + '\n\n' + text : text);
          closeMission();
          requestAnimationFrame(() => document.getElementById('advis-command-draft')?.focus());
        }}
        onOpen={() => openMission('reminders')}
        onClose={closeMission}
        onDevices={() => { closeMission(); setCurrentView('devices'); }}
      />

      <ViewModal 
        currentView={currentView} 
        ownerPaired={ownerWorkspace.paired}
        setView={setCurrentView} 
        messages={messages} 
        onOpenConversation={handleOpenConversation}
        onNewConversation={handleNewConversation}
        hologramIntensity={hologramIntensity} 
        setHologramIntensity={setHologramIntensity} 
        soundEnabled={soundEnabled} 
        setSoundEnabled={setSoundEnabled} 
        themeColor={themeColor} 
        setThemeColor={setThemeColor} 
        speechRate={speechRate} 
        setSpeechRate={setSpeechRate} 
        strictSecurity={strictSecurity}
        setStrictSecurity={setStrictSecurity}
        triggerBarnDoor={() => requireBiometric(() => setBarnDoorActive(true))}
        triggerCleanSlate={() => requireBiometric(handleCleanSlate)}
        cvEnabled={cvEnabled}
        setCvEnabled={setCvEnabled}
      />
      
      {/* Barn Door Protocol Overlay */}
      {barnDoorActive && (
        <div className="fixed inset-0 z-[100] bg-red-950/90 flex flex-col items-center justify-center pointer-events-auto overflow-hidden">
          <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-20 mix-blend-overlay"></div>
          <motion.div 
            animate={{ opacity: reducedMotion ? 1 : [0.5, 1, 0.5] }}
            transition={reducedMotion ? { duration: 0 } : { repeat: Infinity, duration: 2 }}
            className="absolute inset-0 border-[20px] border-red-600/50 box-border pointer-events-none"
          />
          <motion.div 
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="text-center z-10"
          >
            <div className="text-red-500 mb-6 flex justify-center">
              <svg className="w-32 h-32 animate-pulse drop-shadow-[0_0_10px_rgba(239,68,68,0.8)]" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 15h2v2h-2v-2zm0-10h2v8h-2V7z"/></svg>
            </div>
            <h1 className="text-4xl md:text-7xl font-mono font-bold tracking-[0.2em] text-red-500 drop-shadow-[0_0_20px_rgba(239,68,68,0.8)] mb-4 uppercase">
              BARN DOOR PROTOCOL
            </h1>
            <p className="text-red-400 text-lg md:text-xl font-mono tracking-widest uppercase mb-12 drop-shadow-[0_0_5px_rgba(239,68,68,0.5)]">
              System Locked. Unauthorized Access Restricted.
            </p>
            <button 
              onClick={() => setBarnDoorActive(false)}
              className="px-8 py-4 border-2 border-red-500/50 text-red-500 font-mono tracking-widest hover:bg-red-500 hover:text-black hover:shadow-[0_0_30px_rgba(239,68,68,0.8)] transition-all uppercase rounded font-bold"
            >
              OVERRIDE PROTOCOL
            </button>
          </motion.div>
        </div>
      )}

      {/* Biometric Scanner Overlay */}
      {biometricActive && (
        <div className="absolute inset-0 z-[60] bg-black/80 backdrop-blur-md flex flex-col items-center justify-center font-mono">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="flex flex-col items-center border border-cyan-500/30 bg-cyan-950/20 p-12 rounded-2xl shadow-[0_0_30px_rgba(0,255,255,0.15)] relative overflow-hidden"
          >
            <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-10 mix-blend-overlay"></div>
            
            <motion.div
              animate={{ y: [0, -10, 0] }}
              transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
              className="relative mb-8 text-cyan-400 drop-shadow-[0_0_15px_rgba(34,211,238,0.8)]"
            >
              <Fingerprint size={120} strokeWidth={1} />
              
              <motion.div 
                animate={{ top: ['0%', '100%', '0%'] }}
                transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
                className="absolute left-0 right-0 h-1 bg-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,1)] z-10 opacity-70"
              />
            </motion.div>
            
            <div className="text-xl text-cyan-300 tracking-[0.2em] mb-2 z-10 font-bold uppercase drop-shadow-[0_0_5px_rgba(34,211,238,0.5)]">
              BIOMETRIC VERIFICATION REQUIRED
            </div>
            
            <div className="text-cyan-500/70 text-sm tracking-widest mb-10 z-10">
              PLACE FINGER ON SCANNER TO AUTHORIZE
            </div>
            
            <div className="flex gap-4 z-10">
              <button 
                onClick={() => setBiometricActive(false)}
                className="px-6 py-2 border border-cyan-500/50 text-cyan-500 hover:bg-cyan-900/30 transition-colors rounded tracking-widest text-xs"
              >
                CANCEL
              </button>
              
              <button 
                onClick={() => {
                  setBiometricActive(false);
                  if (pendingAction) {
                    setTimeout(() => pendingAction(), 300);
                  }
                }}
                className="px-6 py-2 bg-cyan-500/20 border border-cyan-400 text-cyan-300 hover:bg-cyan-400 hover:text-black transition-colors rounded tracking-widest text-xs shadow-[0_0_10px_rgba(34,211,238,0.3)] hover:shadow-[0_0_20px_rgba(34,211,238,0.6)] font-bold flex items-center gap-2"
              >
                <Lock size={14} />
                AUTHORIZE OVERRIDE
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Engineering Mode HUD Overlay (Phase 1A & 1D) */}
      {isEngineeringMode && (
        <EngineeringHUD 
          onClose={() => setIsEngineeringMode(false)} 
          activeObject={currentSpatialObject} 
          selectedComponentId={selectedComponentId}
          onSelectComponent={setSelectedComponentId}
          componentTransforms={componentTransforms}
          onUpdateComponentTransform={handleUpdateComponentTransform}
          explodedFactor={explodedFactor}
          onUpdateExplodedFactor={setExplodedFactor}
          xrayEnabled={xrayEnabled}
          onToggleXray={() => setXrayEnabled(!xrayEnabled)}
          blueprintEnabled={blueprintEnabled}
          onToggleBlueprint={() => setBlueprintEnabled(!blueprintEnabled)}
          highlightedComponentId={highlightedComponentId}
          onHighlightComponent={setHighlightedComponentId}
          measurementMode={measurementMode}
          onToggleMeasurement={() => setMeasurementMode(!measurementMode)}
        />
      )}

      {/* Connection Screen / Cinematic Boot Loader */}
      {(systemState === 'CONNECTING') && (
        <div className="absolute inset-0 z-50 bg-black flex flex-col items-center justify-center font-mono">
          <div className="text-5xl font-bold tracking-[0.3em] text-cyan-400 mb-8 drop-shadow-[0_0_15px_rgba(34,211,238,0.5)]">
            A.D.V.I.S.
          </div>
          <div className="w-64 h-1 bg-cyan-900/50 rounded-full overflow-hidden">
            <div className="h-full bg-cyan-400 animate-pulse w-full"></div>
          </div>
          <div className="mt-4 text-cyan-400/80 text-sm tracking-widest animate-pulse">
            INITIALIZING CORE PLEXUS...
          </div>
        </div>
      )}
    </div>
    </GestureProvider>
    </MotionConfig>
    </AppErrorBoundary>
  );
}

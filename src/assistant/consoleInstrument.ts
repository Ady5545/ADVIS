import type { SystemState } from '../App';

type InstrumentSignal = 'standby' | 'boot' | 'voice' | 'working' | 'caution';
const stateReadout = {
  BOOTING: ['Starting', 'boot'],
  CONNECTING: ['Connecting', 'boot'],
  ONLINE: ['Standby', 'standby'],
  ONLINE_ACTIVE: ['Active', 'standby'],
  LISTENING: ['Listening', 'voice'],
  SPEAKING: ['Speaking', 'voice'],
  THINKING: ['Thinking', 'working'],
  SEARCHING: ['Searching', 'working'],
  ANALYZING: ['Analyzing', 'working'],
  OFFLINE: ['Offline', 'caution'],
  ERROR: ['Core error', 'caution'],
} as const satisfies Record<SystemState, readonly [string, InstrumentSignal]>;

export function instrumentReadout(state: SystemState, speechPending: boolean) {
  const [label, signal] = stateReadout[state];
  // A queued utterance is not the same thing as going live with its audio.
  return speechPending && (state === 'ONLINE' || state === 'ONLINE_ACTIVE')
    ? { label: 'Starting speech', signal: 'boot' as const }
    : { label, signal };
}

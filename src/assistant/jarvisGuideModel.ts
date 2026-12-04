export type GuideId = 'reminder' | 'timer' | 'sources' | 'devices';
export type GuideTarget =
  | 'reminder-title' | 'reminder-time' | 'reminder-submit'
  | 'timer-name' | 'timer-duration' | 'timer-start'
  | 'source-url' | 'source-save'
  | 'devices-setup' | 'devices-open';
export type GuideStep = { target: GuideTarget; title: string; instruction: string };

export const GUIDES: Record<GuideId, { label: string; steps: GuideStep[] }> = {
  reminder: {
    label: 'Add a reminder',
    steps: [
      { target: 'reminder-title', title: 'Name the reminder', instruction: 'Enter what you want to remember, such as “Check the Admission Pitara report.”' },
      { target: 'reminder-time', title: 'Choose when', instruction: 'Set the date and time shown on this device. Choose a repeat option if you want another occurrence after marking this one done.' },
      { target: 'reminder-submit', title: 'Review and save', instruction: 'Check the title and time, then select Add reminder yourself. Nothing is saved by advancing this guide.' },
    ],
  },
  timer: {
    label: 'Start a timer',
    steps: [
      { target: 'timer-name', title: 'Name the timer', instruction: 'Give this countdown a name so you can find it easily.' },
      { target: 'timer-duration', title: 'Set the duration', instruction: 'Enter minutes and seconds. Use zero for either field you do not need.' },
      { target: 'timer-start', title: 'Start when ready', instruction: 'Check the duration and select Start timer yourself. The countdown catches up when you return to ADVIS; there are no alerts when it is closed.' },
    ],
  },
  sources: {
    label: 'Save a source',
    steps: [
      { target: 'source-url', title: 'Add the source link', instruction: 'Give the source a title and paste its exact public web link into Source URL.' },
      { target: 'source-save', title: 'Review and save the source', instruction: 'Check the title, link and chosen collection, then select Save source yourself.' },
    ],
  },
  devices: {
    label: 'Find an enrolled device',
    steps: [
      { target: 'devices-setup', title: 'Check the device setup', instruction: 'The other device needs to be enrolled in your private ADVIS network. The person there must approve a screen view.' },
      { target: 'devices-open', title: 'Open Devices', instruction: 'Select Open Devices, choose an enrolled device and check readiness before requesting a screen view. This guide does not connect to a device.' },
    ],
  },
};

export type GuideState = {
  current: GuideId | null;
  index: number;
  queue: GuideId[];
  paused: boolean;
  completion: GuideId | null;
};
export type GuideAction = {
  type: 'start' | 'queue' | 'next' | 'previous' | 'pause' | 'resume' | 'stop';
  id?: GuideId;
};

export const initialGuideState: GuideState = { current: null, index: 0, queue: [], paused: false, completion: null };
const MAX_PENDING_GUIDES = 3;
const knownGuide = (id: GuideId | undefined): id is GuideId =>
  typeof id === 'string' && Object.prototype.hasOwnProperty.call(GUIDES, id);

/** Updates an in-memory guide only. It cannot activate its target or perform the described action. */
export function guideReducer(state: GuideState, action: GuideAction): GuideState {
  switch (action.type) {
    case 'start': {
      if (!knownGuide(action.id)) return state;
      return { current: action.id, index: 0, queue: state.queue.filter(id => id !== action.id), paused: false, completion: null };
    }
    case 'queue': {
      if (!knownGuide(action.id)) return state;
      if (!state.current) return guideReducer(state, { type: 'start', id: action.id });
      if (state.current === action.id || state.queue.includes(action.id) || state.queue.length >= MAX_PENDING_GUIDES) return state;
      return { ...state, queue: [...state.queue, action.id] };
    }
    case 'next': {
      if (!state.current || state.paused) return state;
      if (state.index + 1 < GUIDES[state.current].steps.length) return { ...state, index: state.index + 1 };
      const [next, ...queue] = state.queue;
      return { current: next ?? null, index: 0, queue, paused: false, completion: state.current };
    }
    case 'previous':
      return state.current && !state.paused && state.index > 0 ? { ...state, index: state.index - 1 } : state;
    case 'pause':
      return state.current && !state.paused ? { ...state, paused: true } : state;
    case 'resume':
      return state.current && state.paused ? { ...state, paused: false } : state;
    case 'stop':
      return initialGuideState;
    default:
      return state;
  }
}

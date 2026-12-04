export const MAX_NOTE_LENGTH = 1_000;
export const MAX_NOTES = 24;

export type SessionNotice = 'blank' | 'too-long' | 'full' | 'saved' | 'removed' | 'cleared';
type ScratchNote = { id: number; text: string };

export type EphemeralSession = {
  draft: string;
  notes: ScratchNote[];
  nextId: number;
  notice: SessionNotice | null;
};

export type SessionAction =
  | { type: 'change-draft'; draft: string }
  | { type: 'save-note' }
  | { type: 'remove-note'; id: number }
  | { type: 'clear-session' };

export function createEphemeralSession(): EphemeralSession {
  return { draft: '', notes: [], nextId: 1, notice: null };
}

export function reduceEphemeralSession(state: EphemeralSession, action: SessionAction): EphemeralSession {
  switch (action.type) {
    case 'change-draft':
      return { ...state, draft: action.draft, notice: null };
    case 'save-note':
      if (state.draft.length > MAX_NOTE_LENGTH) return { ...state, notice: 'too-long' };
      if (!state.draft.trim()) return { ...state, notice: 'blank' };
      if (state.notes.length >= MAX_NOTES) return { ...state, notice: 'full' };
      return {
        draft: '',
        notes: [...state.notes, { id: state.nextId, text: state.draft }],
        nextId: state.nextId + 1,
        notice: 'saved',
      };
    case 'remove-note': {
      const notes = state.notes.filter(note => note.id !== action.id);
      return notes.length === state.notes.length ? state : { ...state, notes, notice: 'removed' };
    }
    case 'clear-session':
      return { ...createEphemeralSession(), notice: 'cleared' };
  }
}

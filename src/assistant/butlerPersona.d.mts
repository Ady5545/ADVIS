export type ButlerTone = 'composed' | 'dry' | 'playful';
type ButlerPreferences = { language?: 'en-IN' | 'hi-IN' | 'mixed'; tone?: ButlerTone };
export const BUTLER_TONES: readonly { value: ButlerTone; label: string }[];
export function validButlerTone(tone: unknown): tone is ButlerTone;
export function butlerToneInstruction(tone: unknown): string;
export function butlerGreeting(now: number, preferences?: ButlerPreferences): string;
export function localButlerReply(text: string, now: number, preferences?: ButlerPreferences, jokeIndex?: number): string | null;

export type ButlerTone = 'adaptive' | 'composed' | 'dry' | 'playful';
type ButlerPreferences = { language?: 'en-IN' | 'hi-IN' | 'mixed'; tone?: ButlerTone };
export const BUTLER_TONES: readonly { value: ButlerTone; label: string }[];
export function validButlerTone(tone: unknown): tone is ButlerTone;
export function resolveButlerTone(tone: unknown, text?: string, allowPlayful?: boolean): Exclude<ButlerTone, 'adaptive'>;
export function butlerToneInstruction(tone: unknown, text?: string, allowPlayful?: boolean): string;
export function butlerGreeting(now: number, preferences?: ButlerPreferences): string;
export function localButlerReply(text: string, now: number, preferences?: ButlerPreferences, jokeIndex?: number): string | null;

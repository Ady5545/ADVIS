import type { ButlerTone } from './butlerPersona.mjs';
export type RecognitionLanguage = 'en-IN' | 'hi-IN';
export type VoiceLanguage = RecognitionLanguage | 'mixed';
export type AnswerLength = 'short' | 'normal' | 'detailed';
export type VoicePreferences = {
  language: VoiceLanguage;
  length: AnswerLength;
  pronunciations: string;
  recognitionLanguage?: RecognitionLanguage;
  tone?: ButlerTone;
};
export const defaultVoicePreferences: VoicePreferences = { language: 'en-IN', length: 'normal', pronunciations: '' };

function isRecognitionLanguage(value: unknown): value is RecognitionLanguage {
  return value === 'en-IN' || value === 'hi-IN';
}

export function recognitionLocale(prefs: Pick<VoicePreferences, 'language' | 'recognitionLanguage'>): RecognitionLanguage {
  if (isRecognitionLanguage(prefs.recognitionLanguage)) return prefs.recognitionLanguage;
  return prefs.language === 'en-IN' ? 'en-IN' : 'hi-IN';
}

export function readVoicePreferences(): VoicePreferences {
  try {
    const v = JSON.parse(localStorage.getItem('advis.voice.v1') || '{}');
    return {
      language: ['en-IN', 'hi-IN', 'mixed'].includes(v?.language) ? v.language : 'en-IN',
      length: ['short', 'normal', 'detailed'].includes(v?.length) ? v.length : 'normal',
      pronunciations: typeof v?.pronunciations === 'string' ? v.pronunciations.slice(0, 1500) : '',
      ...(['adaptive', 'composed', 'dry', 'playful'].includes(v?.tone) ? { tone: v.tone } : {}),
      ...(isRecognitionLanguage(v?.recognitionLanguage) ? { recognitionLanguage: v.recognitionLanguage } : {}),
    };
  } catch { return { ...defaultVoicePreferences }; }
}

export function wakeCommand(text: string): string | null {
  const prefix = /^(?:hey\s+(?:advis|advise|advice)|हे\s+एडविस)(?=$|[\s,.!?।:])/iu;
  return prefix.test(text.trim()) ? text.trim().replace(prefix, '').replace(/^[\s,.!?।:]+/u, '').trim() : null;
}

function pronunciationAliases(source: string) {
  const names = new Map<string, { term: string; spoken: string }>();
  for (const line of source.slice(0, 1500).split(/\r\n?|\n/).slice(0, 25)) {
    const [term, spoken, extra] = line.split('=').map(part => part.trim());
    if (!term || !spoken || extra !== undefined) continue;
    const key = term.toLowerCase();
    names.set(key, { term: names.get(key)?.term ?? term, spoken });
  }
  return names;
}

export function pronunciationPreviewText(prefs: Pick<VoicePreferences, 'pronunciations'>): string {
  return [...pronunciationAliases(prefs.pronunciations).values()]
    .slice(0, 3).map(alias => alias.term).join(', ');
}

function stripSpeechMarkdown(text: string) {
  return text
    .replace(/^[ \t]{0,3}(?:#{1,6}|\*)[ \t]+/gm, '')
    .replace(/^[ \t]*(?:\*{1,3}|_{1,3}|~~|\x60{1,3}|#{1,6})[ \t]*$/gm, '')
    .replace(/(^|[^\p{L}\p{M}\p{N}])(\*{1,3}|_{1,3}|~~|\x60{1,3})(\S[^\r\n]*?)\2(?=$|[^\p{L}\p{M}\p{N}])/gu, '$1$3')
    .trim();
}

export function speechSegments(text: string, prefs: VoicePreferences) {
  const names = pronunciationAliases(prefs.pronunciations);
  const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const keyPattern = [...names.keys()].sort((a, b) => b.length - a.length).map(literal).join('|');
  let spoken = stripSpeechMarkdown(text);
  if (keyPattern) {
    spoken = spoken.replace(new RegExp('(^|[^\\p{L}\\p{M}\\p{N}])(' + keyPattern + ')(?=$|[^\\p{L}\\p{M}\\p{N}])', 'giu'), (_, lead, name) => lead + (names.get(name.toLowerCase())?.spoken ?? name));
  }
  if (!spoken) return [];
  if (prefs.language !== 'mixed') return [{ text: spoken, lang: prefs.language }];

  const groups: { text: string; lang: RecognitionLanguage }[] = [];
  let opening = '';
  for (const character of spoken) {
    const previous = groups[groups.length - 1];
    const lang = /\p{Script=Devanagari}/u.test(character) ? 'hi-IN'
      : /\p{Script=Latin}/u.test(character) ? 'en-IN' : previous?.lang;
    if (lang === undefined) opening += character;
    else if (previous?.lang === lang) previous.text += character;
    else {
      groups.push({ text: opening + character, lang });
      opening = '';
    }
  }
  return groups.length ? groups : [{ text: opening, lang: 'en-IN' as const }];
}

export type VoiceLanguage = 'en-IN' | 'hi-IN' | 'mixed';
export type AnswerLength = 'short' | 'normal' | 'detailed';
export type VoicePreferences = { language: VoiceLanguage; length: AnswerLength; pronunciations: string };
export const defaultVoicePreferences: VoicePreferences = { language: 'en-IN', length: 'normal', pronunciations: '' };

export function readVoicePreferences(): VoicePreferences {
  try {
    const v = JSON.parse(localStorage.getItem('advis.voice.v1') || '{}');
    return {
      language: ['en-IN', 'hi-IN', 'mixed'].includes(v?.language) ? v.language : 'en-IN',
      length: ['short', 'normal', 'detailed'].includes(v?.length) ? v.length : 'normal',
      pronunciations: typeof v?.pronunciations === 'string' ? v.pronunciations.slice(0, 1500) : '',
    };
  } catch { return defaultVoicePreferences; }
}

export function wakeCommand(text: string): string | null {
  const prefix = /^(?:hey\s+(?:advis|advise|advice)|हे\s+एडविस)(?=$|[\s,.!?।:])/iu;
  return prefix.test(text.trim()) ? text.trim().replace(prefix, '').replace(/^[\s,.!?।:]+/u, '').trim() : null;
}

export function speechSegments(text: string, prefs: VoicePreferences) {
  const names = new Map<string, string>();
  for (const line of prefs.pronunciations.split('\n').slice(0, 25)) {
    const [from, to] = line.split('=').map(part => part.trim());
    if (from && to) names.set(from.toLowerCase(), to);
  }
  const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const keyPattern = [...names.keys()].sort((a, b) => b.length - a.length).map(literal).join('|');
  let spoken = text.replace(/[*_~`#]/g, '').trim();
  if (keyPattern) {
    spoken = spoken.replace(new RegExp('(^|[^\\p{L}\\p{M}\\p{N}])(' + keyPattern + ')(?=$|[^\\p{L}\\p{M}\\p{N}])', 'giu'), (_, lead, name) => lead + (names.get(name.toLowerCase()) ?? name));
  }
  if (!spoken) return [];
  if (prefs.language !== 'mixed') return [{ text: spoken, lang: prefs.language }];
  const groups: { text: string; lang: 'hi-IN' | 'en-IN' }[] = [];
  for (const word of spoken.match(/\S+\s*/gu) || []) {
    const previous = groups[groups.length - 1];
    const lang: 'hi-IN' | 'en-IN' = /[\u0900-\u097f]/u.test(word) ? 'hi-IN' : /[a-z]/iu.test(word) ? 'en-IN' : previous?.lang ?? 'en-IN';
    if (previous?.lang === lang) previous.text += word;
    else groups.push({ text: word, lang });
  }
  return groups;
}

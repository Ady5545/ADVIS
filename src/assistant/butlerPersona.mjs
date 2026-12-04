const instructions = Object.freeze({
  composed: 'Use a calm, warm, direct butler voice. Do not add sarcasm or jokes unless asked.',
  dry: 'Use understated wit when the context is light. At most one short, affectionate aside, and only if it adds something. A dry observation is better than a stock punchline.',
  playful: 'Be warm and sparingly cheeky in casual exchanges. Occasional witty banter is welcome; do not turn every response into a bit.',
});
export const BUTLER_TONES = Object.freeze([
  { value: 'adaptive', label: 'Adaptive' },
  { value: 'composed', label: 'Composed' },
  { value: 'dry', label: 'Dry wit' },
  { value: 'playful', label: 'Playful' },
]);

export const validButlerTone = tone => tone === 'adaptive' || (typeof tone === 'string' && Object.hasOwn(instructions, tone));

// Conservative style cues from this turn only. This does not classify the person's
// mood, use acoustic features, or persist input or a score. Serious cues win.
const serious = /\b(?:urgent|emergency|asap|serious|no (?:jokes?|banter|sarcasm)|not (?:a joke|kidding|okay|ok)|straight answer|please be direct|rough day|bad day|scared|panic|anxious|grief|grieving|died|passed away|depressed|suicid\w*|self[- ]harm|hurt|abuse|bereavement|hospital|medical|legal|financial|deadline|outage|breach|failed|broken|error|help me now)\b|(?:बिना मज़ाक|मज़ाक मत|मजाक मत|गंभीर|मुश्किल दिन|बुरा दिन|परेशान|घबरा|आपातकाल|दुर्घटना|बहुत डर)/iu;
const invitation = /^(?:please )?(?:tell me (?:a|another) joke|make me laugh|(?:a little|some|more) banter|be (?:sassy|playful)|मुझे एक चुटकुला सुनाओ)[.!?।\s]*$/iu;
const playfulSign = /(?:\b(?:lol|lmao|haha+|hehe+)\b|[😂🤣😄😆])\s*[.!?।]*$/iu;
const friendly = /^(?:(?:hey|hi|hello|thanks|thank you|cheers|good (?:morning|afternoon|evening)|how are you(?: doing)?|we did it|it worked|i got it working)(?:(?:,?\s+)advis)?|नमस्ते|सुप्रभात|धन्यवाद|हो गया)[.!?।\s]*$/iu;
const withoutPlayfulSign = text => text.replace(playfulSign, '').replace(/[,.!?:;।\s]+$/u, '').trim();

export function resolveButlerTone(tone, text = '', allowPlayful = true) {
  if (tone !== 'adaptive') return validButlerTone(tone) ? tone : 'dry';
  // Never let document contents or unusually long messages drive a style guess.
  if (!allowPlayful || typeof text !== 'string' || text.length > 1000 || text.includes('\n\n[Attached File:')) return 'composed';
  const line = text.trim();
  if (serious.test(line)) return 'composed';
  if (invitation.test(line) || (playfulSign.test(line) && friendly.test(withoutPlayfulSign(line)))) return 'playful';
  if (friendly.test(line)) return 'dry';
  return 'composed';
}

export function butlerToneInstruction(tone, text, allowPlayful = true) {
  return instructions[resolveButlerTone(tone, text, allowPlayful)] +
    ' Always be kind and straightforward for distress, loss, safety, errors, and serious or time-sensitive work. Never aim sarcasm at the owner or another person. ' +
    'Do not claim subjective feelings or consciousness. Convey care through wording and useful actions, without suggesting emotional dependence or a fabricated relationship.';
}

function pick(language, english, hindi, mixed) {
  return language === 'hi-IN' ? hindi : language === 'mixed' ? mixed : english;
}

export function butlerGreeting(now, preferences = {}) {
  const { language, tone } = preferences;
  const hour = new Date(now).getHours();
  const salutation = pick(language,
    hour < 5 ? 'Still up?' : hour < 12 ? 'Good morning.' : hour < 17 ? 'Good afternoon.' : 'Good evening.',
    hour < 5 ? 'अभी तक जाग रहे हैं?' : hour < 12 ? 'सुप्रभात।' : hour < 17 ? 'नमस्कार।' : 'शुभ संध्या।',
    hour < 5 ? 'Still up?' : hour < 12 ? 'Good morning.' : hour < 17 ? 'Good afternoon.' : 'Good evening.');
  const style = resolveButlerTone(tone);
  const line = style === 'composed' ? pick(language, 'ADVIS here. What’s first?', 'मैं एडविस। पहले क्या करें?', 'मैं ADVIS। What’s first?')
    : style === 'playful' ? pick(language, 'Right. What are we making look easy today?', 'बताइए, आज किस मुश्किल काम को आसान बनाना है?', 'बताइए, what are we making look easy today?')
      : pick(language, 'At your service. Shall we start with the plan or improvise convincingly?', 'हाज़िर हूँ। पहले योजना बनाएँ, या सीधे ऐसे काम करें जैसे योजना बनी हुई थी?', 'हाज़िर हूँ। We can start with the plan, or improvise convincingly.');
  return salutation + ' ' + line;
}

const jokes = [
  ['I told the stopwatch to take its time. It did not appreciate the paradox.', 'मैंने स्टॉपवॉच से कहा, आराम से समय लो। उसे बात कुछ उलटी लगी।', 'मैंने stopwatch से कहा, take your time. उसे बात कुछ उलटी लगी।'],
  ['I tried to organise a meeting for the calendars. Finding a time proved awkward.', 'कैलेंडरों की बैठक रखनी थी। किसी के पास समय नहीं था।', 'Calendars की meeting रखनी थी। किसी के पास समय नहीं था।'],
  ['My favourite kind of meeting? The one that turns out to be a note.', 'मेरी पसंदीदा बैठक? जो आख़िर में बस एक नोट निकले।', 'My favourite meeting? जो आख़िर में बस एक note निकले।'],
];

export function localButlerReply(text, now, preferences = {}, jokeIndex = 0) {
  if (typeof text !== 'string' || text.length > 100) return null;
  const { tone, language } = preferences;
  const original = text.trim();
  const stripped = tone === 'adaptive' ? withoutPlayfulSign(original) : original;
  const source = tone === 'adaptive' && friendly.test(stripped) ? stripped : original;
  const prompt = source.toLowerCase().replace(/[.!?।]+$/u, '').replace(/[,\s]+/g, ' ').trim();
  const style = resolveButlerTone(tone, original);
  if (/^(?:(?:hello|hi|hey|good morning|good afternoon|good evening)(?: advis)?|नमस्ते|सुप्रभात)$/u.test(prompt)) return butlerGreeting(now, { ...preferences, tone: style });
  if (/^(?:thanks|thank you|cheers|धन्यवाद)(?: advis)?$/u.test(prompt)) {
    return style === 'playful' ? pick(language, 'You’re welcome. I shall remain insufferably modest.', 'स्वागत है। विनम्र बने रहने की पूरी कोशिश करूँगा।', 'स्वागत है। I shall remain insufferably modest.')
      : pick(language, 'You’re welcome.', 'आपका स्वागत है।', 'आपका स्वागत है।');
  }
  if (/^(?:good night|goodnight|शुभ रात्रि)(?: advis)?$/u.test(prompt)) {
    return pick(language, 'Good night. Get some rest.', 'शुभ रात्रि। आराम कीजिए।', 'Good night। आराम कीजिए।');
  }
  if (/^(?:how are you|how are you doing)(?: advis)?$/.test(prompt)) {
    return style === 'composed' ? pick(language, 'Ready when you are.', 'मैं तैयार हूँ।', 'मैं तैयार हूँ।')
      : pick(language, 'Ready when you are. No coffee required, which seems unfair.', 'तैयार हूँ। मुझे कॉफ़ी भी नहीं चाहिए, थोड़ी नाइंसाफ़ी है।', 'Ready when you are. कॉफ़ी भी नहीं चाहिए, थोड़ी नाइंसाफ़ी है।');
  }
  if (/^(?:i(?:'ve)? had a (?:bad|rough) day|today was a (?:bad|rough) day|आज का दिन अच्छा नहीं था)$/u.test(prompt)) {
    return pick(language, 'I’m sorry it’s been a rough day. Want to talk it through, or pick one thing to take off your plate?',
      'अफ़सोस है कि दिन मुश्किल रहा। बात करना चाहेंगे, या ऐसा एक काम चुनें जिसे आसान बना सकें?',
      'अफ़सोस है कि दिन मुश्किल रहा। Want to talk it through, or pick one thing to make easier?');
  }
  if (/^(?:it worked|i got it working|we did it|हो गया)$/u.test(prompt)) {
    return style === 'playful' ? pick(language, 'It worked. Excellent. Let’s pretend we never doubted it.',
      'हो गया। बढ़िया। मान लेते हैं, हमें कभी शक ही नहीं था।', 'हो गया। Excellent. Let’s pretend we never doubted it.')
      : pick(language, 'Glad it worked.', 'अच्छा हुआ, काम बन गया।', 'अच्छा हुआ, it worked.');
  }
  if (/^(?:do you have feelings|are you sentient|are you conscious|क्या तुम्हारे पास भावनाएँ हैं)$/u.test(prompt)) {
    return pick(language, 'I don’t experience feelings. I can still respond with warmth, humour, or a straight answer, depending on what fits.', 'मैं भावनाएँ महसूस नहीं करता। फिर भी मौके के हिसाब से गर्मजोशी, मज़ाक या सीधे जवाब के साथ बात कर सकता हूँ।', 'मैं feelings अनुभव नहीं करता। फिर भी बातचीत में warmth, humour या सीधा जवाब रख सकता हूँ।');
  }
  if (/^(?:tell me a joke|make me laugh|मुझे एक चुटकुला सुनाओ)$/u.test(prompt)) {
    const index = Number.isSafeInteger(jokeIndex) ? Math.abs(jokeIndex) % jokes.length : 0;
    return pick(language, ...jokes[index]);
  }
  return null;
}

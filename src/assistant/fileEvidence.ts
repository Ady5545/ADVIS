export type EvidenceSource = {
  id: string;
  label: string;
  text: string;
  startLine: number;
  endLine: number;
};

export type EvidenceDocument = {
  name: string;
  text: string;
  lineCount: number;
  sources: EvidenceSource[];
};

export const FILE_EVIDENCE_LIMITS = {
  maxBytes: 128 * 1024,
  maxCharacters: 100_000,
  maxLines: 4_000,
  maxSourceCharacters: 1_800,
  maxSourceLines: 12,
  maxSelectedSources: 8,
  maxSelectedCharacters: 12_000,
  maxQuestionCharacters: 4_000,
} as const;

const normalize = (value: string) => value.normalize('NFKC').toLowerCase();
const tokens = (value: string) => normalize(value).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const words = (value: string) => new Set(tokens(value));
const stopWords = words(`a an and are as at be by can could did do does for from give has have how i in
  is it its me my of on or please tell that the their them there these they this those to us was were
  what when where which who why will with would you your file files document documents text about say
  show explain find information details content based according answer question
  क्या है हैं था थे की के का को में से पर और एक यह इस उस मुझे आप बताओ बताएं बताइए बारे
  फ़ाइल फाइल दस्तावेज़ दस्तावेज जानकारी कृपया कैसे कितना कितनी कौन कब कहाँ
  kya hai hain tha thi the ka ki ke ko mein me se par aur ek yeh yah is us mujhe aap batao batayein
  bataiye bare baare file document please`);
const summaryWords = words('summary summarize summarise overview outline gist सारांश संक्षेप');
const summaryContext = words('main key points point ideas idea takeaways takeaway मुख्य बातें बात बिंदु');

function isGeneralSummary(question: string, queryTokens: string[], meaningful: string[]) {
  const mentionsSummary = queryTokens.some(token => summaryWords.has(token));
  if (mentionsSummary && meaningful.every(token => summaryWords.has(token) || summaryContext.has(token))) return true;
  const plain = normalize(question).replace(/[.!?।]+/g, '').trim().replace(/\s+/g, ' ');
  return /^(?:what (?:is|does) (?:this|the) (?:file|document|text) (?:about|say)|(?:main|key) (?:points|ideas|takeaways))$/.test(plain);
}

/** Decode the explicitly selected file. CSV is quoted as physical text lines, not interpreted as a spreadsheet. */
export function parseEvidenceFile(name: string, bytes: Uint8Array): EvidenceDocument {
  if (typeof name !== 'string' || name.length < 1 || name.length > 180 || /[\x00-\x1f\x7f-\x9f/\\]/u.test(name) || !/\.(txt|md|csv)$/i.test(name)) {
    throw new Error('Choose a .txt, .md, or .csv file with a filename of at most 180 characters.');
  }
  if (!(bytes instanceof Uint8Array)) throw new Error('The file could not be read as bytes.');
  if (bytes.byteLength > FILE_EVIDENCE_LIMITS.maxBytes) throw new Error('Choose a file no larger than 128 KiB.');
  let text: string;
  try {
    // Keep the BOM, if present, so excerpts remain exact substrings of the decoded file.
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error('This file is not valid UTF-8 text. Export a UTF-8 text or CSV copy first.');
  }
  if (text.length > FILE_EVIDENCE_LIMITS.maxCharacters) throw new Error('Choose a file with no more than 100,000 text characters.');
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u.test(text)) throw new Error('This file contains binary or unsupported control characters. Choose a plain UTF-8 text file.');
  if (!text.trim()) throw new Error('The selected file is empty.');

  const lines = text.split(/\r\n|\n|\r/);
  if (lines.length > FILE_EVIDENCE_LIMITS.maxLines) throw new Error('Choose a file with no more than 4,000 lines.');
  const separators = text.match(/\r\n|\n|\r/g) ?? [];
  const sources: EvidenceSource[] = [];
  let startLine = 1;
  let block = '';
  let blockLines = 0;
  const emit = (endLine: number) => {
    if (block.trim()) {
      sources.push({
        id: 'B' + (sources.length + 1),
        label: name + ' · ' + (startLine === endLine ? 'line ' + startLine : 'lines ' + startLine + '–' + endLine),
        text: block,
        startLine,
        endLine,
      });
    }
    block = '';
    blockLines = 0;
  };
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (line.length > FILE_EVIDENCE_LIMITS.maxSourceCharacters) {
      throw new Error('Line ' + (index + 1) + ' exceeds 1,800 characters. Wrap long lines in a text copy before importing.');
    }
    const separator = blockLines ? separators[index - 1] : '';
    if (blockLines && (block.length + separator.length + line.length > FILE_EVIDENCE_LIMITS.maxSourceCharacters || blockLines >= FILE_EVIDENCE_LIMITS.maxSourceLines)) {
      emit(index);
    }
    if (!blockLines) {
      startLine = index + 1;
      block = line;
    } else {
      block += separator + line;
    }
    blockLines++;
  }
  emit(lines.length);
  return { name, text, lineCount: lines.length, sources };
}

function representativeSources(sources: EvidenceSource[]) {
  for (let count = Math.min(FILE_EVIDENCE_LIMITS.maxSelectedSources, sources.length); count > 0; count--) {
    const selected = Array.from({ length: count }, (_, index) => sources[count === 1 ? 0 : Math.round(index * (sources.length - 1) / (count - 1))]);
    if (selected.reduce((total, source) => total + source.text.length, 0) <= FILE_EVIDENCE_LIMITS.maxSelectedCharacters) return selected;
  }
  return [];
}

/** Rank source excerpts only; this function neither answers the question nor treats a match as proof. */
export function selectFileEvidence(document: EvidenceDocument, question: string): {
  sources: EvidenceSource[];
  partial: boolean;
  totalSources: number;
} {
  if (typeof question !== 'string' || question.length > FILE_EVIDENCE_LIMITS.maxQuestionCharacters) {
    throw new Error('Ask a file question with no more than 4,000 characters.');
  }
  const queryTokens = tokens(question);
  const meaningful = [...new Set(queryTokens.filter(token => !stopWords.has(token)))].slice(0, 32);
  let selected: EvidenceSource[] = [];
  if (isGeneralSummary(question, queryTokens, meaningful)) {
    selected = representativeSources(document.sources);
  } else if (meaningful.length) {
    const sourceTokens = document.sources.map(source => words(source.text));
    const frequency = new Map(meaningful.map(term => [term, sourceTokens.filter(terms => terms.has(term)).length]));
    const ranked = document.sources.map((source, index) => ({
      source,
      score: meaningful.reduce((score, term) => sourceTokens[index].has(term)
        ? score + 1 + Math.log(1 + document.sources.length / (frequency.get(term) || 1)) : score, 0),
    })).filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.source.startLine - b.source.startLine);
    let used = 0;
    for (const { source } of ranked) {
      if (selected.length >= FILE_EVIDENCE_LIMITS.maxSelectedSources) break;
      if (used + source.text.length > FILE_EVIDENCE_LIMITS.maxSelectedCharacters) continue;
      selected.push(source);
      used += source.text.length;
    }
    selected.sort((a, b) => a.startLine - b.startLine);
  }
  return {
    sources: selected.map((source, index) => ({ ...source, id: 'S' + (index + 1) })),
    partial: selected.length < document.sources.length,
    totalSources: document.sources.length,
  };
}

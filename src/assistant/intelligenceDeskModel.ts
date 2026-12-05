import { ownerWorkspaceFetch } from './ownerWorkspace';

export type IntelligenceMode = 'answer' | 'draft' | 'file';
export type IntelligenceLanguage = 'en' | 'hi' | 'hinglish';
export type IntelligenceTone = 'clear' | 'formal' | 'friendly';
export type IntelligenceDraft = { mode: IntelligenceMode; prompt: string; truncated: boolean };
export type ModelStatus = {
  provider: 'ollama'; state: 'ready' | 'no_models' | 'unavailable';
  models: { id: string; sizeBytes: number }[]; checkedAt: number; message?: string;
};
export type ModelEvidence = { id: string; label: string; text: string };
export type GenerationInput = {
  model: string; mode: IntelligenceMode; prompt: string; language: IntelligenceLanguage;
  tone: IntelligenceTone; sourceText?: string; evidence?: ModelEvidence[];
};
export type IntelligenceResult = {
  provider: 'ollama'; model: string; mode: IntelligenceMode; text: string;
  generatedAt: number; citations: { id: string; quote: string }[];
};

export function parseIntelligenceIntent(text: string): IntelligenceDraft | null {
  const match = /^\/(ask|write|files|intelligence)(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!match) return null;
  const prompt = (match[2] ?? '').trim();
  return { mode: match[1].toLowerCase() === 'write' ? 'draft' : match[1].toLowerCase() === 'files' ? 'file' : 'answer',
    prompt: prompt.slice(0, 4000), truncated: prompt.length > 4000 };
}

const unusable = () => new Error('The local service did not return a usable response. Check the model connection and try again.');
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const shortText = (value: unknown, limit: number): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;

async function readResponse(response: Response): Promise<unknown> {
  if (!response.body) throw unusable();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 262_144) { await reader.cancel(); throw unusable(); }
      chunks.push(chunk.value);
    }
  } finally { reader.releaseLock(); }
  const combined = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength; }
  let data: unknown;
  try { data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(combined)); }
  catch { throw unusable(); }
  if (!response.ok) {
    if (response.status === 404 || response.status === 403) throw new Error('Open the local ADVIS owner setup link to use Intelligence Desk.');
    throw new Error(record(data) && shortText(data.error, 450) ? data.error : 'The local model request failed. Check the connection and try again.');
  }
  return data;
}

export async function readLocalModelStatus(signal: AbortSignal): Promise<ModelStatus> {
  const data = await readResponse(await ownerWorkspaceFetch('/api/private/intelligence/status', {
    headers: { 'X-ADVIS-Local': 'intelligence-v1' }, signal,
  }));
  if (!record(data) || data.provider !== 'ollama' || !['ready', 'no_models', 'unavailable'].includes(String(data.state)) ||
      !Array.isArray(data.models) || data.models.length > 128 || !Number.isFinite(data.checkedAt) ||
      !data.models.every(item => record(item) && shortText(item.id, 200) && typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes) && item.sizeBytes >= 0) ||
      (data.state === 'ready' && data.models.length === 0) || (data.message !== undefined && !shortText(data.message, 450))) throw unusable();
  return data as ModelStatus;
}

export async function checkLocalModel(model: string, signal: AbortSignal): Promise<boolean> {
  const data = await readResponse(await ownerWorkspaceFetch('/api/private/intelligence/check-model', {
    method: 'POST', headers: { 'X-ADVIS-Local': 'intelligence-v1', 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }), signal,
  }));
  if (!record(data) || data.model !== model || typeof data.completion !== 'boolean') throw unusable();
  return data.completion;
}

export async function generateLocalResponse(input: GenerationInput, signal: AbortSignal): Promise<IntelligenceResult> {
  const data = await readResponse(await ownerWorkspaceFetch('/api/private/intelligence/generate', {
    method: 'POST', headers: { 'X-ADVIS-Local': 'intelligence-v1', 'Content-Type': 'application/json' },
    body: JSON.stringify(input), signal,
  }));
  if (!record(data) || data.provider !== 'ollama' || data.model !== input.model || data.mode !== input.mode ||
      !shortText(data.text, 24_000) || !Number.isFinite(data.generatedAt) || !Array.isArray(data.citations) || data.citations.length > 8) throw unusable();
  const seen = new Set<string>();
  for (const citation of data.citations) {
    if (!record(citation) || !shortText(citation.id, 3) || seen.has(citation.id) || !shortText(citation.quote, 1800)) throw unusable();
    const evidence = input.evidence?.find(source => source.id === citation.id);
    if (input.mode !== 'file' || !evidence || !evidence.text.includes(citation.quote)) throw unusable();
    seen.add(citation.id);
  }
  return data as IntelligenceResult;
}

export function formatIntelligenceExport(result: IntelligenceResult, evidence: ModelEvidence[] = []): string {
  const references = result.citations.map(citation => {
    const source = evidence.find(item => item.id === citation.id);
    return `### [${citation.id}] ${source?.label ?? 'Source'}\n\n${citation.quote.split('\n').map(line => '> ' + line).join('\n')}`;
  });
  return `${result.text}\n\n---\nGenerated by local model ${result.model} on ${new Date(result.generatedAt).toISOString()}. Review the answer and its evidence before using it.\n${references.length ? '\n## Source excerpts\n\n' + references.join('\n\n') + '\n' : ''}`;
}

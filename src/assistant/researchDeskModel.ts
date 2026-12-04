export type ResearchLanguage = 'en' | 'hi';
export type ResearchHit = { id: number; title: string; excerpt: string; url: string };
export type ResearchResult = { query: string; language: ResearchLanguage; retrievedAt: number; hits: ResearchHit[] };
const sources: Record<ResearchLanguage, string> = { en: 'https://en.wikipedia.org', hi: 'https://hi.wikipedia.org' };
const limit = 5;
const queryLimit = 160;
const maxResponseBytes = 128_000;
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function parseResearchIntent(text: string): string | null {
  // Empty string means explicitly open without prefilling. No request is sent here.
  const command = /^\/research(?:\s+([^\r\n]*))?$/i.exec(text.trim());
  return command ? (command[1] ?? '').trim().slice(0, queryLimit) : null;
}

export function researchRequest(text: string, language: ResearchLanguage) {
  if (language !== 'en' && language !== 'hi') throw new Error('Choose English or Hindi Wikipedia.');
  const query = text.trim().replace(/\s+/g, ' ');
  if (query.length < 2 || query.length > queryLimit) throw new Error('Enter a topic of 2 to 160 characters.');
  const url = new URL('/w/api.php', sources[language]);
  url.search = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*',
    generator: 'search', gsrsearch: query, gsrnamespace: '0', gsrlimit: String(limit),
    prop: 'extracts', exintro: '1', explaintext: '1', exchars: '360', exlimit: 'max',
  }).toString();
  return { query, url };
}

export function parseResearchHits(raw: unknown, language: ResearchLanguage): ResearchHit[] {
  if (!object(raw) || raw.error || (raw.query !== undefined && !object(raw.query))) {
    throw new Error('Wikipedia did not return usable results.');
  }
  if (raw.query === undefined) {
    // MediaWiki can omit the query object when a generator has no matches.
    if (raw.batchcomplete === true) return [];
    throw new Error('Wikipedia did not return usable results.');
  }
  const pages = raw.query.pages;
  if (!Array.isArray(pages) || pages.length > limit) throw new Error('Wikipedia did not return usable results.');
  const ids = new Set<number>();
  const hits: { hit: ResearchHit; rank: number }[] = [];
  for (const page of pages) {
    if (!object(page) || page.missing || page.ns !== 0 || typeof page.pageid !== 'number' ||
        !Number.isSafeInteger(page.pageid) || page.pageid < 1 || ids.has(page.pageid) ||
        typeof page.title !== 'string' || !page.title.trim()) continue;
    ids.add(page.pageid);
    const url = new URL('/', sources[language]);
    url.searchParams.set('curid', String(page.pageid));
    const excerpt = typeof page.extract === 'string' ? page.extract.trim().replace(/\s+/g, ' ').slice(0, 380) : '';
    hits.push({
      rank: typeof page.index === 'number' && Number.isSafeInteger(page.index) && page.index > 0 ? page.index : Number.MAX_SAFE_INTEGER,
      hit: { id: page.pageid, title: page.title.trim().slice(0, 240), excerpt, url: url.href },
    });
  }
  if (pages.length && !hits.length) throw new Error('Wikipedia did not return usable results.');
  return hits.sort((a, b) => a.rank - b.rank).map(row => row.hit);
}

async function readBoundedResponse(response: Response) {
  if (!response.body) throw new Error('Wikipedia returned an empty response.');
  const stream = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let total = 0;
  let text = '';
  try {
    for (;;) {
      const part = await stream.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxResponseBytes) {
        await stream.cancel().catch(() => undefined);
        throw new Error('Wikipedia returned a larger response than expected.');
      }
      text += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch (err) {
    if (err instanceof SyntaxError || err instanceof TypeError) throw new Error('Wikipedia did not return usable results.');
    throw err;
  } finally { stream.releaseLock(); }
}

export async function searchResearch(text: string, language: ResearchLanguage, signal: AbortSignal): Promise<ResearchResult> {
  const { query, url } = researchRequest(text, language);
  // Accountless read only. Never attach browser credentials, a referrer, or private workspace data.
  const response = await fetch(url, { method: 'GET', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error', signal });
  if (response.status === 429 || response.status === 503) throw new Error('Wikipedia is busy. Try again in a moment.');
  if (!response.ok) throw new Error('Wikipedia could not complete this search.');
  const hits = parseResearchHits(await readBoundedResponse(response), language);
  return { query, language, retrievedAt: Date.now(), hits };
}

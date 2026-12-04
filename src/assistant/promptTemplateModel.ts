export const TEMPLATES_KEY = 'advis.assistant.prompt-templates.v1';
export const MAX_TEMPLATE_TITLE = 80;
export const MAX_TEMPLATE_PROMPT = 4000;
const MAX_TEMPLATES = 50;

export type PromptTemplate = { id: string; title: string; prompt: string };
type TemplateStorage = Pick<Storage, 'getItem' | 'setItem'>;

const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max && value.trim().length > 0;

function isTemplate(value: unknown): value is PromptTemplate {
  if (!value || typeof value !== 'object') return false;
  const { id, title, prompt } = value as Record<string, unknown>;
  return isText(id, 128) && isText(title, MAX_TEMPLATE_TITLE) && isText(prompt, MAX_TEMPLATE_PROMPT);
}

export function makeTemplate(title: string, prompt: string, id: string): PromptTemplate {
  const cleanTitle = title.trim();
  if (!isText(cleanTitle, MAX_TEMPLATE_TITLE)) throw new Error('Enter a template name of up to 80 characters.');
  if (!isText(prompt, MAX_TEMPLATE_PROMPT)) throw new Error('Enter prompt text of up to 4,000 characters.');
  if (!isText(id, 128)) throw new Error('Could not create a template ID.');
  return { id, title: cleanTitle, prompt };
}

export function readTemplates(storage: TemplateStorage): PromptTemplate[] {
  const raw = storage.getItem(TEMPLATES_KEY);
  if (raw === null) return [];
  let entries: unknown;
  try { entries = JSON.parse(raw); } catch { /* Keep the original data. */ }
  if (!Array.isArray(entries) || entries.length > MAX_TEMPLATES || !entries.every(isTemplate) ||
      new Set(entries.map(entry => entry.id)).size !== entries.length) {
    throw new Error('Saved prompt templates could not be read. Existing data was not changed.');
  }
  return entries;
}

function matches(current: PromptTemplate | undefined, expected: PromptTemplate) {
  return current?.id === expected.id && current.title === expected.title && current.prompt === expected.prompt;
}

export function saveTemplate(storage: TemplateStorage, entry: PromptTemplate, previous?: PromptTemplate): PromptTemplate[] {
  if (!isTemplate(entry)) throw new Error('Invalid template.');
  const entries = readTemplates(storage);
  const index = entries.findIndex(item => item.id === entry.id);
  if (previous) {
    if (entry.id !== previous.id || !matches(entries[index], previous)) {
      throw new Error('This template changed in another tab. Reopen it to edit the latest version.');
    }
    entries[index] = entry;
  } else {
    if (index !== -1) throw new Error('This template ID is already in use.');
    if (entries.length >= MAX_TEMPLATES) throw new Error('Remove a template before adding another (50 maximum).');
    entries.unshift(entry);
  }
  storage.setItem(TEMPLATES_KEY, JSON.stringify(entries));
  return entries;
}

export function removeTemplate(storage: TemplateStorage, template: PromptTemplate): PromptTemplate[] {
  const entries = readTemplates(storage);
  const current = entries.find(item => item.id === template.id);
  if (!matches(current, template)) throw new Error('This template changed in another tab. Review it before removing.');
  const next = entries.filter(item => item.id !== template.id);
  storage.setItem(TEMPLATES_KEY, JSON.stringify(next));
  return next;
}

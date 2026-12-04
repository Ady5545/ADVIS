export const MAX_TEXT_LENGTH = 20_000;

export const TEXT_FORMATS = [
  { value: 'normalize-spacing', label: 'Normalize spacing' },
  { value: 'remove-blank-lines', label: 'Remove blank lines' },
  { value: 'extract-bullets', label: 'Extract list items' },
] as const;

export type TextFormat = (typeof TEXT_FORMATS)[number]['value'];

export function formatPastedText(source: string, format: TextFormat): string {
  if (source.length > MAX_TEXT_LENGTH) throw new RangeError('Text exceeds the 20,000 character limit.');

  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  switch (format) {
    case 'normalize-spacing':
      return lines.map(line => line.trim().replace(/[^\S\r\n]+/g, ' ')).join('\n').trim();
    case 'remove-blank-lines':
      return lines.filter(line => line.trim() !== '').join('\n');
    case 'extract-bullets':
      return lines.flatMap(line => {
        const item = line.trim().match(/^(?:[-+*•]|\d+[.)])\s+(.+)$/)?.[1];
        return item ? [item] : [];
      }).join('\n');
    default:
      throw new TypeError('Unknown text format.');
  }
}

import type { GuideId } from './jarvisGuideModel';

const aliases: Record<string, GuideId> = {
  reminder: 'reminder', reminders: 'reminder', 'a reminder': 'reminder',
  timer: 'timer', timers: 'timer', 'a timer': 'timer',
  source: 'sources', sources: 'sources', bookmarks: 'sources',
  device: 'devices', devices: 'devices', 'device setup': 'devices',
};

/** Undefined is not a guide request; null opens the list, never the model. */
export function parseLocalGuideIntent(value: string): GuideId | null | undefined {
  const input = value.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.?!]+$/, '');
  const command = /^\/guide(?:\s+(.+))?$/.exec(input);
  if (command) return Object.prototype.hasOwnProperty.call(aliases, command[1]) ? aliases[command[1]] : null;
  if (/^(?:open (?:the )?jarvis guide|what can you guide me through)$/.test(input)) return null;
  if (/^(?:teach|show) me how to (?:set|create|add) (?:a )?reminder$/.test(input)) return 'reminder';
  if (/^(?:teach|show) me how to (?:set|start) (?:a )?timer$/.test(input)) return 'timer';
  if (/^(?:teach|show) me how to (?:save|add) (?:a )?source$/.test(input)) return 'sources';
  if (/^(?:show|teach) me how to (?:pair|connect|enroll) (?:a )?device$/.test(input)) return 'devices';
  return undefined;
}

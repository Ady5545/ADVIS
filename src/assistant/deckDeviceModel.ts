import { attendedReadiness } from './attendedDeviceFlow';

export function summarizeDeckDevices(raw: unknown, controllerId: string, now: number, rtcAvailable: boolean) {
  if (!Array.isArray(raw)) throw new Error('Device directory did not return a list.');
  const seen = new Set<string>();
  const rows = raw.map(value => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Invalid device entry.');
    const row = value as Record<string, unknown>;
    const { id, status } = row;
    if (typeof id !== 'string' || !id || seen.has(id) || (status !== 'ONLINE' && status !== 'OFFLINE')) {
      throw new Error('Invalid device status or identity.');
    }
    seen.add(id);
    return {
      id, status: status as 'ONLINE' | 'OFFLINE',
      lastSeen: typeof row.lastSeen === 'number' && row.lastSeen > 0 && Number.isFinite(new Date(row.lastSeen).getTime())
        ? row.lastSeen : 0,
      current: id === controllerId || row.current === true,
      platform: typeof row.platform === 'string' ? row.platform : '',
      name: typeof row.name === 'string' ? row.name.trim().slice(0, 64) : '',
      capabilities: Array.isArray(row.capabilities) ? row.capabilities.filter((cap): cap is string => typeof cap === 'string') : [],
      unattendedReady: row.unattendedReady === true,
      foreground: typeof row.foreground === 'boolean' ? row.foreground : undefined,
    };
  });
  const online = rows.filter(row => row.status === 'ONLINE').length;
  // This is a capability hint, not a session status. The Devices panel re-checks its active
  // session and the device owner's approval before opening an attended view.
  const eligible = rows.filter(row => attendedReadiness({
    selected: row, selectedId: row.id, controllerId, lastDirectorySync: now, now, rtcAvailable, sessionActive: false,
  }).ready).length;
  const mostRecentPeer = rows.reduce<(typeof rows)[number] | undefined>((last, row) =>
    !row.current && row.lastSeen > (last?.lastSeen ?? 0) ? row : last, undefined);
  return { online, offline: rows.length - online, eligible, mostRecentPeer };
}

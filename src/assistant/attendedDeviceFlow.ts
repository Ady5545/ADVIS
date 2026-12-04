import { deviceKind } from './deviceReadiness';

type EnrolledDevice = {
  id: string;
  platform: string;
  status: 'ONLINE' | 'OFFLINE';
  lastSeen: number;
  current?: boolean;
  capabilities?: string[];
  unattendedReady?: boolean;
  foreground?: boolean;
};
type ReadinessArgs = {
  selected?: EnrolledDevice;
  selectedId?: string;
  controllerId: string;
  lastDirectorySync: number;
  now: number;
  rtcAvailable: boolean;
  sessionActive: boolean;
};

export function orderEnrolledDevices<T extends Pick<EnrolledDevice, 'id' | 'status' | 'lastSeen' | 'current'>>(devices: T[], controllerId: string) {
  const rank = (device: T) => device.current || device.id === controllerId ? 0 : device.status === 'ONLINE' ? 1 : 2;
  const seen = (device: T) => Number.isFinite(device.lastSeen) ? device.lastSeen : 0;
  return [...devices].sort((left, right) => rank(left) - rank(right) || seen(right) - seen(left));
}

export function attendedReadiness({ selected, selectedId, controllerId, lastDirectorySync, now, rtcAvailable, sessionActive }: ReadinessArgs) {
  const kind = deviceKind(selected);
  const blocked = (label: string, detail: string) => ({ ready: false, kind, label, detail });
  if (sessionActive) return blocked('A session is already open', 'End the current session before starting another.');
  if (!selectedId || selectedId.startsWith('tab:')) return blocked('Select a device', 'Choose an enrolled device to see its options.');
  if (selectedId === controllerId || selected?.current) return blocked('This browser', 'Open Devices from a second enrolled browser to view this computer.');
  if (!selected) return blocked('Device not in the directory', 'Wait for the directory to refresh or select a different device.');
  if (!lastDirectorySync || now - lastDirectorySync >= 35_000) {
    return blocked('Directory is not current', 'Wait for a successful private directory sync before requesting a view.');
  }
  if (selected.status !== 'ONLINE') return blocked('Device offline', 'Keep this device enrolled and open ADVIS there to reconnect.');
  if (!rtcAvailable) return blocked('Browser cannot share this connection', 'Open ADVIS in a current browser with WebRTC support.');
  if (kind === 'desktop') {
    const flags = selected.capabilities || [];
    if (!flags.includes('FULL_DESKTOP_CAPTURE') || !flags.includes('ATTENDED_DESKTOP_CAPTURE') ||
        flags.includes('UNATTENDED_DESKTOP') || selected.unattendedReady) {
      return blocked('Attended sharing unavailable', 'This Desktop Agent does not advertise an attended-only session. Use its enrolled browser to request a screen view; do not enable unattended access for this.');
    }
    return { ready: true, kind, label: 'Ready to ask the Desktop Agent', detail: 'The person at the device must approve a display. This request is view only.' };
  }
  if (kind === 'tab') {
    if (selected.capabilities?.includes('SCREEN_CAPTURE_UNAVAILABLE')) return blocked('Screen capture not supported', 'Open ADVIS in a current desktop browser on the target or use an attended-ready Desktop Agent.');
    if (selected.foreground === false) return blocked('Open ADVIS on the other device', 'Bring the enrolled ADVIS tab to the foreground so the person there can approve sharing.');
    return { ready: true, kind, label: 'Ready to request a view', detail: 'The person at the other device must approve and choose a screen, window, or tab. An entire display can be viewed, not controlled, from this browser.' };
  }
  return blocked('Screen sharing not advertised', 'Open an updated ADVIS browser on the device.');
}

export function displayScopeLabel(scope: unknown) {
  switch (scope) {
    case 'monitor': return 'Full display · view only';
    case 'window': return 'Window · view only';
    case 'browser': return 'Browser tab · view only';
    default: return 'Selected screen · view only';
  }
}

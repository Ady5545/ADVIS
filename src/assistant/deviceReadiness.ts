// Presentation and client preflight only. The Core and target agent still authorize every session.
type DirectoryDevice = {
  id: string;
  platform: string;
  status: 'ONLINE' | 'OFFLINE';
  current?: boolean;
  capabilities?: string[];
  unattendedReady?: boolean;
};
type PreflightInput = {
  selected?: DirectoryDevice;
  selectedId?: string;
  controllerId: string;
  lastDirectorySync: number;
  now: number;
  rtcAvailable: boolean;
  sessionActive: boolean;
};
type Preflight = { ready: boolean; kind: 'desktop' | 'tab' | 'unknown'; label: string; detail: string };

export function deviceKind(device?: DirectoryDevice): Preflight['kind'] {
  if (!device) return 'unknown';
  if (device.capabilities?.includes('FULL_DESKTOP_CAPTURE') || device.platform.includes('ADVIS Desktop Agent')) return 'desktop';
  if (device.capabilities?.includes('BROWSER_TAB')) return 'tab';
  return 'unknown';
}

export function checkDeviceReadiness(input: PreflightInput): Preflight {
  const { selected, selectedId, controllerId, lastDirectorySync, now, rtcAvailable, sessionActive } = input;
  const kind = deviceKind(selected);
  const blocked = (label: string, detail: string): Preflight => ({ ready: false, kind, label, detail });
  if (sessionActive) return blocked('Session already open', 'End the current session before opening another one.');
  if (!selectedId) return blocked('Select a device', 'Choose a different enrolled device from your directory.');
  if (selectedId.startsWith('tab:')) return blocked('Browser tab shortcut', 'Select a device from the private directory to start a session.');
  if (selectedId === controllerId || selected?.current) return blocked('This device', 'Use a second enrolled browser to control this computer.');
  if (!selected) return blocked('Device not listed', 'Wait for the directory to refresh, then reselect the device.');
  if (!lastDirectorySync || now - lastDirectorySync >= 35000) return blocked('Directory not current', 'Wait for a successful directory refresh before connecting.');
  if (selected.status !== 'ONLINE') return blocked('Device offline', 'Open ADVIS or its Desktop Agent on the target machine.');
  if (!rtcAvailable) return blocked('Browser cannot connect', 'Open ADVIS in a browser with WebRTC support.');
  if (kind === 'desktop') {
    if (!selected.capabilities?.includes('FULL_DESKTOP_CAPTURE') || !selected.unattendedReady) {
      return blocked('Desktop setup required', 'On the target laptop, open ADVIS Desktop Agent and check its display selection and capture permissions. The browser cannot grant them.');
    }
    return { ready: true, kind, label: 'Desktop agent reports ready', detail: 'This requests a session using the target’s existing local settings. It is not connected until a display stream arrives.' };
  }
  if (kind === 'tab') {
    return { ready: true, kind, label: 'ADVIS tab only', detail: 'The other browser must accept sharing. Tab sharing does not provide full desktop access.' };
  }
  return blocked('Sharing not advertised', 'Open an updated ADVIS browser or Desktop Agent on that device.');
}

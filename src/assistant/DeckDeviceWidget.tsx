import { useEffect, useState } from 'react';
import { Network } from 'lucide-react';
import { summarizeDeckDevices } from './deckDeviceModel';

const networkKeys = ['advis_network_id', 'advis_device_id', 'advis_device_token'];

type DeckDeviceProps = {
  ownerPaired: boolean;
  active: boolean;
  refreshKey: number;
  onOpenDevices: () => void;
};

type Readout = { text: string; description?: string };

export function DeckDeviceWidget({ ownerPaired, active, refreshKey, onOpenDevices }: DeckDeviceProps) {
  const [readout, setReadout] = useState<Readout | null>(null);
  useEffect(() => {
    setReadout(null);
    if (!ownerPaired || !active) return;

    let disposed = false;
    let request: AbortController | undefined;
    let interval: number | undefined;

    function cancelPending() {
      window.clearTimeout(interval);
      request?.abort();
      request = undefined;
    }

    async function refresh() {
      cancelPending();
      if (document.visibilityState !== 'visible' || disposed) {
        setReadout(null);
        return;
      }
      let credentials: string[];
      try {
        credentials = networkKeys.map(key => window.localStorage.getItem(key) ?? '');
      } catch {
        setReadout({ text: 'Device storage unavailable' });
        return;
      }
      const [networkId, deviceId, token] = credentials;
      if (!networkId || !deviceId || !token) {
        setReadout({ text: 'No device network yet' });
        return;
      }
      if (navigator.onLine === false) {
        setReadout({ text: 'Directory offline' });
        return;
      }

      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      try {
        const query = new URLSearchParams({ networkId, deviceId });
        const response = await fetch('/api/network/devices?' + query, {
          method: 'GET', headers: { Authorization: 'Bearer ' + token }, cache: 'no-store',
          credentials: 'omit', redirect: 'error', signal: controller.signal,
        });
        if (response.status === 401 || response.status === 403) {
          if (request === controller && !disposed) setReadout({ text: 'Enrollment not verified' });
          return;
        }
        if (!response.ok) throw new Error('Device directory unavailable.');
        const time = Date.now();
        const { online, offline, eligible, mostRecentPeer } = summarizeDeckDevices(
          await response.json(), deviceId, time, typeof RTCPeerConnection === 'function',
        );
        if (disposed || request !== controller) return;
        const peer = mostRecentPeer
          ? `Last other device seen: ${mostRecentPeer.name || 'enrolled device'}, ${new Date(mostRecentPeer.lastSeen).toLocaleString()}. `
          : '';
        setReadout({
          text: online + offline ? `${online} online · ${offline} offline` : 'No enrolled devices',
          description: peer + (eligible
            ? `${eligible} ${eligible === 1 ? 'device advertises' : 'devices advertise'} attended sharing. Open Devices to check readiness and request approval.`
            : 'Open Devices for the directory and sharing options.'),
        });
      } catch {
        if (!disposed && request === controller) setReadout({ text: 'Directory unavailable' });
      } finally {
        window.clearTimeout(timeout);
        if (!disposed && request === controller) {
          request = undefined;
          interval = window.setTimeout(() => void refresh(), 22_000);
        }
      }
    }

    const onRefresh = () => void refresh();
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || networkKeys.includes(event.key)) {
        setReadout(null);
        onRefresh();
      }
    };
    onRefresh();
    document.addEventListener('visibilitychange', onRefresh);
    window.addEventListener('online', onRefresh);
    window.addEventListener('offline', onRefresh);
    window.addEventListener('storage', onStorage);
    return () => {
      disposed = true;
      cancelPending();
      document.removeEventListener('visibilitychange', onRefresh);
      window.removeEventListener('online', onRefresh);
      window.removeEventListener('offline', onRefresh);
      window.removeEventListener('storage', onStorage);
    };
  }, [ownerPaired, active, refreshKey]);

  const current = ownerPaired && active ? readout : null;
  return <button type="button" className="advis-orbit-widget" data-widget="devices" onClick={onOpenDevices}
    aria-description={current?.description} title={current?.description}>
    <Network size={18} aria-hidden="true" />
    <span><strong>Device Constellation</strong><small>{
      !ownerPaired ? 'Owner pairing required' : !active ? 'Open Devices' : current?.text ?? 'Checking directory…'
    }</small></span>
  </button>;
}

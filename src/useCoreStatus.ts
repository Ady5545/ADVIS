import { useEffect, useState } from 'react';

export type CoreStatus = 'checking' | 'configured' | 'not_configured' | 'unreachable';

export const coreStatusText: Record<CoreStatus, string> = {
  checking: 'Checking Core',
  configured: 'Model configured',
  not_configured: 'Model not configured',
  unreachable: 'Core unavailable',
};

export function useCoreStatus(): CoreStatus {
  const [status, setStatus] = useState<CoreStatus>('checking');
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => controller.abort(), 5000);
    async function check() {
      try {
        const res = await fetch('/api/core-status', { signal: controller.signal });
        if (!res.ok) throw new Error('Core unavailable');
        const data = await res.json();
        if (data.service !== 'advis-core' || !['configured', 'not_configured'].includes(data.intelligence)) {
          throw new Error('Unknown Core response');
        }
        if (active) setStatus(data.intelligence);
      } catch {
        if (active) setStatus('unreachable');
      } finally {
        window.clearTimeout(timer);
      }
    }
    void check();
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);
  return status;
}

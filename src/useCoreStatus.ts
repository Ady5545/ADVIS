import { useEffect, useState } from 'react';

export type CoreStatus = 'checking' | 'configured' | 'not_configured' | 'unreachable';

export const coreStatusText: Record<CoreStatus, string> = {
  checking: 'Checking Core',
  configured: 'Hosted model configured',
  not_configured: 'Hosted model not configured',
  unreachable: 'Core unavailable',
};

export function useCoreStatus(): CoreStatus {
  const [status, setStatus] = useState<CoreStatus>('checking');
  useEffect(() => {
    let controller: AbortController | undefined;
    let timeout: number | undefined;
    let active = true;
    const replace = () => {
      window.clearTimeout(timeout);
      controller?.abort();
    };
    async function check() {
      replace();
      const request = new AbortController();
      controller = request;
      timeout = window.setTimeout(() => request.abort(), 5000);
      try {
        const res = await fetch('/api/core-status', { signal: request.signal, cache: 'no-store' });
        if (!res.ok) throw new Error('Core unavailable');
        const data = await res.json();
        if (data.service !== 'advis-core' || !['configured', 'not_configured'].includes(data.intelligence)) {
          throw new Error('Unknown Core response');
        }
        if (active && controller === request) setStatus(data.intelligence);
      } catch {
        if (active && controller === request) setStatus('unreachable');
      } finally {
        if (controller === request) window.clearTimeout(timeout);
      }
    }
    function lostNetwork() {
      replace();
      controller = undefined;
      setStatus('unreachable');
    }
    void check();
    window.addEventListener('online', check);
    window.addEventListener('offline', lostNetwork);
    return () => {
      active = false;
      replace();
      window.removeEventListener('online', check);
      window.removeEventListener('offline', lostNetwork);
    };
  }, []);
  return status;
}

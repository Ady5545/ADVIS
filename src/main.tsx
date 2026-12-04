import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import './assistant/deckMotion.css';
import './assistant/softGlass.css';

const root = ReactDOM.createRoot(document.getElementById('root')!);
const hash = new URLSearchParams(location.hash.slice(1));
const setup = hash.get('owner-setup') || '';
if (hash.has('owner-setup')) {
  // The one-use terminal secret is never part of a request URL or a retained history entry.
  hash.delete('owner-setup');
  history.replaceState(null, '', location.pathname + location.search + (hash.size ? '#' + hash.toString() : ''));
}

const mode = new URLSearchParams(location.search).get('mode');
if (mode === 'guest' || mode === 'private') {
  // Deliberately do not import or mount App, storage-backed tools, tracking, or the owner client.
  void import('./assistant/EphemeralWorkspace').then(({ EphemeralWorkspace }) => root.render(<EphemeralWorkspace mode={mode} />));
} else {
  void Promise.all([import('./App'), import('./TrackingProvider'), import('./assistant/ownerWorkspace')])
    .then(async ([{ default: App }, { TrackingProvider }, { initializeOwnerWorkspace }]) => {
      const owner = await initializeOwnerWorkspace(setup);
      root.render(<TrackingProvider><App ownerWorkspace={owner} /></TrackingProvider>);
    });
}

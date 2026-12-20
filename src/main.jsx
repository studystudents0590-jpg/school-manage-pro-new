import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './style.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Keep the installed PWA in sync with the latest Vercel deployment.
if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Reload only when an already-installed worker is replaced.
    if (hadController && !refreshing) {
      refreshing = true;
      window.location.reload();
    }
  });

  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', {
        updateViaCache: 'none'
      });

      // Check the deployed worker immediately whenever the app is opened.
      await registration.update();

      // Also check when the app returns to the foreground.
      const checkForUpdates = async () => {
        try {
          await registration.update();
        } catch (error) {
          console.warn('PWA update check failed:', error);
        }
      };

      window.addEventListener('focus', checkForUpdates);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdates();
      });

      // Covers long-running app sessions without requiring a reinstall.
      window.setInterval(checkForUpdates, 60 * 60 * 1000);
      console.log('PWA Service Worker registered and update check enabled');
    } catch (error) {
      console.error('Service Worker registration/update failed:', error);
    }
  });
}

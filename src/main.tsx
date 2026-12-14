import './lib/migrateStorage';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';
import { migrateLocalDatabase, requestPersistentStorage } from './lib/db';
import { ensureProfile } from './lib/repo';
import { startAutoSync } from './lib/sync';
import { unlockAudio } from './lib/timer';

registerSW({ immediate: true });

// iOS só libera áudio após um gesto do usuário
window.addEventListener('pointerdown', unlockAudio, { passive: true });
window.addEventListener('touchend', unlockAudio, { passive: true });

async function boot() {
  try {
    const saved = JSON.parse(localStorage.getItem('gymtrack-theme') ?? 'null');
    if (saved === 'light') document.documentElement.classList.remove('dark');
  } catch {
    /* ignora */
  }
  await migrateLocalDatabase();
  await ensureProfile();
  void requestPersistentStorage();
  startAutoSync();
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
void boot().catch(error => {
  console.error(error);
  document.getElementById('root')!.textContent = 'Não foi possível abrir seus dados. Não limpe o armazenamento. Recarregue a página para tentar de novo.';
});

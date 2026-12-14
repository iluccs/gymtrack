export function migrateStorage(storage: Storage) {
  for (const suffix of ['theme', 'timer', 'auth', 'auth-code-verifier', 'auth-user']) {
    const oldKey = 'replog-' + suffix;
    const key = 'gymtrack-' + suffix;
    const value = storage.getItem(oldKey);
    if (value === null) continue;
    if (storage.getItem(key) === null) storage.setItem(key, value);
    storage.removeItem(oldKey);
  }
}

if (typeof window !== 'undefined') {
  try {
    migrateStorage(window.localStorage);
  } catch {
    // O navegador pode bloquear o armazenamento local.
  }
}

import { expect, test } from 'vitest';
import Dexie from 'dexie';
import { db, migrateLocalDatabase } from '../../src/lib/db';
import { isBackup, buildBackup } from '../../src/lib/backup';
import { migrateStorage } from '../../src/lib/migrateStorage';

test('migra sessões e proprietário uma vez e preserva backups anteriores', async () => {
  const old = new Dexie('replog');
  old.version(1).stores({profile:'id, dirty', sessions:'id, date, workoutId, status, dirty', meta:'key'});
  await old.table('profile').put({ id: 'me' });
  await old.table('sessions').put({ id: 'a', dirty: 1 });
  await old.table('meta').put({ key: 'owner_user_id', value: 'user' });
  old.close();
  await migrateLocalDatabase();
  expect((await db.meta.get('owner_user_id'))?.value).toBe('user');
  expect(await db.sessions.get('a')).toMatchObject({ dirty: 1 });
  await db.sessions.delete('a');
  await migrateLocalDatabase();
  expect(await db.sessions.count()).toBe(0);
  const backup = await buildBackup();
  expect(backup.app).toBe('GymTrack');
  expect(isBackup({ ...backup, app: 'RepLog' })).toBe(true);
});

test('preserva preferências novas e não restaura login após sair', () => {
  const map = new Map([['replog-auth','session'], ['replog-theme','dark'], ['gymtrack-theme','light']]);
  const storage = {getItem: (k: string) => map.get(k) ?? null, setItem: map.set.bind(map), removeItem: map.delete.bind(map)} as unknown as Storage;
  migrateStorage(storage);
  expect(map.get('gymtrack-auth')).toBe('session');
  expect(map.get('gymtrack-theme')).toBe('light');
  map.delete('gymtrack-auth');
  migrateStorage(storage);
  expect(map.has('gymtrack-auth')).toBe(false);
});

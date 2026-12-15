import { getMeta, setMeta } from './db';
import { supabase } from './supabase';

const enabledKey = 'gymtrack-rest-enabled';
const keyId = 'rest-vapid-v1';
export function alertsOn() {
  try { return localStorage.getItem(enabledKey) === '1'; } catch { return false; }
}

export function supported() {
  return !!supabase && 'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;
}

// Each device has its own non-exportable signing key. Never send the private key.
async function keys() {
  let pair = await getMeta<CryptoKeyPair | null>(keyId, null);
  if (!pair) {
    pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    await setMeta(keyId, pair);
  }
  return pair;
}

const encode = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const json = (data: object) => encode(new TextEncoder().encode(JSON.stringify(data)).buffer);

async function signedPush() {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) throw Error('Ative as notificações novamente.');
  const { endpoint } = subscription;
  const pair = await keys();
  const header = json({ typ: 'JWT', alg: 'ES256' });
  const payload = json({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 900, sub: location.origin });
  const data = header + '.' + payload;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(data));
  const pub = await crypto.subtle.exportKey('raw', pair.publicKey);
  return { endpoint, signature: 'vapid t=' + data + '.' + encode(sig) + ', k=' + encode(pub) };
}

export async function enableAlerts() {
  if (await Notification.requestPermission() !== 'granted') throw Error('Permita notificações em Ajustes do iPhone → Notificações → GymTrack.');
  const registration = await navigator.serviceWorker.ready;
  const applicationServerKey = await crypto.subtle.exportKey('raw', (await keys()).publicKey);
  const existing = await registration.pushManager.getSubscription();
  if (existing && existing.options.applicationServerKey && encode(existing.options.applicationServerKey) !== encode(applicationServerKey)) {
    await existing.unsubscribe();
  }
  await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  localStorage.setItem(enabledKey, '1');
}

let pending = Promise.resolve();
let revision = 0;
let confirmed = 0;
export const hasAlert = (end: number) => confirmed === end;

export function scheduleAlert(end: number | null, body = '', test = false) {
  if (!alertsOn()) return Promise.resolve();
  const id = ++revision;
  confirmed = 0;
  const task = pending.then(async () => {
    if (id !== revision || !supabase) return;
    const tooLong = end && end - Date.now() > 270000;
    const push = end && !tooLong ? await signedPush() : {};
    let session = (await supabase.auth.getSession()).data.session;
    if (session?.expires_at && session.expires_at * 1000 < (end || Date.now()) + 15000)
      session = (await supabase.auth.refreshSession()).data.session;
    if (!session) throw Error('Entre novamente para ativar os avisos.');
    const cache = await caches.open('gymtrack-alerts');
    if (end && !tooLong) await cache.put('/rest-info', new Response(JSON.stringify({ end, body, test })));
    else await cache.delete('/rest-info');
    if (id !== revision) return;
    const delay = end && !tooLong ? Math.max(0, end - Date.now()) : 0;
    const response = await fetch('/api/rest', {
      method: 'POST', keepalive: true, signal: AbortSignal.timeout(12000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
      body: JSON.stringify({ ...push, delay }),
    });
    if (response.status !== 202) throw Error('Não foi possível agendar o aviso. Confira sua conexão e tente novamente.');
    if (tooLong) throw Error('Acima de 4min30, o aviso funciona só com o app aberto.');
    if (id === revision && delay && !test) confirmed = end!;
  });
  pending = task.catch(() => {});
  return task;
}

export async function disableAlerts() {
  if (!alertsOn()) return;
  const cancel = scheduleAlert(null);
  localStorage.removeItem(enabledKey);
  try { await cancel; } finally {
    const registration = await navigator.serviceWorker.getRegistration();
    await (await registration?.pushManager.getSubscription())?.unsubscribe();
    await caches.delete('gymtrack-alerts');
  }
}

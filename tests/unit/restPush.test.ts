import { afterEach, expect, test, vi } from 'vitest';

const tasks = vi.hoisted(() => [] as Promise<void>[]);
vi.mock('@vercel/functions', () => ({ waitUntil: (task: Promise<void>) => tasks.push(task) }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  tasks.length = 0;
});

test('apenas o último descanso gera push e pausar invalida o aviso pendente', async () => {
  vi.useFakeTimers();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'public');
  const { default: handler } = await import('../../api/rest.mjs');
  let ticket = '';
  const sent: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/auth/v1/user')) {
      if (init.body) ticket = JSON.parse(String(init.body)).data.gymtrack_rest_ticket;
      return Response.json({ user_metadata: { gymtrack_rest_ticket: ticket } });
    }
    sent.push(url);
    return new Response(null, { status: 201 });
  });
  async function schedule(delay: number, path: string) {
    let result = 0;
    await handler({ method: 'POST', headers: { authorization: 'Bearer test' },
      body: { delay, endpoint: 'https://web.push.apple.com/' + path, signature: 'vapid t=a.b.c, k=' + 'a'.repeat(87) } },
      { setHeader() {}, status(code: number) { result = code; return this; }, end() {}, json() {} });
    return result;
  }
  expect(await schedule(271000, 'too-long')).toBe(400);
  expect(await schedule(10000, 'old')).toBe(202);
  await schedule(0, 'cancel');
  await vi.advanceTimersByTimeAsync(11000);
  expect(sent).toEqual([]);
  await schedule(10000, 'first');
  await schedule(25000, 'second');
  await vi.advanceTimersByTimeAsync(26000);
  await Promise.all(tasks);
  expect(sent).toEqual(['https://web.push.apple.com/second']);
});

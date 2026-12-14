import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
// Chave publicável (sb_publishable_...). A antiga chave "anon" também funciona.
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

/** true quando as variáveis do Supabase estão definidas; caso contrário o app roda em modo local. */
export const cloudEnabled = !!(url && key && !url.includes('SEU-PROJETO'));

export const supabase: SupabaseClient | null = cloudEnabled
  ? createClient(url as string, key as string, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'gymtrack-auth' },
    })
  : null;

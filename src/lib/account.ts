import type { SupabaseClient, User } from '@supabase/supabase-js';

/**
 * Primeiro acesso: a conta é criada no painel do Supabase com uma senha provisória.
 * Enquanto `user_metadata.password_set` não for true, o app pede que a pessoa crie
 * a própria senha antes de liberar o resto. A marca fica na própria conta (sem tabela nova).
 */
export const PASSWORD_SET_FLAG = 'password_set';
export const MIN_PASSWORD = 8;

export function needsPasswordSetup(user: Pick<User, 'user_metadata'> | null | undefined): boolean {
  if (!user) return false;
  return user.user_metadata?.[PASSWORD_SET_FLAG] !== true;
}

/** Valida no aparelho antes de enviar. Retorna a mensagem de erro ou null. */
export function validateNewPassword(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD) return `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`;
  if (password.trim() !== password) return 'A senha não pode começar nem terminar com espaço.';
  if (password !== confirm) return 'As senhas não conferem.';
  return null;
}

/** Traduz os erros do Supabase Auth para mensagens curtas. */
export function passwordErrorMessage(error: { code?: string; message?: string } | null | undefined, online = true): string {
  if (!online) return 'Sem conexão. Conecte-se para salvar a senha.';
  switch (error?.code) {
    case 'same_password':
      return 'Escolha uma senha diferente da atual.';
    case 'weak_password':
      return 'Senha fraca. Use mais caracteres, misturando letras e números.';
    case 'reauthentication_needed':
    case 'session_not_found':
    case 'session_expired':
      return 'Sua sessão expirou. Saia e entre de novo para trocar a senha.';
    default:
      return 'Não foi possível salvar a senha. Tente de novo.';
  }
}

/** Define a senha e marca a conta como "senha já definida" numa única chamada. */
export async function setOwnPassword(client: SupabaseClient, password: string): Promise<string | null> {
  const { error } = await client.auth.updateUser({ password, data: { [PASSWORD_SET_FLAG]: true } });
  if (!error) return null;
  return passwordErrorMessage(error, typeof navigator === 'undefined' ? true : navigator.onLine);
}

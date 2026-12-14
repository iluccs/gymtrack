import { describe, expect, it, vi } from 'vitest';
import { needsPasswordSetup, passwordErrorMessage, setOwnPassword, validateNewPassword } from '../../src/lib/account';

describe('primeiro acesso', () => {
  it('exige criar senha enquanto a conta não tiver password_set', () => {
    expect(needsPasswordSetup({ user_metadata: {} })).toBe(true);
    expect(needsPasswordSetup({ user_metadata: { password_set: false } })).toBe(true);
    expect(needsPasswordSetup({ user_metadata: { password_set: 'true' } })).toBe(true);
    expect(needsPasswordSetup({ user_metadata: { password_set: true } })).toBe(false);
    expect(needsPasswordSetup(null)).toBe(false);
  });

  it('valida a nova senha no aparelho', () => {
    expect(validateNewPassword('1234567', '1234567')).toMatch(/pelo menos 8/);
    expect(validateNewPassword(' abcdefgh', ' abcdefgh')).toMatch(/espaço/);
    expect(validateNewPassword('abcdefgh', 'abcdefgx')).toMatch(/não conferem/);
    expect(validateNewPassword('abcdefgh', 'abcdefgh')).toBeNull();
  });

  it('traduz os erros do Supabase', () => {
    expect(passwordErrorMessage({ code: 'same_password' })).toMatch(/diferente/);
    expect(passwordErrorMessage({ code: 'weak_password' })).toMatch(/fraca/);
    expect(passwordErrorMessage({ code: 'qualquer' }, false)).toMatch(/Sem conexão/);
  });

  it('salva a senha e marca a conta numa única chamada', async () => {
    const updateUser = vi.fn().mockResolvedValue({ data: {}, error: null });
    const client = { auth: { updateUser } } as never;
    expect(await setOwnPassword(client, 'minhasenha1')).toBeNull();
    expect(updateUser).toHaveBeenCalledWith({ password: 'minhasenha1', data: { password_set: true } });
    updateUser.mockResolvedValueOnce({ data: {}, error: { code: 'same_password' } });
    expect(await setOwnPassword(client, 'minhasenha1')).toMatch(/diferente/);
  });
});

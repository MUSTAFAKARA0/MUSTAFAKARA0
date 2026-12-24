/**
 * G-SEC-11 (M-2): şifre değiştikten sonra "şifre değişikliği bekliyor" bayrağını temizler.
 *
 * Bayrak temizlenemezse kişi panelde Hesabım'a kilitli kalır; bu yüzden hata yutulmaz: bir kez yeniden denenir, yine olmazsa
 * false döner (çağıran kişiye açık ileti gösterir: sözlük panel/oturum › sifre.bayrak) ve yalnız hata kodu loglanır (kimlik, e-posta, şifre yok).
 * Çerçeveden bağımsızdır (birim testi gerçek davranışı sınar: tests/unit/password-change-gate.test.mjs).
 */
export type ClearFlagRpc = () => PromiseLike<{ error: { code?: string | null; message?: string } | null }>;

export async function clearPasswordChangeFlag(rpc: ClearFlagRpc, log: (message: string, detail: Record<string, string>) => void = console.error): Promise<boolean> {
  let code = 'yok';
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const { error } = await rpc();
      if (!error) return true;
      code = error.code ?? 'yok';
    } catch {
      code = 'istisna';
    }
  }
  log('[auth] clear_password_change_required failed', { code });
  return false;
}

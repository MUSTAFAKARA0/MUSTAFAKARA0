/**
 * Konsolun plan ataması ve deneme bitişi, testlerde. payment_refund (IK) uygulanmışsa türsüz fonksiyonlar oturuma kapalıdır: türlü olan
 * çağrılır, dönem ileri gidiyorsa "ücretsiz" seçilir. Tür kuralının kendisi: tests/security/payment-refund.test.mjs IK-10, IK-11.
 */
async function call(client, fn, args) {
  const typed = await client.rpc(`${fn}_typed`, { ...args, p_type: 'free' });
  if (typed.error?.code === 'PGRST202') {
    if (process.env.CI) throw new Error('CI: payment_refund geçişi uygulanmamış');
    return client.rpc(fn, args);
  }
  return typed.error?.message === 'not_an_extension' ? client.rpc(`${fn}_typed`, args) : typed;
}
export const setOrgPlan = (client, args) => call(client, 'platform_set_org_plan', args);
export const setTrialEnd = (client, args) => call(client, 'platform_set_trial_end', args);

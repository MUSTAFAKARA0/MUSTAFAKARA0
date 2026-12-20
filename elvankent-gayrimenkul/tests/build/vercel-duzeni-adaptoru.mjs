/**
 * Vercel'in derleme çıktısı düzenini YERELDE / CI'da yeniden üreten en küçük Next bağdaştırıcısı (yalnız test içindir).
 *
 * Vercel derlemesi `NEXT_ADAPTER_PATH` ile kendi bağdaştırıcısını yükler ("Applying modifyConfig from Vercel"). Bu dosya o
 * bağdaştırıcının immutable varlık kararını AYNEN taklit eder; başka hiçbir şeyi değiştirmez. Kaynak: npm `@vercel/next`
 * 41.0.1, dist/adapter/index.js › modifyConfig:
 *
 *   if (ctx.phase === PHASE_PRODUCTION_BUILD) {
 *     config.experimental.supportsImmutableAssets = // Default to true, allow users to opt-out
 *       (config.experimental.supportsImmutableAssets ?? true) && process.env.VERCEL_IMMUTABLE_STATIC_FILES_ENABLED === "1";
 *   }
 *
 * (Altyapı bayrağı burada hep açık sayılır: Vercel'in en kötü durumu.) Bağdaştırıcı yalnız experimental değeri yazar; Next
 * (node_modules/next/dist/server/config.js › finalizeConfig) kullanıcının üst düzey `supportsImmutableAssets` değeri
 * verilmişse onu korur. Böylece:
 * - next.config.ts'te `supportsImmutableAssets: false` VARKEN tarayıcı parçaları `.next/static/chunks` altına yazılır
 *   (CI'daki "Vercel düzeni" adımı GSAP_TELIF_BEKLENEN_ISTEMCI_KLASORU=static/chunks ile bunu doğrular);
 * - bu ayar kaldırılırsa parçalar `.next/static/immutable/chunks` altına gider ve aynı adım düşer (başlıklar Vercel'de
 *   yayına ulaşmaz; bkz. next.config.ts açıklaması).
 * Kullanım: `NEXT_ADAPTER_PATH="$PWD/tests/build/vercel-duzeni-adaptoru.mjs" npm run build` (günlükte
 * "Applying modifyConfig from vercel-duzeni-deneme" satırı bağdaştırıcının yüklendiğini gösterir).
 */
const vercelDuzeniAdaptoru = {
  name: 'vercel-duzeni-deneme (Vercel modifyConfig taklidi)',
  modifyConfig(config, ctx) {
    if (ctx?.phase === 'phase-production-build') {
      config.experimental ??= {};
      config.experimental.supportsImmutableAssets = config.experimental.supportsImmutableAssets ?? true;
    }
    return config;
  },
};

export default vercelDuzeniAdaptoru;

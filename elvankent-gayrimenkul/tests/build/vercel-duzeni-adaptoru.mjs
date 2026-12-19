/**
 * Vercel'in derleme çıktısı düzenini YERELDE / CI'da yeniden üreten en küçük Next bağdaştırıcısı (yalnız test içindir).
 *
 * Vercel derlemesi `NEXT_ADAPTER_PATH` ile kendi bağdaştırıcısını yükler ("Applying modifyConfig from Vercel"); bu
 * bağdaştırıcının modifyConfig'i `supportsImmutableAssets`'i açar ve Next (Turbopack) tarayıcı parçalarını
 * `.next/static/chunks` yerine `.next/static/immutable/chunks` altına yazar (node_modules/next/dist/server/config.js:
 * "In the real world, this is done by the adapter's modifyConfig"). Bu dosya yalnız o ayarı açar; başka hiçbir şeyi
 * değiştirmez. Kullanım: `NEXT_ADAPTER_PATH="$PWD/tests/build/vercel-duzeni-adaptoru.mjs" npm run build`.
 */
const vercelDuzeniAdaptoru = {
  name: 'vercel-duzeni-deneme (static/immutable)',
  modifyConfig(config) {
    config.supportsImmutableAssets = true;
    config.experimental = { ...config.experimental, supportsImmutableAssets: true };
    return config;
  },
};

export default vercelDuzeniAdaptoru;

/**
 * P2-F (saat bağımlı test denetimi): "bugün"e göre veri kuran testler İstanbul gece yarısına (UTC+3, yaz saati yok)
 * çok yakın başlarsa veri kurulumu ile doğrulama farklı günlere düşebilir. Bu yardımcı, gece yarısına `marginMs`'den az
 * kaldıysa yeni gün başlayana kadar bekler; beklentiler GEVŞETİLMEZ, yalnız kurulum ve doğrulama aynı güne alınır.
 */
const DAY = 86_400_000;
const IST = 3 * 3_600_000;

/** İstanbul gece yarısına kalan süre (ms) */
export function msToIstanbulMidnight(now = Date.now()) {
  return DAY - ((now + IST) % DAY);
}

/** Gece yarısına marginMs'den az kaldıysa gün dönene kadar (+5 sn) bekler; beklenen süreyi döndürür */
export async function avoidIstanbulMidnight(marginMs = 120_000, now = Date.now()) {
  const left = msToIstanbulMidnight(now);
  if (left >= marginMs) return 0;
  const wait = left + 5_000;
  await new Promise((r) => setTimeout(r, wait));
  return wait;
}

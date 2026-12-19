'use client';

import { useRef } from 'react';
import { useMotion } from '@/lib/motion/gsap';
import { MOTION, countValue, seconds } from '@/lib/motion/tokens';

const nf = (decimals: number) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/**
 * Sayaç (ortak ilkel): gerçek değer sunucu çıktısında yazılıdır; istemcide, öğe görününce 0'dan o değere sayar ve
 * tam olarak sunucudaki metinle biter. "Hareketi azalt"ta ya da JavaScript'siz sayfada değer baştan beri yerindedir.
 * Rakamlar tabular (genişlik değişmez → yerleşim kaymaz). Ekran okuyucu son değeri ayrı bir sr-only metinden okur; animasyonlu metin aria-hidden'dır (rolsüz span'da aria-label güvenilmez).
 * Yalnız GERÇEK veriyle kullanılır (uydurma istatistik yok, KARAY-31): `value` sayfaya zaten yazılan sayıdır.
 */
export function CountUp({ value, decimals = 0, prefix = '', suffix = '', when = 'scroll', className }: { value: number; decimals?: number; prefix?: string; suffix?: string; when?: 'scroll' | 'mount'; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const final = `${prefix}${nf(decimals).format(value)}${suffix}`;
  useMotion(
    ref,
    ({ gsap, root }) => {
      if (!Number.isFinite(value) || value === 0) return;
      const box = { p: 0 };
      // React'in tuttuğu metin düğümü yerinde güncellenir (textContent düğümü değiştirir, React güncellemesi kaybolurdu)
      const node = root.firstChild?.firstChild;
      if (!node) return;
      const write = () => {
        node.nodeValue = box.p >= 1 ? final : `${prefix}${nf(decimals).format(countValue(value, box.p, decimals))}${suffix}`;
      };
      gsap.to(box, {
        p: 1,
        duration: seconds('scene') * 0.85,
        ease: 'power2.out',
        onStart: write,
        onUpdate: write,
        onComplete: write,
        scrollTrigger: when === 'scroll' ? { trigger: root, start: MOTION.scrollStart, once: true } : undefined,
      });
      // Kesintide (sayfadan çıkış, "hareketi azalt" açılması) metin son değerine döner
      return () => {
        node.nodeValue = final;
      };
    },
    [value, decimals, prefix, suffix, when],
    // scroll: tween'in scrollTrigger seçeneği ScrollTrigger eklentisini ister; yalnız bu durumda ayrı parça yüklenir
    { scroll: when === 'scroll' },
  );
  return (
    <span ref={ref} className={className} style={{ fontVariantNumeric: 'tabular-nums' }} data-ks-motion="count" data-ks-final={final}>
      <span aria-hidden="true" suppressHydrationWarning>{final}</span>
      <span className="sr-only">{final}</span>
    </span>
  );
}

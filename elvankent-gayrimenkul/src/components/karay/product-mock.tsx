import type { CSSProperties } from 'react';

/*
 * Ürün sunumu (APEX, 2027): emlakçı panelinin yeni (APEX + SIGNATURE) ana ekranının HTML ile çizilmiş, gerçeğe yakın kopyası.
 * Panelde gerçekten bulunan bölümler: lacivert yan menü, arama, dört özet kartı, ziyaret/talep grafiği, talep kaynakları.
 * Değerler ÖRNEKTİR (pencere üstünde "Örnek veri" yazar); kişi adı yoktur. Tamamı dekoratiftir (aria-hidden): ekran okuyucu
 * için figür açıklaması page.tsx'tedir. Sayılar sunucu çıktısında son değerindedir; sayma ve çizim animasyonu scroll-scenes.tsx.
 */

const NAV = ['Genel bakış', 'Bugün', 'İlanlar', 'Müşteriler', 'Talepler', 'Satış', 'Takvim', 'Analitik'];
const KPIS: { label: string; value: number; suffix?: string; prefix?: string; hero?: boolean; spark: string }[] = [
  { label: 'Aktif ilanlar', value: 24, hero: true, spark: 'M0 18 L10 15 L20 16 L30 10 L40 11 L50 6 L60 4' },
  { label: 'Müşteriler', value: 86, spark: 'M0 17 L10 16 L20 12 L30 13 L40 9 L50 8 L60 5' },
  { label: 'Gelen talepler', value: 31, spark: 'M0 14 L10 16 L20 11 L30 12 L40 7 L50 9 L60 3' },
  { label: 'Dönüşüm oranı', value: 18, prefix: '%', spark: 'M0 16 L10 14 L20 15 L30 11 L40 12 L50 8 L60 7' },
];
const SOURCES = [
  { label: 'Web sitesi', v: 46, c: 'var(--ky-c1)' },
  { label: 'WhatsApp', v: 28, c: 'var(--ky-c3)' },
  { label: 'Telefon', v: 16, c: 'var(--ky-c4)' },
  { label: 'Diğer', v: 10, c: 'var(--ky-c5)' },
];

/** Donut dilimleri: dairesel çizgi (stroke-dasharray) çevre 100 birim; her dilimin başlangıcı önceki dilimlerin toplamı */
const STARTS = SOURCES.map((_, i) => SOURCES.slice(0, i).reduce((sum, s) => sum + s.v, 0));

function Donut() {
  return (
    <svg className="ky-pm__donut" viewBox="0 0 42 42" focusable="false">
      <circle cx="21" cy="21" r="15.915" className="ky-pm__ring" />
      {SOURCES.map((s, i) => (
        <circle
          key={s.label}
          cx="21"
          cy="21"
          r="15.915"
          className="ky-pm__seg"
          style={{ stroke: s.c, strokeDasharray: `${s.v - 1.5} ${100 - s.v + 1.5}`, strokeDashoffset: `${25 - STARTS[i]}` } as CSSProperties}
        />
      ))}
    </svg>
  );
}

export function ProductMock() {
  return (
    <div className="ky-pm" aria-hidden="true">
      <aside className="ky-pm__side">
        <span className="ky-pm__org">
          <i>Ö</i>
          <span>
            <b>Örnek Gayrimenkul</b>
            <small>Ofis yönetimi</small>
          </span>
        </span>
        <ul>
          {NAV.map((n, i) => (
            <li key={n} data-on={i === 0 ? '' : undefined}>
              <i />
              {n}
            </li>
          ))}
        </ul>
      </aside>
      <div className="ky-pm__main">
        <div className="ky-pm__top">
          <span className="ky-pm__search">İlan, müşteri ya da talep ara</span>
          <span className="ky-pm__new">Yeni ilan</span>
        </div>
        <div className="ky-pm__body">
          <p className="ky-pm__title">Bugün ofisinizde neler oluyor?</p>
          <ul className="ky-pm__kpis">
            {KPIS.map((k) => (
              <li key={k.label} data-hero={k.hero ? '' : undefined}>
                <small>{k.label}</small>
                <b>
                  {k.prefix}
                  <span className="ky-pm__n" data-to={k.value}>
                    {k.value}
                  </span>
                </b>
                <svg viewBox="0 0 60 20" preserveAspectRatio="none" focusable="false">
                  <path d={k.spark} />
                </svg>
              </li>
            ))}
          </ul>
          <div className="ky-pm__row">
            <div className="ky-pm__card ky-pm__card--chart">
              <small>Ziyaret ve talep performansı</small>
              <svg className="ky-pm__chart" viewBox="0 0 300 110" preserveAspectRatio="none" focusable="false">
                <g className="ky-pm__grid">
                  <path d="M0 22H300M0 50H300M0 78H300M0 106H300" />
                </g>
                <path className="ky-pm__area" d="M0 92 C30 88 45 70 75 72 S125 48 150 52 S200 30 225 34 S270 16 300 12 V110 H0 Z" />
                <path className="ky-pm__line" d="M0 92 C30 88 45 70 75 72 S125 48 150 52 S200 30 225 34 S270 16 300 12" />
                <path className="ky-pm__line ky-pm__line--2" d="M0 100 C30 98 50 88 80 90 S130 76 160 78 S210 64 240 66 S280 54 300 50" />
              </svg>
            </div>
            <div className="ky-pm__card ky-pm__card--donut">
              <small>Talep kaynakları</small>
              <Donut />
              <ul className="ky-pm__legend">
                {SOURCES.map((s) => (
                  <li key={s.label}>
                    <i style={{ background: s.c }} />
                    {s.label}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

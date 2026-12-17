import { MODULES, type ModuleVisual } from '@/components/karay/content';

/*
 * Modüller (APEX, 2027): dokuz gerçek modül, farklı büyüklükte kutular; her kutunun kendine özgü küçük arayüz çizimi vardır
 * (yalnız HTML/CSS, dekoratif, aria-hidden). Çizimlerde kişi adı, müşteri sayısı ya da istatistik yoktur: durum ve alan adları
 * ürünün kendi kavramlarıdır. Sınıf adı .ky-bento korunur (rakam şeridi testi kutuları sayar).
 */

function Visual({ kind }: { kind: ModuleVisual }) {
  switch (kind) {
    case 'ilan':
      return (
        <div className="ky-mv ky-mv--ilan">
          <div className="ky-mv__photo" />
          <div className="ky-mv__rows">
            <i className="ky-mv__line ky-mv__line--w70" />
            <i className="ky-mv__line ky-mv__line--w45" />
            <span className="ky-mv__chips">
              <b className="ky-mv__chip ky-mv__chip--live">Yayında</b>
              <b className="ky-mv__chip">Taslak</b>
              <b className="ky-mv__chip">Satıldı</b>
            </span>
          </div>
        </div>
      );
    case 'talep':
      return (
        <ul className="ky-mv ky-mv--list">
          {['Web sitesi', 'İlan sayfası', 'Değerleme'].map((src, i) => (
            <li key={src} style={{ '--i': i } as React.CSSProperties}>
              <i className="ky-mv__dot" />
              <span>{src}</span>
              <b className="ky-mv__chip">{i === 0 ? 'Yeni' : i === 1 ? 'Arandı' : 'Randevu'}</b>
            </li>
          ))}
        </ul>
      );
    case 'musteri':
      return (
        <div className="ky-mv ky-mv--card">
          <i className="ky-mv__avatar" />
          <div className="ky-mv__rows">
            <i className="ky-mv__line ky-mv__line--w60" />
            <i className="ky-mv__line ky-mv__line--w40" />
          </div>
          <ol className="ky-mv__time">
            <li>Not</li>
            <li>Randevu</li>
            <li>Teklif</li>
          </ol>
        </div>
      );
    case 'asama':
      return (
        <div className="ky-mv ky-mv--kanban">
          {['Yeni', 'Görüşme', 'Teklif', 'Kapandı'].map((col, i) => (
            <div key={col} className="ky-mv__col">
              <span>{col}</span>
              {Array.from({ length: [3, 2, 2, 1][i] }, (_, k) => (
                <i key={k} className={`ky-mv__card${i === 1 && k === 0 ? ' ky-mv__card--move' : ''}`} />
              ))}
            </div>
          ))}
        </div>
      );
    case 'gorev':
      return (
        <ul className="ky-mv ky-mv--tasks">
          <li data-done>Fotoğraf çekimi</li>
          <li>Tapu randevusu</li>
          <li>Geri dönüş araması</li>
        </ul>
      );
    case 'kriter':
      return (
        <div className="ky-mv ky-mv--filters">
          {['3+1', 'Bütçe aralığı', 'Bölge', 'Balkon'].map((f) => (
            <b key={f} className="ky-mv__chip">
              {f}
            </b>
          ))}
        </div>
      );
    case 'eslesme':
      return (
        <div className="ky-mv ky-mv--match">
          <span className="ky-mv__node">Kriter</span>
          <svg viewBox="0 0 120 40" aria-hidden="true" focusable="false">
            <path d="M4 20 C40 20 44 6 80 6 M4 20 C40 20 44 34 80 34 M4 20 H80" />
          </svg>
          <span className="ky-mv__stack">
            <i />
            <i />
            <i />
          </span>
        </div>
      );
    case 'site':
      return (
        <div className="ky-mv ky-mv--site">
          <div className="ky-mv__bar">
            <i />
            <i />
            <i />
            <span>ofisiniz.com</span>
          </div>
          <div className="ky-mv__hero" />
          <div className="ky-mv__grid">
            <i />
            <i />
            <i />
          </div>
        </div>
      );
    case 'rapor':
      return (
        <div className="ky-mv ky-mv--chart">
          <svg viewBox="0 0 200 70" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <path className="ky-mv__area" d="M0 58 C30 52 40 40 70 42 S120 22 150 26 S185 10 200 8 V70 H0 Z" />
            <path className="ky-mv__stroke" d="M0 58 C30 52 40 40 70 42 S120 22 150 26 S185 10 200 8" />
            <path className="ky-mv__stroke ky-mv__stroke--2" d="M0 64 C30 62 50 54 80 56 S130 44 160 46 S190 36 200 34" />
          </svg>
          <span className="ky-mv__legend">
            <i />
            Ziyaret
            <i className="ky-mv__legend-2" />
            Talep
          </span>
        </div>
      );
  }
}

export function Modules() {
  return (
    <ul className="ky-bento ky-mods">
      {MODULES.map((m) => (
        <li key={m.key} className={`ky-mod ky-mod--${m.size}`} data-mod={m.key}>
          <div className="ky-mod__art" aria-hidden="true">
            <Visual kind={m.key} />
          </div>
          <div className="ky-mod__txt">
            <span className="ky-mod__ico" aria-hidden="true">
              <m.icon />
            </span>
            <h3>{m.title}</h3>
            <p>{m.text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

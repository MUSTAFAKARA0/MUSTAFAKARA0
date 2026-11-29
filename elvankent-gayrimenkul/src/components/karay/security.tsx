import { LazyCadastreMap } from '@/components/karay/lazy-islands';
import { ROLES, SECURITY } from '@/components/karay/content';
import { Reveal } from '@/components/karay/reveal';

/**
 * Güvenlik ve yalıtım: kadastro haritası (etkileşim CadastreMap'te) + dört gerçek güvence + beş rol. Metinler content.ts'tedir
 * (RLS yalıtımı, rol bazlı yetki, iki adımlı doğrulama, işlem kayıtları); yeni iddia eklenmez.
 */
export function Security() {
  return (
    <section className="ky-sec" id="guvenlik" aria-labelledby="karay-guvenlik">
      <div className="ky-wrap">
        <header className="ky-sh">
          <Reveal>
            <p className="ky-eyebrow">
              09 <b>/ güvenlik ve yalıtım</b>
            </p>
            <h2 id="karay-guvenlik">
              Her ofis kendi çitinin içinde. <em>Komşu parsele geçiş yok.</em>
            </h2>
          </Reveal>
          <Reveal>
            <p className="ky-sec__lead">Haritada bir parsele dokunun ya da Tab ile gezin. Kendi ofisinizin verisi size açık, diğerlerine erişim yok.</p>
          </Reveal>
        </header>
        <LazyCadastreMap>
          <dl className="ky-sec4">
            {SECURITY.map(([title, text]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
          <ul className="ky-roles" aria-label="Rol bazlı yetki rolleri">
            {ROLES.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </LazyCadastreMap>
      </div>
    </section>
  );
}

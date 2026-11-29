'use client';

import { useState, type ReactNode } from 'react';
import { FOOTPRINTS } from '@/components/karay/plan-drawings';

type LotKey = keyof typeof FOOTPRINTS;
const LOTS: readonly LotKey[] = ['mine', 'B', 'C', 'D', 'E', 'F', 'G'];

/** Durum metinleri: yalnızca platformdaki gerçek yalıtım ve yetki modelini (RLS, rol bazlı yetki) anlatır */
function status(sel: LotKey | null): { state: 'idle' | 'mine' | 'denied'; key: string; title: string; text: string } {
  if (sel === null) return { state: 'idle', key: 'yok', title: 'Bir parsel seçin', text: 'Her ofisin ilanları, müşterileri ve talepleri kendi çiti içindedir.' };
  if (sel === 'mine') return { state: 'mine', key: 'Parsel A', title: 'Sizin ofisiniz', text: 'İlanlarınız, müşterileriniz ve talepleriniz yalnızca sizin rolleriniz için açıktır; yetki sunucuda kontrol edilir.' };
  return { state: 'denied', key: `Parsel ${sel}`, title: `Ofis ${sel}: erişim yok`, text: 'Satır düzeyi güvenlik (RLS): bir ofis başka bir ofisin ilanını, müşterisini veya talebini okuyamaz.' };
}

/**
 * Kadastro güvenlik haritası: ofis parselleri. Bir parsele dokunun ya da Tab ile gezip Enter/Boşluk'a basın; kendi ofisiniz açık,
 * diğerleri "Erişim yok". Aynı parsele yeniden basmak seçimi kaldırır. Düğmeler aria-pressed taşır; durum aria-live ile okunur.
 */
export function CadastreMap({ children }: { children?: ReactNode }) {
  const [sel, setSel] = useState<LotKey | null>(null);
  const st = status(sel);
  return (
    <div className="ky-cad">
      <div className="ky-cad__map">
        <div className="ky-cad__grid" role="group" aria-label="Kadastro haritası: ofis parselleri">
          {LOTS.map((k) => (
            <button key={k} type="button" className={k === 'mine' ? 'ky-lotb mine' : 'ky-lotb'} data-k={k} aria-pressed={sel === k} onClick={() => setSel(sel === k ? null : k)}>
              <span className="ky-mono">
                {k === 'mine' ? (
                  'Sizin ofisiniz'
                ) : (
                  <>
                    <i className="pre">Ofis </i>
                    {k}
                  </>
                )}
              </span>
              <small>Parsel {k === 'mine' ? 'A' : k}</small>
              <svg className="ky-fp" viewBox="0 0 84 64" aria-hidden="true" focusable="false">
                <path d={FOOTPRINTS[k]} />
              </svg>
            </button>
          ))}
        </div>
        <p className="ky-cad__scale ky-mono" aria-hidden="true">
          <svg className="ky-north" viewBox="0 0 24 24">
            <path d="M12 3l5 16-5-4-5 4zM12 3v12" />
          </svg>
          K · PAFTA C-07 · ÖLÇEK 1:1000 · ÖRNEK HARİTA
        </p>
      </div>
      <div className="ky-cad__side">
        <div className="ky-cad__st ky-pc" data-s={st.state}>
          <div className="ky-pc__in" aria-live="polite">
            <p className="ky-mono ky-cad__k">
              Seçili parsel <b>{st.key}</b>
            </p>
            <h3>{st.title}</h3>
            <p className="ky-cad__p">{st.text}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

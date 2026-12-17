import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { AuthScene } from '@/components/panel/auth-scene';
import styles from './auth-frame.module.css';

/**
 * Plan paftası çizimi: kadastro parselleri, ada çizgileri, harf etiketleri (A–F, K). Tamamen dekoratif (aria-hidden);
 * renk `--pn-pl` (panel zeminlerine ≥ 3:1). Her iki giriş ailesi aynı çizimi kullanır; çizgiler açılışta bir kez çizilir.
 */
function PlanSketch() {
  return (
    <svg className={styles.plan} viewBox="0 0 720 840" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="au-g1" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M24 0H0V24" fill="none" stroke="currentColor" strokeWidth=".6" />
        </pattern>
        <pattern id="au-g2" width="120" height="120" patternUnits="userSpaceOnUse">
          <path d="M120 0H0V120" fill="none" stroke="currentColor" strokeWidth="1" />
        </pattern>
      </defs>
      <rect className={styles.grid} width="720" height="840" fill="url(#au-g1)" />
      <rect className={styles.grid2} width="720" height="840" fill="url(#au-g2)" />
      <path className={styles.thin} data-au-draw pathLength={1} d="M-20 250C120 200 240 260 360 220S580 180 740 230" />
      <path className={styles.thin} data-au-draw pathLength={1} d="M-20 282C120 232 240 292 360 252S580 212 740 262" />
      <path className={styles.p} data-au-draw pathLength={1} d="M60 110H320L370 160V330H60Z" />
      <path className={styles.p} data-au-draw pathLength={1} d="M400 110H620L660 150V330H400Z" />
      <path className={styles.p} data-au-draw pathLength={1} d="M60 360H250L290 400V560H60Z" />
      <path className={styles.p} data-au-draw pathLength={1} d="M320 360H620L660 400V520H320Z" />
      <path className={styles.p} data-au-draw pathLength={1} d="M320 550H620L660 590V740H320Z" />
      <path className={styles.p} data-au-draw pathLength={1} d="M60 590H250L290 630V740H60Z" />
      <path className={styles.dash} d="M0 790C160 770 300 805 440 780S640 790 720 770" />
      <circle className={styles.thin} cx="650" cy="790" r="20" />
      <path className={styles.thin} d="M650 772V808M642 782L650 772L658 782" />
    </svg>
  );
}

/** Dekoratif marka paneli (aria-hidden): renk zemini + plan çizimi; içerik (`children`) dekoratiftir */
export function AuthPanel({ children }: { children: ReactNode }) {
  return (
    <aside className={styles.panel} aria-hidden="true">
      <AuthScene className={styles.scene}>
        <PlanSketch />
        {children}
      </AuthScene>
    </aside>
  );
}

export const authStyles = styles;

/**
 * Giriş ekranı çerçevesi (APEX + SIGNATURE, 2027). ≥ 960 px'te solda dekoratif marka paneli (aria-hidden; DOM'da formdan
 * SONRA gelir, odak ve okuma sırası form → bağlantılar), sağda açık zeminde form kartı; altında tek sütun: renkli marka
 * bandı + bandın üstüne binen form kartı.
 * family=office: ofis renkleri (kök kapsam `[data-auth-surface="office"]` sunucuda üretilen --pn-* ile), ofis markası.
 * family=platform: KARAYS sabit değerleri (lacivert + mavi). İşaretleme (h1, form, bağlantılar) AuthCard/PlatformAuthCard'dan
 * gelir; form alanları, adları, gizli alanlar ve metinler bu çerçeveden bağımsızdır. Form ve başlık hareketsizdir.
 */
export function AuthFrame({
  family,
  brand,
  title,
  description,
  footer,
  panel,
  children,
}: {
  family: 'office' | 'platform';
  brand: ReactNode;
  title: string;
  description?: string;
  footer: ReactNode;
  panel: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={cx(styles.shell, family === 'platform' ? styles.platform : styles.office)} data-auth-surface={family}>
      <div className={styles.pane}>
        <header className={cx(styles.top, styles.padx)}>
          <div className={styles.brand}>{brand}</div>
        </header>
        <main className={cx(styles.main, styles.padx)}>
          <div className={styles.sheet}>
            <div className={styles.head}>
              <h1>{title}</h1>
              {description && <p>{description}</p>}
            </div>
            <div className={styles.body}>{children}</div>
          </div>
        </main>
        <footer className={cx(styles.foot, styles.padx)}>{footer}</footer>
      </div>
      <AuthPanel>{panel}</AuthPanel>
    </div>
  );
}

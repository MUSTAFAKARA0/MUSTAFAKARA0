import type { CSSProperties, ReactNode } from 'react';
import { cx } from '@/lib/cx';
import styles from './auth-frame.module.css';

const step = (i: number): CSSProperties => ({ '--i': i }) as CSSProperties;

/**
 * Plan paftası çizimi: kadastro parselleri, ada çizgileri, harf etiketleri (A–F, K). Tamamen dekoratif (aria-hidden);
 * renk `--pn-pl` (pafta zeminlerine ≥ 3:1). Her iki giriş ailesi aynı çizimi kullanır.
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
      <path className={cx(styles.thin, styles.draw)} pathLength={1} style={step(0)} d="M-20 250C120 200 240 260 360 220S580 180 740 230" />
      <path className={cx(styles.thin, styles.draw)} pathLength={1} style={step(1)} d="M-20 282C120 232 240 292 360 252S580 212 740 262" />
      <path className={cx(styles.p, styles.draw)} pathLength={1} style={step(1)} d="M60 110H320L370 160V330H60Z" />
      <path className={cx(styles.p, styles.draw)} pathLength={1} style={step(2)} d="M400 110H620L660 150V330H400Z" />
      <path className={cx(styles.p, styles.draw)} pathLength={1} style={step(3)} d="M60 360H250L290 400V560H60Z" />
      <path className={cx(styles.p, styles.draw)} pathLength={1} style={step(4)} d="M320 360H620L660 400V520H320Z" />
      <path className={cx(styles.p, styles.draw)} pathLength={1} style={step(5)} d="M320 550H620L660 590V740H320Z" />
      <path className={cx(styles.p, styles.draw)} pathLength={1} style={step(6)} d="M60 590H250L290 630V740H60Z" />
      <path className={styles.dash} d="M76 126H306L354 174V314H76Z" />
      <path className={styles.dash} d="M76 376H244L274 406V544H76Z" />
      <path className={cx(styles.thin, styles.draw)} pathLength={1} style={step(7)} d="M60 84H660M60 74V94M660 74V94M380 78V90M220 78V90M520 78V90" />
      <path className={styles.dash} d="M0 790C160 770 300 805 440 780S640 790 720 770" />
      <path className={styles.thin} d="M0 812C160 792 300 827 440 802S640 812 720 792" />
      <text x="80" y="150">A</text>
      <text x="420" y="150">B</text>
      <text x="80" y="400">C</text>
      <text x="340" y="400">D</text>
      <text x="340" y="590">E</text>
      <text x="80" y="630">F</text>
      <circle className={styles.thin} cx="650" cy="790" r="20" />
      <path className={styles.thin} d="M650 772V808M642 782L650 772L658 782" />
      <text x="642" y="826">K</text>
    </svg>
  );
}

/** Pafta kabuğu: gün ışığı + ışık huzmesi + plan çizimi; içerik (`children`) dekoratiftir */
export function AuthPanel({ children }: { children: ReactNode }) {
  return (
    <aside className={styles.panel} aria-hidden="true">
      <div className={styles.glow} />
      <div className={styles.beam} />
      <PlanSketch />
      {children}
    </aside>
  );
}

export const authStyles = styles;

/**
 * Giriş ekranı çerçevesi (UI-09): ≥ 960 px'te form + pafta (bölünmüş), altında tek sütun.
 * family=office: ofis renkleri (kök kapsam `[data-auth-surface="office"]` sunucuda üretilen --pn-* ile), ofis markası.
 * family=platform: KARAYS Gece sabit değerleri (17.12.2026). İşaretleme (h1, form, bağlantılar) AuthCard/PlatformAuthCard'dan gelir.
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
            <div className={cx(styles.head, styles.rise)} style={step(0)}>
              <h1>{title}</h1>
              {description && <p>{description}</p>}
            </div>
            <div className={cx(styles.body, styles.rise)} style={step(1)}>
              {children}
            </div>
          </div>
        </main>
        <footer className={cx(styles.foot, styles.padx)}>{footer}</footer>
      </div>
      <AuthPanel>{panel}</AuthPanel>
    </div>
  );
}

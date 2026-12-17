import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '@/lib/cx';

/**
 * KARAYS ortak ilkel bileşenler (APEX + SIGNATURE, 2027). Sunucu bileşenleridir (durum ve etkileşim taşımazlar); stilleri
 * src/styles/karays-ui.css içindedir ve yalnız --ks-* belirteçlerini kullanır. Emlakçı panelinde vurgu ve grafik renkleri
 * o ofisin renginden gelir; karays.com ve platform konsolunda KARAYS mavisidir: bileşen kodu aynıdır.
 * Hareket için: src/components/motion (Reveal, CountUp).
 */

type Heading = 'h1' | 'h2' | 'h3' | 'h4';

/** Bölüm başlığı: üst etiket (isteğe bağlı) + başlık + açıklama. `size` yazı ölçeğindeki adımı seçer. */
export function SectionHeading({
  eyebrow,
  title,
  lead,
  as: Tag = 'h2',
  size = 'h2',
  align = 'start',
  id,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  lead?: ReactNode;
  as?: Heading;
  size?: 'display' | 'h1' | 'h2' | 'h3';
  align?: 'start' | 'center';
  id?: string;
  className?: string;
}) {
  return (
    <header className={cx('ks-sechead', className)} data-align={align}>
      {eyebrow && <p className="ks-eyebrow">{eyebrow}</p>}
      <Tag id={id} className={`ks-${size}`}>
        {title}
      </Tag>
      {lead && <p className="ks-lead">{lead}</p>}
    </header>
  );
}

/**
 * Kart: başlık (isteğe bağlı), açıklama, sağda eylemler ve gövde. `flush` gövde iç boşluğunu kaldırır (tablo, liste).
 * Tıklanabilir kart için gövdeye `<a className="ks-card__link">` konur: tüm kart tıklanır, odak halkası kartta görünür.
 */
export function Card({
  title,
  description,
  actions,
  children,
  as: Tag = 'section',
  headingAs: H = 'h2',
  flush = false,
  className,
  ...rest
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  as?: 'section' | 'article' | 'div' | 'li';
  headingAs?: Heading;
  flush?: boolean;
  className?: string;
} & Omit<HTMLAttributes<HTMLElement>, 'title'>) {
  return (
    <Tag className={cx('ks-card', className)} data-flush={flush ? '' : undefined} {...rest}>
      {(title || actions) && (
        <div className="ks-card__head">
          <div className="min-w-0">
            {title && <H className="ks-card__title">{title}</H>}
            {description && <p className="ks-card__desc">{description}</p>}
          </div>
          {actions && <div className="ks-card__actions">{actions}</div>}
        </div>
      )}
      <div className="ks-card__body">{children}</div>
    </Tag>
  );
}

export interface StatDelta {
  /** Yön: metin rengi + ok; ekran okuyucu için `label` zorunludur (ör. "geçen aya göre yüzde 12 arttı") */
  dir: 'up' | 'down' | 'flat';
  text: string;
  label: string;
}

const ARROW = { up: '↑', down: '↓', flat: '→' } as const;

/**
 * KPI kartı: etiket, değer, dönem farkı, yardımcı metin ve isteğe bağlı ek (ör. mini grafik).
 * `value` hazır metin ya da <CountUp/> olabilir. Değer yoksa "—" verilir (sahte sayı yazılmaz).
 * `emphasis`: ekranın en önemli tek değeri (vurgu renginde dolu kart); bir ekranda en çok bir tane.
 */
export function StatCard({
  label,
  value,
  delta,
  hint,
  icon,
  extra,
  emphasis = false,
  className,
}: {
  label: string;
  value: ReactNode;
  delta?: StatDelta;
  hint?: ReactNode;
  icon?: ReactNode;
  extra?: ReactNode;
  emphasis?: boolean;
  className?: string;
}) {
  return (
    <div className={cx('ks-card ks-stat', className)} data-emphasis={emphasis ? '' : undefined}>
      <div className="ks-stat__top">
        <p className="ks-stat__label">{label}</p>
        {icon && (
          <span className="ks-stat__icon" aria-hidden>
            {icon}
          </span>
        )}
      </div>
      <p className="ks-stat__value">{value ?? '—'}</p>
      {(delta || hint) && (
        <p className="ks-stat__foot">
          {delta && (
            <span className="ks-stat__delta" data-dir={delta.dir}>
              <span aria-hidden>
                {ARROW[delta.dir]} {delta.text}
              </span>
              <span className="sr-only">{delta.label}</span>
            </span>
          )}
          {hint && <span>{hint}</span>}
        </p>
      )}
      {extra && <div className="ks-stat__extra">{extra}</div>}
    </div>
  );
}

export type PillTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

/** Ton başına ayrı şekil: renk körlüğünde ve gri tonlamada da ayırt edilir (WCAG 1.4.1) */
const SHAPE: Record<PillTone, 'dot' | 'square' | 'diamond' | 'ring'> = {
  neutral: 'ring',
  accent: 'dot',
  success: 'dot',
  warning: 'diamond',
  danger: 'square',
  info: 'ring',
};

/** Durum etiketi: renk + şekil + metin. Anlamı metin taşır; renk ve şekil yardımcıdır. */
export function StatusPill({ tone = 'neutral', children, className }: { tone?: PillTone; children: ReactNode; className?: string }) {
  return (
    <span className={cx('ks-pill', className)} data-tone={tone}>
      <span className="ks-pill__mark" data-shape={SHAPE[tone]} aria-hidden />
      {children}
    </span>
  );
}

/** "Yakında" etiketi: düğmenin yerine geçer ama düğme değildir (tıklanmaz, odaklanmaz). Neyin yakında olduğu ekran okuyucuya söylenir. */
export function Soon({ what, className }: { what: string; className?: string }) {
  return (
    <span className={['ky-soon', className].filter(Boolean).join(' ')}>
      <span className="sr-only">{what}: </span>
      Yakında
    </span>
  );
}

import type { ReactNode } from 'react';

/*
 * Plan çizimleri (D "Gün Işığı" imzası): ince mavi çizgiyle cephe şeridi, kat planı ve parsel ayak izleri. Saf SVG, sunucu
 * bileşeni; kaydırmayla tamamlanma yalnızca CSS'te (animation-timeline: view(), seviye >= 2, "hareketi azalt" yokken), JavaScript yok.
 * Çizimler dekoratiftir (aria-hidden); her yol pathLength=1 taşır (karay.css .ky-dr). Etiketler ("PAFTA A-01") çizim künyesidir.
 */

const FACADE_A: readonly (readonly [string, string])[] = [
  ["M0 156H1440", "th"],
  ["M14 156V64L46 44L78 64V156", ''],
  ["M22.0 74h9v12h-9zM61.0 74h9v12h-9zM22.0 96h9v12h-9zM61.0 96h9v12h-9zM22.0 118h9v12h-9zM41.0 156v-16h10v16", ''],
  ["M14 36h64M14 32v8M78 32v8", ''],
  ["M89 156V68H99V60H211V68H221V156", ''],
  ["M97.0 78h9v12h-9zM123.8 78h9v12h-9zM150.5 78h9v12h-9zM177.3 78h9v12h-9zM204.0 78h9v12h-9zM97.0 100h9v12h-9zM123.8 100h9v12h-9zM177.3 100h9v12h-9zM204.0 100h9v12h-9zM150.0 156v-16h10v16", ''],
  ["M243 156V79H344V156", ''],
  ["M251.0 89h9v12h-9zM276.3 89h9v12h-9zM301.7 89h9v12h-9zM327.0 89h9v12h-9zM251.0 111h9v12h-9zM276.3 111h9v12h-9zM327.0 111h9v12h-9zM288.5 156v-16h10v16", ''],
  ["M372 156V70H382V62H437V70H447V156", ''],
  ["M380.0 80h9v12h-9zM430.0 80h9v12h-9zM380.0 102h9v12h-9zM404.5 156v-16h10v16", ''],
  ["M372 56h75M372 52v8M447 52v8", ''],
  ["M478 156V97H572V156", ''],
  ["M486.0 107h9v12h-9zM520.5 107h9v12h-9zM555.0 107h9v12h-9zM486.0 129h9v12h-9zM555.0 129h9v12h-9zM520.0 156v-16h10v16", ''],
  ["M601 156V55L656.5 35L712 55V156", ''],
  ["M609.0 65h9v12h-9zM637.7 65h9v12h-9zM666.3 65h9v12h-9zM695.0 65h9v12h-9zM609.0 87h9v12h-9zM637.7 87h9v12h-9zM666.3 87h9v12h-9zM695.0 87h9v12h-9zM609.0 109h9v12h-9zM637.7 109h9v12h-9zM695.0 109h9v12h-9zM651.5 156v-16h10v16", ''],
  ["M728 156V33H816V156", ''],
  ["M736.0 43h9v12h-9zM767.5 43h9v12h-9zM799.0 43h9v12h-9zM736.0 65h9v12h-9zM767.5 65h9v12h-9zM799.0 65h9v12h-9zM736.0 87h9v12h-9zM767.5 87h9v12h-9zM799.0 87h9v12h-9zM736.0 109h9v12h-9zM799.0 109h9v12h-9zM767.0 156v-16h10v16", ''],
  ["M728 19h88M728 15v8M816 15v8", ''],
  ["M831 156V40H941V156", ''],
  ["M839.0 50h9v12h-9zM867.3 50h9v12h-9zM895.7 50h9v12h-9zM924.0 50h9v12h-9zM839.0 72h9v12h-9zM867.3 72h9v12h-9zM895.7 72h9v12h-9zM924.0 72h9v12h-9zM839.0 94h9v12h-9zM867.3 94h9v12h-9zM895.7 94h9v12h-9zM924.0 94h9v12h-9zM839.0 116h9v12h-9zM867.3 116h9v12h-9zM924.0 116h9v12h-9zM881.0 156v-16h10v16", ''],
  ["M960 156V58H1094V156", ''],
  ["M968.0 68h9v12h-9zM995.3 68h9v12h-9zM1022.5 68h9v12h-9zM1049.8 68h9v12h-9zM1077.0 68h9v12h-9zM968.0 90h9v12h-9zM995.3 90h9v12h-9zM1022.5 90h9v12h-9zM1049.8 90h9v12h-9zM1077.0 90h9v12h-9zM968.0 112h9v12h-9zM995.3 112h9v12h-9zM1049.8 112h9v12h-9zM1077.0 112h9v12h-9zM1022.0 156v-16h10v16", ''],
  ["M1119 156V76H1259V156", ''],
  ["M1127.0 86h9v12h-9zM1150.0 86h9v12h-9zM1173.0 86h9v12h-9zM1196.0 86h9v12h-9zM1219.0 86h9v12h-9zM1242.0 86h9v12h-9zM1127.0 108h9v12h-9zM1150.0 108h9v12h-9zM1173.0 108h9v12h-9zM1219.0 108h9v12h-9zM1242.0 108h9v12h-9zM1184.0 156v-16h10v16", ''],
  ["M1119 62h140M1119 58v8M1259 58v8", ''],
  ["M1269 156V32H1390V156", ''],
  ["M1277.0 42h9v12h-9zM1301.0 42h9v12h-9zM1325.0 42h9v12h-9zM1349.0 42h9v12h-9zM1373.0 42h9v12h-9zM1277.0 64h9v12h-9zM1301.0 64h9v12h-9zM1325.0 64h9v12h-9zM1349.0 64h9v12h-9zM1373.0 64h9v12h-9zM1277.0 86h9v12h-9zM1301.0 86h9v12h-9zM1325.0 86h9v12h-9zM1349.0 86h9v12h-9zM1373.0 86h9v12h-9zM1277.0 108h9v12h-9zM1301.0 108h9v12h-9zM1349.0 108h9v12h-9zM1373.0 108h9v12h-9zM1324.5 156v-16h10v16", ''],
  ["M1350 4v6M1350 50v6M1324 30h6M1376 30h6M1332 12l4 4M1368 44l4 4M1332 48l4-4M1368 16l4-4", "sun"],
];

const FACADE_B: readonly (readonly [string, string])[] = [
  ["M0 156H1440", "th"],
  ["M14 156V45H78V156", ''],
  ["M22.0 55h9v12h-9zM61.0 55h9v12h-9zM22.0 77h9v12h-9zM61.0 77h9v12h-9zM22.0 99h9v12h-9zM41.0 156v-16h10v16", ''],
  ["M14 31h64M14 27v8M78 27v8", ''],
  ["M95 156V96H212V156", ''],
  ["M103.0 106h9v12h-9zM126.0 106h9v12h-9zM149.0 106h9v12h-9zM172.0 106h9v12h-9zM195.0 106h9v12h-9zM103.0 128h9v12h-9zM126.0 128h9v12h-9zM172.0 128h9v12h-9zM195.0 128h9v12h-9zM148.5 156v-16h10v16", ''],
  ["M232 156V44H327V156", ''],
  ["M240.0 54h9v12h-9zM275.0 54h9v12h-9zM310.0 54h9v12h-9zM240.0 76h9v12h-9zM275.0 76h9v12h-9zM310.0 76h9v12h-9zM240.0 98h9v12h-9zM310.0 98h9v12h-9zM274.5 156v-16h10v16", ''],
  ["M352 156V89L390 69L428 89V156", ''],
  ["M360.0 99h9v12h-9zM385.5 99h9v12h-9zM411.0 99h9v12h-9zM360.0 121h9v12h-9zM411.0 121h9v12h-9zM385.0 156v-16h10v16", ''],
  ["M352 61h76M352 57v8M428 57v8", ''],
  ["M454 156V101H546V156", ''],
  ["M462.0 111h9v12h-9zM495.5 111h9v12h-9zM529.0 111h9v12h-9zM462.0 133h9v12h-9zM529.0 133h9v12h-9zM495.0 156v-16h10v16", ''],
  ["M564 156V65H634V156", ''],
  ["M572.0 75h9v12h-9zM617.0 75h9v12h-9zM572.0 97h9v12h-9zM594.0 156v-16h10v16", ''],
  ["M660 156V47L701 27L742 47V156", ''],
  ["M668.0 57h9v12h-9zM696.5 57h9v12h-9zM725.0 57h9v12h-9zM668.0 79h9v12h-9zM696.5 79h9v12h-9zM725.0 79h9v12h-9zM668.0 101h9v12h-9zM725.0 101h9v12h-9zM696.0 156v-16h10v16", ''],
  ["M660 19h82M660 15v8M742 15v8", ''],
  ["M759 156V59H769V51H819V59H829V156", ''],
  ["M767.0 69h9v12h-9zM812.0 69h9v12h-9zM767.0 91h9v12h-9zM812.0 91h9v12h-9zM767.0 113h9v12h-9zM789.0 156v-16h10v16", ''],
  ["M860 156V83H870V75H938V83H948V156", ''],
  ["M868.0 93h9v12h-9zM899.5 93h9v12h-9zM931.0 93h9v12h-9zM868.0 115h9v12h-9zM931.0 115h9v12h-9zM899.0 156v-16h10v16", ''],
  ["M974 156V34H1051V156", ''],
  ["M982.0 44h9v12h-9zM1008.0 44h9v12h-9zM1034.0 44h9v12h-9zM982.0 66h9v12h-9zM1008.0 66h9v12h-9zM1034.0 66h9v12h-9zM982.0 88h9v12h-9zM1008.0 88h9v12h-9zM1034.0 88h9v12h-9zM982.0 110h9v12h-9zM1034.0 110h9v12h-9zM1007.5 156v-16h10v16", ''],
  ["M974 20h77M974 16v8M1051 16v8", ''],
  ["M1082 156V22H1092V14H1154V22H1164V156", ''],
  ["M1090.0 32h9v12h-9zM1118.5 32h9v12h-9zM1147.0 32h9v12h-9zM1090.0 54h9v12h-9zM1118.5 54h9v12h-9zM1147.0 54h9v12h-9zM1090.0 76h9v12h-9zM1118.5 76h9v12h-9zM1147.0 76h9v12h-9zM1090.0 98h9v12h-9zM1147.0 98h9v12h-9zM1118.0 156v-16h10v16", ''],
  ["M1193 156V72H1277V156", ''],
  ["M1201.0 82h9v12h-9zM1230.5 82h9v12h-9zM1260.0 82h9v12h-9zM1201.0 104h9v12h-9zM1260.0 104h9v12h-9zM1230.0 156v-16h10v16", ''],
  ["M1298 156V88H1391V156", ''],
  ["M1306.0 98h9v12h-9zM1340.0 98h9v12h-9zM1374.0 98h9v12h-9zM1306.0 120h9v12h-9zM1374.0 120h9v12h-9zM1339.5 156v-16h10v16", ''],
  ["M1298 74h93M1298 70v8M1391 70v8", ''],
  ["M1350 4v6M1350 50v6M1324 30h6M1376 30h6M1332 12l4 4M1368 44l4 4M1332 48l4-4M1368 16l4-4", "sun"],
];

const PLAN: readonly (readonly [string, string])[] = [
  ["M30 30H530V350H30Z", "th"],
  ["M300 30V200M300 160H530M30 200H120M160 200H300M200 200V350M300 200V350M300 232H400M440 232H530", "th"],
  ["M80 30H220M80 36H220M380 30H480M380 36H480M530 250V320M524 250V320M30 250V310M36 250V310M300 350H500M300 344H500", ''],
  ["M160 200A40 40 0 0 0 120 240M120 200V240M440 232A40 40 0 0 0 400 272M400 232V272M250 200V240", ''],
  ["M30 372H530M30 366V378M530 366V378M30 18H300M30 12V24M300 12V24", ''],
  ["M52 112h10M72 112h60M60 150h52v30h-52z", ''],
  ["M330 60h100M330 88h100M330 60v28M430 60v28M452 60h50v50h-50z", ''],
  ["M214 290h72v20h-72zM218 296a10 10 0 1 0 0 .1", ''],
];

const PLAN_TEXT: readonly { x: number; y: number; end: boolean; t: string }[] = [
  { x: 120, y: 118, end: false, t: "SALON" },
  { x: 352, y: 128, end: false, t: "MUTFAK" },
  { x: 70, y: 290, end: false, t: "ODA 1" },
  { x: 352, y: 300, end: false, t: "ODA 2" },
  { x: 222, y: 334, end: false, t: "BANYO" },
  { x: 420, y: 217, end: false, t: "HOL" },
  { x: 272, y: 384, end: false, t: "12,40 m" },
  { x: 166, y: 10, end: false, t: "6,10" },
  { x: 540, y: 40, end: false, t: "1:50" },
];

const PAINT = (cls: string) => (cls ? cls : undefined);
const paths = (items: readonly (readonly [string, string])[]): ReactNode[] => items.map(([dd, cls], i) => <path key={i} d={dd} className={PAINT(cls)} pathLength={1} />);

function Sun() {
  return <circle className="sun" cx="1350" cy="30" r="13" />;
}

/** Cephe şeridi: hero (A) ve alt bilgi (B) için */
export function Facade({ variant, className }: { variant: 'A' | 'B'; className?: string }) {
  const sheet = variant === 'A' ? 'PAFTA A-01' : 'PAFTA A-02';
  return (
    <div className={className ? `ky-facade ${className}` : 'ky-facade'} aria-hidden="true">
      <svg className="ky-dr" data-scrub viewBox="0 0 1440 176" preserveAspectRatio="xMidYMax slice" focusable="false">
        {paths(variant === 'A' ? FACADE_A : FACADE_B)}
        <Sun />
        <text x="14" y="170">
          CEPHE · 1:200
        </text>
        <text x="1426" y="170" textAnchor="end">
          {sheet}
        </text>
      </svg>
    </div>
  );
}

/** Kat planı (pafta B-02 künyesiyle): "dağınıklıktan tek plana" bölümü */
export function FloorPlan() {
  return (
    <div className="ky-plansheet" aria-hidden="true">
      <svg className="ky-dr" data-scrub viewBox="0 0 600 392" focusable="false">
        {paths(PLAN)}
        {PLAN_TEXT.map((t) => (
          <text key={t.t} x={t.x} y={t.y} textAnchor={t.end ? 'end' : undefined}>
            {t.t}
          </text>
        ))}
      </svg>
      <dl className="ky-tblock ky-mono">
        <div>
          <dt>Pafta</dt>
          <dd>B-02</dd>
        </div>
        <div>
          <dt>Konu</dt>
          <dd>Kat planı</dd>
        </div>
        <div>
          <dt>Ölçek</dt>
          <dd>1:50</dd>
        </div>
        <div>
          <dt>Çizen</dt>
          <dd>KARAYS</dd>
        </div>
      </dl>
    </div>
  );
}

/** Özellik parsellerinin küçük çizimleri */
const ART = {
  web: { box: '0 0 260 120', d: 'M10 14h240v96H10zM10 30h240M24 22h.01M34 22h.01M20 46h90v48H20zM122 46h118M122 60h96M122 74h110M122 88h60' },
  ilan: { box: '0 0 200 70', d: 'M6 64H194M20 64V20h46v44M66 64V36h34v44M20 30h46M34 20v44M110 64V10h40v54M150 64V30h30v34M120 22h8M134 22h8M120 36h8M134 36h8M120 50h8M134 50h8' },
  olcum: { box: '0 0 200 40', d: 'M4 30H196M4 30V22M24 30V26M44 30V22M64 30V26M84 30V22M104 30V26M124 30V22M144 30V26M164 30V22M184 30V26M4 12H120M4 8v8M120 8v8' },
} as const;

export function ParcelArt({ kind }: { kind: keyof typeof ART }) {
  const a = ART[kind];
  return (
    <svg className="ky-tart ky-dr" viewBox={a.box} aria-hidden="true" focusable="false">
      <path d={a.d} />
    </svg>
  );
}

/** Kadastro haritasındaki parsellerin ayak izi çizimleri */
export const FOOTPRINTS = {
  mine: 'M10 52V16h34v36M44 28h38v24H10M20 24h8M20 34h8M54 36h10M54 44h10',
  B: 'M8 36H72M16 36V14h22v22M38 22h26v14M22 20h8',
  C: 'M8 40V10h30v30zM8 24H38M20 10v24',
  D: 'M6 8H40V60H6zM6 30H40M18 8v22M28 30v30',
  E: 'M6 40V10h26v30zM32 22h24v18H32M12 16h8',
  F: 'M6 36V10h24v26zM6 22h24',
  G: 'M6 30H70M12 30V10h20v20M32 18h22v12',
} as const;

/** Oyun alanındaki mini site için ev çizimi (tek yol) */
export const HOUSE_PATH = 'M8 84H152M22 84V46M138 84V46M12 48L80 12l68 36M58 84V62h18v22M92 56h30v18H92zM30 56h16v14H30zM104 30l8-6M96 20v8';

/** Küçük işaret simgeleri (24x24 çizgi) */
export const ICONS = {
  web: 'M3 5h18v14H3zM3 9h18M6 7h.01M9 7h.01M7 13h6M7 16h10',
  ilan: 'M5 21V4h9v17M14 9h5v12M8 8h3M8 12h3M8 16h3M3 21h18',
  crm: 'M9 8a3 3 0 1 0 0 .01M3 20c0-3.5 2.7-5.5 6-5.5s6 2 6 5.5M16 7.5a2.5 2.5 0 1 1 0 5M17 15c2.4.4 4 2 4 4.5',
  talep: 'M3 13l3-8h12l3 8v6H3zM3 13h5l1 2h6l1-2h5',
  marka: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 0 0 3-3c0-5-4-11-8-11zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01',
  yayin: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 .01 0',
  seo: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L21 21',
  alan: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  mobil: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  olcum: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  guvenlik: 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5',
  surum: 'M6 3h8l4 4v14H6zM14 3v4h4M12 11v4l2.5 1.5',
} as const;

export type IconName = keyof typeof ICONS;

export function LineIcon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={className ?? 'ky-ic'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={ICONS[name]} />
    </svg>
  );
}

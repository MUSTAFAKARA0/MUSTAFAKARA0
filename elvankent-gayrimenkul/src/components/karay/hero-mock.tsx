import Image from 'next/image';
import { getT } from '#i18n';
import { BarChart3, Bell, CalendarCheck, Handshake, Home, Inbox, LayoutGrid, Presentation, Search, Users } from 'lucide-react';
import { KARAY_TANITIM } from '@/i18n/tr/karay/tanitim';
import apartman from '@/app/karay/_images/ornek/apartman.webp';

/**
 * Hero'daki ürün çizimi: emlakçı panelinin "Bugün" ekranının HTML ile çizilmiş, sadeleştirilmiş hâli (ekran görüntüsü değil).
 * Bütünüyle dekoratiftir (aria-hidden); altında "örnek arayüz çizimi, veriler örnektir" notu görünür. İçindeki ad ve sayılar
 * örnektir: gerçek ofis, müşteri ya da istatistik değildir (KARAY-31). Panelde her ofisin kendi rengi kullanılır; çizim
 * KARAYS mavisiyle gösterilir. Hareket parçaları data-hero ile işaretlidir (HeroScene).
 */
const BARS = [38, 52, 44, 66, 58, 74, 62, 86] as const;
const RAIL = [Home, Inbox, Users, Handshake, Presentation, CalendarCheck, BarChart3, LayoutGrid] as const;

export function HeroMock() {
  const t = getT(KARAY_TANITIM);
  return (
    <div className="ky-mock" aria-hidden="true">
      <div className="ky-mock__tilt" data-hero="tilt">
        <div className="ky-mock__win" data-hero="window">
          <div className="ky-mock__rail">
            <span className="ky-mock__logo">{t('cizim.logo')}</span>
            {RAIL.map((Icon, i) => (
              <span key={i} className="ky-mock__ri" data-on={i === 0 ? '' : undefined}>
                <Icon />
              </span>
            ))}
          </div>
          <div className="ky-mock__main">
            <div className="ky-mock__top">
              <b>{t('cizim.bugun')}</b>
              <span className="ky-mock__search">
                <Search /> {t('cizim.ara')}
              </span>
              <span className="ky-mock__bell">
                <Bell />
              </span>
            </div>
            <div className="ky-mock__kpis">
              <div className="ky-mock__kpi" data-hero="kpi">
                <small>{t('cizim.gorevler')}</small>
                <b>6</b>
              </div>
              <div className="ky-mock__kpi" data-hero="kpi">
                <small>{t('cizim.talepler')}</small>
                <b>4</b>
              </div>
              <div className="ky-mock__kpi ky-mock__kpi--hl" data-hero="kpi">
                <small>{t('cizim.eslesmeler')}</small>
                <b>3</b>
              </div>
            </div>
            <div className="ky-mock__body">
              <div className="ky-mock__chart">
                <small>{t('cizim.grafik')}</small>
                <div className="ky-mock__bars">
                  {BARS.map((h, i) => (
                    <i key={i} data-hero="bar" style={{ height: `${h}%` }} />
                  ))}
                </div>
              </div>
              <ul className="ky-mock__tasks">
                <li data-hero="row">
                  <i className="ky-mock__chk" />
                  <span>{t('cizim.is1')}</span>
                  <em>09:30</em>
                </li>
                <li data-hero="row">
                  <i className="ky-mock__chk" />
                  <span>{t('cizim.is2')}</span>
                  <em>14:30</em>
                </li>
                <li data-hero="row">
                  <i className="ky-mock__chk ky-mock__chk--done" />
                  <span>{t('cizim.is3')}</span>
                  <em>{t('cizim.bitti')}</em>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div className="ky-mock__float ky-mock__float--match" data-hero="float">
          <span className="ky-mock__ping" data-hero="ping" />
          <Image src={apartman} alt="" width={64} height={48} sizes="64px" />
          <span>
            <small>{t('cizim.match')}</small>
            <b>{t('cizim.matchIlan')}</b>
          </span>
        </div>
        <div className="ky-mock__float ky-mock__float--sunum" data-hero="float">
          <Presentation />
          <span>
            <small>{t('cizim.sunum')}</small>
            <b>{t('cizim.sunumAcildi')}</b>
          </span>
        </div>
        <div className="ky-mock__float ky-mock__float--stage" data-hero="float">
          <small>{t('cizim.asama')}</small>
          <span className="ky-mock__stages">
            <i data-on="" />
            <i data-on="" />
            <i data-on="" />
            <i />
          </span>
          <b>{t('cizim.teklif')}</b>
        </div>
      </div>
    </div>
  );
}

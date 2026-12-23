/** <html data-org-panel>: panel.css'teki alt öğe kurallarının kapsamı (body:has([data-org-theme]) ile aynı koşul, ucuz seçici) */
export const ORG_PANEL_ATTR = 'data-org-panel';

/** Sunucudan gelen sayfada panel içeriği boyanmadan önce çalışır (tema betiğiyle aynı yöntem) */
export const ORG_PANEL_SCOPE_SCRIPT = `document.documentElement.setAttribute('${ORG_PANEL_ATTR}','')`;

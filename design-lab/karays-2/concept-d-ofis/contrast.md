# Kontrast raporu (ofis-theme.js hesabı)

Oluşturan: `node check-contrast.cjs`. Metin çiftleri ≥ 4.5:1, metin dışı arayüz (halka, çubuk, kenarlık, dolgu) ≥ 3:1 olmalı. Hiçbir değer elle yazılmadı; döngüyle türetildi.

## Özet (en düşük oran)

| Ofis | Tema | Birincil | En düşük metin oranı | En düşük metin dışı oran | Çift sayısı | Geçti |
|---|---|---|---|---|---|---|
| Zümrüt | açık | #0e4d45 | 4.64 (ink3/brandSoft) | 3.14 (sideFocus/sideAct) | 73 | evet |
| Zümrüt | koyu | #0e4d45 | 4.55 (ink3/brandSoft) | 3.16 (sideFocus/sideAct) | 73 | evet |
| Lacivert | açık | #1d3a6b | 4.67 (ink3/brandSoft) | 3.00 (lineUi/bg3) | 73 | evet |
| Lacivert | koyu | #1d3a6b | 4.51 (sunInk/bg3) | 3.08 (sideFocus/sideAct) | 73 | evet |
| Bordo | açık | #a33523 | 4.52 (sunInk/sunSoft) | 3.03 (lineUi/bg3) | 73 | evet |
| Bordo | koyu | #a33523 | 4.56 (live/liveSoft) | 3.05 (sideFocus/sideAct) | 73 | evet |
| Sarı | açık | #f2c230 | 4.51 (sideHiFg/sideHi) | 3.18 (sideFocus/sideAct) | 73 | evet |
| Sarı | koyu | #f2c230 | 4.52 (ink3/brandSoft) | 3.59 (sideSun/sideBg) | 73 | evet |

## Dayanıklılık testi

1511 renk (1500 rastgele + beyaz, siyah, gri, saf kanallar, sarılar) × açık/koyu = 3022 tema; başarısız: **0**.

Genel sonuç: 8/8 kombinasyonda tüm çiftler geçti.

## Ayrıntılı tablolar

### Zümrüt #0e4d45 · açık

brand dolgu: `#0e4d45` · yazı `#ffffff` · hover `#0c423b` · yan menü `#082a26` · vurgu `#b5813a`

| Çift | Ön | Zemin | Oran | Min | Sonuç |
|---|---|---|---|---|---|
| ink/bg | #0b1816 | #ffffff | 18.16 | 4.5 | ok |
| ink2/bg | #464f4d | #ffffff | 8.45 | 4.5 | ok |
| ink3/bg | #656a69 | #ffffff | 5.50 | 4.5 | ok |
| brandInk/bg | #0e4d45 | #ffffff | 9.69 | 4.5 | ok |
| brandText/bg | #0e4d45 | #ffffff | 9.69 | 4.5 | ok |
| ink/bg2 | #0b1816 | #f7f9f8 | 17.17 | 4.5 | ok |
| ink2/bg2 | #464f4d | #f7f9f8 | 7.99 | 4.5 | ok |
| ink3/bg2 | #656a69 | #f7f9f8 | 5.20 | 4.5 | ok |
| brandInk/bg2 | #0e4d45 | #f7f9f8 | 9.17 | 4.5 | ok |
| brandText/bg2 | #0e4d45 | #f7f9f8 | 9.17 | 4.5 | ok |
| ink/bg3 | #0b1816 | #ecf1f0 | 15.92 | 4.5 | ok |
| ink2/bg3 | #464f4d | #ecf1f0 | 7.40 | 4.5 | ok |
| ink3/bg3 | #656a69 | #ecf1f0 | 4.82 | 4.5 | ok |
| brandInk/bg3 | #0e4d45 | #ecf1f0 | 8.50 | 4.5 | ok |
| brandText/bg3 | #0e4d45 | #ecf1f0 | 8.50 | 4.5 | ok |
| ink/surf | #0b1816 | #ffffff | 18.16 | 4.5 | ok |
| ink2/surf | #464f4d | #ffffff | 8.45 | 4.5 | ok |
| ink3/surf | #656a69 | #ffffff | 5.50 | 4.5 | ok |
| brandInk/surf | #0e4d45 | #ffffff | 9.69 | 4.5 | ok |
| brandText/surf | #0e4d45 | #ffffff | 9.69 | 4.5 | ok |
| ink/surf2 | #0b1816 | #fafbfb | 17.52 | 4.5 | ok |
| ink2/surf2 | #464f4d | #fafbfb | 8.15 | 4.5 | ok |
| ink3/surf2 | #656a69 | #fafbfb | 5.30 | 4.5 | ok |
| brandInk/surf2 | #0e4d45 | #fafbfb | 9.35 | 4.5 | ok |
| brandText/surf2 | #0e4d45 | #fafbfb | 9.35 | 4.5 | ok |
| ink/brandSoft | #0b1816 | #e7edec | 15.32 | 4.5 | ok |
| ink2/brandSoft | #464f4d | #e7edec | 7.13 | 4.5 | ok |
| ink3/brandSoft | #656a69 | #e7edec | 4.64 | 4.5 | ok |
| brandInk/brandSoft | #0e4d45 | #e7edec | 8.18 | 4.5 | ok |
| brandText/brandSoft | #0e4d45 | #e7edec | 8.18 | 4.5 | ok |
| onBrand/brand | #ffffff | #0e4d45 | 9.69 | 4.5 | ok |
| onBrand/brandHover | #ffffff | #0c423b | 11.30 | 4.5 | ok |
| sunInk/sunSoft | #855f2b | #f5ede3 | 4.93 | 4.5 | ok |
| sunInk/surf | #855f2b | #ffffff | 5.72 | 4.5 | ok |
| sunInk/bg2 | #855f2b | #f7f9f8 | 5.41 | 4.5 | ok |
| sunInk/bg3 | #855f2b | #ecf1f0 | 5.02 | 4.5 | ok |
| live/liveSoft | #0e4d45 | #e7edec | 8.18 | 4.5 | ok |
| sideInk/sideBg | #eef3f2 | #082a26 | 13.68 | 4.5 | ok |
| sideInk/sideBg2 | #eef3f2 | #06211e | 15.06 | 4.5 | ok |
| sideInk/sideAct | #eef3f2 | #304c49 | 8.31 | 4.5 | ok |
| sideInk/sideHover | #eef3f2 | #1c3b37 | 10.83 | 4.5 | ok |
| sideInk2/sideBg | #becac8 | #082a26 | 9.11 | 4.5 | ok |
| sideInk3/sideBg | #97a7a4 | #082a26 | 6.12 | 4.5 | ok |
| sideHi/sideBg | #22b1a9 | #082a26 | 5.79 | 3 | ok |
| sideFocus/sideBg | #20a79f | #082a26 | 5.18 | 3 | ok |
| sideInk2/sideBg2 | #becac8 | #06211e | 10.03 | 4.5 | ok |
| sideInk3/sideBg2 | #97a7a4 | #06211e | 6.74 | 4.5 | ok |
| sideHi/sideBg2 | #22b1a9 | #06211e | 6.37 | 3 | ok |
| sideFocus/sideBg2 | #20a79f | #06211e | 5.70 | 3 | ok |
| sideInk2/sideHover | #becac8 | #1c3b37 | 7.21 | 4.5 | ok |
| sideInk3/sideHover | #97a7a4 | #1c3b37 | 4.84 | 4.5 | ok |
| sideHi/sideHover | #22b1a9 | #1c3b37 | 4.58 | 3 | ok |
| sideFocus/sideHover | #20a79f | #1c3b37 | 4.10 | 3 | ok |
| sideFocus/sideAct | #20a79f | #304c49 | 3.14 | 3 | ok |
| sideHiFg/sideHi | #141a18 | #22b1a9 | 6.66 | 4.5 | ok |
| sideBg/sideInk (monogram) | #082a26 | #eef3f2 | 13.68 | 4.5 | ok |
| sideSun/sideBg | #b5813a | #082a26 | 4.50 | 3 | ok |
| draw/surf | #0e4d45 | #ffffff | 9.69 | 3 | ok |
| sun/surf | #aa7937 | #ffffff | 3.82 | 3 | ok |
| lineUi/surf | #708a86 | #ffffff | 3.70 | 3 | ok |
| draw/bg2 | #0e4d45 | #f7f9f8 | 9.17 | 3 | ok |
| sun/bg2 | #aa7937 | #f7f9f8 | 3.61 | 3 | ok |
| lineUi/bg2 | #708a86 | #f7f9f8 | 3.50 | 3 | ok |
| draw/bg3 | #0e4d45 | #ecf1f0 | 8.50 | 3 | ok |
| sun/bg3 | #aa7937 | #ecf1f0 | 3.35 | 3 | ok |
| lineUi/bg3 | #708a86 | #ecf1f0 | 3.25 | 3 | ok |
| focus/bg | #0e4d45 | #ffffff | 9.69 | 3 | ok |
| focus/surf | #0e4d45 | #ffffff | 9.69 | 3 | ok |
| focus/bg2 | #0e4d45 | #f7f9f8 | 9.17 | 3 | ok |
| focus/bg3 | #0e4d45 | #ecf1f0 | 8.50 | 3 | ok |
| focus/brandSoft | #0e4d45 | #e7edec | 8.18 | 3 | ok |
| ink3/bg3 (devre dışı Yayınla) | #656a69 | #ecf1f0 | 4.82 | 4.5 | ok |
| ink2/surf (gerekçe metni) | #464f4d | #ffffff | 8.45 | 4.5 | ok |

### Zümrüt #0e4d45 · koyu

brand dolgu: `#24bbb3` · yazı `#141a18` · hover `#3ec3bc` · yan menü `#030f0e` · vurgu `#b5813a`

| Çift | Ön | Zemin | Oran | Min | Sonuç |
|---|---|---|---|---|---|
| ink/bg | #ffffff | #041815 | 18.31 | 4.5 | ok |
| ink2/bg | #cdd1d0 | #041815 | 11.88 | 4.5 | ok |
| ink3/bg | #a0a7a6 | #041815 | 7.48 | 4.5 | ok |
| brandInk/bg | #64e1d9 | #041815 | 11.61 | 4.5 | ok |
| brandText/bg | #24bbb3 | #041815 | 7.70 | 4.5 | ok |
| ink/bg2 | #ffffff | #06211d | 16.89 | 4.5 | ok |
| ink2/bg2 | #cdd1d0 | #06211d | 10.96 | 4.5 | ok |
| ink3/bg2 | #a0a7a6 | #06211d | 6.90 | 4.5 | ok |
| brandInk/bg2 | #64e1d9 | #06211d | 10.71 | 4.5 | ok |
| brandText/bg2 | #24bbb3 | #06211d | 7.11 | 4.5 | ok |
| ink/bg3 | #ffffff | #0b3d36 | 12.10 | 4.5 | ok |
| ink2/bg3 | #cdd1d0 | #0b3d36 | 7.85 | 4.5 | ok |
| ink3/bg3 | #a0a7a6 | #0b3d36 | 4.94 | 4.5 | ok |
| brandInk/bg3 | #64e1d9 | #0b3d36 | 7.67 | 4.5 | ok |
| brandText/bg3 | #24bbb3 | #0b3d36 | 5.09 | 4.5 | ok |
| ink/surf | #ffffff | #082a26 | 15.33 | 4.5 | ok |
| ink2/surf | #cdd1d0 | #082a26 | 9.95 | 4.5 | ok |
| ink3/surf | #a0a7a6 | #082a26 | 6.26 | 4.5 | ok |
| brandInk/surf | #64e1d9 | #082a26 | 9.72 | 4.5 | ok |
| brandText/surf | #24bbb3 | #082a26 | 6.45 | 4.5 | ok |
| ink/surf2 | #ffffff | #09332d | 13.79 | 4.5 | ok |
| ink2/surf2 | #cdd1d0 | #09332d | 8.95 | 4.5 | ok |
| ink3/surf2 | #a0a7a6 | #09332d | 5.63 | 4.5 | ok |
| brandInk/surf2 | #64e1d9 | #09332d | 8.74 | 4.5 | ok |
| brandText/surf2 | #24bbb3 | #09332d | 5.80 | 4.5 | ok |
| ink/brandSoft | #ffffff | #0c433c | 11.15 | 4.5 | ok |
| ink2/brandSoft | #cdd1d0 | #0c433c | 7.23 | 4.5 | ok |
| ink3/brandSoft | #a0a7a6 | #0c433c | 4.55 | 4.5 | ok |
| brandInk/brandSoft | #64e1d9 | #0c433c | 7.07 | 4.5 | ok |
| brandText/brandSoft | #24bbb3 | #0c433c | 4.69 | 4.5 | ok |
| onBrand/brand | #141a18 | #24bbb3 | 7.42 | 4.5 | ok |
| onBrand/brandHover | #141a18 | #3ec3bc | 8.18 | 4.5 | ok |
| sunInk/sunSoft | #c79653 | #223022 | 5.23 | 4.5 | ok |
| sunInk/surf | #c79653 | #082a26 | 5.78 | 4.5 | ok |
| sunInk/bg2 | #c79653 | #06211d | 6.37 | 4.5 | ok |
| sunInk/bg3 | #c79653 | #0b3d36 | 4.56 | 4.5 | ok |
| live/liveSoft | #24bbb3 | #0c433c | 4.69 | 4.5 | ok |
| sideInk/sideBg | #eef3f2 | #030f0e | 17.37 | 4.5 | ok |
| sideInk/sideBg2 | #eef3f2 | #020c0b | 17.68 | 4.5 | ok |
| sideInk/sideAct | #eef3f2 | #2b3535 | 11.26 | 4.5 | ok |
| sideInk/sideHover | #eef3f2 | #172221 | 14.56 | 4.5 | ok |
| sideInk2/sideBg | #bac1c0 | #030f0e | 10.64 | 4.5 | ok |
| sideInk3/sideBg | #959c9b | #030f0e | 6.96 | 4.5 | ok |
| sideHi/sideBg | #1d9890 | #030f0e | 5.51 | 3 | ok |
| sideFocus/sideBg | #1b8e86 | #030f0e | 4.88 | 3 | ok |
| sideInk2/sideBg2 | #bac1c0 | #020c0b | 10.83 | 4.5 | ok |
| sideInk3/sideBg2 | #959c9b | #020c0b | 7.08 | 4.5 | ok |
| sideHi/sideBg2 | #1d9890 | #020c0b | 5.61 | 3 | ok |
| sideFocus/sideBg2 | #1b8e86 | #020c0b | 4.96 | 3 | ok |
| sideInk2/sideHover | #bac1c0 | #172221 | 8.92 | 4.5 | ok |
| sideInk3/sideHover | #959c9b | #172221 | 5.83 | 4.5 | ok |
| sideHi/sideHover | #1d9890 | #172221 | 4.62 | 3 | ok |
| sideFocus/sideHover | #1b8e86 | #172221 | 4.09 | 3 | ok |
| sideFocus/sideAct | #1b8e86 | #2b3535 | 3.16 | 3 | ok |
| sideHiFg/sideHi | #141a18 | #1d9890 | 4.99 | 4.5 | ok |
| sideBg/sideInk (monogram) | #030f0e | #eef3f2 | 17.37 | 4.5 | ok |
| sideSun/sideBg | #b5813a | #030f0e | 5.72 | 3 | ok |
| draw/surf | #24bbb3 | #082a26 | 6.45 | 3 | ok |
| sun/surf | #c79653 | #082a26 | 5.78 | 3 | ok |
| lineUi/surf | #87a6a2 | #082a26 | 5.85 | 3 | ok |
| draw/bg2 | #24bbb3 | #06211d | 7.11 | 3 | ok |
| sun/bg2 | #c79653 | #06211d | 6.37 | 3 | ok |
| lineUi/bg2 | #87a6a2 | #06211d | 6.44 | 3 | ok |
| draw/bg3 | #24bbb3 | #0b3d36 | 5.09 | 3 | ok |
| sun/bg3 | #c79653 | #0b3d36 | 4.56 | 3 | ok |
| lineUi/bg3 | #87a6a2 | #0b3d36 | 4.61 | 3 | ok |
| focus/bg | #24bbb3 | #041815 | 7.70 | 3 | ok |
| focus/surf | #24bbb3 | #082a26 | 6.45 | 3 | ok |
| focus/bg2 | #24bbb3 | #06211d | 7.11 | 3 | ok |
| focus/bg3 | #24bbb3 | #0b3d36 | 5.09 | 3 | ok |
| focus/brandSoft | #24bbb3 | #0c433c | 4.69 | 3 | ok |
| ink3/bg3 (devre dışı Yayınla) | #a0a7a6 | #0b3d36 | 4.94 | 4.5 | ok |
| ink2/surf (gerekçe metni) | #cdd1d0 | #082a26 | 9.95 | 4.5 | ok |

### Lacivert #1d3a6b · açık

brand dolgu: `#1d3a6b` · yazı `#ffffff` · hover `#19325c` · yan menü `#10203b` · vurgu `#c58a22`

| Çift | Ön | Zemin | Oran | Min | Sonuç |
|---|---|---|---|---|---|
| ink/bg | #0e151b | #ffffff | 18.39 | 4.5 | ok |
| ink2/bg | #474d51 | #ffffff | 8.58 | 4.5 | ok |
| ink3/bg | #66686c | #ffffff | 5.58 | 4.5 | ok |
| brandInk/bg | #1d3a6b | #ffffff | 11.23 | 4.5 | ok |
| brandText/bg | #1d3a6b | #ffffff | 11.23 | 4.5 | ok |
| ink/bg2 | #0e151b | #f7f8fa | 17.31 | 4.5 | ok |
| ink2/bg2 | #474d51 | #f7f8fa | 8.07 | 4.5 | ok |
| ink3/bg2 | #66686c | #f7f8fa | 5.25 | 4.5 | ok |
| brandInk/bg2 | #1d3a6b | #f7f8fa | 10.57 | 4.5 | ok |
| brandText/bg2 | #1d3a6b | #f7f8fa | 10.57 | 4.5 | ok |
| ink/bg3 | #0e151b | #edeff3 | 15.98 | 4.5 | ok |
| ink2/bg3 | #474d51 | #edeff3 | 7.45 | 4.5 | ok |
| ink3/bg3 | #66686c | #edeff3 | 4.85 | 4.5 | ok |
| brandInk/bg3 | #1d3a6b | #edeff3 | 9.76 | 4.5 | ok |
| brandText/bg3 | #1d3a6b | #edeff3 | 9.76 | 4.5 | ok |
| ink/surf | #0e151b | #ffffff | 18.39 | 4.5 | ok |
| ink2/surf | #474d51 | #ffffff | 8.58 | 4.5 | ok |
| ink3/surf | #66686c | #ffffff | 5.58 | 4.5 | ok |
| brandInk/surf | #1d3a6b | #ffffff | 11.23 | 4.5 | ok |
| brandText/surf | #1d3a6b | #ffffff | 11.23 | 4.5 | ok |
| ink/surf2 | #0e151b | #fafbfc | 17.75 | 4.5 | ok |
| ink2/surf2 | #474d51 | #fafbfc | 8.28 | 4.5 | ok |
| ink3/surf2 | #66686c | #fafbfc | 5.39 | 4.5 | ok |
| brandInk/surf2 | #1d3a6b | #fafbfc | 10.84 | 4.5 | ok |
| brandText/surf2 | #1d3a6b | #fafbfc | 10.84 | 4.5 | ok |
| ink/brandSoft | #0e151b | #e8ebf0 | 15.39 | 4.5 | ok |
| ink2/brandSoft | #474d51 | #e8ebf0 | 7.18 | 4.5 | ok |
| ink3/brandSoft | #66686c | #e8ebf0 | 4.67 | 4.5 | ok |
| brandInk/brandSoft | #1d3a6b | #e8ebf0 | 9.40 | 4.5 | ok |
| brandText/brandSoft | #1d3a6b | #e8ebf0 | 9.40 | 4.5 | ok |
| onBrand/brand | #ffffff | #1d3a6b | 11.23 | 4.5 | ok |
| onBrand/brandHover | #ffffff | #19325c | 12.71 | 4.5 | ok |
| sunInk/sunSoft | #886017 | #f7efe0 | 4.92 | 4.5 | ok |
| sunInk/surf | #886017 | #ffffff | 5.63 | 4.5 | ok |
| sunInk/bg2 | #886017 | #f7f8fa | 5.29 | 4.5 | ok |
| sunInk/bg3 | #886017 | #edeff3 | 4.89 | 4.5 | ok |
| live/liveSoft | #1d3a6b | #e8ebf0 | 9.40 | 4.5 | ok |
| sideInk/sideBg | #eff1f5 | #10203b | 14.38 | 4.5 | ok |
| sideInk/sideBg2 | #eff1f5 | #0c192e | 15.55 | 4.5 | ok |
| sideInk/sideAct | #eff1f5 | #36445a | 8.71 | 4.5 | ok |
| sideInk/sideHover | #eff1f5 | #23324b | 11.40 | 4.5 | ok |
| sideInk2/sideBg | #bec3cc | #10203b | 9.19 | 4.5 | ok |
| sideInk3/sideBg | #9aa2ae | #10203b | 6.31 | 4.5 | ok |
| sideHi/sideBg | #739ddb | #10203b | 5.86 | 3 | ok |
| sideFocus/sideBg | #5f91d7 | #10203b | 5.05 | 3 | ok |
| sideInk2/sideBg2 | #bec3cc | #0c192e | 9.94 | 4.5 | ok |
| sideInk3/sideBg2 | #9aa2ae | #0c192e | 6.83 | 4.5 | ok |
| sideHi/sideBg2 | #739ddb | #0c192e | 6.34 | 3 | ok |
| sideFocus/sideBg2 | #5f91d7 | #0c192e | 5.46 | 3 | ok |
| sideInk2/sideHover | #bec3cc | #23324b | 7.28 | 4.5 | ok |
| sideInk3/sideHover | #9aa2ae | #23324b | 5.00 | 4.5 | ok |
| sideHi/sideHover | #739ddb | #23324b | 4.65 | 3 | ok |
| sideFocus/sideHover | #5f91d7 | #23324b | 4.00 | 3 | ok |
| sideFocus/sideAct | #5f91d7 | #36445a | 3.06 | 3 | ok |
| sideHiFg/sideHi | #141a18 | #739ddb | 6.36 | 4.5 | ok |
| sideBg/sideInk (monogram) | #10203b | #eff1f5 | 14.38 | 4.5 | ok |
| sideSun/sideBg | #c58a22 | #10203b | 5.44 | 3 | ok |
| draw/surf | #1d3a6b | #ffffff | 11.23 | 3 | ok |
| sun/surf | #ae7a1e | #ffffff | 3.75 | 3 | ok |
| lineUi/surf | #7d8ba0 | #ffffff | 3.46 | 3 | ok |
| draw/bg2 | #1d3a6b | #f7f8fa | 10.57 | 3 | ok |
| sun/bg2 | #ae7a1e | #f7f8fa | 3.53 | 3 | ok |
| lineUi/bg2 | #7d8ba0 | #f7f8fa | 3.25 | 3 | ok |
| draw/bg3 | #1d3a6b | #edeff3 | 9.76 | 3 | ok |
| sun/bg3 | #ae7a1e | #edeff3 | 3.26 | 3 | ok |
| lineUi/bg3 | #7d8ba0 | #edeff3 | 3.00 | 3 | ok |
| focus/bg | #1d3a6b | #ffffff | 11.23 | 3 | ok |
| focus/surf | #1d3a6b | #ffffff | 11.23 | 3 | ok |
| focus/bg2 | #1d3a6b | #f7f8fa | 10.57 | 3 | ok |
| focus/bg3 | #1d3a6b | #edeff3 | 9.76 | 3 | ok |
| focus/brandSoft | #1d3a6b | #e8ebf0 | 9.40 | 3 | ok |
| ink3/bg3 (devre dışı Yayınla) | #66686c | #edeff3 | 4.85 | 4.5 | ok |
| ink2/surf (gerekçe metni) | #474d51 | #ffffff | 8.58 | 4.5 | ok |

### Lacivert #1d3a6b · koyu

brand dolgu: `#87a9df` · yazı `#141a18` · hover `#95b3e3` · yan menü `#070d19` · vurgu `#c58a22`

| Çift | Ön | Zemin | Oran | Min | Sonuç |
|---|---|---|---|---|---|
| ink/bg | #ffffff | #0a1426 | 18.41 | 4.5 | ok |
| ink2/bg | #ced0d4 | #0a1426 | 11.92 | 4.5 | ok |
| ink3/bg | #a2a6ad | #0a1426 | 7.53 | 4.5 | ok |
| brandInk/bg | #c3d1eb | #0a1426 | 11.96 | 4.5 | ok |
| brandText/bg | #87a9df | #0a1426 | 7.69 | 4.5 | ok |
| ink/bg2 | #ffffff | #0e1c35 | 16.99 | 4.5 | ok |
| ink2/bg2 | #ced0d4 | #0e1c35 | 11.00 | 4.5 | ok |
| ink3/bg2 | #a2a6ad | #0e1c35 | 6.95 | 4.5 | ok |
| brandInk/bg2 | #c3d1eb | #0e1c35 | 11.03 | 4.5 | ok |
| brandText/bg2 | #87a9df | #0e1c35 | 7.10 | 4.5 | ok |
| ink/bg3 | #ffffff | #1a3561 | 12.17 | 4.5 | ok |
| ink2/bg3 | #ced0d4 | #1a3561 | 7.88 | 4.5 | ok |
| ink3/bg3 | #a2a6ad | #1a3561 | 4.98 | 4.5 | ok |
| brandInk/bg3 | #c3d1eb | #1a3561 | 7.90 | 4.5 | ok |
| brandText/bg3 | #87a9df | #1a3561 | 5.08 | 4.5 | ok |
| ink/surf | #ffffff | #132545 | 15.24 | 4.5 | ok |
| ink2/surf | #ced0d4 | #132545 | 9.87 | 4.5 | ok |
| ink3/surf | #a2a6ad | #132545 | 6.24 | 4.5 | ok |
| brandInk/surf | #c3d1eb | #132545 | 9.90 | 4.5 | ok |
| brandText/surf | #87a9df | #132545 | 6.36 | 4.5 | ok |
| ink/surf2 | #ffffff | #162d52 | 13.71 | 4.5 | ok |
| ink2/surf2 | #ced0d4 | #162d52 | 8.88 | 4.5 | ok |
| ink3/surf2 | #a2a6ad | #162d52 | 5.61 | 4.5 | ok |
| brandInk/surf2 | #c3d1eb | #162d52 | 8.91 | 4.5 | ok |
| brandText/surf2 | #87a9df | #162d52 | 5.73 | 4.5 | ok |
| ink/brandSoft | #ffffff | #1f3b6c | 11.05 | 4.5 | ok |
| ink2/brandSoft | #ced0d4 | #1f3b6c | 7.16 | 4.5 | ok |
| ink3/brandSoft | #a2a6ad | #1f3b6c | 4.52 | 4.5 | ok |
| brandInk/brandSoft | #c3d1eb | #1f3b6c | 7.18 | 4.5 | ok |
| brandText/brandSoft | #87a9df | #1f3b6c | 4.62 | 4.5 | ok |
| onBrand/brand | #141a18 | #87a9df | 7.37 | 4.5 | ok |
| onBrand/brandHover | #141a18 | #95b3e3 | 8.26 | 4.5 | ok |
| sunInk/sunSoft | #cf9224 | #2b2e32 | 5.06 | 4.5 | ok |
| sunInk/surf | #cf9224 | #132545 | 5.65 | 4.5 | ok |
| sunInk/bg2 | #cf9224 | #0e1c35 | 6.30 | 4.5 | ok |
| sunInk/bg3 | #cf9224 | #1a3561 | 4.51 | 4.5 | ok |
| live/liveSoft | #87a9df | #1f3b6c | 4.62 | 4.5 | ok |
| sideInk/sideBg | #eff1f5 | #070d19 | 17.18 | 4.5 | ok |
| sideInk/sideBg2 | #eff1f5 | #050a14 | 17.52 | 4.5 | ok |
| sideInk/sideAct | #eff1f5 | #2f343e | 11.04 | 4.5 | ok |
| sideInk/sideHover | #eff1f5 | #1b202b | 14.42 | 4.5 | ok |
| sideInk2/sideBg | #bcbfc5 | #070d19 | 10.55 | 4.5 | ok |
| sideInk3/sideBg | #979aa1 | #070d19 | 6.90 | 4.5 | ok |
| sideHi/sideBg | #5088d4 | #070d19 | 5.38 | 3 | ok |
| sideFocus/sideBg | #417fd1 | #070d19 | 4.79 | 3 | ok |
| sideInk2/sideBg2 | #bcbfc5 | #050a14 | 10.75 | 4.5 | ok |
| sideInk3/sideBg2 | #979aa1 | #050a14 | 7.03 | 4.5 | ok |
| sideHi/sideBg2 | #5088d4 | #050a14 | 5.48 | 3 | ok |
| sideFocus/sideBg2 | #417fd1 | #050a14 | 4.89 | 3 | ok |
| sideInk2/sideHover | #bcbfc5 | #1b202b | 8.85 | 4.5 | ok |
| sideInk3/sideHover | #979aa1 | #1b202b | 5.79 | 4.5 | ok |
| sideHi/sideHover | #5088d4 | #1b202b | 4.51 | 3 | ok |
| sideFocus/sideHover | #417fd1 | #1b202b | 4.02 | 3 | ok |
| sideFocus/sideAct | #417fd1 | #2f343e | 3.08 | 3 | ok |
| sideHiFg/sideHi | #141a18 | #5088d4 | 4.88 | 4.5 | ok |
| sideBg/sideInk (monogram) | #070d19 | #eff1f5 | 17.18 | 4.5 | ok |
| sideSun/sideBg | #c58a22 | #070d19 | 6.51 | 3 | ok |
| draw/surf | #87a9df | #132545 | 6.36 | 3 | ok |
| sun/surf | #cf9224 | #132545 | 5.65 | 3 | ok |
| lineUi/surf | #8e9db5 | #132545 | 5.54 | 3 | ok |
| draw/bg2 | #87a9df | #0e1c35 | 7.10 | 3 | ok |
| sun/bg2 | #cf9224 | #0e1c35 | 6.30 | 3 | ok |
| lineUi/bg2 | #8e9db5 | #0e1c35 | 6.18 | 3 | ok |
| draw/bg3 | #87a9df | #1a3561 | 5.08 | 3 | ok |
| sun/bg3 | #cf9224 | #1a3561 | 4.51 | 3 | ok |
| lineUi/bg3 | #8e9db5 | #1a3561 | 4.43 | 3 | ok |
| focus/bg | #87a9df | #0a1426 | 7.69 | 3 | ok |
| focus/surf | #87a9df | #132545 | 6.36 | 3 | ok |
| focus/bg2 | #87a9df | #0e1c35 | 7.10 | 3 | ok |
| focus/bg3 | #87a9df | #1a3561 | 5.08 | 3 | ok |
| focus/brandSoft | #87a9df | #1f3b6c | 4.62 | 3 | ok |
| ink3/bg3 (devre dışı Yayınla) | #a2a6ad | #1a3561 | 4.98 | 4.5 | ok |
| ink2/surf (gerekçe metni) | #ced0d4 | #132545 | 9.87 | 4.5 | ok |

### Bordo #a33523 · açık

brand dolgu: `#a33523` · yazı `#ffffff` · hover `#8c2e1e` · yan menü `#5a1d13` · vurgu `#c9962b`

| Çift | Ön | Zemin | Oran | Min | Sonuç |
|---|---|---|---|---|---|
| ink/bg | #201411 | #ffffff | 17.96 | 4.5 | ok |
| ink2/bg | #534c4a | #ffffff | 8.40 | 4.5 | ok |
| ink3/bg | #6e6867 | #ffffff | 5.47 | 4.5 | ok |
| brandInk/bg | #872c1d | #ffffff | 8.72 | 4.5 | ok |
| brandText/bg | #a33523 | #ffffff | 6.79 | 4.5 | ok |
| ink/bg2 | #201411 | #fcf8f7 | 17.02 | 4.5 | ok |
| ink2/bg2 | #534c4a | #fcf8f7 | 7.96 | 4.5 | ok |
| ink3/bg2 | #6e6867 | #fcf8f7 | 5.19 | 4.5 | ok |
| brandInk/bg2 | #872c1d | #fcf8f7 | 8.27 | 4.5 | ok |
| brandText/bg2 | #a33523 | #fcf8f7 | 6.44 | 4.5 | ok |
| ink/bg3 | #201411 | #f8efed | 15.87 | 4.5 | ok |
| ink2/bg3 | #534c4a | #f8efed | 7.42 | 4.5 | ok |
| ink3/bg3 | #6e6867 | #f8efed | 4.83 | 4.5 | ok |
| brandInk/bg3 | #872c1d | #f8efed | 7.71 | 4.5 | ok |
| brandText/bg3 | #a33523 | #f8efed | 6.01 | 4.5 | ok |
| ink/surf | #201411 | #ffffff | 17.96 | 4.5 | ok |
| ink2/surf | #534c4a | #ffffff | 8.40 | 4.5 | ok |
| ink3/surf | #6e6867 | #ffffff | 5.47 | 4.5 | ok |
| brandInk/surf | #872c1d | #ffffff | 8.72 | 4.5 | ok |
| brandText/surf | #a33523 | #ffffff | 6.79 | 4.5 | ok |
| ink/surf2 | #201411 | #fdfbfb | 17.42 | 4.5 | ok |
| ink2/surf2 | #534c4a | #fdfbfb | 8.15 | 4.5 | ok |
| ink3/surf2 | #6e6867 | #fdfbfb | 5.31 | 4.5 | ok |
| brandInk/surf2 | #872c1d | #fdfbfb | 8.46 | 4.5 | ok |
| brandText/surf2 | #a33523 | #fdfbfb | 6.59 | 4.5 | ok |
| ink/brandSoft | #201411 | #f6ebe9 | 15.37 | 4.5 | ok |
| ink2/brandSoft | #534c4a | #f6ebe9 | 7.19 | 4.5 | ok |
| ink3/brandSoft | #6e6867 | #f6ebe9 | 4.68 | 4.5 | ok |
| brandInk/brandSoft | #872c1d | #f6ebe9 | 7.47 | 4.5 | ok |
| brandText/brandSoft | #a33523 | #f6ebe9 | 5.82 | 4.5 | ok |
| onBrand/brand | #ffffff | #a33523 | 6.79 | 4.5 | ok |
| onBrand/brandHover | #ffffff | #8c2e1e | 8.32 | 4.5 | ok |
| sunInk/sunSoft | #8b681e | #f7f0e1 | 4.52 | 4.5 | ok |
| sunInk/surf | #8b681e | #ffffff | 5.13 | 4.5 | ok |
| sunInk/bg2 | #8b681e | #fcf8f7 | 4.86 | 4.5 | ok |
| sunInk/bg3 | #8b681e | #f8efed | 4.53 | 4.5 | ok |
| live/liveSoft | #a33523 | #f6ebe9 | 5.82 | 4.5 | ok |
| sideInk/sideBg | #f9f1f0 | #5a1d13 | 11.65 | 4.5 | ok |
| sideInk/sideBg2 | #f9f1f0 | #46170f | 13.58 | 4.5 | ok |
| sideInk/sideAct | #f9f1f0 | #744139 | 7.38 | 4.5 | ok |
| sideInk/sideHover | #f9f1f0 | #672f26 | 9.38 | 4.5 | ok |
| sideInk2/sideBg | #ded1cf | #5a1d13 | 8.72 | 4.5 | ok |
| sideInk3/sideBg | #c1a8a4 | #5a1d13 | 5.81 | 4.5 | ok |
| sideHi/sideBg | #e69a8e | #5a1d13 | 5.79 | 3 | ok |
| sideFocus/sideBg | #e18475 | #5a1d13 | 4.79 | 3 | ok |
| sideInk2/sideBg2 | #ded1cf | #46170f | 10.16 | 4.5 | ok |
| sideInk3/sideBg2 | #c1a8a4 | #46170f | 6.77 | 4.5 | ok |
| sideHi/sideBg2 | #e69a8e | #46170f | 6.75 | 3 | ok |
| sideFocus/sideBg2 | #e18475 | #46170f | 5.58 | 3 | ok |
| sideInk2/sideHover | #ded1cf | #672f26 | 7.02 | 4.5 | ok |
| sideInk3/sideHover | #c1a8a4 | #672f26 | 4.68 | 4.5 | ok |
| sideHi/sideHover | #e69a8e | #672f26 | 4.66 | 3 | ok |
| sideFocus/sideHover | #e18475 | #672f26 | 3.86 | 3 | ok |
| sideFocus/sideAct | #e18475 | #744139 | 3.03 | 3 | ok |
| sideHiFg/sideHi | #141a18 | #e69a8e | 7.88 | 4.5 | ok |
| sideBg/sideInk (monogram) | #5a1d13 | #f9f1f0 | 11.65 | 4.5 | ok |
| sideSun/sideBg | #c9962b | #5a1d13 | 4.87 | 3 | ok |
| draw/surf | #a33523 | #ffffff | 6.79 | 3 | ok |
| sun/surf | #a77d24 | #ffffff | 3.75 | 3 | ok |
| lineUi/surf | #ad8078 | #ffffff | 3.42 | 3 | ok |
| draw/bg2 | #a33523 | #fcf8f7 | 6.44 | 3 | ok |
| sun/bg2 | #a77d24 | #fcf8f7 | 3.55 | 3 | ok |
| lineUi/bg2 | #ad8078 | #fcf8f7 | 3.24 | 3 | ok |
| draw/bg3 | #a33523 | #f8efed | 6.01 | 3 | ok |
| sun/bg3 | #a77d24 | #f8efed | 3.31 | 3 | ok |
| lineUi/bg3 | #ad8078 | #f8efed | 3.03 | 3 | ok |
| focus/bg | #a33523 | #ffffff | 6.79 | 3 | ok |
| focus/surf | #a33523 | #ffffff | 6.79 | 3 | ok |
| focus/bg2 | #a33523 | #fcf8f7 | 6.44 | 3 | ok |
| focus/bg3 | #a33523 | #f8efed | 6.01 | 3 | ok |
| focus/brandSoft | #a33523 | #f6ebe9 | 5.82 | 3 | ok |
| ink3/bg3 (devre dışı Yayınla) | #6e6867 | #f8efed | 4.83 | 4.5 | ok |
| ink2/surf (gerekçe metni) | #534c4a | #ffffff | 8.40 | 4.5 | ok |

### Bordo #a33523 · koyu

brand dolgu: `#e49184` · yazı `#141a18` · hover `#e79e93` · yan menü `#1a0805` · vurgu `#c9962b`

| Çift | Ön | Zemin | Oran | Min | Sonuç |
|---|---|---|---|---|---|
| ink/bg | #ffffff | #260c08 | 18.45 | 4.5 | ok |
| ink2/bg | #d4cece | #260c08 | 11.87 | 4.5 | ok |
| ink3/bg | #b0a6a4 | #260c08 | 7.76 | 4.5 | ok |
| brandInk/bg | #f0c6c0 | #260c08 | 11.90 | 4.5 | ok |
| brandText/bg | #e49184 | #260c08 | 7.63 | 4.5 | ok |
| ink/bg2 | #ffffff | #36110b | 16.91 | 4.5 | ok |
| ink2/bg2 | #d4cece | #36110b | 10.89 | 4.5 | ok |
| ink3/bg2 | #b0a6a4 | #36110b | 7.12 | 4.5 | ok |
| brandInk/bg2 | #f0c6c0 | #36110b | 10.91 | 4.5 | ok |
| brandText/bg2 | #e49184 | #36110b | 6.99 | 4.5 | ok |
| ink/bg3 | #ffffff | #612015 | 12.17 | 4.5 | ok |
| ink2/bg3 | #d4cece | #612015 | 7.83 | 4.5 | ok |
| ink3/bg3 | #b0a6a4 | #612015 | 5.12 | 4.5 | ok |
| brandInk/bg3 | #f0c6c0 | #612015 | 7.85 | 4.5 | ok |
| brandText/bg3 | #e49184 | #612015 | 5.03 | 4.5 | ok |
| ink/surf | #ffffff | #45170f | 15.19 | 4.5 | ok |
| ink2/surf | #d4cece | #45170f | 9.78 | 4.5 | ok |
| ink3/surf | #b0a6a4 | #45170f | 6.39 | 4.5 | ok |
| brandInk/surf | #f0c6c0 | #45170f | 9.80 | 4.5 | ok |
| brandText/surf | #e49184 | #45170f | 6.28 | 4.5 | ok |
| ink/surf2 | #ffffff | #511a11 | 13.95 | 4.5 | ok |
| ink2/surf2 | #d4cece | #511a11 | 8.98 | 4.5 | ok |
| ink3/surf2 | #b0a6a4 | #511a11 | 5.87 | 4.5 | ok |
| brandInk/surf2 | #f0c6c0 | #511a11 | 8.99 | 4.5 | ok |
| brandText/surf2 | #e49184 | #511a11 | 5.77 | 4.5 | ok |
| ink/brandSoft | #ffffff | #6d2317 | 11.04 | 4.5 | ok |
| ink2/brandSoft | #d4cece | #6d2317 | 7.10 | 4.5 | ok |
| ink3/brandSoft | #b0a6a4 | #6d2317 | 4.64 | 4.5 | ok |
| brandInk/brandSoft | #f0c6c0 | #6d2317 | 7.12 | 4.5 | ok |
| brandText/brandSoft | #e49184 | #6d2317 | 4.56 | 4.5 | ok |
| onBrand/brand | #141a18 | #e49184 | 7.29 | 4.5 | ok |
| onBrand/brandHover | #141a18 | #e79e93 | 8.15 | 4.5 | ok |
| sunInk/sunSoft | #c9962b | #4e2610 | 4.90 | 4.5 | ok |
| sunInk/surf | #c9962b | #45170f | 5.70 | 4.5 | ok |
| sunInk/bg2 | #c9962b | #36110b | 6.35 | 4.5 | ok |
| sunInk/bg3 | #c9962b | #612015 | 4.57 | 4.5 | ok |
| live/liveSoft | #e49184 | #6d2317 | 4.56 | 4.5 | ok |
| sideInk/sideBg | #f9f1f0 | #1a0805 | 17.46 | 4.5 | ok |
| sideInk/sideBg2 | #f9f1f0 | #140604 | 17.84 | 4.5 | ok |
| sideInk/sideAct | #f9f1f0 | #3f302d | 11.28 | 4.5 | ok |
| sideInk/sideHover | #f9f1f0 | #2c1c19 | 14.66 | 4.5 | ok |
| sideInk2/sideBg | #c8bebc | #1a0805 | 10.68 | 4.5 | ok |
| sideInk3/sideBg | #a49897 | #1a0805 | 6.95 | 4.5 | ok |
| sideHi/sideBg | #d9624d | #1a0805 | 5.37 | 3 | ok |
| sideFocus/sideBg | #d55239 | #1a0805 | 4.71 | 3 | ok |
| sideInk2/sideBg2 | #c8bebc | #140604 | 10.92 | 4.5 | ok |
| sideInk3/sideBg2 | #a49897 | #140604 | 7.11 | 4.5 | ok |
| sideHi/sideBg2 | #d9624d | #140604 | 5.49 | 3 | ok |
| sideFocus/sideBg2 | #d55239 | #140604 | 4.82 | 3 | ok |
| sideInk2/sideHover | #c8bebc | #2c1c19 | 8.97 | 4.5 | ok |
| sideInk3/sideHover | #a49897 | #2c1c19 | 5.84 | 4.5 | ok |
| sideHi/sideHover | #d9624d | #2c1c19 | 4.51 | 3 | ok |
| sideFocus/sideHover | #d55239 | #2c1c19 | 3.96 | 3 | ok |
| sideFocus/sideAct | #d55239 | #3f302d | 3.05 | 3 | ok |
| sideHiFg/sideHi | #141a18 | #d9624d | 4.87 | 4.5 | ok |
| sideBg/sideInk (monogram) | #1a0805 | #f9f1f0 | 17.46 | 4.5 | ok |
| sideSun/sideBg | #c9962b | #1a0805 | 7.29 | 3 | ok |
| draw/surf | #e49184 | #45170f | 6.28 | 3 | ok |
| sun/surf | #c9962b | #45170f | 5.70 | 3 | ok |
| lineUi/surf | #d19a91 | #45170f | 6.32 | 3 | ok |
| draw/bg2 | #e49184 | #36110b | 6.99 | 3 | ok |
| sun/bg2 | #c9962b | #36110b | 6.35 | 3 | ok |
| lineUi/bg2 | #d19a91 | #36110b | 7.04 | 3 | ok |
| draw/bg3 | #e49184 | #612015 | 5.03 | 3 | ok |
| sun/bg3 | #c9962b | #612015 | 4.57 | 3 | ok |
| lineUi/bg3 | #d19a91 | #612015 | 5.07 | 3 | ok |
| focus/bg | #e49184 | #260c08 | 7.63 | 3 | ok |
| focus/surf | #e49184 | #45170f | 6.28 | 3 | ok |
| focus/bg2 | #e49184 | #36110b | 6.99 | 3 | ok |
| focus/bg3 | #e49184 | #612015 | 5.03 | 3 | ok |
| focus/brandSoft | #e49184 | #6d2317 | 4.56 | 3 | ok |
| ink3/bg3 (devre dışı Yayınla) | #b0a6a4 | #612015 | 5.12 | 4.5 | ok |
| ink2/surf (gerekçe metni) | #d4cece | #45170f | 9.78 | 4.5 | ok |

### Sarı #f2c230 · açık

brand dolgu: `#f2c230` · yazı `#141a18` · hover `#f4c949` · yan menü `#fdf8e6` · vurgu `#b5461f`

| Çift | Ön | Zemin | Oran | Min | Sonuç |
|---|---|---|---|---|---|
| ink/bg | #2b2813 | #ffffff | 14.83 | 4.5 | ok |
| ink2/bg | #555347 | #ffffff | 7.74 | 4.5 | ok |
| ink3/bg | #737268 | #ffffff | 4.84 | 4.5 | ok |
| brandInk/bg | #665115 | #ffffff | 7.63 | 4.5 | ok |
| brandText/bg | #8a6f1b | #ffffff | 4.81 | 4.5 | ok |
| ink/bg2 | #2b2813 | #fffdf8 | 14.59 | 4.5 | ok |
| ink2/bg2 | #555347 | #fffdf8 | 7.61 | 4.5 | ok |
| ink3/bg2 | #737268 | #fffdf8 | 4.76 | 4.5 | ok |
| brandInk/bg2 | #665115 | #fffdf8 | 7.50 | 4.5 | ok |
| brandText/bg2 | #8a6f1b | #fffdf8 | 4.73 | 4.5 | ok |
| ink/bg3 | #2b2813 | #fefaee | 14.21 | 4.5 | ok |
| ink2/bg3 | #555347 | #fefaee | 7.41 | 4.5 | ok |
| ink3/bg3 | #737268 | #fefaee | 4.64 | 4.5 | ok |
| brandInk/bg3 | #665115 | #fefaee | 7.31 | 4.5 | ok |
| brandText/bg3 | #8a6f1b | #fefaee | 4.60 | 4.5 | ok |
| ink/surf | #2b2813 | #ffffff | 14.83 | 4.5 | ok |
| ink2/surf | #555347 | #ffffff | 7.74 | 4.5 | ok |
| ink3/surf | #737268 | #ffffff | 4.84 | 4.5 | ok |
| brandInk/surf | #665115 | #ffffff | 7.63 | 4.5 | ok |
| brandText/surf | #8a6f1b | #ffffff | 4.81 | 4.5 | ok |
| ink/surf2 | #2b2813 | #fffefb | 14.71 | 4.5 | ok |
| ink2/surf2 | #555347 | #fffefb | 7.67 | 4.5 | ok |
| ink3/surf2 | #737268 | #fffefb | 4.80 | 4.5 | ok |
| brandInk/surf2 | #665115 | #fffefb | 7.56 | 4.5 | ok |
| brandText/surf2 | #8a6f1b | #fffefb | 4.76 | 4.5 | ok |
| ink/brandSoft | #2b2813 | #fef9ea | 14.09 | 4.5 | ok |
| ink2/brandSoft | #555347 | #fef9ea | 7.35 | 4.5 | ok |
| ink3/brandSoft | #737268 | #fef9ea | 4.60 | 4.5 | ok |
| brandInk/brandSoft | #665115 | #fef9ea | 7.25 | 4.5 | ok |
| brandText/brandSoft | #8a6f1b | #fef9ea | 4.57 | 4.5 | ok |
| onBrand/brand | #141a18 | #f2c230 | 10.53 | 4.5 | ok |
| onBrand/brandHover | #141a18 | #f4c949 | 11.17 | 4.5 | ok |
| sunInk/sunSoft | #aa421d | #f5e5e0 | 4.90 | 4.5 | ok |
| sunInk/surf | #aa421d | #ffffff | 5.99 | 4.5 | ok |
| sunInk/bg2 | #aa421d | #fffdf8 | 5.89 | 4.5 | ok |
| sunInk/bg3 | #aa421d | #fefaee | 5.74 | 4.5 | ok |
| live/liveSoft | #8a6f1b | #fef9ea | 4.57 | 4.5 | ok |
| sideInk/sideBg | #080808 | #fdf8e6 | 18.83 | 4.5 | ok |
| sideInk/sideBg2 | #080808 | #fcf2d1 | 17.89 | 4.5 | ok |
| sideInk/sideAct | #080808 | #f2c230 | 11.95 | 4.5 | ok |
| sideInk/sideHover | #080808 | #fbedc1 | 17.15 | 4.5 | ok |
| sideInk2/sideBg | #3e3d39 | #fdf8e6 | 10.22 | 4.5 | ok |
| sideInk3/sideBg | #65635c | #fdf8e6 | 5.65 | 4.5 | ok |
| sideHi/sideBg | #9c7d1f | #fdf8e6 | 3.68 | 3 | ok |
| sideFocus/sideBg | #826819 | #fdf8e6 | 5.01 | 3 | ok |
| sideInk2/sideBg2 | #3e3d39 | #fcf2d1 | 9.71 | 4.5 | ok |
| sideInk3/sideBg2 | #65635c | #fcf2d1 | 5.37 | 4.5 | ok |
| sideHi/sideBg2 | #9c7d1f | #fcf2d1 | 3.50 | 3 | ok |
| sideFocus/sideBg2 | #826819 | #fcf2d1 | 4.76 | 3 | ok |
| sideInk2/sideHover | #3e3d39 | #fbedc1 | 9.31 | 4.5 | ok |
| sideInk3/sideHover | #65635c | #fbedc1 | 5.15 | 4.5 | ok |
| sideHi/sideHover | #9c7d1f | #fbedc1 | 3.35 | 3 | ok |
| sideFocus/sideHover | #826819 | #fbedc1 | 4.56 | 3 | ok |
| sideFocus/sideAct | #826819 | #f2c230 | 3.18 | 3 | ok |
| sideHiFg/sideHi | #141a18 | #9c7d1f | 4.51 | 4.5 | ok |
| sideBg/sideInk (monogram) | #fdf8e6 | #080808 | 18.83 | 4.5 | ok |
| sideSun/sideBg | #b5461f | #fdf8e6 | 5.11 | 3 | ok |
| draw/surf | #a68521 | #ffffff | 3.50 | 3 | ok |
| sun/surf | #b5461f | #ffffff | 5.44 | 3 | ok |
| lineUi/surf | #98895c | #ffffff | 3.46 | 3 | ok |
| draw/bg2 | #a68521 | #fffdf8 | 3.44 | 3 | ok |
| sun/bg2 | #b5461f | #fffdf8 | 5.35 | 3 | ok |
| lineUi/bg2 | #98895c | #fffdf8 | 3.40 | 3 | ok |
| draw/bg3 | #a68521 | #fefaee | 3.35 | 3 | ok |
| sun/bg3 | #b5461f | #fefaee | 5.21 | 3 | ok |
| lineUi/bg3 | #98895c | #fefaee | 3.32 | 3 | ok |
| focus/bg | #a68521 | #ffffff | 3.50 | 3 | ok |
| focus/surf | #a68521 | #ffffff | 3.50 | 3 | ok |
| focus/bg2 | #a68521 | #fffdf8 | 3.44 | 3 | ok |
| focus/bg3 | #a68521 | #fefaee | 3.35 | 3 | ok |
| focus/brandSoft | #a68521 | #fef9ea | 3.33 | 3 | ok |
| ink3/bg3 (devre dışı Yayınla) | #737268 | #fefaee | 4.64 | 4.5 | ok |
| ink2/surf (gerekçe metni) | #555347 | #ffffff | 7.74 | 4.5 | ok |

### Sarı #f2c230 · koyu

brand dolgu: `#f2c230` · yazı `#141a18` · hover `#f4c949` · yan menü `#0e0c09` · vurgu `#b5461f`

| Çift | Ön | Zemin | Oran | Min | Sonuç |
|---|---|---|---|---|---|
| ink/bg | #ffffff | #15140e | 18.45 | 4.5 | ok |
| ink2/bg | #d0d0cf | #15140e | 11.95 | 4.5 | ok |
| ink3/bg | #a6a6a3 | #15140e | 7.56 | 4.5 | ok |
| brandInk/bg | #f2cc4e | #15140e | 11.88 | 4.5 | ok |
| brandText/bg | #f2c230 | #15140e | 11.01 | 4.5 | ok |
| ink/bg2 | #ffffff | #1f1c14 | 17.01 | 4.5 | ok |
| ink2/bg2 | #d0d0cf | #1f1c14 | 11.02 | 4.5 | ok |
| ink3/bg2 | #a6a6a3 | #1f1c14 | 6.97 | 4.5 | ok |
| brandInk/bg2 | #f2cc4e | #1f1c14 | 10.95 | 4.5 | ok |
| brandText/bg2 | #f2c230 | #1f1c14 | 10.15 | 4.5 | ok |
| ink/bg3 | #ffffff | #3b3526 | 12.19 | 4.5 | ok |
| ink2/bg3 | #d0d0cf | #3b3526 | 7.90 | 4.5 | ok |
| ink3/bg3 | #a6a6a3 | #3b3526 | 4.99 | 4.5 | ok |
| brandInk/bg3 | #f2cc4e | #3b3526 | 7.85 | 4.5 | ok |
| brandText/bg3 | #f2c230 | #3b3526 | 7.27 | 4.5 | ok |
| ink/surf | #ffffff | #29251a | 15.29 | 4.5 | ok |
| ink2/surf | #d0d0cf | #29251a | 9.90 | 4.5 | ok |
| ink3/surf | #a6a6a3 | #29251a | 6.26 | 4.5 | ok |
| brandInk/surf | #f2cc4e | #29251a | 9.84 | 4.5 | ok |
| brandText/surf | #f2c230 | #29251a | 9.12 | 4.5 | ok |
| ink/surf2 | #ffffff | #312c1f | 13.90 | 4.5 | ok |
| ink2/surf2 | #d0d0cf | #312c1f | 9.01 | 4.5 | ok |
| ink3/surf2 | #a6a6a3 | #312c1f | 5.70 | 4.5 | ok |
| brandInk/surf2 | #f2cc4e | #312c1f | 8.95 | 4.5 | ok |
| brandText/surf2 | #f2c230 | #312c1f | 8.30 | 4.5 | ok |
| ink/brandSoft | #ffffff | #413c2a | 11.03 | 4.5 | ok |
| ink2/brandSoft | #d0d0cf | #413c2a | 7.14 | 4.5 | ok |
| ink3/brandSoft | #a6a6a3 | #413c2a | 4.52 | 4.5 | ok |
| brandInk/brandSoft | #f2cc4e | #413c2a | 7.10 | 4.5 | ok |
| brandText/brandSoft | #f2c230 | #413c2a | 6.58 | 4.5 | ok |
| onBrand/brand | #141a18 | #f2c230 | 10.53 | 4.5 | ok |
| onBrand/brandHover | #141a18 | #f4c949 | 11.17 | 4.5 | ok |
| sunInk/sunSoft | #e58462 | #372316 | 5.52 | 4.5 | ok |
| sunInk/surf | #e58462 | #29251a | 5.68 | 4.5 | ok |
| sunInk/bg2 | #e58462 | #1f1c14 | 6.33 | 4.5 | ok |
| sunInk/bg3 | #e58462 | #3b3526 | 4.53 | 4.5 | ok |
| live/liveSoft | #f2c230 | #413c2a | 6.58 | 4.5 | ok |
| sideInk/sideBg | #fefbf1 | #0e0c09 | 18.86 | 4.5 | ok |
| sideInk/sideBg2 | #fefbf1 | #0b0907 | 19.20 | 4.5 | ok |
| sideInk/sideAct | #fefbf1 | #353330 | 12.16 | 4.5 | ok |
| sideInk/sideHover | #fefbf1 | #211f1d | 15.87 | 4.5 | ok |
| sideInk2/sideBg | #c9c6be | #0e0c09 | 11.44 | 4.5 | ok |
| sideInk3/sideBg | #a3a099 | #0e0c09 | 7.48 | 4.5 | ok |
| sideHi/sideBg | #f2c230 | #0e0c09 | 11.66 | 3 | ok |
| sideFocus/sideBg | #f2c230 | #0e0c09 | 11.66 | 3 | ok |
| sideInk2/sideBg2 | #c9c6be | #0b0907 | 11.65 | 4.5 | ok |
| sideInk3/sideBg2 | #a3a099 | #0b0907 | 7.62 | 4.5 | ok |
| sideHi/sideBg2 | #f2c230 | #0b0907 | 11.87 | 3 | ok |
| sideFocus/sideBg2 | #f2c230 | #0b0907 | 11.87 | 3 | ok |
| sideInk2/sideHover | #c9c6be | #211f1d | 9.63 | 4.5 | ok |
| sideInk3/sideHover | #a3a099 | #211f1d | 6.29 | 4.5 | ok |
| sideHi/sideHover | #f2c230 | #211f1d | 9.81 | 3 | ok |
| sideFocus/sideHover | #f2c230 | #211f1d | 9.81 | 3 | ok |
| sideFocus/sideAct | #f2c230 | #353330 | 7.52 | 3 | ok |
| sideHiFg/sideHi | #141a18 | #f2c230 | 10.53 | 4.5 | ok |
| sideBg/sideInk (monogram) | #0e0c09 | #fefbf1 | 18.86 | 4.5 | ok |
| sideSun/sideBg | #b5461f | #0e0c09 | 3.59 | 3 | ok |
| draw/surf | #f2c230 | #29251a | 9.12 | 3 | ok |
| sun/surf | #e58462 | #29251a | 5.68 | 3 | ok |
| lineUi/surf | #f9e198 | #29251a | 11.83 | 3 | ok |
| draw/bg2 | #f2c230 | #1f1c14 | 10.15 | 3 | ok |
| sun/bg2 | #e58462 | #1f1c14 | 6.33 | 3 | ok |
| lineUi/bg2 | #f9e198 | #1f1c14 | 13.16 | 3 | ok |
| draw/bg3 | #f2c230 | #3b3526 | 7.27 | 3 | ok |
| sun/bg3 | #e58462 | #3b3526 | 4.53 | 3 | ok |
| lineUi/bg3 | #f9e198 | #3b3526 | 9.43 | 3 | ok |
| focus/bg | #f2c230 | #15140e | 11.01 | 3 | ok |
| focus/surf | #f2c230 | #29251a | 9.12 | 3 | ok |
| focus/bg2 | #f2c230 | #1f1c14 | 10.15 | 3 | ok |
| focus/bg3 | #f2c230 | #3b3526 | 7.27 | 3 | ok |
| focus/brandSoft | #f2c230 | #413c2a | 6.58 | 3 | ok |
| ink3/bg3 (devre dışı Yayınla) | #a6a6a3 | #3b3526 | 4.99 | 4.5 | ok |
| ink2/surf (gerekçe metni) | #d0d0cf | #29251a | 9.90 | 4.5 | ok |

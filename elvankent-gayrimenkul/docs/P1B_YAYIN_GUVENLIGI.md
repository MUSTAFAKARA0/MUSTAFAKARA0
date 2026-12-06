# P1-B · KI-41 ve yayın altyapısı güvenliği

> 06.12.2026 · hazırlayan Claude · **Hiçbir sır, ortam, token ya da canlı ayar değiştirilmedi.** Bu belge envanter, risk ve
> sahip adımlarıdır; her adım sahibin ayrı onayıyla ve sahip tarafından yapılır. Sır değerleri hiçbir yere yazılmaz.
> Ayrıntılı tarihçe ve aşamalar: [KI41_GUVENLIK_PLANI.md](KI41_GUVENLIK_PLANI.md), [KI41_ASAMA_3_4_UYGULAMA.md](KI41_ASAMA_3_4_UYGULAMA.md).

## 1. Envanter (06.12, salt okunur: GitHub REST, Vercel API; yalnız adlar)

### 1.1 Vercel (`mustafakara-0-7hh3`, karays.com)

| Değişken | Production | Preview | Risk |
|---|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL/ANON_KEY`, `NEXT_PUBLIC_SITE_URL` | ✓ | — | Yok (ayrık) |
| `VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID` | ✓ (sensitive) | — | Token kapsamı geniş olabilir (§3.3) |
| `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SENTRY_DSN`, `KARAY_HOSTS` | ✓ | — | Yok |
| **`CRON_SECRET`, `IP_HASH_SALT`** | ✓ | **✓ (aynı kayıt)** | **Production sırrı önizlemeyle paylaşılıyor** |
| `SITE_ENV`, `DEFAULT_TENANT_SLUG`, `EMAIL_PROVIDER`, `MAP_PROVIDER` | ✓ | ✓ | Sır değil (yapılandırma) |
| `PLATFORM_ADMIN_MFA_REQUIRED` | — | — | P1-A ile veritabanı bayrağına taşındı |

Önizlemeler (Preview) bugün çalışmıyor (Supabase değişkenleri yalnız Production'da). Ama Vercel her PR dalını **derliyordu**:
PR kodu derleme sırasında `CRON_SECRET` ve `IP_HASH_SALT`'ı okuyabilirdi. Proje koruması: `ssoProtection = all_except_custom_domains`
(önizleme adresleri Vercel girişi ister), parola koruması kapalı.

### 1.2 GitHub

| Konu | Durum |
|---|---|
| Kural setleri | `uretim-pr`: PR zorunlu, **`ci-gate` zorunlu (GitHub Actions kaynaklı)**, güncel dal zorunlu, bypass **boş** (06.12 doğrulandı). `koruma`: silme/zorla push yasağı |
| Depo düzeyindeki hassas sırlar | 11 adet (DB adresi, Supabase S3, R2 yedek ve geri yükleme anahtarları) — **hepsi depo düzeyinde** (KI-41 T1 açık) |
| Ortamlar | `uretim-yedek` (yalnız production dalı), `o5a-uygula`, `ki23-canli-denetim`, `restore-drill`; ortam sırları **boş**; bu oturum ortam ayarlarını okuyamaz (API kapalı) |
| CI (`elvankent-ci`) | Hiç sır kullanmaz; testler kendi yerel Supabase'ini kurar (test ortamı tamamen ayrık) |

### 1.3 Ortam ayrımı özeti

| Ortam | Sır kaynağı | Ayrık mı |
|---|---|---|
| Production (Vercel) | Vercel Production değişkenleri | ✓ |
| Preview (Vercel) | Vercel Preview değişkenleri | **✗ `CRON_SECRET`, `IP_HASH_SALT` ortak** → bu PR derlemeyi kapatır; sahip adımı §4.1 değeri ayırır |
| Test (GitHub CI) | Her koşuda üretilen yerel anahtarlar | ✓ |
| Yedek / denetim (GitHub Actions) | Depo düzeyi sırlar | **✗ her dal okuyabilir** → §4.2 (KI-41 Aşama 3–4) |

## 2. Bu PR'daki kod değişikliği

`vercel.json` (uygulama ve depo kökü): `git.deploymentEnabled = { "**": false, "<production dalı>": true }`. Vercel yalnız
production dalını dağıtır; diğer dallar için önizleme **derlenmez**, sırlar PR koduna hiç verilmez. Vercel kuralı: birden çok desen
eşleşirse biri `true` ise dağıtılır; production dalı iki desene de uyar → dağıtılır. Test: `tests/unit/release-paths.test.mjs`.
Doğrulama: bu PR'ın dalında Vercel dağıtımı oluşmaz; birleştirmeden sonra production dağıtımı READY olmalıdır (Claude doğrular).
Geri dönüş: bu dosyayı eski hâline getiren PR (önizleme gerekirse önce §4.1 yapılmalı).

## 3. Atlatma yolları (CI kapısı ve production dağıtımı)

| # | Yol | Bugün | Kapatma |
|---|---|---|---|
| A1 | Yönetici bypass (ruleset) | Kapalı (bypass listesi boş; API "never") | Boş tut; ayda bir Audit log |
| A2 | PR içinde iş akışını/`ci-gate.sh`'yi "hep yeşil" yapmak | Açık: `pull_request` iş akışı PR'ın kendi dosyasından çalışır | Tek hesapta teknik kapatma yok. `.github/` değişen PR'ı satır satır incele; ikinci hesap gelince CODEOWNERS onayı (dosya hazır) |
| A3 | Vercel panelinden bir önizlemeyi "Promote to Production" | Yetki yalnız sende (takımda tek üye) | Bu PR sonrası önizleme oluşmaz → terfi edilecek inceleme dışı dağıtım kalmaz. Yalnız production dağıtımlarını "Instant Rollback" ile kullan |
| A4 | Vercel CLI / API ile `--prod` dağıtım | `VERCEL_API_TOKEN` ve senin kişisel tokenların bunu yapabilir | §4.3: kullanılmayan tokenları sil; uygulama tokenını ayrı, süreli, takım kapsamlı yap |
| A5 | Deploy Hook (URL ile dağıtım) | Görülemedi (API'de alan yok) | §4.4: Settings › Git › Deploy Hooks boş olmalı |
| A6 | Herhangi bir daldan iş akışı ekleyip depo sırlarını okumak (KI-41 T1) | Açık | §4.2: sırları ortamlara taşı |
| A7 | Claude oturumu sahibin kimliğiyle PR birleştirir | Kural (Claude birleştirmez), teknik denetim yok | KI-41 Aşama 6: Claude için ayrı GitHub hesabı |

## 4. Sahip adımları (menü adlarıyla; her biri ayrı onay)

### 4.1 Vercel: önizleme sırlarını ayır (5 dk, kesinti yok)
1. vercel.com › `kara-6892` takımı › proje `mustafakara-0-7hh3` › **Settings** › **Environment Variables**.
2. `CRON_SECRET` satırının sağındaki **⋯** › **Edit** › "Environments" bölümünde **Preview** işaretini kaldır › **Save**.
   (Önizleme zamanlanmış görev çalıştırmaz; gerek yok.)
3. `IP_HASH_SALT` için aynı: **Preview** işaretini kaldır › **Save**. Önizleme ileride gerekirse **Add New** ile yalnız
   Preview için **farklı** bir değer eklenir.
4. Production'ı **değiştirmez**; yeniden dağıtım gerekmez. Doğrulama: listede iki satır yalnız "Production" gösterir.

### 4.2 GitHub: KI-41 Aşama 0b → 3 → 4 (sırları ortamlara taşı; [KI41_ASAMA_3_4_UYGULAMA.md](KI41_ASAMA_3_4_UYGULAMA.md))
Kesintisiz sıra (her adımda çalışan bir yedek yolu kalır):
1. **0b (10 dk):** GitHub › depo › **Settings** › **Environments** › her ortam (`uretim-yedek`, `restore-drill`, `ki23-canli-denetim`,
   `o5a-uygula`) › **Deployment branches and tags** › "Selected branches" › yalnız production dalı; **Allow administrators to bypass
   configured protection rules** kutusunu **kaldır** › **Save protection rules**.
2. **3:** Yeni Supabase S3 ve R2 anahtarlarını **eskiler geçerliyken** üret (Supabase › Project Settings › Storage › S3 Access Keys ›
   New; Cloudflare › R2 › Manage API Tokens › Create, yalnız yedek kovası). `uretim-yedek` › **Environment secrets** › **Add secret**
   ile 9 sırrı gir. Doğrulama: Actions › `elvankent-backup` › **Run workflow** › Branch: production dalı › yeşil.
3. **4:** Diğer ortam sırlarını gir; **sonra** depo düzeyindeki 11 sırrı sil (Settings › Secrets and variables › Actions ›
   Repository secrets › çöp kutusu). Doğrulamalar yeşil olunca eski anahtarları sağlayıcıda **iptal et**. Veritabanı parolası en son.
4. **Geri dönüş:** Ortam sırrı hatalıysa silinir; iş depo sırrına düşer — yalnız depo sırrı henüz silinmemiş ve eski anahtar
   iptal edilmemişse. Bu yüzden sıra: ekle → doğrula → depo sırrını sil → doğrula → eskiyi iptal et.

### 4.3 Vercel tokenları (10 dk)
1. vercel.com › sağ üst profil › **Account Settings** › **Tokens**: kullanılmayan/adı belirsiz tokenları **Delete**.
2. Uygulama tokenı (`VERCEL_API_TOKEN`, yalnız alan adı ekleme/doğrulama/silme için: `src/modules/domains/provider.ts`):
   **Create Token** › ad `karays-domains` › **Scope:** yalnız `kara-6892` takımı › **Expiration:** 1 yıl (takvime hatırlatma).
   Vercel tokenı uç nokta bazında daraltılamaz; en dar seçenek takım kapsamı + süre.
3. Kesintisiz döndürme: yeni token → Vercel › Settings › Environment Variables › `VERCEL_API_TOKEN` › Edit › yeni değer (yalnız
   Production, Sensitive) › **Redeploy** (son production dağıtımı) › platform konsolunda bir alan adının "Durumu yenile"si çalışır →
   **sonra** eski tokenı Delete. Geri dönüş: eski token silinmeden önce değeri geri yazmak.

### 4.4 Vercel dağıtım yolları (5 dk)
1. Proje › **Settings** › **Git** › **Deploy Hooks**: liste boş olmalı; varsa sil.
2. **Settings** › **Git** › "Production Branch" = `claude/elvankent-real-estate-platform-vxq9dj`.
3. Takım › **Settings** › **Members**: yalnız sen. (Promote/Redeploy yetkisi yalnız sende kalır.)

## 5. Sır döndürme ve geri dönüş planı (genel kural)

| Sır | Döndürme sırası | Kesinti | Geri dönüş |
|---|---|---|---|
| Supabase S3 / R2 anahtarları | yeni → ortam sırrı → yedek yeşil → depo sırrını sil → eskiyi iptal | Yok | Eski anahtar iptal edilene kadar depo sırrı |
| `VERCEL_API_TOKEN` | yeni → Vercel değişkeni → Redeploy → doğrula → eskiyi sil | Yok (redeploy anlık) | Eski token silinmeden önce eski değer |
| `CRON_SECRET` | yeni değer → Production değişkeni → Redeploy (Vercel Cron yeni değeri kullanır) | Yok | Eski değeri geri yazıp Redeploy |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase yeni JWT anahtarları (asimetrik anahtara geçiş) gerektirir; oturum/HMAC kullanımı ayrıştırılmadan döndürülmez (KI-41 risk notu) | **Var** (oturumlar düşer) | P1 sonrası ayrı plan |
| Veritabanı parolası | en son; yalnız `uretim-yedek` sırrındaki adres | Yedek işi kısa süre | Supabase'te parolayı yeniden ayarlamak |

**Bu belgede hiçbir adım uygulanmadı.** Her satır sahibin onayı ve eylemiyle yapılır; Claude yalnız sonuçları (Actions koşu
numarası, Vercel dağıtım durumu) salt okunur doğrular.

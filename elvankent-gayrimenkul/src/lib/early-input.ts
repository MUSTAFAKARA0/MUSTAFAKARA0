/**
 * Yavaş açılışta, sayfa etkinleşmeden (React öğeye bağlanmadan) yazılan değer ekranda kalıyor ama formun durumuna geçmiyordu:
 * otomatik kayıt başlamıyor, "Kaydet" eski değeri gönderiyordu. Bu betik gövdenin başında çalışır (RootDocument, RootDocumentLite), böyle
 * değişen alanları not eder ve alan etkinleşince değişikliği olağan olayla forma aktarır.
 *
 *  - Metin / sayı / tarih alanları, çok satırlı alan, liste, onay kutusu, seçenek düğmesi ve dosya seçimi.
 *  - Gönderimi yalnız betikle yapılan (`action` ve POST'u olmayan) form etkinleşmeden gönderilirse sayfa yenilenip yazılanlar silinmez;
 *    gönderim, yazılanlar aktarıldıktan sonra bir kez yapılır.
 *  - Seçenek grubunda yalnız son seçim aktarılır. Tarayıcının geri dönüşte koyduğu eski değer aktarılmaz, kayıtlı değere döner.
 *  - Alan etkinleşene ya da sayfadan çıkılana kadar beklenir; son yazmadan bir dakika sonra yoklama saniyede bire iner.
 *  - Etkin alanlara karışmaz; ağa istek yapmaz, değer saklamaz.
 *
 * Bir alanın aktarılması formu yeniden çizdirir ve sırası gelmemiş alanları (liste, onay kutusu) eski değerine döndürür; bu yüzden değer yazıldığı
 * anda saklanır ve aktarımın forma ulaştığı turun sonunda doğrulanır (ulaşmadıysa sonraki turlarda, en çok üç denemeyle yinelenir). Ulaştığı
 * görülen alan hemen listeden düşer: uygulamanın ardından yazdığı değer (ekledikten sonra temizleme) kayıp sayılıp geri alınmaz. Form
 * sıfırlanırsa bekleyen alanları ve gönderimi de düşer (yarı yüklü sayfada React bu olayı belgede durdurur, orada düşmez).
 *
 * Değerini alandan çıkılınca kaydeden alanlar vardır (onBlur). Aktarım bitmeden alandan çıkılmışsa uygulama bu olayı hiç görmemiştir ya da
 * eski değerle görmüştür; aktarımdan sonra, odak alana dönmediyse çıkış olayı bir kez yinelenir.
 *
 * React'in öğeyi çizdiği, öğeye eklediği `__reactProps…` özelliğinden anlaşılır; ama bu özellik sayfa (ya da alanı saran Suspense sınırı) devralınmadan
 * önce eklenir ve React o arada gelen olayları belgede durdurur. Bu yüzden olayın gerçekten geçtiği ayrıca ölçülür: React'in
 * dinleyicisi belgede, bizimki bir adım sonra <html> öğesindedir; olay oraya ulaştıysa React onu işlemiştir. Kullanıcının durdurulan
 * olayı not edilir (geçeninki silinir); aktarımdan önce de aynı yol, uygulamanın görmediği bir deneme olayıyla yoklanır. Yol kapalıyken
 * deneme hakkı harcanmaz, alana dokunulmaz, yoklama aralığı yarım saniyeye kadar açılır. React'in bu davranışları değişirse
 * tests/e2e/early-input.spec.ts düşer.
 *
 * Olayın geçmesi değerin forma geçtiğini göstermez: React alanı çizerken (onay kutusu ve seçenekte her devralma denemesinde) ekrandaki
 * değeri "bilinen değer" sayar (`_valueTracker`) ve gelen olayda değişiklik görmediği için onChange'i çalıştırmaz. Devralmayı olayın
 * kendisi tetiklediğinde ya da erken yazılan alandan yoklamadan önce çıkıldığında değer böyle kaybolurdu. Bu yüzden React'e bildirilmemiş
 * (`fresh`: olaydan önce bilmediği ya da olayı durdurduğu) değer, olay geçerken bilinen değerle aynıysa alan listede kalır ve olağan
 * yoldan aktarılır (bu durumda onay kutusu ve seçeneğin tıklaması React'e ikinci kez gider: onChange bir, onClick iki kez
 * çalışır). Farklıysa onChange o olayda çalışır, alan silinir. React'in zaten işlediği değer (alandan olağan çıkış) ve dosya seçimi
 * (React her değişiklikte çalışır) yeniden bildirilmez.
 *
 * React devralmayı her denediğinde (gelen her olayda da dener) dolu çok satırlı alana, başka bir alan değişip form yeniden çizilince de
 * bütün metin alanlarına kayıtlı değeri geri yazar. Yazılanlar aktarılana kadar yalnız bu yazım (alan çizilmişken yazmadan önceki
 * değerin aynısı) yok sayılır; metin, imleç, seçim ve klavyenin birleştirme durumu bozulmaz.
 * Başka bir metni yazan betik (eklenti, otomatik doldurma, uygulama) engellenmez.
 *
 * Yoklama aralığı açılmışken sayfa hazır olup hemen Kaydet'e basılabilir: düğmeye basılınca ve form gönderilince yazılanlar, uygulama olayı
 * görmeden aktarılır; yine de geçmeyen alan varsa gönderim bekletilir. Kullanıcının işlenen gönderimi, bekletilen gönderimin yerine geçer.
 *
 * Sürüklenen dosya, onu karşılayan bir alan yoksa (ya da alan henüz hazır değilse) kabul edilmez: tarayıcı dosyayı açıp sayfadan çıkmaz.
 */
export const EARLY_INPUT_SCRIPT = `(function () {
  if (window.__earlyInput) return;
  window.__earlyInput = true;
  var fields = new Map(), forms = new Map(), retries = new WeakMap(), since = 0, blocked = 0, timer, own, held, composing, probe, reached, moving;
  function on(target, type, run, bubble) { target.addEventListener(type, run, !bubble); }
  function fire(el, type) { el.dispatchEvent(new Event(type, { bubbles: true })); }
  [HTMLInputElement, HTMLTextAreaElement].forEach((type) => {
    var native = Object.getOwnPropertyDescriptor(type.prototype, 'value').set;
    Object.defineProperty(type.prototype, 'value', {
      set(v) {
        var f = fields.get(this);
        if (!f || f.tries || !key(this) || lf(v) !== f.before) native.call(this, v);
      }
    });
  });
  // Alan satır sonunu LF okutur; kayıtlı metin (ve React'in yazdığı) CRLF olabilir: karşılaştırma LF ile yapılır
  function lf(v) { return ('' + v).replace(/\\r/g, ''); }
  function key(el) { return Object.keys(el).find((k) => k.startsWith('__reactProps')); }
  function toggles(el) { return /checkbox|radio/.test(el.type); }
  function current(el) { return toggles(el) ? el.checked : el.value; }
  function initial(el) {
    if (toggles(el)) return el.defaultChecked;
    if (el.tagName !== 'SELECT') return lf(el.defaultValue);
    var set = [...el.options].find((o) => o.defaultSelected) || el.options[0];
    return set ? set.value : '';
  }
  function next() { timer = setTimeout(run, Date.now() - since < 60000 ? Math.min(50 + 50 * blocked, 500) : 1000); }
  function wait() { since = Date.now(); if (!timer) next(); }
  // React'in alan için dinlediği olay: onay kutusu ve seçenekte tıklama, liste ve dosyada değişiklik, metinde ikisi de
  function heard(el, type) {
    return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) &&
      (toggles(el) ? type === 'click' : type === 'change' || (type === 'input' && el.tagName !== 'SELECT' && el.type !== 'file'));
  }
  // React'in bilinen değeri ekrandakiyle aynı mı: aynıysa gelen olayda onChange çalışmaz (dosyada her değişiklikte çalışır)
  function told(el) { var t = el.type !== 'file' && el._valueTracker; return !!t && t.getValue() === '' + current(el); }
  function passed(e) {
    var el = e.target, f = fields.get(el);
    if (e === probe) { reached = true; return void e.stopImmediatePropagation(); }
    if (f && !f.applying && heard(el, e.type) && key(el) && !(f.fresh && told(el))) fields.delete(el);
  }
  function ready(el) {
    reached = false;
    probe = new Event('input', { bubbles: true });
    try { el.dispatchEvent(probe); } finally { probe = null; }
    return reached;
  }
  function note(e) {
    var el = e.target, f = fields.get(el);
    if (e === probe || !heard(el, e.type)) return;
    // Seçimi kalkan seçenek düğmesi olay üretmez: grupta yalnız son seçilen kalır
    if (el.type === 'radio') fields.forEach((_, other) => {
      if (other !== el && other.type === 'radio' && other.name === el.name && other.form === el.form) fields.delete(other);
    });
    if (f && f.applying) return;
    if (!f || f.restored) {
      fields.delete(el);
      fields.set(el, f = { before: initial(el), tries: 0, fresh: !told(el) });
      wait();
    } else f.fresh = true;
    f.now = current(el);
  }
  // Ekrandan kaldırılan öğede React özelliği kalmaz: değeri bilinmez, alan listeden düşer
  function known(el) { return (el[key(el)] || {})[toggles(el) ? 'checked' : 'value']; }
  function missed(el, f) {
    var held = known(el);
    return held != null && f.now !== f.before && (toggles(el) ? held : lf(held)) === f.before;
  }
  // Tarayıcının geri dönüşte koyduğu eski değer forma geçmez: alan, formun bildiği (kayıtlı) değere döner
  function restored() {
    document.querySelectorAll('input,textarea,select').forEach((el) => {
      if (/file|hidden/.test(el.type) || fields.has(el) || current(el) === initial(el)) return;
      fields.set(el, { restored: true });
    });
    if (fields.size) wait();
  }
  function reset(el) {
    var held = known(el);
    if (held == null) return;
    if (toggles(el)) el.checked = held;
    else if (el.value !== '' + held) el.value = held;
  }
  function apply(el, f) {
    var start, end, way;
    if (el.type === 'file') return fire(el, 'change');
    if (f.now === f.before) return;
    if (toggles(el)) { el.checked = f.before; return void el.click(); }
    try { start = el.selectionStart; end = el.selectionEnd; way = el.selectionDirection; } catch (_) {}
    el.value = f.before;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, f.now);
    if (start != null && document.activeElement === el) try { el.setSelectionRange(start, end, way); } catch (_) {}
    fire(el, el.tagName === 'SELECT' ? 'change' : 'input');
  }
  // Aktarımı forma ulaşan (ya da üç kez denenen) alan listeden düşer; alandan bu arada çıkılmışsa çıkış olayı, uygulama yeni değeri
  // görsün diye yinelenir
  function settle() {
    fields.forEach((f, el) => {
      if (f.tries !== 3 && (!f.tries || missed(el, f))) return;
      fields.delete(el);
      if (f.left && el !== document.activeElement) el.dispatchEvent(new FocusEvent('focusout', f.left));
    });
  }
  // Aktarımın sırası yazma sırasıdır; her alan ayrı yoklanır: kapalı sınırdaki alan, hazır sınırdakini bekletmez
  function move() {
    var closed = 0, moved = 0;
    moving = true;
    try {
      settle();
      new Map(fields).forEach((f, el) => {
        if (!el.isConnected) return void fields.delete(el);
        if (fields.get(el) !== f || el === composing || !key(el)) return;
        if (f.restored) { fields.delete(el); return void reset(el); }
        if (!f.tries && !ready(el)) return void closed++;
        f.tries++;
        moved++;
        f.applying = true;
        try { apply(el, f); } finally { f.applying = false; }
      });
      // Forma ulaştığı hemen doğrulanır: uygulamanın bundan sonra yazdığı (temizleme) kayıp sayılmaz
      settle();
    } finally { moving = false; }
    return moved ? -1 : closed;
  }
  function run() {
    timer = 0;
    var closed = move();
    // Aktarım yapılan turda form gönderilmez, sonraki tur beklenir
    // Kopya üzerinde gezilir: gönderim sırasında yeniden sıraya alınan form bu turda değil, sonraki turda denenir
    new Map(forms).forEach((f, form) => {
      var by = f.by;
      if (!form.isConnected) return void forms.delete(form);
      if (closed < 0 || !key(form) || pending(form)) return;
      if (f.skip-- > 0) return;
      if (!ready(form)) return void (closed = 1, f.skip = 0);
      forms.delete(form);
      own = true;
      try { form.requestSubmit(by && by.isConnected && by.form === form ? by : undefined); } finally { own = false; }
    });
    blocked = closed > 0 ? blocked + 1 : 0;
    // Tur içinde yeniden sıraya alınan form zamanlayıcıyı kurmuş olabilir: ikincisi kurulmaz
    if (!timer && (fields.size || forms.size)) next();
  }
  ['input', 'change', 'click'].forEach((type) => { on(document, type, note); on(document.documentElement, type, passed); });
  on(document, 'compositionstart', (e) => { composing = e.target; });
  on(document, 'compositionend', () => { composing = null; });
  on(document, 'focusout', (e) => { var f = fields.get(e.target); if (f) f.left = e; });
  on(window, 'reset', (e) => {
    if (e.defaultPrevented) return;
    forms.delete(e.target);
    fields.forEach((_, el) => { if (el.form === e.target) fields.delete(el); });
  }, true);
  on(window, 'pageshow', restored);
  function foreign(e) {
    return e.dataTransfer?.types.includes('Files') && !e.target.closest?.('input[type=file]');
  }
  on(window, 'dragover', (e) => { if (!e.defaultPrevented && foreign(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; } }, true);
  on(window, 'drop', (e) => { if (foreign(e)) e.preventDefault(); });
  // Formun bekleyen alanı var mı; late ise yalnız değeri forma henüz geçmemiş olan. React'in tanımadığı (sonradan eklenmiş) alan sayılmaz
  function pending(form, late) {
    return [...fields.keys()].some((el) => {
      var f = fields.get(el);
      return el.form === form && !(late && (f.applying || (f.tries && !missed(el, f)))) && (key(el) || !ready(el));
    });
  }
  function hold(e, skip) {
    held = e;
    e.preventDefault();
    forms.set(e.target, { by: e.submitter, skip: skip });
    blocked = 0;
    clearTimeout(timer);
    timer = 0;
    wait();
  }
  function scripted(form) { return form && !form.hasAttribute('action') && form.method === 'get'; }
  // Sayfa hazır olduktan sonraki ilk yoklama beklenmez: düğmeye basılınca ve form gönderilince yazılanlar hemen aktarılır
  on(document, 'click', (e) => { if (fields.size && !moving && e.target.closest?.('button')) move(); });
  on(document, 'submit', (e) => {
    var form = e.target;
    if (own) return;
    if (!key(form)) return void (scripted(form) && hold(e, 0));
    if (fields.size && !moving) move();
    // Değeri forma geçmemiş alan kaldıysa eski değer gitmez: gönderim, aktarım bitince yapılır
    if (pending(form, true) && ready(form)) { e.stopImmediatePropagation(); hold(e, 0); }
  });
  // Öğe hazır görünse de formun işleyicisi henüz bağlanmamış olabilir: olay işlenmeden buraya ulaştıysa yeniden sıraya alınır
  on(window, 'submit', (e) => {
    var form = e.target, tries = (retries.get(form) || 0) + (own ? 1 : 0);
    retries.delete(form);
    // Beklerken kullanıcının yeniden gönderdiği form işlendiyse bekleyen gönderim düşer: aynı kayıt iki kez gitmez
    if (e.defaultPrevented && e !== held) forms.delete(form);
    if (e.defaultPrevented || !scripted(form) || !key(form) || typeof form[key(form)].onSubmit !== 'function') return;
    // İşleyicisi gönderimi hiç durdurmayan form sürekli gönderilmez: aralığı açılan 20 denemeden (yaklaşık 10 sn; kullanıcının
    // kendi gönderimleri sayılmaz) sonra tarayıcıya bırakılır
    if (tries >= 20) return;
    retries.set(form, tries);
    hold(e, tries);
  }, true);
})();`.replace(/^\s+(\/\/.*\n\s*)*/gm, '')
  // Açıklama, girinti, işaretlerin yanındaki boşluk, satır sonları ve tek değişkenin ayracı sayfaya gitmez (betikte boşluk içeren metin yoktur; ERY-01 denetler)
  .replace(/\s?([{}()=?:;,&|<>!+*-])\s?/g, '$1')
  .replace(/;}/g, '}')
  .replace(/\((\w+)\)=>/g, '$1=>');

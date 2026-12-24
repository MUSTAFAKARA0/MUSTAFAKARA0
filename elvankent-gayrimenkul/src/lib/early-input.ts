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
 * Bir alanın aktarılması formu yeniden çizdirir ve sırası gelmemiş alanları eski değerine döndürür; bu yüzden değer yazıldığı
 * anda saklanır ve aktarımın forma ulaştığı sonraki turda doğrulanır (ulaşmadıysa en çok üç kez yinelenir).
 *
 * Öğenin etkinleştiği, React'in öğeye eklediği `__reactProps…` özelliğinden anlaşılır. React'in bu davranışı değişirse
 * tests/e2e/early-input.spec.ts düşer.
 */
export const EARLY_INPUT_SCRIPT = `(function () {
  if (window.__earlyInput) return;
  window.__earlyInput = true;
  var fields = new Map(), forms = new Map(), retries = new WeakMap(), own = false, held = null, composing = null, timer = 0, since = 0;
  function key(el) { return Object.keys(el).find(function (k) { return k.indexOf('__reactProps') === 0; }); }
  function toggles(el) { return el.type === 'checkbox' || el.type === 'radio'; }
  function current(el) { return toggles(el) ? el.checked : el.value; }
  function initial(el) {
    if (toggles(el)) return el.defaultChecked;
    if (el.tagName !== 'SELECT') return el.defaultValue;
    var set = Array.from(el.options).filter(function (o) { return o.defaultSelected; })[0] || el.options[0];
    return set ? set.value : '';
  }
  function next() { timer = setTimeout(run, Date.now() - since < 60000 ? 50 : 1000); }
  function wait() { since = Date.now(); if (!timer) next(); }
  function note(e) {
    var el = e.target, f = fields.get(el);
    // Seçimi kalkan seçenek düğmesi olay üretmez: grupta yalnız son seçilen kalır
    if (el && el.type === 'radio') fields.forEach(function (_, other) {
      if (other !== el && other.type === 'radio' && other.name === el.name && other.form === el.form) fields.delete(other);
    });
    if (f && !f.restored) { if (!f.applying) f.now = current(el); return; }
    if (f) fields.delete(el);
    if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || key(el)) return;
    fields.set(el, { before: initial(el), now: current(el), tries: 0 });
    wait();
  }
  function missed(el, f) {
    var props = el[key(el)], held = props[toggles(el) ? 'checked' : 'value'];
    return held !== undefined && held !== null && f.now !== f.before && (toggles(el) ? held : String(held)) === f.before;
  }
  // Tarayıcının geri dönüşte koyduğu eski değer forma geçmez: alan, formun bildiği (kayıtlı) değere döner
  function restored() {
    document.querySelectorAll('input,textarea,select').forEach(function (el) {
      if (el.type === 'file' || el.type === 'hidden' || fields.has(el) || current(el) === initial(el)) return;
      fields.set(el, { restored: true });
    });
    if (fields.size) wait();
  }
  function reset(el) {
    var props = el[key(el)], held = props[toggles(el) ? 'checked' : 'value'];
    if (held === undefined || held === null) return;
    if (toggles(el)) el.checked = held;
    else if (el.value !== String(held)) el.value = String(held);
  }
  function apply(el, f) {
    var start = null, end = null;
    if (el.type === 'file') return void el.dispatchEvent(new Event('change', { bubbles: true }));
    if (f.now === f.before) return;
    if (toggles(el)) { el.checked = f.before; return void el.click(); }
    try { start = el.selectionStart; end = el.selectionEnd; } catch (_) {}
    el.value = f.before;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, f.now);
    if (el.tagName === 'SELECT') return void el.dispatchEvent(new Event('change', { bubbles: true }));
    if (start !== null && document.activeElement === el) try { el.setSelectionRange(start, end); } catch (_) {}
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function run() {
    timer = 0;
    fields.forEach(function (f, el) {
      if (!el.isConnected) return void fields.delete(el);
      if (el === composing || !key(el)) return;
      if (f.restored) { fields.delete(el); return void reset(el); }
      if (f.tries && (f.tries === 3 || !missed(el, f))) return void fields.delete(el);
      f.tries++;
      f.applying = true;
      try { apply(el, f); } finally { f.applying = false; }
    });
    // Kopya üzerinde gezilir: gönderim sırasında yeniden sıraya alınan form bu turda değil, sonraki turda denenir
    new Map(forms).forEach(function (f, form) {
      var submitter = f.by;
      if (!form.isConnected) return void forms.delete(form);
      if (!key(form) || pending(form)) return;
      if (f.skip-- > 0) return;
      forms.delete(form);
      own = true;
      try { form.requestSubmit(submitter && submitter.isConnected && submitter.form === form ? submitter : undefined); } finally { own = false; }
    });
    // Tur içinde yeniden sıraya alınan form zamanlayıcıyı kurmuş olabilir: ikincisi kurulmaz
    if (!timer && (fields.size || forms.size)) next();
  }
  document.addEventListener('input', note, true);
  document.addEventListener('change', note, true);
  document.addEventListener('compositionstart', function (e) { composing = e.target; }, true);
  document.addEventListener('compositionend', function () { composing = null; }, true);
  window.addEventListener('pageshow', restored);
  function pending(form) { return Array.from(fields.keys()).some(function (el) { return el.form === form; }); }
  function hold(e, skip) { held = e; e.preventDefault(); forms.set(e.target, { by: e.submitter, skip: skip }); wait(); }
  function scripted(form) { return form && !form.hasAttribute('action') && form.method === 'get'; }
  document.addEventListener('submit', function (e) { if (scripted(e.target) && !key(e.target)) hold(e, 0); }, true);
  // Öğe hazır görünse de formun işleyicisi henüz bağlanmamış olabilir: olay işlenmeden buraya ulaştıysa yeniden sıraya alınır
  window.addEventListener('submit', function (e) {
    var form = e.target, tries = (retries.get(form) || 0) + (own ? 1 : 0);
    retries.delete(form);
    // Beklerken kullanıcının yeniden gönderdiği form işlendiyse bekleyen gönderim düşer: aynı kayıt iki kez gitmez
    if (e.defaultPrevented && e !== held && !pending(form)) forms.delete(form);
    if (e.defaultPrevented || !scripted(form) || !key(form) || typeof form[key(form)].onSubmit !== 'function') return;
    // İşleyicisi gönderimi hiç durdurmayan form sürekli gönderilmez: aralığı açılan 20 denemeden (yaklaşık 10 sn; kullanıcının
    // kendi gönderimleri sayılmaz) sonra tarayıcıya bırakılır
    if (tries >= 20) return;
    retries.set(form, tries);
    hold(e, tries);
  });
})();`;

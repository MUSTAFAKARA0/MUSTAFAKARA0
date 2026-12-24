/**
 * Yavaş açılışta, sayfa etkinleşmeden (React öğeye bağlanmadan) yazılan değer ekranda kalıyor ama formun durumuna geçmiyordu:
 * otomatik kayıt başlamıyor, "Kaydet" eski değeri gönderiyordu. Bu betik gövdenin başında çalışır (RootDocument), böyle
 * değişen alanları not eder ve alan etkinleşince değişikliği olağan olayla forma aktarır.
 *
 *  - Metin / sayı / tarih alanları, çok satırlı alan, liste, onay kutusu, seçenek düğmesi ve dosya seçimi.
 *  - Gönderimi yalnız betikle yapılan (`action` ve POST'u olmayan) form etkinleşmeden gönderilirse sayfa yenilenip yazılanlar silinmez;
 *    gönderim, yazılanlar aktarıldıktan sonra bir kez yapılır.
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
  var fields = new Map(), forms = new Map(), composing = null, timer = 0, until = 0;
  function key(el) { return Object.keys(el).find(function (k) { return k.indexOf('__reactProps') === 0; }); }
  function toggles(el) { return el.type === 'checkbox' || el.type === 'radio'; }
  function current(el) { return toggles(el) ? el.checked : el.value; }
  function initial(el) {
    if (toggles(el)) return el.defaultChecked;
    if (el.tagName !== 'SELECT') return el.defaultValue;
    var set = Array.from(el.options).filter(function (o) { return o.defaultSelected; })[0] || el.options[0];
    return set ? set.value : '';
  }
  function wait() { until = Date.now() + 60000; if (!timer) timer = setTimeout(run, 50); }
  function note(e) {
    var el = e.target, f = fields.get(el);
    if (f) { if (!f.applying) f.now = current(el); return; }
    if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || key(el)) return;
    fields.set(el, { before: initial(el), now: current(el), tries: 0 });
    wait();
  }
  function missed(el, f) {
    var props = el[key(el)], held = props[toggles(el) ? 'checked' : 'value'];
    return held !== undefined && held !== null && f.now !== f.before && (toggles(el) ? held : String(held)) === f.before;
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
      if (f.tries && (f.tries === 3 || !missed(el, f))) return void fields.delete(el);
      f.tries++;
      f.applying = true;
      try { apply(el, f); } finally { f.applying = false; }
    });
    forms.forEach(function (submitter, form) {
      if (!form.isConnected) return void forms.delete(form);
      if (!key(form) || Array.from(fields.keys()).some(function (el) { return el.form === form; })) return;
      forms.delete(form);
      form.requestSubmit(submitter && submitter.isConnected && submitter.form === form ? submitter : undefined);
    });
    if ((fields.size || forms.size) && Date.now() < until) timer = setTimeout(run, 50);
  }
  document.addEventListener('input', note, true);
  document.addEventListener('change', note, true);
  document.addEventListener('compositionstart', function (e) { composing = e.target; }, true);
  document.addEventListener('compositionend', function () { composing = null; }, true);
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.hasAttribute('action') || form.method !== 'get' || key(form)) return;
    e.preventDefault();
    forms.set(form, e.submitter);
    wait();
  }, true);
})();`;

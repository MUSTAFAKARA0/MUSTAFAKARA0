/**
 * Yalnız WebKit deneme dalı. WebKit, Secure çerezi http://localhost'ta kabul etmez; bu betik uygulamanın ve yerel
 * Supabase'in önüne kendinden imzalı HTTPS koyar ve test alan adlarını 127.0.0.1'e yönlendiren bir CONNECT vekili açar.
 *   node tests/webkit/tls-vekil.mjs <cert.pem> <key.pem>
 * Aynı uygulama portu düz HTTP de kabul eder (bazı testler 127.0.0.1:PORT'a Host başlığıyla ham istek yapar).
 */
import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const [cert, key] = process.argv.slice(2).map((f) => readFileSync(f));
const n = (name, d) => Number(process.env[name] || d);
const APP_TLS = n('VEKIL_APP', 3444);
const APP = n('VEKIL_APP_HEDEF', 3064);
const SUPA_TLS = n('VEKIL_SUPA', 3446);
const SUPA = n('VEKIL_SUPA_HEDEF', 54321);
const CONNECT = n('VEKIL_CONNECT', 3445);
const quiet = () => {};

function handler(target, secure, rewriteLocation) {
  return (req, res) => {
    const headers = { ...req.headers };
    if (secure) {
      headers['x-forwarded-proto'] = 'https';
      headers['x-forwarded-host'] ??= req.headers.host; // testin bilerek verdiği sahte başlık korunur
    }
    const up = http.request({ host: '127.0.0.1', port: target, method: req.method, path: req.url, headers }, (r) => {
      const h = { ...r.headers };
      if (rewriteLocation && h.location) h.location = h.location.replace(/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/, `https://127.0.0.1:${SUPA_TLS}`);
      // Next, yönlendirmede kendi dinlediği adresi kullanabilir (route handler request.url); Vercel'de bu genel adrestir
      if (secure && !rewriteLocation && h.location) h.location = h.location.replace(/^https?:\/\/localhost:3064(?=[\/?#]|$)/, `https://${req.headers.host}`);
      res.writeHead(r.statusCode, h);
      r.pipe(res);
      r.on('error', () => res.destroy());
    });
    up.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
    res.on('close', () => up.destroy());
    req.pipe(up);
  };
}

/** İlk bayt 0x16 ise TLS, değilse düz HTTP */
function dual(port, target, rewrite) {
  const tlsSrv = https.createServer({ cert, key }, handler(target, true, rewrite));
  const plain = http.createServer(handler(target, false, rewrite));
  net
    .createServer((s) => {
      s.on('error', quiet);
      s.once('readable', () => {
        const b = s.read();
        if (!b) return;
        s.unshift(b);
        (b[0] === 0x16 ? tlsSrv : plain).emit('connection', s);
      });
    })
    .listen(port, '127.0.0.1');
}
dual(APP_TLS, APP, false);
dual(SUPA_TLS, SUPA, true);

// Tarayıcı vekili: yalnız iki yerel porta izin verir; alan adı ne olursa olsun 127.0.0.1
// Düz HTTP: yalnız yerel Supabase (testlerin tarayıcı bağlamından yaptığı doğrudan REST istekleri)
const proxy = http.createServer((q, r) => {
  const u = URL.canParse(q.url) ? new URL(q.url) : null;
  if (!u || Number(u.port) !== SUPA || !/^(127\.0\.0\.1|localhost)$/.test(u.hostname)) return r.writeHead(403).end();
  q.url = u.pathname + u.search;
  handler(SUPA, false, false)(q, r);
});
proxy.on('connect', (req, sock, head) => {
  const port = Number(req.url.split(':').pop());
  sock.on('error', quiet);
  if (port !== APP_TLS && port !== SUPA_TLS && port !== SUPA) return sock.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  const up = net.connect(port, '127.0.0.1', () => {
    sock.write('HTTP/1.1 200 OK\r\n\r\n');
    if (head.length) up.write(head);
    sock.pipe(up).pipe(sock);
  });
  up.on('error', () => sock.destroy());
  sock.on('close', () => up.destroy());
});
proxy.listen(CONNECT, '127.0.0.1');
console.log(`uygulama https:${APP_TLS}→${APP}, supabase https:${SUPA_TLS}→${SUPA}, CONNECT ${CONNECT}`);

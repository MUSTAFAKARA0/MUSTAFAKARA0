import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, type Locator } from '@playwright/test';

/**
 * Yarı yüklü sayfa: sunucu yanıtının SONU bekletilir (yavaş bağlantı). HTML ve sayfa verisinin başı gelmiştir; React alanları çizer
 * ama sayfayı devralamaz ve gelen olayları durdurur. Uygulamanın önüne konan küçük bir vekil sunucuyla kurulur; üründe test kancası yoktur.
 * `hold(yol)` sonraki belge isteğini, sayfa verisinin son satırından keser; dönen işlev kalanını gönderir.
 * `hold(yol, metin)` HTML'i metnin hemen ardından keser: tarayıcı o ana kadar gelen yarım sayfayı çizer.
 */
const FLIGHT = /<script>self\.__next_f\.push\((\[1,"(?:[^"\\]|\\.)*"\])\)<\/script>/g;
const push = (text: string) => `<script>self.__next_f.push(${JSON.stringify([1, text]).replace(/</g, '\\u003c')})</script>`;

/** Veri akışını son satırın başından ikiye böler; akış bayt akışıdır, satır arasından bölmek içeriği değiştirmez */
export function splitAtLastRow(html: string): [string, string] {
  const last = [...html.matchAll(FLIGHT)].at(-1);
  if (!last) throw new Error('Sayfada veri akışı betiği bulunamadı: Next.js çıktı biçimi değişmiş olabilir');
  const text = (JSON.parse(last[1]) as [number, string])[1];
  const row = text.lastIndexOf('\n', text.length - 2) + 1;
  const start = last.index;
  const end = start + last[0].length;
  if (row === 0) return [html.slice(0, start), html.slice(start)];
  return [html.slice(0, start) + push(text.slice(0, row)), push(text.slice(row)) + html.slice(end)];
}

function splitAfter(html: string, text: string): [string, string] {
  const at = html.indexOf(text);
  if (at < 0) throw new Error(`HTML içinde bulunamadı: ${text}`);
  return [html.slice(0, at + text.length), html.slice(at + text.length)];
}

export class HalfLoadedServer {
  url = '';
  private server: Server;
  private held: { path: string; after?: string; ready: (send: () => void) => void } | null = null;

  constructor(private target: string) {
    this.server = createServer((req, res) => this.forward(req, res));
  }
  async start() {
    await new Promise<void>((r) => this.server.listen(0, r));
    this.url = `http://${new URL(this.target).hostname}:${(this.server.address() as AddressInfo).port}`;
  }
  async stop() {
    this.server.closeAllConnections();
    await new Promise((r) => this.server.close(r));
  }
  /** Sonraki belge isteğinin sonunu bekletir. Dönen işlev kalanı gönderir (sunucunun yanıtı bitmediyse onu bekler) */
  hold(pathname: string, after?: string): () => Promise<void> {
    const tail = new Promise<() => void>((ready) => (this.held = { path: pathname, after, ready }));
    return async () => (await tail)();
  }
  private forward(req: IncomingMessage, res: ServerResponse) {
    const held = this.held && req.method === 'GET' && req.url === this.held.path && req.headers['sec-fetch-dest'] === 'document' ? this.held : null;
    const headers = { ...req.headers };
    if (held) {
      this.held = null;
      delete headers['accept-encoding'];
    }
    const { hostname, port } = new URL(this.target);
    const up = request({ hostname, port, path: req.url, method: req.method, headers }, (answer) => {
      const head = { ...answer.headers };
      if (!held) {
        res.writeHead(answer.statusCode!, head);
        return void answer.pipe(res);
      }
      delete head['content-length'];
      const chunks: Buffer[] = [];
      answer.on('data', (c: Buffer) => chunks.push(c));
      answer.on('end', () => {
        const html = Buffer.concat(chunks).toString('utf8');
        const [first, rest] = held.after ? splitAfter(html, held.after) : splitAtLastRow(html);
        res.writeHead(answer.statusCode!, head);
        res.write(first);
        held.ready(() => void res.end(rest));
      });
    });
    up.on('error', () => res.destroy());
    res.on('error', () => up.destroy());
    req.pipe(up);
  }
}

/** Alan çizildi mi, olayı React'ten geçiyor mu. Yoklama, alanın değerine ve betiğe dokunmayan bir tuş olayıyla yapılır */
const pathState = (field: Locator) =>
  field.evaluate((el) => {
    if (!Object.keys(el).some((k) => k.startsWith('__reactProps'))) return 'React alanı henüz çizmedi';
    let through = false;
    const seen = () => void (through = true);
    document.documentElement.addEventListener('keyup', seen, true);
    el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    document.documentElement.removeEventListener('keyup', seen, true);
    return through ? 'olay geçiyor' : 'olay duruyor';
  });

/**
 * Alan "arada" mı: React öğeyi çizmiş (`__reactProps…`) ama olayları durduruyor. React'in bu davranışı ya da özellik adı değişirse
 * durum hiç görülmez ve çağıran test düşer.
 */
export async function expectBlocked(field: Locator) {
  await expect.poll(() => pathState(field), { timeout: 30_000, message: 'alan çizilmiş ama olayları durdurulmuş olmalı' }).toBe('olay duruyor');
}

/** Alan hazır mı: React sayfayı (ya da alanı saran parçayı) devralmıştır */
export async function expectOpen(field: Locator) {
  await expect.poll(() => pathState(field), { timeout: 30_000, message: 'alan hazır olmalı' }).toBe('olay geçiyor');
}

/** Next.js'in derlediği React'i tek betikte toplar: sınır davranışı, uygulamanın kullandığı React sürümüyle sınanır */
export function reactBundle(): string {
  const dir = path.dirname(createRequire(path.resolve('package.json')).resolve('next/package.json'));
  const files = {
    react: 'react/cjs/react.production.js',
    scheduler: 'scheduler/cjs/scheduler.production.js',
    'react-dom': 'react-dom/cjs/react-dom.production.js',
    client: 'react-dom/cjs/react-dom-client.production.js',
  };
  const parts = Object.entries(files).map(([name, file]) => `M[${JSON.stringify(name)}]=function(module,exports,require){${readFileSync(path.join(dir, 'dist/compiled', file), 'utf8')}\n};`);
  return `window.process={env:{NODE_ENV:'production'}};const M={},C={};function req(n){n=n.replace('next/dist/compiled/','');if(C[n])return C[n].exports;const m=C[n]={exports:{}};M[n](m,m.exports,req);return m.exports}\n${parts.join('\n')}`;
}

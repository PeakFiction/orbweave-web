/* Shared by the server tests: a tiny HTTP-less client with a cookie jar, a mailbox that records every message, and authenticator codes. */
import { hotp } from '../netlify/lib/crypto.mjs';

export class Mailbox {
  constructor() { this.sent = []; this.fail = false; }
  get mailer() { const self = this; return { kind: 'test', from: 'Orbweave <test@example.com>', async send(m) { if (self.fail) return { sent: false, error: 'simulated outage' }; self.sent.push(m); return { sent: true }; } }; }
  to(addr) { return this.sent.filter(m => m.to === addr); }
  last(addr, re) { const l = this.to(addr).filter(m => !re || re.test(m.subject)); return l[l.length - 1]; }
  code(addr) { const l = this.to(addr).filter(m => /code is (\d{6})/.test(m.text)); const m = l[l.length - 1]; return m && /code is (\d{6})/.exec(m.text)[1]; }
  link(addr, hash) { const m = this.last(addr); const r = new RegExp('#' + hash + '=(\\S+)').exec(m && m.text); return r && r[1]; }
}

export class Client {
  constructor(app, ip = '1.1.1.1') { this.app = app; this.jar = {}; this.ip = ip; }
  get cookie() { return Object.entries(this.jar).map(([k, v]) => k + '=' + v).join('; '); }
  async call(method, path, body, headers = {}) {
    const h = { 'x-orbweave': '1', 'content-type': 'application/json', ...headers }; if (this.cookie) h.cookie = this.cookie;
    const res = await this.app.handle(new Request('https://t.example' + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), { ip: this.ip });
    for (const sc of res.headers.getSetCookie ? res.headers.getSetCookie() : []) { const [kv] = sc.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i), v = kv.slice(i + 1); if (v) this.jar[k] = v; else delete this.jar[k]; }
    return { status: res.status, body: await res.json(), headers: res.headers };
  }
  get(p) { return this.call('GET', p); } post(p, b) { return this.call('POST', p, b ?? {}); }
  put(p, b) { return this.call('PUT', p, b); } patch(p, b) { return this.call('PATCH', p, b); } del(p) { return this.call('DELETE', p); }
}

/* authenticator-app stand-in */
export const codeAt = (secret, ms) => hotp(secret, Math.floor(ms / 30000));

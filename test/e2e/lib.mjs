/* Browser tests. They need puppeteer-core and Google Chrome (not installed by default):
     npm install --no-save puppeteer-core
     CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run test:e2e
   They start the local test server (in-memory data) and drive real browser windows for every role. */
import { startDev } from '../dev-server.mjs';
import { Mailbox, codeAt } from '../helpers.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
export const SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'orbweave-e2e-'));   // screenshots; removed afterwards unless KEEP_SHOTS=1
let puppeteer;
try { puppeteer = (await import('puppeteer-core')).default; }
catch (_) { console.error('puppeteer-core is not installed. Run: npm install --no-save puppeteer-core'); process.exit(2); }
export { puppeteer };
const CHROME = process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome');
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function launch({ twofa = true } = {}) {
  let store, blobs, blobsDir;
  if (process.env.ORB_BLOBS) {   // real @netlify/blobs client against its local server, to exercise the production storage path
    const { BlobsServer } = await import('@netlify/blobs/server'); const { createBlobStore } = await import('../../netlify/lib/store.mjs');
    blobsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orb-blobs-')); blobs = new BlobsServer({ directory: blobsDir, token: 'tok' });
    const { port } = await blobs.start(); const u = 'http://localhost:' + port;
    store = await createBlobStore('orbweave', { siteID: 'site', token: 'tok', edgeURL: u, uncachedEdgeURL: u });
  }
  const mail = new Mailbox();   // every email the site would send; the tests read codes and links from here
  const dev = await startDev({ ...(store ? { store } : {}), mailer: mail.mailer, twofa });
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--window-size=1400,900'], defaultViewport: { width: 1400, height: 900 } });
  return { dev, mail, browser, base: 'http://127.0.0.1:' + dev.port, async close() { await browser.close(); await dev.close(); if (blobs) { await blobs.stop(); fs.rmSync(blobsDir, { recursive: true, force: true }); } if (process.env.KEEP_SHOTS) console.log('screenshots:', SHOTS); else fs.rmSync(SHOTS, { recursive: true, force: true }); } };
}
export async function newPage(browser, base, errors) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  await page.evaluateOnNewDocument(() => { const o = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { if (String(k).startsWith('orb.tut.')) return '{"classic":true,"enterprise":true}'; return o.call(this, k); }; });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  return page;
}
/* The page can redraw a form while it is being typed into (it re-reads the session), which drops characters: type, check the field, retry. */
export const typeInto = async (page, sel, text) => {
  for (let i = 0; i < 4; i++) {
    await page.click(sel, { clickCount: 3 }); await page.type(sel, text);
    if (await page.$eval(sel, e => e.value).catch(() => null) === text) return;
    await sleep(150);
  }
  throw new Error('could not type into ' + sel);
};
export async function ready(page, sel, t = 8000) { await page.waitForSelector(sel, { visible: true, timeout: t }); }

export { codeAt };

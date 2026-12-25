#!/usr/bin/env node
// Drives one built edition of Sons of the Nile in headless Chrome over CDP and prints a
// JSON report. Real browser, real clicks, real screenshots; only the portal SDK is a
// double, because a rewarded ad needs a portal's inventory to exist at all.
//
//   node tests/portal-ads/drive.mjs --edition gamepix --scenario ladder
//   node tests/portal-ads/drive.mjs --edition gamepix --scenario nofill
//   node tests/portal-ads/drive.mjs --edition stock   --scenario stock
//   node tests/portal-ads/drive.mjs --edition playgama --scenario bridge
//   node tests/portal-ads/drive.mjs --edition gamepix --scenario realsdk
//   node tests/portal-ads/drive.mjs --edition gamepix --scenario abuse
//   node tests/portal-ads/drive.mjs --edition gamepix --scenario slow
//   node tests/portal-ads/drive.mjs --edition gamepix --scenario closed
//   node tests/portal-ads/drive.mjs --edition playgama --scenario bridgedouble
//   node tests/portal-ads/drive.mjs --edition playgama --scenario interstitial
//   node tests/portal-ads/drive.mjs --edition playgama --scenario cadence
//   node tests/portal-ads/drive.mjs --edition playgama --scenario cadence1
//   node tests/portal-ads/drive.mjs --edition stock    --scenario nobridge
//
// Screenshots go to /downloads/portal-ads-<scenario>-<n>.png.

import { spawn } from 'node:child_process';
import { cp, mkdir, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const CHROME = '/usr/bin/google-chrome';
const ROOT = process.cwd();
const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const edition = arg('edition', 'gamepix');
const scenario = arg('scenario', 'ladder');
const outFile = arg('out', '/tmp/portal-ads-' + scenario + '.json');
const shots = '/downloads';
// --dialog dismiss answers the SDK's own local test dialog with Cancel, which is how the
// real SDK reports "no reward" outside a GamePix Player.
const DIALOG_ACCEPT = arg('dialog', 'accept') !== 'dismiss';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.requests = [];
    this.errors = [];
    this.dialogs = [];
  }
  open() {
    return new Promise((resolve, reject) => {
      this.ws.onopen = () => resolve();
      this.ws.onerror = () => reject(new Error('ws error'));
      this.ws.onmessage = (m) => {
        const msg = JSON.parse(m.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(JSON.stringify(msg.error)));
          else res(msg.result);
          return;
        }
        if (msg.method === 'Network.requestWillBeSent') this.requests.push(msg.params.request.url);
        // Outside a real portal the SDKs can raise a native dialog; a dialog blocks the
        // renderer and every later read, so it is accepted and recorded.
        if (msg.method === 'Page.javascriptDialogOpening') {
          this.dialogs.push(msg.params.message);
          this.send('Page.handleJavaScriptDialog', { accept: DIALOG_ACCEPT }).catch(() => {});
        }
        if (msg.method === 'Runtime.exceptionThrown') {
          const d = msg.params.exceptionDetails;
          this.errors.push(d.text + ' ' + ((d.exception && d.exception.description) || ''));
        }
        if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
          this.errors.push(msg.params.args.map((a) => a.value || a.description || '').join(' '));
        }
      };
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('page error: ' + ((d.exception && d.exception.description) || d.text));
    }
    return r.result.value;
  }
  async shot(name) {
    const r = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const path = join(shots, 'portal-ads-' + name + '.png');
    await writeFile(path, Buffer.from(r.data, 'base64'));
    return path;
  }
  async waitFor(expression, timeoutMs, label) {
    const started = Date.now();
    let last = null;
    while (Date.now() - started < timeoutMs) {
      try {
        last = await this.eval(expression);
        if (last) return last;
      } catch (e) { last = String(e); }
      await sleep(250);
    }
    throw new Error('timeout waiting for ' + label + ' (last: ' + JSON.stringify(last) + ')');
  }
}

// ---------------------------------------------------------------- the test build
// A build copy with the SDK URL pointed at the double. Nothing in the shipped tree
// changes: this is a throwaway directory under /tmp.
async function prepareBuild() {
  const from = join(ROOT, 'build', edition);
  if (!existsSync(from)) throw new Error('build/' + edition + ' is missing: run node build.mjs --edition ' + edition);
  const dir = '/tmp/nile-ads-' + scenario;
  await rm(dir, { recursive: true, force: true });
  await cp(from, dir, { recursive: true });
  const stub = join(ROOT, 'tests', 'portal-ads');

  if (edition === 'gamepix') {
    if (scenario === 'realsdk') return dir; // the real SDK from integration.gamepix.com
    const portalPath = join(dir, 'portal.js');
    const src = await readFile(portalPath, 'utf8');
    const url = 'https://integration.gamepix.com/sdk/v3/gamepix.sdk.js';
    if (!src.includes(url)) throw new Error('portal.js does not name the SDK URL');
    await cp(join(stub, 'gamepix-stub.js'), join(dir, 'gamepix-stub.js'));
    await writeFile(portalPath, src.replace(url, './gamepix-stub.js'));
  }
  // The throttle is a constant in the shipped file; two scenarios run the same build
  // with it at 1, so the constant - not the bridge's own timer - is what the run shows.
  if (scenario === 'interstitial' || scenario === 'cadence1') {
    const portalPath = join(dir, 'portal.js');
    const src = await readFile(portalPath, 'utf8');
    const line = 'const INTERSTITIAL_EVERY = 3;';
    if (!src.includes(line)) throw new Error('portal.js does not carry the throttle constant');
    await writeFile(portalPath, src.replace(line, 'const INTERSTITIAL_EVERY = 1;'));
  }
  if (edition === 'playgama') {
    const indexPath = join(dir, 'index.html');
    const html = await readFile(indexPath, 'utf8');
    const url = 'https://bridge.playgama.com/v2/stable/playgama-bridge.js';
    if (!html.includes(url)) throw new Error('index.html does not name the Bridge URL');
    await cp(join(stub, 'bridge-stub.js'), join(dir, 'bridge-stub.js'));
    await writeFile(indexPath, html.replace(url, './bridge-stub.js'));
  }
  return dir;
}

function startServer(dir, port) {
  return spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', dir], { stdio: 'ignore' });
}

async function startChrome(port, profile) {
  await rm(profile, { recursive: true, force: true });
  const p = spawn(CHROME, [
    '--headless=new',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    '--no-first-run',
    '--no-default-browser-check',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=1280,800',
    '--hide-scrollbars',
    'about:blank'
  ], { stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/json/version');
      if (r.ok) return { proc: p, info: await r.json() };
    } catch (e) { /* not up yet */ }
  }
  throw new Error('chrome did not start');
}

async function newPage(port) {
  const r = await fetch('http://127.0.0.1:' + port + '/json/new?about:blank', { method: 'PUT' });
  if (!r.ok) throw new Error('could not open a page target: ' + r.status);
  return r.json();
}

// ------------------------------------------------------------------- page helpers
const S = {
  state: 'window.__nile && window.__nile.state',
  wave: 'window.__nile && window.__nile.wave',
  hp: 'window.__nile && window.__nile.hp',
  // maxHp is not on the QA object; the HUD prints it, and that is the number the player sees.
  maxHp: '(function(){var t=(document.getElementById("hptext")||{}).textContent||"";var m=t.match(/\\/\\s*(\\d+)/);return m?Number(m[1]):null;})()',
  coins: 'Number((document.getElementById("coinNum")||{}).textContent||-1)',
  adBtn: '(function(){var b=document.getElementById("portalAdBtn");if(!b)return {exists:false};var cs=getComputedStyle(b);return {exists:true,display:cs.display,text:b.textContent,disabled:b.disabled,visible:cs.display!=="none"&&b.offsetWidth>0};})()',
  reviveBtn: '(function(){var b=document.getElementById("reviveBtn");if(!b)return {exists:false};var cs=getComputedStyle(b);return {exists:true,display:cs.display,text:b.textContent,visible:cs.display!=="none"};})()',
  ankhCard: '(function(){var b=document.querySelector("[data-act=\'adAnkh\']");if(!b)return {exists:false};var card=b.closest(".market-item");return {exists:true,button:b.textContent,title:card?card.querySelector("b").textContent:null,desc:card?card.querySelector("small").textContent:null,disabled:b.disabled};})()',
  portal: 'window.NilePortal ? window.NilePortal.state() : null',
  toast: '(function(){var t=document.getElementById("toast");return t?{text:t.textContent,opacity:getComputedStyle(t).opacity}:null;})()',
  overVisible: '(function(){var p=document.getElementById("overPanel");return p?!p.classList.contains("hidden"):false;})()'
};

async function boot(cdp, url) {
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url });
  await sleep(1500);
  await cdp.eval('(function(){try{document.getElementById("tapBegin").click()}catch(e){};try{document.getElementById("skipIntro").click()}catch(e){};return true;})()');
  // __nileReady is set when the arena's models are in and the title can take a press.
  await cdp.waitFor('!!(window.__nile && window.__nile.state && window.__nileReady)', 120000, 'the game to boot');
  await sleep(800);
  return true;
}

async function startRun(cdp) {
  // The title screen's own button, not a back door: this is the press a player makes.
  await cdp.eval('document.getElementById("startBtn").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 20000, 'the run to start');
  return { state: await cdp.eval(S.state), wave: await cdp.eval(S.wave), hp: await cdp.eval(S.hp) };
}

async function die(cdp) {
  // The death animation runs on sim time. The QA fixed-step driver advances it in a
  // couple of seconds instead of the half-minute a software renderer takes, and the
  // renderer is handed back before anything is read or photographed.
  await cdp.eval('window.__nile.tickMode(true), true');
  await cdp.eval('window.__nile.damagePlayer(99999), true');
  for (let i = 0; i < 8; i++) {
    await cdp.eval('window.__nile.tick(90), true');
    if (await cdp.eval('window.__nile.state === "over"')) break;
    await sleep(120);
  }
  await cdp.eval('window.__nile.tickMode(false), true');
  await cdp.waitFor('window.__nile.state === "over"', 20000, 'the death screen');
  await sleep(1500);
  return { state: await cdp.eval(S.state), wave: await cdp.eval(S.wave), over: await cdp.eval(S.overVisible) };
}

// ---------------------------------------------------------------------- scenarios
async function scenarioLadder(cdp, report) {
  report.checks.portal = await cdp.eval(S.portal);
  report.checks.sdkRequests = cdp.requests.filter((u) => /gamepix|portal\.js/.test(u));
  const run = await startRun(cdp);
  report.steps.push({ step: 'run started', run });
  await cdp.eval('window.__nile.damagePlayer(20), true');
  await sleep(800);
  const before = { wave: await cdp.eval(S.wave), hp: await cdp.eval(S.hp), maxHp: await cdp.eval(S.maxHp) };
  const dead = await die(cdp);
  report.checks.death = { before, dead };
  report.checks.offerOnDeath = await cdp.eval(S.adBtn);
  report.checks.freeRevive = await cdp.eval(S.reviveBtn);
  report.shots.push(await cdp.shot(scenario + '-1-death-screen'));

  await cdp.eval('document.getElementById("portalAdBtn").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 40000, 'the revive');
  await sleep(900);
  const hpAfter = await cdp.eval(S.hp);
  const maxHp = await cdp.eval(S.maxHp);
  report.checks.afterRevive = {
    state: await cdp.eval(S.state),
    wave: await cdp.eval(S.wave),
    hp: hpAfter,
    maxHp: maxHp,
    fullHeal: hpAfter === maxHp,
    offer: await cdp.eval(S.adBtn),
    portal: await cdp.eval(S.portal)
  };
  report.shots.push(await cdp.shot(scenario + '-2-after-revive'));

  await cdp.eval('window.__nile.qaOpenTemple(), true');
  await cdp.waitFor('(function(){var p=document.getElementById("templePanel");return p&&!p.classList.contains("hidden")})()', 20000, 'the Temple');
  await sleep(500);
  report.checks.templeOffer = await cdp.eval(S.ankhCard);
  const coins0 = await cdp.eval(S.coins);
  report.shots.push(await cdp.shot(scenario + '-3-temple-offer'));

  await cdp.eval('document.querySelector("[data-act=\'adAnkh\']").click(), true');
  await sleep(3000);
  const coins1 = await cdp.eval(S.coins);
  report.checks.afterAnkh1 = { coins: coins1, gained: coins1 - coins0, card: await cdp.eval(S.ankhCard), portal: await cdp.eval(S.portal) };

  await cdp.eval('document.querySelector("[data-act=\'adAnkh\']").click(), true');
  await sleep(3000);
  const coins2 = await cdp.eval(S.coins);
  report.checks.afterAnkh2 = { coins: coins2, gained: coins2 - coins1, card: await cdp.eval(S.ankhCard), portal: await cdp.eval(S.portal) };
  report.shots.push(await cdp.shot(scenario + '-4-after-two-ankh-ads'));

  report.checks.fourth = {
    card: await cdp.eval(S.ankhCard),
    adBtn: await cdp.eval(S.adBtn),
    direct: await cdp.eval('window.NilePortal.requestReward("ankh")')
  };

  await cdp.eval('(function(){var p=document.getElementById("templePanel");if(p)p.classList.add("hidden");})(); document.getElementById("againBtn").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 20000, 'the next run');
  await sleep(600);
  report.checks.newRun = { portal: await cdp.eval(S.portal) };
  const dead2 = await die(cdp);
  report.checks.newRunOffer = { dead: dead2, adBtn: await cdp.eval(S.adBtn) };
  report.shots.push(await cdp.shot(scenario + '-5-new-run-offer'));
}

async function scenarioNoFill(cdp, report) {
  report.checks.portal = await cdp.eval(S.portal);
  await startRun(cdp);
  const dead = await die(cdp);
  report.checks.death = dead;
  report.checks.offerOnDeath = await cdp.eval(S.adBtn);
  await cdp.eval('document.getElementById("portalAdBtn").click(), true');
  // Catch the message while it is on screen: it is the whole point of this scenario.
  await cdp.waitFor('(function(){var t=document.getElementById("toast");return !!t&&t.textContent==="No ad available right now."&&Number(getComputedStyle(t).opacity)>0.5;})()', 20000, 'the no-fill message');
  report.shots.push(await cdp.shot(scenario + '-1-nofill-message'));
  await sleep(2500);
  report.checks.afterNoFill = {
    state: await cdp.eval(S.state),
    over: await cdp.eval(S.overVisible),
    toast: await cdp.eval(S.toast),
    offer: await cdp.eval(S.adBtn),
    revive: await cdp.eval(S.reviveBtn),
    portal: await cdp.eval(S.portal)
  };
  await cdp.eval('document.getElementById("againBtn").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 25000, 'a new run after the no-fill');
  report.checks.recovered = { state: await cdp.eval(S.state), wave: await cdp.eval(S.wave), portal: await cdp.eval(S.portal) };
}

async function scenarioStock(cdp, report) {
  report.checks.portal = await cdp.eval(S.portal);
  report.checks.adButtonAnywhere = await cdp.eval('!!document.querySelector("#portalAdBtn")');
  report.checks.run = await startRun(cdp);
  report.checks.death = await die(cdp);
  report.checks.revive = await cdp.eval(S.reviveBtn);
  report.checks.adBtn = await cdp.eval(S.adBtn);
  report.shots.push(await cdp.shot(scenario + '-1-death-screen'));
  await cdp.eval('document.getElementById("reviveBtn").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 25000, 'the free revive');
  report.checks.freeRevive = { state: await cdp.eval(S.state), wave: await cdp.eval(S.wave), hp: await cdp.eval(S.hp) };
  await cdp.eval('window.__nile.qaOpenTemple(), true');
  await sleep(1500);
  report.checks.templeOffer = await cdp.eval(S.ankhCard);
  report.shots.push(await cdp.shot(scenario + '-2-temple-no-offer'));
  report.checks.sdkRequests = cdp.requests.filter((u) => /gamepix|playgama|bridge|portal\.js/i.test(u));
}

async function scenarioBridge(cdp, report) {
  report.checks.portal = await cdp.eval(S.portal);
  report.checks.bridgeLog = await cdp.eval('window.__BRIDGE ? window.__BRIDGE.log.slice() : null');
  report.checks.run = await startRun(cdp);
  report.checks.death = await die(cdp);
  report.checks.offerOnDeath = await cdp.eval(S.adBtn);
  report.shots.push(await cdp.shot(scenario + '-1-death-screen'));
  await cdp.eval('document.getElementById("portalAdBtn").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 40000, 'the revive');
  await sleep(900);
  report.checks.afterRevive = {
    state: await cdp.eval(S.state),
    wave: await cdp.eval(S.wave),
    hp: await cdp.eval(S.hp),
    maxHp: await cdp.eval(S.maxHp),
    portal: await cdp.eval(S.portal)
  };
  report.shots.push(await cdp.shot(scenario + '-2-after-revive'));
  await cdp.eval('window.__nile.qaOpenTemple(), true');
  await sleep(1200);
  const coins0 = await cdp.eval(S.coins);
  report.checks.templeOffer = await cdp.eval(S.ankhCard);
  await cdp.eval('document.querySelector("[data-act=\'adAnkh\']").click(), true');
  await sleep(3000);
  const coins1 = await cdp.eval(S.coins);
  report.checks.afterAnkh = { coins: coins1, gained: coins1 - coins0, card: await cdp.eval(S.ankhCard), portal: await cdp.eval(S.portal) };
  report.shots.push(await cdp.shot(scenario + '-3-after-ankh'));
  report.checks.bridgeLogAfter = await cdp.eval('window.__BRIDGE.log.slice()');
}

async function scenarioRealSdk(cdp, report) {
  report.checks.portal = await cdp.eval(S.portal);
  report.checks.sdkLoaded = await cdp.eval('!!window.GamePix');
  report.checks.sdkRequests = cdp.requests.filter((u) => /gamepix/.test(u));
  await startRun(cdp);
  report.checks.death = await die(cdp);
  report.checks.offerOnDeath = await cdp.eval(S.adBtn);
  report.shots.push(await cdp.shot(scenario + '-1-death-screen'));
  if (report.checks.offerOnDeath.visible) {
    await cdp.eval('document.getElementById("portalAdBtn").click(), true');
    await sleep(7000);
    report.checks.afterRealAd = {
      state: await cdp.eval(S.state),
      toast: await cdp.eval(S.toast),
      offer: await cdp.eval(S.adBtn),
      revive: await cdp.eval(S.reviveBtn),
      portal: await cdp.eval(S.portal)
    };
    report.shots.push(await cdp.shot(scenario + '-2-real-sdk-result'));
  }
}

// The four paths that decide whether a player is paid twice or loses a run: a double
// tap, a reward that lands after the run ended, an ad closed early, and a host that
// reports the same ad twice.
async function scenarioAbuse(cdp, report) {
  const sdkLog = 'window.__GPX ? window.__GPX.log.filter(function(x){return x==="reward:request"}).length : -1';
  await startRun(cdp);
  await die(cdp);
  await cdp.eval('(function(){var b=document.getElementById("portalAdBtn");b.click();b.click();return true})()');
  await cdp.waitFor('window.__nile.state === "playing"', 40000, 'the revive');
  await sleep(900);
  report.checks.doubleTapRevive = {
    hp: await cdp.eval(S.hp), maxHp: await cdp.eval(S.maxHp),
    sdkRequests: await cdp.eval(sdkLog),
    portal: await cdp.eval(S.portal)
  };
  await cdp.eval('window.__nile.qaOpenTemple(), true');
  await cdp.waitFor('(function(){var p=document.getElementById("templePanel");return p&&!p.classList.contains("hidden")})()', 20000, 'the Temple');
  await sleep(400);
  const coins0 = await cdp.eval(S.coins);
  await cdp.eval('(function(){var b=document.querySelector("[data-act=\'adAnkh\']");b.click();b.click();return true})()');
  await sleep(3200);
  const coins1 = await cdp.eval(S.coins);
  report.checks.doubleTapAnkh = { gained: coins1 - coins0, coins: coins1, portal: await cdp.eval(S.portal) };
  await cdp.eval('document.querySelector("[data-act=\'adAnkh\']").click(), true');
  await sleep(3200);
  const coins2 = await cdp.eval(S.coins);
  report.checks.thirdAd = { gained: coins2 - coins1, portal: await cdp.eval(S.portal) };
  // The cap must survive closing and reopening the Temple...
  await cdp.eval('document.getElementById("templeClose").click(), true');
  await sleep(600);
  await cdp.eval('window.__nile.qaOpenTemple(), true');
  await sleep(900);
  report.checks.capAfterTempleRoundTrip = { card: await cdp.eval(S.ankhCard), portal: await cdp.eval(S.portal) };
  // ...the platform pausing and resuming the game...
  await cdp.eval('window.__GPX.emit("pause"); window.__GPX.emit("resume"); true');
  await sleep(900);
  report.checks.capAfterPauseResume = { card: await cdp.eval(S.ankhCard), portal: await cdp.eval(S.portal) };
  // ...and dying again, which is not a new run.
  await cdp.eval('document.getElementById("templeClose").click(), true');
  await sleep(500);
  await die(cdp);
  report.checks.capAfterSecondDeath = { adBtn: await cdp.eval(S.adBtn), portal: await cdp.eval(S.portal) };
  // A new run is the one thing that does reset it.
  await cdp.eval('document.getElementById("againBtn").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 20000, 'the new run');
  await sleep(600);
  report.checks.newRun = { portal: await cdp.eval(S.portal) };
  await die(cdp);
  report.checks.newRunOffer = { adBtn: await cdp.eval(S.adBtn) };
  report.shots.push(await cdp.shot(scenario + '-1-new-run-offer'));
}

async function scenarioSlow(cdp, report) {
  await startRun(cdp);
  await die(cdp);
  report.checks.offerOnDeath = await cdp.eval(S.adBtn);
  await cdp.eval('document.getElementById("portalAdBtn").click(), true');
  await sleep(400);
  // The run ends while the ad is still in flight.
  await cdp.eval('document.getElementById("againBtn").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 20000, 'the new run');
  await sleep(7000);
  report.checks.afterLateReward = {
    state: await cdp.eval(S.state), wave: await cdp.eval(S.wave), hp: await cdp.eval(S.hp),
    portal: await cdp.eval(S.portal)
  };
  await die(cdp);
  report.checks.offerAfterLateReward = { adBtn: await cdp.eval(S.adBtn) };
}

async function scenarioClosed(cdp, report) {
  await startRun(cdp);
  await die(cdp);
  await cdp.eval('document.getElementById("portalAdBtn").click(), true');
  await cdp.waitFor('(function(){var t=document.getElementById("toast");return !!t&&t.textContent==="No ad available right now."&&Number(getComputedStyle(t).opacity)>0.5;})()', 20000, 'the message');
  report.shots.push(await cdp.shot(scenario + '-1-early-close'));
  await sleep(2000);
  report.checks.afterEarlyClose = {
    state: await cdp.eval(S.state), over: await cdp.eval(S.overVisible),
    toast: await cdp.eval(S.toast), adBtn: await cdp.eval(S.adBtn), revive: await cdp.eval(S.reviveBtn),
    portal: await cdp.eval(S.portal)
  };
  await cdp.eval('document.getElementById("againBtn").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 20000, 'a new run');
  report.checks.recovered = { state: await cdp.eval(S.state), portal: await cdp.eval(S.portal) };
}

// The pause-screen interstitial: five things to prove, in the order a player meets them.
async function scenarioInterstitial(cdp, report) {
  const count = 'window.NilePortal.state().interstitials';
  const calls = 'window.__BRIDGE.log.filter(function(x){return x.indexOf("showInterstitial")===0}).length';
  const templeOpen = '(function(){var p=document.getElementById("templePanel");return !!p&&!p.classList.contains("hidden")})()';

  async function clearWaveToTemple(label) {
    await cdp.eval('window.__nile.tickMode(true), true');
    for (let i = 0; i < 40; i++) {
      if (await cdp.eval('!!document.querySelector("button[data-boon]")')) break;
      await cdp.eval('window.__nile.clearWave(), true');
      await cdp.eval('window.__nile.tick(60), true');
    }
    await cdp.waitFor('!!document.querySelector("button[data-boon]")', 30000, 'the boon card (' + label + ')');
    await cdp.eval('window.__nile.tickMode(false), true');
    await sleep(400);
    await cdp.eval('document.querySelector("button[data-boon]").click(), true');
    await sleep(1200);
    await cdp.waitFor(templeOpen, 30000, 'the between-wave Temple (' + label + ')');
    await sleep(600);
  }

  report.checks.portalAtTitle = await cdp.eval(S.portal);

  // Proof 2: nothing before the first run. The title screen opens the same Temple.
  await cdp.eval('document.getElementById("templeBtn0").click(), true');
  await cdp.waitFor(templeOpen, 20000, 'the title Temple');
  await sleep(700);
  report.checks.beforeFirstRun = {
    state: await cdp.eval(S.state), count: await cdp.eval(count), calls: await cdp.eval(calls)
  };
  report.shots.push(await cdp.shot(scenario + '-1-title-temple'));
  await cdp.eval('document.getElementById("templeClose").click(), true');
  await sleep(500);

  // Proof 1: exactly one, at the between-wave Temple.
  const run = await startRun(cdp);
  report.steps.push({ step: 'run started', run });
  await clearWaveToTemple('wave break 1');
  report.checks.betweenWaves = {
    state: await cdp.eval(S.state), wave: await cdp.eval(S.wave),
    count: await cdp.eval(count), calls: await cdp.eval(calls),
    portal: await cdp.eval(S.portal)
  };
  report.shots.push(await cdp.shot(scenario + '-2-temple-interstitial'));

  // The same pause must not be sold twice, even if the portal is asked again.
  const again = await cdp.eval('window.NilePortal.templeOpened({betweenWaves:true,deathScreen:false,wave:window.__nile.wave})');
  report.checks.samePauseTwice = {
    secondCallReturned: again, count: await cdp.eval(count), calls: await cdp.eval(calls)
  };

  // Proof 4: a failing interstitial is swallowed and play carries on.
  await cdp.eval('document.getElementById("templeClose").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 20000, 'play after the Temple');
  await cdp.eval('window.__BRIDGE.setInterstitialOutcome("fail"), true');
  await clearWaveToTemple('wave break 2, interstitial rejects');
  report.checks.failingInterstitial = {
    state: await cdp.eval(S.state), wave: await cdp.eval(S.wave),
    count: await cdp.eval(count), calls: await cdp.eval(calls),
    pageErrors: cdp.errors.length
  };
  await cdp.eval('document.getElementById("templeClose").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 20000, 'play after the failed interstitial');
  report.checks.playContinues = { state: await cdp.eval(S.state), wave: await cdp.eval(S.wave), hp: await cdp.eval(S.hp) };

  // A bridge with no interstitial method at all: no call, no error.
  await cdp.eval('delete window.bridge.advertisement.showInterstitial, true');
  const callsBeforeMissing = await cdp.eval(calls);
  await clearWaveToTemple('wave break 3, no showInterstitial');
  report.checks.missingMethod = {
    state: await cdp.eval(S.state),
    callsBefore: callsBeforeMissing, calls: await cdp.eval(calls),
    count: await cdp.eval(count), pageErrors: cdp.errors.length
  };
  await cdp.eval('document.getElementById("templeClose").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 20000, 'play after the missing method');

  // Proof 3: never on the death screen while the revive offer is up.
  const countBeforeDeath = await cdp.eval(count);
  const callsBeforeDeath = await cdp.eval(calls);
  const dead = await die(cdp);
  report.checks.death = { dead, adBtn: await cdp.eval(S.adBtn), revive: await cdp.eval(S.reviveBtn) };
  await cdp.eval('document.getElementById("overTempleBtn").click(), true');
  await cdp.waitFor(templeOpen, 20000, 'the death-screen Temple');
  await sleep(900);
  report.checks.deathScreenTemple = {
    state: await cdp.eval(S.state),
    countBefore: countBeforeDeath, count: await cdp.eval(count),
    callsBefore: callsBeforeDeath, calls: await cdp.eval(calls),
    adBtn: await cdp.eval(S.adBtn)
  };
  report.shots.push(await cdp.shot(scenario + '-3-death-temple'));
}

// The throttle: seven wave breaks in one run, and which of them asked for an ad.
async function scenarioCadence(cdp, report) {
  const calls = 'window.__BRIDGE.log.filter(function(x){return x.indexOf("showInterstitial")===0}).length';
  const templeOpen = '(function(){var p=document.getElementById("templePanel");return !!p&&!p.classList.contains("hidden")})()';
  await startRun(cdp);
  await cdp.eval('window.__nile.tickMode(true), true');
  const breaks = [];
  for (let wave = 1; wave <= 7; wave++) {
    for (let i = 0; i < 40; i++) {
      if (await cdp.eval('!!document.querySelector("button[data-boon]")')) break;
      await cdp.eval('window.__nile.clearWave(), true');
      await cdp.eval('window.__nile.tick(60), true');
    }
    await cdp.waitFor('!!document.querySelector("button[data-boon]")', 30000, 'the boon card at wave ' + wave);
    // The boon card hands off to the Temple on a UI timer, which only runs on the real
    // loop; hand the renderer back before the press.
    await cdp.eval('window.__nile.tickMode(false), true');
    await sleep(300);
    const before = await cdp.eval(calls);
    const pausesBefore = await cdp.eval('window.NilePortal.state().pauses');
    await cdp.eval('document.querySelector("button[data-boon]").click(), true');
    await sleep(1100);
    await cdp.waitFor(templeOpen, 30000, 'the Temple at wave ' + wave);
    await sleep(500);
    const after = await cdp.eval(calls);
    breaks.push({
      wave: await cdp.eval(S.wave),
      pauses: await cdp.eval('window.NilePortal.state().pauses'),
      pausesBefore,
      requested: after - before,
      calls: after,
      interstitials: await cdp.eval('window.NilePortal.state().interstitials')
    });
    await cdp.eval('document.getElementById("templeClose").click(), true');
    await cdp.waitFor('window.__nile.state === "playing"', 20000, 'play after wave ' + wave);
    await sleep(300);
    await cdp.eval('window.__nile.tickMode(true), true');
  }
  report.checks.breaks = breaks;
  report.checks.requestedAt = breaks.filter((b) => b.requested > 0).map((b) => b.wave);
  report.checks.requestedCount = breaks.reduce((n, b) => n + b.requested, 0);
  report.checks.final = await cdp.eval(S.portal);
  report.shots.push(await cdp.shot(scenario + '-1-break-' + breaks.length));
}

// Proof 5: with no bridge there is no call at all - the stock build, driven the same way.
async function scenarioNoBridge(cdp, report) {
  const templeOpen = '(function(){var p=document.getElementById("templePanel");return !!p&&!p.classList.contains("hidden")})()';
  report.checks.globals = {
    portal: await cdp.eval(S.portal),
    bridge: await cdp.eval('typeof window.bridge'),
    NilePortal: await cdp.eval('typeof window.NilePortal'),
    gamepix: await cdp.eval('typeof window.GamePix')
  };
  await startRun(cdp);
  await cdp.eval('window.__nile.tickMode(true), true');
  for (let i = 0; i < 40; i++) {
    if (await cdp.eval('!!document.querySelector("button[data-boon]")')) break;
    await cdp.eval('window.__nile.clearWave(), true');
    await cdp.eval('window.__nile.tick(60), true');
  }
  await cdp.waitFor('!!document.querySelector("button[data-boon]")', 30000, 'the boon card');
  await cdp.eval('window.__nile.tickMode(false), true');
  await sleep(400);
  await cdp.eval('document.querySelector("button[data-boon]").click(), true');
  await sleep(1200);
  await cdp.waitFor(templeOpen, 30000, 'the between-wave Temple');
  await sleep(600);
  report.checks.temple = { state: await cdp.eval(S.state), wave: await cdp.eval(S.wave) };
  report.checks.adRequests = cdp.requests.filter((u) => /gamepix|playgama|bridge\.js|portal\.js/.test(u));
  await cdp.eval('document.getElementById("templeClose").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 20000, 'play after the Temple');
  report.checks.playContinues = { state: await cdp.eval(S.state), wave: await cdp.eval(S.wave) };
  report.checks.pageErrors = cdp.errors.length;
  report.shots.push(await cdp.shot(scenario + '-1-temple-no-bridge'));
}

async function scenarioBridgeDouble(cdp, report) {
  await startRun(cdp);
  await die(cdp);
  await cdp.eval('document.getElementById("portalAdBtn").click(), true');
  await cdp.waitFor('window.__nile.state === "playing"', 40000, 'the revive');
  await sleep(1200);
  report.checks.afterDoubleReward = {
    hp: await cdp.eval(S.hp), maxHp: await cdp.eval(S.maxHp),
    portal: await cdp.eval(S.portal),
    rewardedEvents: await cdp.eval('window.__BRIDGE.log.filter(function(x){return x.indexOf("rewarded_state:rewarded")===0}).length')
  };
}

// ------------------------------------------------------------------------- runner
const scenarios = { ladder: scenarioLadder, nofill: scenarioNoFill, stock: scenarioStock, bridge: scenarioBridge, realsdk: scenarioRealSdk, abuse: scenarioAbuse, slow: scenarioSlow, closed: scenarioClosed, bridgedouble: scenarioBridgeDouble, interstitial: scenarioInterstitial, cadence: scenarioCadence, cadence1: scenarioCadence, nobridge: scenarioNoBridge };
const runScenario = scenarios[scenario];
if (!runScenario) throw new Error('unknown scenario: ' + scenario);

const report = { edition, scenario, startedAt: new Date().toISOString(), checks: {}, steps: [], shots: [], pageErrors: [] };
let server = null;
let chrome = null;
let ws = null;
const httpPort = 8100 + Math.floor(Math.random() * 300);
const devPort = 9300 + Math.floor(Math.random() * 300);

try {
  const dir = await prepareBuild();
  server = startServer(dir, httpPort);
  await sleep(700);
  const started = await startChrome(devPort, '/tmp/nile-chrome-' + scenario);
  chrome = started.proc;
  const target = await newPage(devPort);
  ws = new WebSocket(target.webSocketDebuggerUrl);
  const cdp = new CDP(ws);
  await cdp.open();
  const outcome = scenario === 'nofill' ? '&gpx=nofill'
    : scenario === 'closed' ? '&gpx=closed'
    : scenario === 'slow' ? '&gpx=slow'
    : scenario === 'bridgedouble' ? '&bridge=double'
    : '';
  await boot(cdp, 'http://127.0.0.1:' + httpPort + '/index.html?qa=1' + outcome);
  await runScenario(cdp, report);
  report.pageErrors = cdp.errors.slice(0, 10);
  report.dialogs = cdp.dialogs.slice(0, 10);
  report.allRequests = cdp.requests.length;
  report.ok = true;
} catch (e) {
  report.ok = false;
  report.failure = String((e && e.stack) || e);
} finally {
  try { if (ws) ws.close(); } catch (e) {}
  try { if (chrome) chrome.kill('SIGKILL'); } catch (e) {}
  try { if (server) server.kill('SIGKILL'); } catch (e) {}
  await writeFile(outFile, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: report.ok, failure: report.failure, out: outFile, shots: report.shots }, null, 2));
}

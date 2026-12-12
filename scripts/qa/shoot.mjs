import { spawn } from 'node:child_process'; import fs from 'node:fs';
const OUT = process.argv[2], C = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ch = spawn(C, ['--headless=new', '--remote-debugging-port=9333', '--hide-scrollbars', '--user-data-dir=' + OUT + '/prof', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
await sleep(1500);
const tabs = await (await fetch('http://127.0.0.1:9333/json')).json();
const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pend = {}; ws.onmessage = e => { const m = JSON.parse(e.data); if (pend[m.id]) { pend[m.id](m.result); delete pend[m.id]; } };
const cmd = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async x => (await cmd('Runtime.evaluate', { expression: x, returnByValue: true })).result.value;
for (const [name, w, h, mob] of [['mobil', 390, 844, true], ['desktop', 1280, 900, false]]) {
  await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mob ? 2 : 1, mobile: mob });
  await cmd('Page.navigate', { url: 'http://localhost:8765/' }); await sleep(4000);
  // åpne alle «mer»-bokser
  await ev(`document.querySelectorAll('details').forEach(d=>d.open=true); 1`); await sleep(800);
  const H = await ev('document.documentElement.scrollHeight'); let n = 0;
  for (let y = 0; y < H; y += h - 60) {
    const r = await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 70, clip: { x: 0, y, width: w, height: Math.min(h, H - y), scale: 1 }, captureBeyondViewport: true });
    fs.writeFileSync(`${OUT}/${name}_${String(++n).padStart(3, '0')}.jpg`, Buffer.from(r.data, 'base64'));
  }
  console.log(name, 'høyde', H, 'bilder', n);
}
ch.kill(); process.exit(0);

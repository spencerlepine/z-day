import puppeteer from 'puppeteer';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless:false, args:['--window-size=1280,800','--enable-precise-memory-info'] });
const page = await browser.newPage();
await page.setViewport({width:1280,height:800});
await page.goto('http://localhost:5173',{waitUntil:'networkidle2'});
await sleep(2500);
await page.keyboard.down('KeyD'); await sleep(120); await page.keyboard.up('KeyD');
await sleep(8000);
const inGame = await page.evaluate(()=>!!window.__enemySystem);
const heap = await page.evaluate(()=>+(performance.memory.usedJSHeapSize/1048576).toFixed(1));
const b = await browser.target().createCDPSession();
const info = await b.send('SystemInfo.getProcessInfo');
const procs = info.processInfo.map(p=>({type:p.type, id:p.id, cpuMB:+(p.cpuTime||0).toFixed(1)}));
// Per-renderer private footprint
const rows=[];
for (const p of info.processInfo) rows.push({type:p.type, cpuTime:p.cpuTime});
console.log(JSON.stringify({inGame, usedJSHeapMB:heap, processes:rows}, null, 2));
await browser.close();

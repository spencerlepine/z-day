import puppeteer from 'puppeteer';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless:false, args:['--window-size=1280,800','--enable-precise-memory-info'] });
const page = await browser.newPage();
await page.setViewport({width:1280,height:800});
await page.goto('http://localhost:5173',{waitUntil:'networkidle2'});
await sleep(2500);
await page.keyboard.down('KeyD'); await sleep(120); await page.keyboard.up('KeyD');
await sleep(7000);
const inGame = await page.evaluate(()=>!!window.__enemySystem);
const heap = await page.evaluate(()=>({usedJSHeapMB:+(performance.memory.usedJSHeapSize/1048576).toFixed(1)}));
// CDP total process memory for the renderer
const c = await page.createCDPSession();
let usage=null;
try { const r = await c.send('Memory.getAllTimeSamplingProfile'); } catch {}
let pm=null;
try { pm = await c.send('SystemInfo.getProcessInfo'); } catch(e){ pm='n/a: '+e.message; }
console.log(JSON.stringify({inGame, heap, procInfo: pm}, null, 2));
await browser.close();

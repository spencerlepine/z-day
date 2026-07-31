import puppeteer from 'puppeteer';
import { execSync } from 'child_process';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ headless:false, args:['--window-size=1280,800','--enable-precise-memory-info'] });
const page = await browser.newPage();
await page.setViewport({width:1280,height:800});
const rss = () => {
  const out = execSync("ps -Ao rss,command | grep -i 'Chrome for Testing' | grep -v grep | awk '{s+=$1} END {print s/1024}'").toString().trim();
  return +(+out).toFixed(0);
};
const atTitle = (await page.goto('http://localhost:5173',{waitUntil:'networkidle2'}), await sleep(3000), rss());
await page.keyboard.down('KeyD'); await sleep(120); await page.keyboard.up('KeyD');
await sleep(9000);
const inGame = await page.evaluate(()=>!!window.__enemySystem);
const heap = await page.evaluate(()=>+(performance.memory.usedJSHeapSize/1048576).toFixed(1));
const inGameRss = rss();
console.log(JSON.stringify({inGame, usedJSHeapMB:heap, allChromeProcRssMB:{atTitle, inGame:inGameRss}}, null, 2));
await browser.close();

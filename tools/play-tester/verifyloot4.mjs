import puppeteer from 'puppeteer';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const browser=await puppeteer.launch({headless:false,args:['--window-size=1280,800']});
const page=await browser.newPage(); await page.setViewport({width:1280,height:800});
const logs=[]; page.on('console',m=>logs.push(m.text()));
page.on('pageerror',e=>logs.push('[PAGE_ERROR] '+e.message));
const press=async(k,ms=120)=>{await page.keyboard.down(k);await sleep(ms);await page.keyboard.up(k);await sleep(70)};
await page.goto('http://localhost:5173',{waitUntil:'networkidle2'}); await sleep(2500);
await press('KeyD'); await sleep(5000);
await page.evaluate(()=>window.__debugRuntime?.setOverlay(true)); await sleep(400);
// Make room, then drop an item exactly at the player's feet via the real spawn path.
await page.evaluate(()=>{const s=window.__gameStore.getState(); for(let i=11;i>=0;i--) s.removeFromInventoryAt(i,99);});
await sleep(300);
const before=await page.evaluate(()=>window.__gameStore.getState().getItemCount('bone'));
const dropped=await page.evaluate(()=>{
  const p=window.__gameStore.getState().playerPosition;
  window.__itemSystem.spawnDropBatch([{itemId:'bone',quantity:1}], p.x+6, p.y+7);
  return true;
});
await sleep(600);
for(let i=0;i<8;i++){ await press('KeyW'); await sleep(250); }
const after=await page.evaluate(()=>window.__gameStore.getState().getItemCount('bone'));
console.log(JSON.stringify({
  dropped,
  boneCount:{before,after,grew:after>before},
  pickupLogs: logs.filter(l=>/picked up|pickup|loot/i.test(l)).slice(-6),
  errors: logs.filter(l=>/PAGE_ERROR|Uncaught|TypeError/.test(l)).slice(0,5),
},null,2));
await browser.close();

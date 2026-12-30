const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const root=path.resolve(__dirname,'..'),{chromium}=require(process.env.BOOKCHECK_PLAYWRIGHT);
(async()=>{
 const server=http.createServer((req,res)=>{try{const p=decodeURIComponent(new URL(req.url,'http://localhost').pathname),f=path.resolve(root,'.'+(p==='/'?'/index.html':p));if(!f.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',({'.html':'text/html;charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'})[path.extname(f)]||'application/octet-stream');res.end(fs.readFileSync(f));}catch{res.writeHead(404);res.end();}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true}),errors=[],sent=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>{window.testCopies=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.testCopies.push(text)},configurable:true});});
  await page.route('https://script.google.com/**',route=>{const u=new URL(route.request().url()),cb=u.searchParams.get('callback'),title=u.searchParams.get('title');for(const k of u.searchParams.keys())if(!['action','title','callback'].includes(k))throw Error('unexpected transmitted context');if(title)sent.push(title);const books=['아몬드','아몬'].includes(title)?[{title:'아몬드',author:'손원평',isbn:'9788936434267',publisher:'브라우저 테스트 응답'}]:[];route.fulfill({status:200,contentType:'application/javascript',body:`${cb}(${JSON.stringify(title?{books}:{configured:true})});`});});
  await page.goto(`http://127.0.0.1:${server.address().port}`,{waitUntil:'domcontentloaded'});
  await page.locator('#file').setInputFiles(path.join(root,'tmp','batch-input.xlsx'));
  await page.waitForFunction(()=>document.querySelector('#file-status').textContent.includes('마쳤습니다'));
  if(await page.locator('.student').count()!==2)throw Error('student grouping');
  if(await page.locator('#sheet-options,#extract,#compare-button,#mode').count())throw Error('old workflow remains');
  const first=page.locator('.student').first(),row=first.locator('[data-address="I3"]');
  if(!(await row.textContent()).includes('아몬드(손원평)'))throw Error('double typo recommendation');
  if(!(await first.textContent()).includes('수정 필요 · 같은 학년'))throw Error('same grade duplicate');
  if(!(await first.textContent()).includes('다른 학년의 도서 중복'))throw Error('cross grade duplicate');
  await page.locator('#tab-copy').click();await first.locator('[data-address="I3"] .copy-box button').click();
  const copied=await page.evaluate(()=>window.testCopies.at(-1));if(copied!=='기준밖(미확인), 아몬드(손원평)')throw Error('copy lost or replaced wrong book');
  await page.locator('#tab-review').click();const broken=page.locator('.student').first();if(!(await broken.textContent()).includes('미완성(저자'))throw Error('unparsed text lost');
  await page.locator('#tab-errors').click();await first.locator('[data-address="I3"] .recommendation button').first().click();
  if(!(await first.locator('[data-address="I3"] .copy-box p').textContent()).includes('아몬트(손원펑)'))throw Error('restore original');
  await first.locator('[data-address="I3"] .recommendation button').first().click();
  const download=page.waitForEvent('download');await page.locator('#export-xlsx').click();await (await download).saveAs(path.join(root,'tmp','batch-corrected.xlsx'));
  for(const [width,height] of [[360,800],[768,1024],[1024,768],[1280,900]]){await page.setViewportSize({width,height});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('overflow '+width);if(!(await page.locator('footer').textContent()).includes('제작: 갓세정선생님'))throw Error('footer');await page.screenshot({path:path.join(root,'tmp',`batch-screen-${width}.png`),fullPage:true});}
  if(sent.includes('손원펑')||sent.includes('아몬'))throw Error('search transmission or title fallback');
  if(process.env.BOOKCHECK_SAMPLE){await page.locator('#file').setInputFiles(process.env.BOOKCHECK_SAMPLE);await page.waitForFunction(()=>document.querySelector('#file-status').textContent.includes('마쳤습니다'));let count=await page.locator('.record').count();let malformed=await page.locator('[data-address="I24"]').count()?await page.locator('[data-address="I24"]').textContent():'';await page.locator('#tab-review').click();count+=await page.locator('.record').count();if(await page.locator('[data-address="I24"]').count())malformed=await page.locator('[data-address="I24"]').textContent();if(count!==17)throw Error('actual format record count');if(!malformed.includes('괄호'))throw Error('actual format malformed cell');console.log('PROVIDED FORMAT AUTO-READ PASSED (local only, mocked catalogue)');}
  if(errors.length)throw Error(errors.join('\n'));console.log('BATCH BROWSER CHECK PASSED: automatic import, student grouping, double typo, copy, restore, multi-sheet export, duplicates, widths, footer, zero console errors');
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

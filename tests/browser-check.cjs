// Development-only check. Uses the host runtime's installed Playwright.
const {createRequire}=require('node:module');const fs=require('node:fs');const path=require('node:path');const http=require('node:http');
const root=path.resolve(__dirname,'..');
const runtime=process.env.BOOKCHECK_PLAYWRIGHT;if(!runtime)throw Error('Set BOOKCHECK_PLAYWRIGHT to the installed playwright package path.');
const {chromium}=createRequire(__filename)(runtime);
(async()=>{
 const mime={'.html':'text/html;charset=utf-8','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css'};
 const server=http.createServer((req,res)=>{try{const u=decodeURIComponent(new URL(req.url,'http://localhost').pathname);const file=path.resolve(root,'.'+(u==='/'?'/index.html':u));if(!file.startsWith(root+path.sep))throw Error('path');res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));}catch{res.writeHead(404);res.end();}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));let browser;
 try{
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(String(e)));const requests=[];page.on('request',r=>requests.push(r.url()));
 await page.route('**/config.js',route=>route.fulfill({contentType:'text/javascript',body:'window.BOOKCHECK_CONFIG={appsScriptUrl:""};'}));
 const base=`http://127.0.0.1:${server.address().port}`;await page.goto(base);await page.locator('#sample').click();await page.locator('#compare-button').click();
 if(await page.locator('.result').count()!==4)throw Error('Expected 4 results');await page.locator('.candidate button').first().click();
 if(!(await page.locator('#decision-status').textContent()).includes('1권 검토'))throw Error('selection failed');
 const download=page.waitForEvent('download');await page.locator('#export').click();const out=await download;await out.saveAs(path.join(root,'tmp','result.csv'));
 for(const [w,h] of [[360,800],[768,1024],[1024,768],[1280,900]]){await page.setViewportSize({width:w,height:h});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);if(overflow)throw Error(`overflow ${w}`);await page.screenshot({path:path.join(root,'tmp',`screen-${w}.png`),fullPage:true});}
 await page.locator('#reset').click();await page.locator('#file').setInputFiles(path.join(root,'samples','도서목록_연습.xlsx'));await page.locator('#sheet-options').waitFor({state:'visible'});await page.locator('#column').selectOption('1');await page.locator('#use-column').click();await page.locator('#extract').click();if((await page.locator('.entry').count())!==3)throw Error('xlsx parse failed');
 await page.locator('#file').setInputFiles(path.join(root,'samples','도서목록_연습.pdf'));await page.waitForFunction(()=>document.querySelector('#input').value.includes('별을'));await page.locator('#extract').click();if((await page.locator('.entry').count())!==3)throw Error('pdf parse failed');
 await page.locator('#reference-file').setInputFiles(path.join(root,'samples','기준목록_연습.csv'));await page.waitForFunction(()=>document.querySelector('#mode').value==='reference');await page.locator('#compare-button').click();if(await page.locator('.result').count()!==3)throw Error('reference compare failed');
 await page.locator('#file').setInputFiles(path.join(root,'samples','양식보존_연습.xlsx'));await page.locator('#sheet-options').waitFor({state:'visible'});await page.locator('#column').selectOption('1');await page.locator('#use-column').click();await page.locator('#extract').click();if(await page.locator('.entry').count()!==3)throw Error('multi book cell parse');
 await page.locator('#mode').selectOption('demo');await page.locator('#compare-button').click();await page.locator('.candidate button').first().click();await page.locator('#export-xlsx').click();await page.locator('#xlsx-dialog').waitFor({state:'visible'});if(!(await page.locator('#xlsx-preview').textContent()).includes('B2'))throw Error('cell mapping');
 const xlsxDownload=page.waitForEvent('download');await page.locator('#xlsx-confirm').click();await (await xlsxDownload).saveAs(path.join(root,'tmp','corrected.xlsx'));
 await page.screenshot({path:path.join(root,'tmp','xlsx-result.png'),fullPage:true});
 await page.locator('#reset').click();if(await page.locator('.entry').count())throw Error('reset failed');if(errors.length)throw Error(errors.join('\n'));
 if(requests.some(u=>!u.startsWith(base)&&!u.startsWith('blob:')))throw Error('external request');
 fs.writeFileSync(path.join(root,'tmp','browser-result.json'),JSON.stringify({passed:true,viewportWidths:[360,768,1024,1280],errors,externalRequests:0,checks:['sample','candidate selection','CSV download','xlsx','text pdf','reference CSV','reset']},null,2));console.log('BROWSER CHECK PASSED');
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const root=path.resolve(__dirname,'..');
const {chromium}=require(process.env.BOOKCHECK_PLAYWRIGHT);
(async()=>{
 const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'};
 const server=http.createServer((req,res)=>{try{const p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);const f=path.resolve(root,'.'+(p==='/'?'/index.html':p));if(!f.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');res.end(fs.readFileSync(f));}catch{res.writeHead(404);res.end();}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const base=process.env.BOOKCHECK_URL||`http://127.0.0.1:${server.address().port}`;await page.goto(base);
  await page.waitForFunction(()=>document.querySelector('#mode option[value="api"]')?.disabled===false,null,{timeout:60000});
  await page.locator('#file').setInputFiles(path.join(root,'tmp','live-input.xlsx'));
  await page.locator('#sheet-options').waitFor({state:'visible'});await page.locator('#column').selectOption('1');await page.locator('#use-column').click();await page.locator('#extract').click();await page.locator('#mode').selectOption('api');await page.locator('#compare-button').click();
  await page.locator('.result').first().waitFor({state:'visible',timeout:90000});
  const candidate=page.locator('.candidate').filter({has:page.locator('strong', {hasText:'아몬드(손원평)'})}).first();
  await candidate.locator('button').click();await page.locator('#export-xlsx').click();
  const preview=await page.locator('#xlsx-preview').textContent();if(!preview.includes('B2')||!preview.includes('아몬드(손원평)'))throw Error('live correction mismatch');
  const download=page.waitForEvent('download');await page.locator('#xlsx-confirm').click();await (await download).saveAs(path.join(root,'tmp','live-corrected.xlsx'));
  for(const [w,h] of [[360,800],[768,1024],[1024,768],[1280,900]]){
   await page.setViewportSize({width:w,height:h});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('overflow '+w);
   if(!(await page.locator('footer').textContent()).includes('제작: 갓세정선생님'))throw Error('footer');
   await page.screenshot({path:path.join(root,'tmp',`live-screen-${w}.png`),fullPage:true});
  }
  if(errors.length)throw Error(errors.join('\n'));
  fs.writeFileSync(path.join(root,'tmp','live-result.json'),JSON.stringify({passed:true,url:base,checks:['anonymous Apps Script status','real Korean book search','Korean author typo candidate','original-format XLSX download','360/768/1024/1280 widths','footer'],errors},null,2));console.log('LIVE BROWSER CHECK PASSED');
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

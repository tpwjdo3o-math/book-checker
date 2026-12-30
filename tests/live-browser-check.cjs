const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const root=path.resolve(__dirname,'..'),{chromium}=require(process.env.BOOKCHECK_PLAYWRIGHT);
(async()=>{
 const server=http.createServer((req,res)=>{try{const p=decodeURIComponent(new URL(req.url,'http://localhost').pathname),f=path.resolve(root,'.'+(p==='/'?'/index.html':p));if(!f.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',({'.html':'text/html;charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'})[path.extname(f)]||'application/octet-stream');res.end(fs.readFileSync(f));}catch{res.writeHead(404);res.end();}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const base=process.env.BOOKCHECK_URL||`http://127.0.0.1:${server.address().port}`;
  await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:new URL(base).origin});
  await page.goto(base,{waitUntil:'domcontentloaded',timeout:60000});
  await page.locator('#file').setInputFiles({name:'live-batch.csv',mimeType:'text/csv',buffer:Buffer.from('번호,과목 또는 영역,학년,독서활동 상황\n1,국어,1,아몬트(손원펑)')});
  await page.waitForFunction(()=>document.querySelector('#file-status').textContent.includes('마쳤습니다'),null,{timeout:240000});
  const text=await page.locator('.copy-box p').textContent();if(text!=='아몬드(손원평)')throw Error('real title and author typo correction failed: '+await page.locator('.recommendation').textContent());
  if(!(await page.locator('.recommendation').textContent()).includes('978893'))throw Error('ISBN evidence missing');
  await page.locator('#tab-copy').click();await page.locator('.copy-box button').click();await page.waitForFunction(()=>document.querySelector('.copy-status')?.textContent==='복사했어요');if(await page.evaluate(()=>navigator.clipboard.readText())!=='아몬드(손원평)')throw Error('copy failed');
  await page.screenshot({path:path.join(root,'tmp','live-batch-screen.png'),fullPage:true});
  if(errors.length)throw Error(errors.join('\n'));console.log('LIVE BATCH PASSED: '+base+' · actual title AND author typo, ISBN-backed recommendation, student copy, zero console errors');
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

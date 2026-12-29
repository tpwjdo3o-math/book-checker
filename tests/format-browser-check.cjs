const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const root=path.resolve(__dirname,'..');const {chromium}=require(process.env.BOOKCHECK_PLAYWRIGHT);
(async()=>{
 const types={'.html':'text/html;charset=utf-8','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css'};
 const server=http.createServer((req,res)=>{try{const p=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(root,'.'+(p==='/'?'/index.html':p));if(!file.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));}catch{res.writeHead(404);res.end();}});await new Promise(ok=>server.listen(0,'127.0.0.1',ok));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});const page=await browser.newPage({acceptDownloads:true});const errors=[],external=[];page.on('pageerror',e=>errors.push(String(e)));
  const base=`http://127.0.0.1:${server.address().port}`;page.on('request',r=>{if(!r.url().startsWith(base)&&!r.url().startsWith('blob:'))external.push(r.url());});
  await page.route('**/config.js',route=>route.fulfill({contentType:'text/javascript',body:'window.BOOKCHECK_CONFIG={appsScriptUrl:""};'}));await page.goto(base);
  await page.locator('#file').setInputFiles(path.join(root,'tmp','duplicates-input.xlsx'));await page.locator('#sheet-options').waitFor({state:'visible'});
  for(const [id,value] of [['column','8'],['student-column','1'],['grade-column','6'],['subject-column','3']])if(await page.locator('#'+id).inputValue()!==value)throw Error('auto mapping '+id);
  await page.locator('#use-column').click();await page.locator('#extract').click();if(await page.locator('#duplicate-results .error').count()!==1)throw Error('initial same-grade count');if(await page.locator('#duplicate-results .info').count()!==1)throw Error('cross-grade advisory');
  await page.locator('#mode').selectOption('demo');await page.locator('#compare-button').click();await page.locator('.result').nth(1).locator('.candidate button').first().click();
  if(await page.locator('#duplicate-results .error').count()!==2)throw Error('recompute after correction');await page.locator('#export-xlsx').click();if(!(await page.locator('#xlsx-preview').textContent()).includes('_검토중.xlsx'))throw Error('duplicate review notice');
  const d=page.waitForEvent('download');await page.locator('#xlsx-confirm').click();const download=await d;if(!download.suggestedFilename().endsWith('_검토중.xlsx'))throw Error('review filename');await download.saveAs(path.join(root,'tmp','duplicates-corrected.xlsx'));
  const input=process.env.BOOKCHECK_SAMPLE;if(input){
   await page.locator('#reset').click();await page.locator('#file').setInputFiles(input);await page.locator('#sheet-options').waitFor({state:'visible'});
   for(const [id,value] of [['column','8'],['student-column','1'],['grade-column','6'],['subject-column','3']])if(await page.locator('#'+id).inputValue()!==value)throw Error('provided format mapping '+id);
   await page.locator('#use-column').click();await page.locator('#extract').click();if(await page.locator('.entry').count()<17)throw Error('provided format entries');if(!(await page.locator('#issues').textContent()).includes('I24'))throw Error('provided malformed-cell warning');
   const title=await page.locator('.entry input').nth(0).inputValue(),author=await page.locator('.entry input').nth(1).inputValue();const replacement=title.slice(0,-1)+(title.endsWith('가')?'나':'가');const cell=s=>'"'+s.replaceAll('"','""')+'"';
   const reference=path.join(root,'tmp','private-format-reference.csv');fs.writeFileSync(reference,'\uFEFFtitle,author\n'+[replacement,author].map(cell).join(','));await page.locator('#reference-file').setInputFiles(reference);await page.waitForFunction(()=>document.querySelector('#mode').value==='reference');await page.locator('#compare-button').click();await page.locator('.result').first().locator('.candidate button').first().click();await page.locator('#export-xlsx').click();if(!(await page.locator('#xlsx-preview').textContent()).includes('I9'))throw Error('provided cell provenance');
   const out=page.waitForEvent('download');await page.locator('#xlsx-confirm').click();await (await out).saveAs(path.join(root,'tmp','private-format-test.xlsx'));
   // This deliberately altered test output is local-only and must not be delivered as a corrected student record.
  }
  if(errors.length||external.length)throw Error('page errors or external requests');console.log('FORMAT AND DUPLICATE CHECK PASSED · no external requests');
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

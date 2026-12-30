import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createLibrarySearch} from './library-api.mjs';
import {createNaverSearch} from './naver-api.mjs';
import {createYes24Search} from './yes24-api.mjs';
try{process.loadEnvFile();}catch(e){if(e.code!=='ENOENT')throw e;}
const root=path.resolve(fileURLToPath(new URL('.',import.meta.url)));
const key=process.env.NL_SERVICE_KEY||'';
const naverId=process.env.NAVER_CLIENT_ID||'',naverSecret=process.env.NAVER_CLIENT_SECRET||'';
const naverSearch=createNaverSearch({clientId:naverId,clientSecret:naverSecret});
const yes24Key=process.env.YES24_API_KEY||'',yes24Search=createYes24Search({key:yes24Key});
const minute=new Map();let day='',calls=0,active=0;
const dailyLimit=Math.max(1,Number(process.env.API_DAILY_LIMIT)||1000);
const search=createLibrarySearch({key,beforeFetch:()=>{const today=new Date().toISOString().slice(0,10);if(today!==day){day=today;calls=0;}if(calls>=dailyLimit)throw Error('오늘의 공유 검색 한도 초과');calls++;}});
const allowed=new Set(['index.html','app.mjs','core.mjs','workbook.mjs','batch.mjs','search-engine.mjs','naver-api.mjs','yes24-api.mjs','backend.mjs','duplicates.mjs','config.js','style.css']);
const send=(res,code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.bcmap':'application/octet-stream','.ttf':'font/ttf','.pfb':'application/octet-stream'};
http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/api/status'){send(res,200,{configured:!!key||!!yes24Key||!!(naverId&&naverSecret),providers:{nl:!!key,yes24:!!yes24Key,naver:!!(naverId&&naverSecret)}});return;}
  if(u.pathname==='/api/search'){
    if(req.method!=='POST'){send(res,405,{error:'POST 요청이 필요합니다.'});return;}
    let originHost='';try{if(req.headers.origin)originHost=new URL(req.headers.origin).host;}catch{send(res,403,{error:'잘못된 요청 출처'});return;}
    if(originHost&&originHost!==req.headers.host){send(res,403,{error:'이 웹앱에서 검색해 주세요.'});return;}
    if(!String(req.headers['content-type']).startsWith('application/json')){send(res,415,{error:'JSON 요청이 필요합니다.'});return;}
    const now=Date.now(),ip=req.socket.remoteAddress||'local';for(const [id,v] of minute)if(v.until<now)minute.delete(id);
    const quota=minute.get(ip)||{count:0,until:now+60000};if(quota.count>=20||active>=3){send(res,429,{error:'검색 요청이 많습니다. 잠시 후 다시 시도해 주세요.'});return;}quota.count++;minute.set(ip,quota);
    let raw='';try{
      for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>2000){send(res,413,{error:'검색어가 너무 깁니다.'});return;}}
      const input=JSON.parse(raw);if(typeof input.title!=='string'||!input.title.trim()||input.title.length>150){send(res,400,{error:'책 제목을 1~150자로 입력해 주세요.'});return;}
      if(input.provider&& !['nl','naver','yes24'].includes(input.provider)){send(res,400,{error:'지원하지 않는 검색 제공처입니다.'});return;}
      if((!input.provider||input.provider==='nl')&&!key){send(res,503,{error:'서버에 도서관 인증키가 아직 설정되지 않았습니다.'});return;}
      active++;try{send(res,200,await (input.provider==='yes24'?yes24Search:input.provider==='naver'?naverSearch:search)(input.title));}finally{active--;}
    }catch{send(res,502,{error:'도서관 검색에 실패했습니다. 인증 승인·호출 한도·연결 상태를 확인해 주세요.'});}return;
  }
  try{
    const pathname=decodeURIComponent(u.pathname);
    const target=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
    const relative=path.relative(root,target).replaceAll('\\','/');
    if(!target.startsWith(root+path.sep)||!(allowed.has(relative)||relative.startsWith('vendor/')||relative.startsWith('samples/'))||relative.endsWith('.tgz'))throw Error('path');
    const data=await readFile(target);
    res.writeHead(200,{'Content-Type':types[path.extname(target)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});res.end(data);
  }catch{res.writeHead(404);res.end('Not found');}
}).listen(Number(process.env.PORT)||4173,process.env.HOST||'127.0.0.1',()=>console.log(`책맞춤 로컬 미리보기 · 포트 ${Number(process.env.PORT)||4173} · API ${key?'설정됨':'미설정'}`));

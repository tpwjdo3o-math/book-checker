function configuredUrl(){
 const value=String(window.BOOKCHECK_CONFIG?.appsScriptUrl||'').trim();
 if(value&&!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(value))throw Error('Apps Script 배포 주소 형식을 확인해 주세요. /exec로 끝나는 주소가 필요합니다.');
 return value;
}
let sequence=0;
function jsonp(url,params){
 return new Promise((resolve,reject)=>{
   const name=`bc_${Date.now()}_${++sequence}`,script=document.createElement('script');
   const cleanup=()=>{clearTimeout(timer);script.remove();delete window[name];};
   const timer=setTimeout(()=>{cleanup();reject(Error('구글 검색 서버 연결이 지연됩니다. 배포 주소와 액세스 권한을 확인해 주세요.'));},45000);
   window[name]=data=>{cleanup();if(data?.error)reject(Error(data.error));else resolve(data);};
   script.onerror=()=>{cleanup();reject(Error('Apps Script에 접속하지 못했습니다. 웹 앱 배포 주소와 공개 접근 설정을 확인해 주세요.'));};
   const target=new URL(url);Object.entries({...params,callback:name}).forEach(([k,v])=>target.searchParams.set(k,v));script.src=target.href;script.referrerPolicy='no-referrer';document.head.append(script);
 });
}
export async function getBackendStatus(){const url=configuredUrl();if(url)return jsonp(url,{action:'status'});const r=await fetch('./api/status');return r.ok?r.json():{configured:false};}
export async function searchLibrary(title,provider='nl'){
 const url=configuredUrl();if(url)return jsonp(url,{action:'search',title,...(provider!=='nl'?{provider}: {})});
 const response=await fetch('./api/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title,provider})});const data=await response.json();if(!response.ok)throw Error(data.error||'검색 실패');return data;
}

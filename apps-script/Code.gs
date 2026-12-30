/**
 * 책맞춤 - 구글 시트에 연결하는 도서 검색 게이트웨이
 * 시트 셀이나 브라우저에 인증키를 기록하지 않습니다.
 * 프로젝트 설정 > 스크립트 속성에 NL_SERVICE_KEY를 등록하세요.
 */
var BOOKCHECK_API = 'https://apis.data.go.kr/1371029/BookInformationService_v2/getbookList_v2';

function doGet(e) {
  var params = e && e.parameter || {};
  var callback = String(params.callback || '');
  // 공개 서지정보만 반환하는 JSONP. 키·파일·학생 정보는 반환하지 않습니다.
  if (callback && !/^bc_[A-Za-z0-9_]{1,60}$/.test(callback)) {
    return bookcheckOutput_({error:'잘못된 콜백입니다.'}, '');
  }
  try {
    var props = PropertiesService.getScriptProperties();
    var key = props.getProperty('NL_SERVICE_KEY');
    if (params.action === 'status') {
      var hasNaver=!!(props.getProperty('NAVER_CLIENT_ID')&&props.getProperty('NAVER_CLIENT_SECRET'));
      var hasYes24=!!props.getProperty('YES24_API_KEY');
      return bookcheckOutput_({configured:!!key||hasNaver||hasYes24,service:'책맞춤',version:4,providers:{nl:!!key,naver:hasNaver,yes24:hasYes24}}, callback);
    }
    if (params.action !== 'search') {
      return bookcheckOutput_({service:'책맞춤',message:'검색 연결 서버입니다. 학생 파일을 보내지 마세요.'}, callback);
    }
    var provider=String(params.provider||'nl');
    if (['nl','naver','yes24'].indexOf(provider)<0) return bookcheckOutput_({error:'지원하지 않는 검색 제공처입니다.'},callback);
    if (provider==='nl'&&!key) return bookcheckOutput_({error:'관리자가 도서관 인증키를 설정해야 합니다.'}, callback);
    var title = String(params.title || '').trim();
    if (!title || title.length > 150) return bookcheckOutput_({error:'책 제목은 1~150자로 입력해 주세요.'}, callback);
    bookcheckRequestQuota_();
    return bookcheckOutput_(provider==='yes24'?bookcheckYes24Search_(title,props):provider==='naver'?bookcheckNaverSearch_(title,props):bookcheckSearch_(title, key), callback);
  } catch (error) {
    // URL·키를 포함할 수 있는 외부 예외 메시지는 절대로 그대로 반환하지 않습니다.
    var safe = error && error.bookcheckSafe ? error.message : '도서관 검색 연결을 확인해 주세요. 인증 승인·호출 한도·응답 형식을 확인할 필요가 있습니다.';
    return bookcheckOutput_({error:safe}, callback);
  }
}

function bookcheckOutput_(data, callback) {
  var json = JSON.stringify(data).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  return ContentService.createTextOutput(callback ? callback+'('+json+');' : json)
    .setMimeType(callback ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON);
}

function bookcheckFail_(message) {
  var error = new Error(message); error.bookcheckSafe = true; throw error;
}

function bookcheckRequestQuota_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(4000)) bookcheckFail_('검색 요청이 많습니다. 잠시 후 다시 시도해 주세요.');
  try {
    var cache = CacheService.getScriptCache();
    var bucket = 'bc_requests_' + Math.floor(Date.now()/60000);
    var count = Number(cache.get(bucket)||0);
    if (count >= 30) bookcheckFail_('공유 검색 요청이 많습니다. 1분 후 다시 시도해 주세요.');
    cache.put(bucket, String(count+1), 90);
  } finally { lock.releaseLock(); }
}

function bookcheckExternalQuota_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(4000)) bookcheckFail_('검색 요청이 많습니다. 잠시 후 다시 시도해 주세요.');
  try {
    var props = PropertiesService.getScriptProperties();
    var today = Utilities.formatDate(new Date(),'Asia/Seoul','yyyy-MM-dd');
    var counter = JSON.parse(props.getProperty('BC_DAILY_COUNTER')||'{}');
    if (counter.day !== today) counter = {day:today,count:0};
    var limit = Math.min(9000, Math.max(1,Number(props.getProperty('API_DAILY_LIMIT'))||1000));
    if (counter.count >= limit) bookcheckFail_('오늘의 공유 검색 한도에 도달했습니다. 내일 다시 시도해 주세요.');
    counter.count++;
    props.setProperty('BC_DAILY_COUNTER',JSON.stringify(counter));
  } finally { lock.releaseLock(); }
}

function bookcheckVariants_(title) {
  var full = title.normalize('NFKC').trim();
  var words = full.split(/\s+/).filter(function(w){return w.length>=2;}).sort(function(a,b){return b.length-a.length;});
  var compact = full.replace(/\s+/g,'');
  var partial = compact.length>=4 ? compact.slice(0,Math.max(2,Math.floor(compact.length/2))) : '';
  var all = [full].concat(words).concat([partial]), result=[];
  all.forEach(function(s){if(s && result.indexOf(s)<0 && result.length<3) result.push(s);});
  return result;
}

function bookcheckField_(value) {
  if (Array.isArray(value)) return value.map(bookcheckField_).filter(Boolean).join(' / ');
  return typeof value==='string'||typeof value==='number' ? String(value).trim() : '';
}

function bookcheckQuery_(label, key) {
  var cache = CacheService.getScriptCache();
  var digest = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,label,Utilities.Charset.UTF_8));
  var cacheKey='bc_books_'+digest;
  var hit=cache.get(cacheKey); if(hit) return JSON.parse(hit);
  bookcheckExternalQuota_();
  try { key=decodeURIComponent(key); } catch(ignore) {}
  var url=BOOKCHECK_API+'?serviceKey='+encodeURIComponent(key)+'&pageNo=1&numOfRows=50&type=json&label='+encodeURIComponent(label);
  var response=UrlFetchApp.fetch(url,{muteHttpExceptions:true,followRedirects:false,headers:{Accept:'application/json'}});
  if(response.getResponseCode()!==200) bookcheckFail_('도서관 서버가 응답하지 않았습니다. 잠시 후 다시 시도해 주세요.');
  var raw=response.getContentText(); if(raw.length>4000000) bookcheckFail_('검색 결과가 너무 큽니다. 제목을 더 구체적으로 입력해 주세요.');
  var payload=JSON.parse(raw), root=payload.response||payload;
  var code=String(root.header && root.header.resultCode || '');
  if(code==='03') return [];
  if(['00','0','200'].indexOf(code)<0) bookcheckFail_('도서관 API가 검색을 처리하지 못했습니다. 인증키 승인과 호출 한도를 확인해 주세요.');
  var value=root.body && root.body.items && (root.body.items.item || root.body.items) || [];
  var items=Array.isArray(value)?value:(typeof value==='object' && Object.keys(value).length ? [value] : []);
  var books=items.map(function(item){return {
    title:bookcheckField_(item.DCTERMS_title)||bookcheckField_(item.RDFS_label),
    author:bookcheckField_(item.DC_creator),
    isbn:bookcheckField_(item.BIBO_isbn),
    publisher:bookcheckField_(item.DC_publisher),
    control:bookcheckField_(item.BIBLIO_ID),
    source:'국립중앙도서관 · 서지 정보 제공 서비스',
    sourceUrl:'https://www.data.go.kr/data/15154402/openapi.do'
  };}).filter(function(book){return !!book.title;});
  var serialized=JSON.stringify(books);if(serialized.length<40000)cache.put(cacheKey,serialized,900);
  return books;
}

function bookcheckSearch_(title,key) {
  var books=[],seen={},searched=[];
  var variants=bookcheckVariants_(title);
  for(var i=0;i<variants.length;i++){
    if(books.length>=5||books.some(function(b){return b.title.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'')===title.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'');}))break;searched.push(variants[i]);
    bookcheckQuery_(variants[i],key).forEach(function(book){
      var id=book.control||[book.title,book.author,book.isbn].join('|');
      if(!seen[id]){seen[id]=true;books.push(book);}
    });
  }
  return {books:books,searched:searched,limited:true};
}

function bookcheckNaverPlain_(value){
  return String(value||'').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').trim();
}
function bookcheckNaverSearch_(title,props){
  var id=props.getProperty('NAVER_CLIENT_ID'),secret=props.getProperty('NAVER_CLIENT_SECRET');
  if(!id||!secret)bookcheckFail_('네이버 자동 검색의 Client ID·Client Secret을 서버에 설정해야 합니다.');
  var cache=CacheService.getScriptCache(),digest=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,title,Utilities.Charset.UTF_8)),cacheKey='bc_naver_'+digest,hit=cache.get(cacheKey);
  if(hit)return JSON.parse(hit);
  var lock=LockService.getScriptLock();if(!lock.tryLock(4000))bookcheckFail_('검색 요청이 많습니다. 1분 후 다시 시도해 주세요.');
  try{var today=Utilities.formatDate(new Date(),'Asia/Seoul','yyyy-MM-dd'),counter=JSON.parse(props.getProperty('BC_NAVER_DAILY_COUNTER')||'{}');if(counter.day!==today)counter={day:today,count:0};var limit=Math.min(25000,Math.max(1,Number(props.getProperty('NAVER_DAILY_LIMIT'))||1000));if(counter.count>=limit)bookcheckFail_('오늘의 네이버 공유 검색 한도에 도달했습니다. 내일 다시 시도해 주세요.');counter.count++;props.setProperty('BC_NAVER_DAILY_COUNTER',JSON.stringify(counter));}finally{lock.releaseLock();}
  var response=UrlFetchApp.fetch('https://openapi.naver.com/v1/search/book.json?display=100&start=1&sort=sim&query='+encodeURIComponent(title),{muteHttpExceptions:true,followRedirects:false,headers:{'X-Naver-Client-Id':id,'X-Naver-Client-Secret':secret,Accept:'application/json'}});
  if(response.getResponseCode()===429)bookcheckFail_('네이버 검색 요청이 많습니다. 1분 후 다시 시도해 주세요.');
  if(response.getResponseCode()!==200)bookcheckFail_('네이버 검색 설정·권한 또는 호출 한도를 확인해 주세요.');
  var raw=response.getContentText();if(raw.length>4000000)bookcheckFail_('네이버 검색 결과가 너무 큽니다.');var payload=JSON.parse(raw);if(!Array.isArray(payload.items))bookcheckFail_('네이버 검색 응답 형식을 확인해 주세요.');
  var books=payload.items.slice(0,100).map(function(item){var title=bookcheckNaverPlain_(item.title),link=String(item.link||''),sourceUrl=/^https?:\/\/(?:[A-Za-z0-9-]+\.)*naver\.com\//.test(link)?link.replace(/^http:/,'https:'):'https://search.shopping.naver.com/book/search?query='+encodeURIComponent(title);return {title:title,author:bookcheckNaverPlain_(item.author).replace(/\s*\^\s*/g,' / '),isbn:bookcheckNaverPlain_(item.isbn),publisher:bookcheckNaverPlain_(item.publisher),provider:'naver',source:'네이버 도서',sourceUrl:sourceUrl};}).filter(function(b){return !!b.title;});
  var result={books:books,provider:'naver'},serialized=JSON.stringify(result);if(serialized.length<40000)cache.put(cacheKey,serialized,900);return result;
}

function testConnection() {
  var key=PropertiesService.getScriptProperties().getProperty('NL_SERVICE_KEY');
  if(!key)throw new Error('프로젝트 설정 > 스크립트 속성에 NL_SERVICE_KEY를 먼저 등록하세요.');
  var result=bookcheckSearch_('데미안',key);
  console.log('도서관 연결 확인: '+result.books.length+'건. 인증키는 출력하지 않습니다.');
}

function bookcheckYes24Search_(title,props){
  var key=props.getProperty('YES24_API_KEY');if(!key)bookcheckFail_('서버에 YES24_API_KEY를 설정해야 합니다.');
  var cache=CacheService.getScriptCache(),digest=Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,title,Utilities.Charset.UTF_8)),cacheKey='bc_yes24_'+digest,hit=cache.get(cacheKey);if(hit)return JSON.parse(hit);
  var lock=LockService.getScriptLock();if(!lock.tryLock(4000))bookcheckFail_('검색 요청이 많습니다. 1분 후 다시 시도해 주세요.');
  try{var today=Utilities.formatDate(new Date(),'Asia/Seoul','yyyy-MM-dd'),counter=JSON.parse(props.getProperty('BC_YES24_DAILY_COUNTER')||'{}');if(counter.day!==today)counter={day:today,count:0};var limit=Math.min(20000,Math.max(1,Number(props.getProperty('YES24_DAILY_LIMIT'))||1000));if(counter.count>=limit)bookcheckFail_('오늘의 예스24 공유 검색 한도에 도달했습니다. 내일 다시 시도해 주세요.');counter.count++;props.setProperty('BC_YES24_DAILY_COUNTER',JSON.stringify(counter));}finally{lock.releaseLock();}
  var response=UrlFetchApp.fetch('https://apis.yes24.com/v1/goods/itemList?category=BOOK&sort=RELATION&page=1&pageSize=100&detail=N&query='+encodeURIComponent(title),{muteHttpExceptions:true,followRedirects:false,headers:{'X-Api-Key':key,Accept:'application/json'}});
  var status=response.getResponseCode();if(status===429)bookcheckFail_('예스24 검색 요청이 많습니다. 1분 후 다시 시도해 주세요.');
  var raw=response.getContentText();if(raw.length>4000000)bookcheckFail_('예스24 검색 결과가 너무 큽니다.');var payload=JSON.parse(raw);
  if(status===404&&/^SEARCH_00[12]$/.test(payload.errorCode))return {books:[],provider:'yes24'};
  if(status!==200||payload.success!==true||!payload.data||!Array.isArray(payload.data.items))bookcheckFail_('예스24 검색 키·권한 또는 응답 형식을 확인해 주세요.');
  var books=payload.data.items.slice(0,100).map(function(item){var title=bookcheckNaverPlain_(item.title),link=String(item.link||''),sourceUrl=/^https?:\/\/(?:[A-Za-z0-9-]+\.)*yes24\.com\//.test(link)?link.replace(/^http:/,'https:'):'https://www.yes24.com/Product/Search?query='+encodeURIComponent(title);return {title:title,author:bookcheckNaverPlain_(item.author),isbn:[bookcheckNaverPlain_(item.isbn13),bookcheckNaverPlain_(item.isbn10)].filter(Boolean).join(' / '),publisher:bookcheckNaverPlain_(item.publisher),control:'YES24:'+bookcheckNaverPlain_(item.itemId),provider:'yes24',source:'예스24',sourceUrl:sourceUrl};}).filter(function(b){return !!b.title;});
  var result={books:books,provider:'yes24'},serialized=JSON.stringify(result);if(serialized.length<40000)cache.put(cacheKey,serialized,900);return result;
}

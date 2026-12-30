const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');
const root = path.resolve(__dirname, '..');
const input = path.join(root, 'src/plant-field.html');
const config = JSON.parse(fs.readFileSync(path.join(root, 'src/daily-tasks.json'), 'utf8'));
require('./batch-lifecycle.cjs').guard(root,config);
if (!Array.isArray(config.tasks) || config.tasks.length > 1000) throw Error('任务格式错误');
const raw = fs.readFileSync(input, 'utf8');
const identities=JSON.parse(fs.readFileSync(path.join(root,'src/plant-identities.json'),'utf8'));
const pickCap=JSON.parse(fs.readFileSync(path.join(root,'src/pick-cap.json'),'utf8'));
pickCap.plants=Object.fromEntries(Object.entries(pickCap.plants||{}).map(([id,n])=>[id.normalize('NFKC'),n]));
if(pickCap.schemaVersion!==1||!pickCap.plants||Object.entries(pickCap.plants).some(([id,n])=>!/^\d+(?:\(\d+\))?$/.test(id)||!Number.isInteger(n)||n<0))throw Error('摘取累计计数格式错误');
for(const t of config.tasks)if((pickCap.plants[t.id]||0)>=3&&/^摘取测量/.test(t.morning||'')&&!/超额采样已确认/.test(t.morning))throw Error(t.id+'号摘取测量已满3朵，请改为其他尚缺处理；确有必要时注明“超额采样已确认”，不能默认继续分配');
if(identities.schemaVersion!==1||!identities.plants)throw Error('编号显示映射格式错误');
const { readLayout, validateConfig } = require('./task-data.cjs');
const ids = readLayout(raw), summary = validateConfig(config, ids);
const archiveDir=path.join(root,'src/batches');
const archives=fs.existsSync(archiveDir)?fs.readdirSync(archiveDir).filter(n=>/^\d{4}-\d{2}-\d{2}\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(path.join(archiveDir,n),'utf8'))):[];
for(const a of archives){const oldLayout=new Map(ids);for(const t of a.tasks)oldLayout.set(t.id,t.area);validateConfig(a,oldLayout);}
const history=archives.map(a=>({date:a.date,url:'batch-'+a.date+'.html'}));
const {readFlowerSequences,feedbackFlowerMax}=require('./flower-sequences.cjs');
const flowerSequences=readFlowerSequences(path.join(root,'src'));
const measurements=JSON.parse(fs.readFileSync(path.join(root,'src/measurement-tasks.json'),'utf8'));
const {validateMeasurements}=require('./measurement-data.cjs');const measurementSummary=validateMeasurements(measurements,ids);
const knownIds=new Set([...ids.keys(),...(measurements.withdrawnFromMap||[])]);
for(const [id,p]of Object.entries(identities.plants))if(!knownIds.has(id)||!['B','F','Z'].includes(p.colorCode))throw Error('编号显示映射无效：'+id);
const renderer = process.env.VISUALIZE_RENDERER;
const python = process.env.PYTHON_BIN || 'python';
function decode(s) { return s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); }
function encode(s) { return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
// Tracked renderer-output templates make the same full-source build available in the cloud.
// No reuse of an old embedded task block; every build still runs lifecycle validation above.
let document;
if(renderer&&fs.existsSync(renderer))document=cp.execFileSync(python,[renderer,input,'--title','同质园 · 盆位与处理'],{encoding:'utf8',maxBuffer:4000000});
else{
 const frame=fs.readFileSync(path.join(root,'scripts/frame-shell.html'),'utf8');
 const shell=fs.readFileSync(path.join(root,'scripts/page-shell.html'),'utf8');
 if(frame.split('<!--PLANT_FRAGMENT-->').length!==2||shell.split('<!--PLANT_FRAME-->').length!==2)throw Error('可移植构建模板无效');
 document=shell.replace('<!--PLANT_FRAME-->',()=>encode(frame.replace('<!--PLANT_FRAGMENT-->',()=>raw.replace(/\r\n/g,'\n').trim())));
}
document = document.replace(/data-srcdoc="([^"]*)"/, (_, encoded) => {
  let inner = decode(encoded);
  inner = inner.replace(/<script\b[^>]*\bsrc="https:[^"]*"[^>]*><\/script>/g, '');
  inner = inner.replace('/*__PUBLISHED_TASKS__*/', 'const publishedTasks=' + JSON.stringify(config).replace(/</g, '\\u003c') + ';');
  inner = inner.replace('/*__BATCH_HISTORY__*/', 'const batchHistory='+JSON.stringify(history)+';');
  inner = inner.replace('/*__MEASUREMENT_TASKS__*/', 'const publishedMeasurements=' + JSON.stringify(measurements).replace(/</g, '\\u003c') + ';');
  inner = inner.replace('/*__PLANT_IDENTITIES__*/', 'const plantIdentities=' + JSON.stringify(identities.plants).replace(/</g, '\\u003c') + ';');
  inner = inner.replace('/*__PICK_CAP__*/', 'const pickCap=' + JSON.stringify(pickCap.plants).replace(/</g, '\\u003c') + ';');
  inner = inner.replace('/*__FLOWER_SEQUENCES__*/', 'const publishedFlowerSequences=' + JSON.stringify(flowerSequences) + ';');
  inner = inner.replace('/*__FEEDBACK_FLOWER_MAX__*/',()=>feedbackFlowerMax.toString());
  inner = inner.replace(/<i data-lucide="search"[^>]*><\/i>/g, '<span aria-hidden="true">⌕</span>');
  inner = inner.replace(/<i data-lucide="rotate-ccw"[^>]*><\/i>/g, '<span aria-hidden="true">↺</span>');
  inner = inner.replace(/lang="en"/g, 'lang="zh-CN"');
  inner = inner.replace('</head>', '<style>html,html>body{padding:0!important;background:#101318!important}</style></head>');
  return 'data-srcdoc="' + encode(inner) + '"';
});
document = document.replace('sandbox="allow-scripts"', 'sandbox="allow-scripts allow-downloads"');
document = document.replace(/lang="en"/g, 'lang="zh-CN"');
document = document.replace('body{box-sizing:border-box;padding:1rem;background:inherit}', 'body{box-sizing:border-box;padding:0;background:#101318}');
document = document.replace('height:calc(100vh - 2rem)', 'height:100vh');
document = document.replace('</head>', '<meta name="plant-source-sha256" content="'+crypto.createHash('sha256').update(raw).digest('hex')+'"><meta name="description" content="同质园盆位定位、每日处理与异交配对查看器。"><meta name="theme-color" content="#101318"></head>');
document = document.replace('</body>', ()=>`<script>
const feedbackFrame=document.getElementById('codex-visualization');
const feedbackStoreKey='plant-field-feedback-v1';
const feedbackRead=()=>JSON.parse(localStorage.getItem(feedbackStoreKey)||'{}');
const tabId=(()=>{
  const key='plant-field-draft-tab-v1',id=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  try{const saved=sessionStorage.getItem(key);if(saved)return saved;sessionStorage.setItem(key,id);}catch(e){}
  return id;
})();
${feedbackFlowerMax.toString()}
let feedbackLockDb;
function feedbackTransaction(work){
  if(navigator.locks)return navigator.locks.request(feedbackStoreKey,work);
  feedbackLockDb||=new Promise((resolve,reject)=>{
    const open=indexedDB.open('plant-field-feedback-lock',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('lock');
    open.onsuccess=()=>resolve(open.result);open.onerror=()=>reject(open.error);
  });
  return feedbackLockDb.then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction('lock','readwrite');let result,error;
    tx.objectStore('lock').get(feedbackStoreKey).onsuccess=()=>{try{result=work();}catch(e){error=e;tx.abort();}};
    tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(error||tx.error);
  }));
}
function sendFeedbackState(frame){
  const send=(type,properties)=>frame.contentWindow.postMessage({type,...properties},'*');
  try{send('plant-feedback-state',{entries:feedbackRead(),tabId});send('plant-operator-state',{value:localStorage.getItem('plant-field-operator-v1')||''});}
  catch(e){send('plant-feedback-state',{entries:{},tabId});send('plant-feedback-save-error',{});}
}
let flowerScrollFloor=null;
function clearFlowerScrollFloor(){
  flowerScrollFloor=null;
  document.body.style.removeProperty('min-height');
  document.body.style.removeProperty('overflow-anchor');
}
window.addEventListener('scroll',()=>{
  if(flowerScrollFloor===null||scrollY>=flowerScrollFloor-1)return;
  const naturalLimit=feedbackFrame.getBoundingClientRect().bottom+scrollY-document.documentElement.clientHeight;
  if(scrollY<=naturalLimit)clearFlowerScrollFloor();
},{passive:true});
feedbackFrame.addEventListener('load',()=>sendFeedbackState(feedbackFrame));
window.addEventListener('message', event => {
  const frame=document.getElementById('codex-visualization'),data=event.data;
  if(event.source===frame.contentWindow&&data?.type==='plant-flower-scroll-restore'){
    // A collapsed editor may leave the old viewport past the new page bottom.
    flowerScrollFloor=scrollY;
    document.body.style.minHeight=Math.ceil(flowerScrollFloor+document.documentElement.clientHeight)+'px';
    document.body.style.overflowAnchor='none';
    frame.contentWindow.postMessage({type:'plant-flower-scroll-held'},'*');
    return;
  }
  if(event.source===frame.contentWindow&&data?.type==='plant-flower-scroll-complete'&&Number.isFinite(data.top)&&data.top>=0){
    const top=frame.getBoundingClientRect().top+scrollY+data.top;
    clearFlowerScrollFloor();
    scrollTo({top:Math.max(0,top-document.documentElement.clientHeight/3),behavior:'instant'});
    return;
  }
  if(event.source===frame.contentWindow&&data?.type==='plant-batch-open'&&${JSON.stringify(history.map(a=>a.date))}.includes(data.date)){location.href=new URL('batch-'+data.date+'.html',location.href).href;return;}
  if(event.source===frame.contentWindow&&data?.type==='plant-feedback-copy'&&typeof data.text==='string'&&data.text.length<=250000&&Number.isSafeInteger(data.requestId)){
    Promise.resolve().then(()=>navigator.clipboard.writeText(data.text)).then(()=>frame.contentWindow.postMessage({type:'plant-feedback-copied',requestId:data.requestId},'*')).catch(()=>frame.contentWindow.postMessage({type:'plant-feedback-copy-error',requestId:data.requestId},'*'));
    return;
  }
  if(event.source===frame.contentWindow&&data?.type==='plant-feedback-load'){
    sendFeedbackState(frame);
    return;
  }
  if(event.source===frame.contentWindow&&data?.type==='plant-operator-save'&&typeof data.value==='string'&&data.value.length<=20){try{localStorage.setItem('plant-field-operator-v1',data.value);}catch(e){frame.contentWindow.postMessage({type:'plant-feedback-save-error'},'*');}return;}
  if(event.source===frame.contentWindow&&data?.type==='plant-feedback-save'){
    const changes=data.changes;
    if(!changes||typeof changes!=='object'||Array.isArray(changes)||!Array.isArray(data.removed))return;
    feedbackTransaction(()=>{
      const entries=feedbackRead();
      for(const [key,row] of Object.entries(changes)){
        if(key==='__proto__'||key==='constructor'||key==='prototype')continue;
        if(row?.draft&&entries[key]?.numbered&&!entries[key].draft)continue;
        entries[key]=row;
      }
      for(const key of data.removed)if(entries[key]?.draft)delete entries[key];
      localStorage.setItem(feedbackStoreKey,JSON.stringify(entries));
    }).then(()=>frame.contentWindow.postMessage({type:'plant-feedback-saved'},'*'),
      ()=>frame.contentWindow.postMessage({type:'plant-feedback-save-error'},'*'));
    return;
  }
  if(event.source===frame.contentWindow&&data?.type==='plant-flower-commit'){
    const {key,entry}=data;
    const reply=result=>frame.contentWindow.postMessage({type:'plant-flower-commit-result',key,...result},'*');
    if(typeof key!=='string'||!key.includes('|new-')||!entry?.numbered||typeof entry.id!=='string'||
      !Number.isSafeInteger(entry.flowerNumber)||entry.flowerNumber<1)return reply({ok:false});
    feedbackTransaction(()=>{
      const entries=feedbackRead();
      if(entries[key]?.numbered&&!entries[key].draft)return {ok:false,alreadyCommitted:true};
      const highest=feedbackFlowerMax(entries,entry.id,key);
      if(entry.flowerNumber<=highest)return {ok:false,highest};
      entries[key]={...entry,draft:false};
      localStorage.setItem(feedbackStoreKey,JSON.stringify(entries));
      return {ok:true,entry:entries[key]};
    }).then(reply,()=>reply({ok:false}));
    return;
  }
});
</script></body>`);
fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
document = document.replace(/\r\n/g, '\n');
fs.writeFileSync(path.join(root, 'docs/index.html'), document);
fs.writeFileSync(path.join(root, 'docs/.nojekyll'), '');
// Archive pages reuse the exact current UI; only the embedded batch is different.
const embedded='const publishedTasks='+JSON.stringify(config).replace(/</g,'\\u003c')+';';
for(const a of archives){
 const payload='const publishedTasks='+JSON.stringify({...a,readOnly:true}).replace(/</g,'\\u003c')+';';
 const page=document.replace(encode(embedded),()=>encode(payload));
 if(page===document)throw Error('归档数据未成功嵌入');
 fs.writeFileSync(path.join(root,'docs/batch-'+a.date+'.html'),page);
}
console.log(JSON.stringify({ built: true, confirmedPlants: ids.size, ...summary, measurements:measurementSummary, bytes: Buffer.byteLength(document) }));

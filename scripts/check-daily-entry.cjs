const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert'),{chromium}=require('playwright');
const live=require('../src/daily-tasks.json'),root=path.resolve(__dirname,'..');
const sequences=require('./flower-sequences.cjs').readFlowerSequences(path.join(root,'src'));
const html=fs.readFileSync(path.join(root,'docs/index.html'),'utf8');
const encode=s=>s.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const embed=(name,obj)=>encode('const '+name+'='+JSON.stringify(obj).replace(/</g,'\\u003c')+';');
const fixture={...live,showPreparation:false,acknowledgedPhases:['morning','evening'],tasks:[
  {id:'59',flower:'15',area:'第一片区',evening:'套袋',morning:'自主自交'},
]};
const pageHtml=html.replace(embed('publishedTasks',live),embed('publishedTasks',fixture))
  .replace(embed('publishedFlowerSequences',sequences),embed('publishedFlowerSequences',{59:15,'868(2)':6,'868':11}));
const midnight=+new Date(live.date+'T00:00:00+08:00');
const transitionHtml=html.replace(embed('publishedTasks',live),()=>embed('publishedTasks',{
  ...fixture,showPreparation:true,showPreparationBefore:fixture.date,acknowledgedPhases:[],
})+encode('const realNow=Date.now.bind(Date),clockShift='+(midnight-5000)+'-realNow();Date.now=()=>realNow()+clockShift;'));
assert.notEqual(pageHtml,html);
assert.notEqual(transitionHtml,html);
(async()=>{
 const fallbackHtml=pageHtml.replace('<head>','<head><script>Object.defineProperty(navigator,"locks",{value:undefined});</script>');
 const server=http.createServer((q,r)=>{r.setHeader('Content-Type','text/html;charset=utf-8');r.end(q.url==='/transition'?transitionHtml:q.url==='/fallback'?fallbackHtml:pageHtml);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const day=new Date(live.date+'T08:00:00+08:00');
  await page.clock.install({time:day});await page.goto('http://127.0.0.1:'+server.address().port);
  const f=page.frameLocator('iframe'),app=f.locator('#plant-field-3d'),draft=f.locator('#pf-new-draft'),rows=f.locator('#pf-new-flowers .pf-new-row');
  const ready=()=>app.locator('[role="search"]').waitFor().then(()=>f.locator('#plant-field-3d[data-feedback-loaded="true"]').waitFor());
  await ready();
  assert.equal(await f.locator('#pf-phase').inputValue(),'morning');
  assert(await f.locator('#pf-phase option[value="evening"]').isDisabled());
  assert.equal(await f.locator('#pf-task-list .pf-task-row').count(),0,'收录锁只作用于原待办');
  assert(await f.locator('#pf-add-flower').isVisible());assert(await f.locator('#pf-add-bud').isVisible());
  assert(await f.locator('#pf-entry-tools').evaluate(el=>el.previousElementSibling.querySelector('#pf-task-title')&&el.nextElementSibling.id==='pf-task-list'),'两个新增按钮位于日期标题和清单之间');
  const flowerButton=await f.locator('#pf-add-flower').boundingBox(),budButton=await f.locator('#pf-add-bud').boundingBox();
  assert(flowerButton.y===budButton.y&&flowerButton.x+flowerButton.width<=budButton.x,'手机上两个按钮并排显示');
  async function start(kind,id,n){
   await f.locator(kind==='苞'?'#pf-add-bud':'#pf-add-flower').click();
   await draft.getByLabel('新花'+kind+'植株编号',{exact:true}).fill(id);
   assert.equal(await draft.getByLabel('新花'+kind+'花序（自动，可校正）',{exact:true}).inputValue(),String(n));
  }
  const add=()=>draft.getByRole('button',{name:'添加到清单'}).click();
  await start('苞','59',16);
  await draft.getByRole('button',{name:'取消新增'}).click();
  await start('朵','59',16);
  await draft.locator('select').selectOption('自然开放');await add();
  assert.equal(await rows.count(),1);
  assert.match(await rows.first().locator('.pf-task-code').innerText(),/^59-(?:[BFZ]|色待确认)16$/);
  assert.equal(await rows.first().getAttribute('data-done'),'false');
  await rows.first().getByRole('button',{name:'完成',exact:true}).click();await f.locator('#pf-completion-dialog button').click();
  await page.reload();await ready();
  await start('苞','59',17);
  assert.equal(await draft.getByLabel(/花冠/).count(),0);
  await draft.locator('select').selectOption('不去雄、套袋、绿线');await add();
  await rows.last().getByRole('button',{name:'完成',exact:true}).click();await f.locator('#pf-completion-dialog button').click();
  await f.locator('#pf-copy-feedback').click();
  const report=await f.locator('#pf-feedback-text').inputValue();
  assert.match(report,new RegExp(live.date+' 授粉处理'));
  assert.match(report,/16：新增花朵；自然开放/);assert.match(report,/17：新增花苞（待开放）；不去雄、套袋、绿线/);
  assert.doesNotMatch(report,/授粉前处理|15：/);
  await f.locator('#pf-feedback-close').click();
  await start('苞','868（2）',7);await draft.getByRole('button',{name:'取消新增'}).click();
  await start('苞','868',12);await draft.getByRole('button',{name:'取消新增'}).click();
  await page.clock.setSystemTime(new Date(+day+86400000));await page.reload();await ready();
  assert.equal(await rows.count(),0);
  await start('朵','59',18);await draft.locator('select').selectOption('自然开放');await add();
  await f.locator('#pf-copy-feedback').click();const following=await f.locator('#pf-feedback-text').inputValue();
  assert.match(following,new RegExp(new Date(+day+86400000).toISOString().slice(0,10)+' 授粉处理'));
  assert.match(following,/18：新增花朵；自然开放；未标完成/);assert.doesNotMatch(following,/16：|17：/);
  const overnight=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true});
  overnight.on('pageerror',e=>errors.push(e.message));
  // The transition fixture offsets the iframe clock before the app starts.
  await overnight.goto('http://127.0.0.1:'+server.address().port+'/transition');
  const night=overnight.frameLocator('iframe'),phase=night.locator('#pf-phase');
  await night.locator('#plant-field-3d[data-feedback-loaded="true"]').waitFor();
  assert.equal(await phase.inputValue(),'evening');assert(await phase.locator('option[value="evening"]').isEnabled());
  await night.locator('#pf-add-bud').waitFor({state:'visible',timeout:12000});
  assert.equal(await phase.inputValue(),'morning');assert(await phase.locator('option[value="evening"]').isDisabled());
  assert(await night.locator('#pf-add-flower').isVisible());
  const batchDay=new Date(live.date+'T00:00:00Z'),displayDay=(batchDay.getUTCMonth()+1)+'月'+batchDay.getUTCDate()+'日';
  assert.match(await night.locator('#pf-task-title').innerText(),new RegExp('^'+displayDay+' 授粉处理'));
  await overnight.close();

  const url='http://127.0.0.1:'+server.address().port,storeKey='plant-field-feedback-v1';
  async function at(context,pathname='/'){
    const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));
    await p.clock.install({time:day});await p.goto(url+pathname);
    const f=p.frameLocator('iframe');await f.locator('#plant-field-3d[data-feedback-loaded="true"]').waitFor();
    return {p,f,d:f.locator('#pf-new-draft'),rows:f.locator('#pf-new-flowers .pf-new-row')};
  }
  async function draftFor(x,kind,id){
    await x.p.bringToFront();
    await x.f.locator(kind==='bud'?'#pf-add-bud':'#pf-add-flower').click();
    await x.d.locator('input[aria-label*="植株编号"]').fill(id);
    await x.d.locator('select').selectOption(kind==='bud'?'不去雄、套袋、绿线':'自然开放');
    return x.d.locator('input[aria-label*="花序"]');
  }
  const submit=async x=>{await x.p.bringToFront();await x.d.getByRole('button',{name:'添加到清单'}).click();};
  const mobile=()=>browser.newContext({viewport:{width:360,height:800},isMobile:true,hasTouch:true});
  const legacyContext=await mobile(),legacy=await at(legacyContext);
  await legacy.p.evaluate(({storeKey,date})=>localStorage.setItem(storeKey,JSON.stringify({
    [date+'|new-oldcolor|morning']:{newFlower:true,plan:'',id:'59',flowerId:'59-色待确认17',actual:'自然开放'},
  })),{storeKey,date:live.date});
  await legacy.p.reload();await legacy.f.locator('#plant-field-3d[data-feedback-loaded="true"]').waitFor();
  assert.equal(await (await draftFor(legacy,'bud','59')).inputValue(),'18','只保存了色待确认号的旧记录也占用原花序');
  await legacy.d.getByRole('button',{name:'取消新增'}).click();
  for(const kind of ['flower','bud']){
    const number=await draftFor(legacy,kind,'999999');
    assert.equal(await number.inputValue(),'');
    await number.fill('1');await submit(legacy);
    assert.match(await legacy.d.locator('.pf-entry-hint').innerText(),/区位图未录入/);
    assert.equal(await legacy.rows.count(),1,'未定位编号不能手填花序绕过校验');
    await legacy.d.getByRole('button',{name:'取消新增'}).click();
  }
  await legacyContext.close();

  for(const route of ['/','/fallback']){
    const ctx=await mobile(),a=await at(ctx,route),b=await at(ctx,route);
    if(route==='/fallback')assert.equal(await a.p.evaluate(()=>!!navigator.locks),false);
    const aNumber=await draftFor(a,'bud','59'),bNumber=await draftFor(b,'flower','59');
    assert.equal(await aNumber.inputValue(),'16');assert.equal(await bNumber.inputValue(),'16');
    await submit(a);await a.rows.waitFor();await submit(b);
    await b.d.locator('.pf-entry-hint').filter({hasText:'其他标签页已用过这个花序'}).waitFor();
    assert.equal(await bNumber.inputValue(),'17','重号后保留草稿，给出下一号');
    assert.equal(await b.d.locator('select').inputValue(),'自然开放');
    await submit(b);await b.rows.waitFor();
    await a.p.reload();await a.f.locator('#plant-field-3d[data-feedback-loaded="true"]').waitFor();
    const saved=await a.p.evaluate(storeKey=>Object.values(JSON.parse(localStorage.getItem(storeKey))).filter(v=>v.numbered&&!v.draft).map(v=>[v.entryKind,v.flowerNumber]),storeKey);
    assert.deepEqual(saved.sort((x,y)=>x[1]-y[1]),[['bud',16],['flower',17]],'两个标签页保存后两条记录都在');
    assert.equal(await (await draftFor(a,'bud','59')).inputValue(),'18');
    await ctx.close();
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,tests:['mobile unified entry above list','Beijing midnight cutover retains prior evening only','phase acknowledgement and old batch do not lock insertion','shared per-plant sequence','abandoned drafts do not use a number','reload and next-day continuation','secondary plant IDs stay distinct','reported flower vs unopened bud and correct date','legacy unknown-color numbers continue','unmapped IDs rejected for both forms','cross-tab collision preserves both drafts and commits with Web Locks and IndexedDB fallback']}));
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(err=>{console.error(err);process.exitCode=1;});

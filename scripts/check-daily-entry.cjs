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
assert.notEqual(pageHtml,html);
(async()=>{
 const server=http.createServer((q,r)=>{r.setHeader('Content-Type','text/html;charset=utf-8');r.end(pageHtml);});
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
  assert(await f.locator('#pf-entry-tools').evaluate(el=>el.previousElementSibling.id==='pf-new-flowers'&&el.nextElementSibling.classList.contains('pf-general-note')),'两个新增按钮位于清单下方、总备注上方');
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
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,tests:['mobile unified entry','phase acknowledgement and old batch do not lock insertion','shared per-plant sequence','abandoned drafts do not use a number','reload and next-day continuation','secondary plant IDs stay distinct','reported flower vs unopened bud and correct date']}));
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(err=>{console.error(err);process.exitCode=1;});

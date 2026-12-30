import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {handle} from '../supabase/functions/prism-prospects/handler.mjs'
const read=name=>fs.readFileSync(name,'utf8')
const fixture={id:'000001-2026',tag:['tender'],buyer:{name:'Example'},date:new Date().toISOString(),
  tender:{title:'Legal services',status:'active',tenderPeriod:{endDate:new Date(Date.now()+86400000).toISOString()}}}
const feed={releases:[fixture,fixture,{...fixture,id:'bad'}, {...fixture,id:'000010-2026',date:'2001-01-01'}]}
const lookup=vm.runInNewContext(read('prospects.js')+';shortlist')
assert.equal(lookup(feed.releases,'law').length,1)
assert.equal(lookup(feed.releases,'armenia').length,0)
assert.equal(lookup([{...fixture,tender:{...fixture.tender,title:'Armenian citizenship assistance'}}],'armenia').length,0)
assert.equal(lookup([fixture],'law',Date.now()+2*86400000).length,0)
const review={action:'qualify',profile:'law',signal:'call',match:'title',language:'ru',note:'DO_NOT_FORWARD'}
const rate={"success":true,"data":[{"model_name":"deepseek/deepseek-v4.1-flash-1214-free","icon":"DeepSeek.Color","tags":"Text","vendor_id":7,"quota_type":0,"model_ratio":0,"model_price":0,"owner_by":"","completion_ratio":1,"enable_groups":["default","vip","svip"],"supported_endpoint_types":["openai","openai-response"],"completion_ratio_configured":false}],"candidates_pricing":{},"tiered_pricing":{},"video_generation_pricing":{}}
const spent=new Set()
let calls=0
async function request(body,id,key=true,fail=false){
  return handle(new Request('https://example.org',{method:'POST',headers:{origin:'https://alexasryan.github.io',authorization:'Bearer synthetic'},body:JSON.stringify(body)}),
    k=>k==='PRISM_AI_FREE_APPROVED'?'yes':key?'synthetic':'',async(url,init)=>{
      if(String(url).endsWith('/auth/v1/user'))return Response.json({id,email_confirmed_at:'today'})
      if(String(url).endsWith('/rpc/reserve_prospect')){
        if(id==='denied')return new Response(null,{status:403})
        const ok=!spent.has(id)
        spent.add(id)
        return Response.json(ok)
      }
      if(String(url).endsWith('/api/pricing'))return Response.json(id==='paid'?{...rate,data:[{...rate.data[0],model_ratio:1}]}:rate)
      if(String(url).includes('api.ted.europa.eu')){
        assert.equal(init.method,'POST')
        assert.ok(!init.headers.authorization)
        if(id==='partial')throw Error()
        return Response.json({totalNoticeCount:1,notices:[{'publication-number':'123456-2026','notice-type':'cn-standard','classification-cpv':['79111000'],'publication-date':fixture.date.slice(0,10)+'+01:00','notice-title':{eng:'Legal advice'},'buyer-country':['FRA'],'buyer-name':{fra:['Synthetic']},'deadline-receipt-tender-date-lot':[fixture.tender.tenderPeriod.endDate.slice(0,10)+'Z'],'deadline-receipt-tender-time-lot':['12:00:00+01:00']}]})
      }
      if(String(url).startsWith('https://www.find-tender.service.gov.uk/'))return Response.json(feed)
      calls++
      assert.equal(url,'https://api.tokenrouter.com/v1/chat/completions')
      assert.equal(JSON.parse(init.body).model,'deepseek/deepseek-v4.1-flash-1214-free')
      assert.ok(!init.body.includes('DO_NOT_FORWARD'))
      if(fail)return new Response(null,{status:429})
      return Response.json({model:id==='wrong'?'auto':rate.data[0].model_name,choices:[{message:{content:JSON.stringify({score:75,ready:true,reason:'test',draft:'hello'})}}]})
    })
}
assert.equal((await request(review,null)).status,401)
assert.equal((await request(review,'x',false)).status,503)
assert.equal((await request({action:'send'},'x')).status,400)
assert.equal((await request({...review,profile:'unknown'},'x')).status,400)
assert.equal((await request(review,'paid')).status,503)
assert.equal((await request(review,'denied')).status,403)
assert.equal((await request({action:'search'},'denied')).status,403)
const both=await (await request({action:'search',source:'both'},'both')).json()
assert.equal(both.ted[0].country,'FRA')
assert.equal(both.ted[0].end.slice(11),'11:00:00.000Z')
assert.equal(both.releases.length,4)
assert.deepEqual((await (await request({action:'search',source:'both'},'partial')).json()).failed,['ted'])
const leads=vm.runInNewContext(read('prospects.js')+';({reviewedJobs,tedRows})')
assert.equal(leads.tedRows([...both.ted,...both.ted]).length,1)
const job={url:'https://www.fl.ru/projects/123456/example.html',title:'Гражданство Армении',evidence:'Готов оплатить помощь',kind:'project',country:'RU',date:fixture.date,verifiedAt:fixture.date,end:fixture.tender.tenderPeriod.endDate,active:true}
assert.equal(leads.reviewedJobs([job,job],'armenia')[0].hot,true)
assert.equal(leads.reviewedJobs([{...job,evidence:'Как оформить?'}],'armenia').length,0)
assert.equal(calls,0)
assert.equal((await request(review,'x',true,true)).status,502)
assert.equal((await request(review,'x')).status,429)
assert.equal((await (await request(review,'y')).json()).ready,true)
assert.equal((await (await request({...review,signal:'declined'},'z')).json()).draft,'')
assert.equal(calls,3)
assert.equal((await request(review,'wrong')).status,502)
const abroad={...job,title:'Contract review',evidence:'Looking for legal help',url:'https://www.upwork.com/jobs/~123456',country:'US',requiresLicense:false,replyOnPlatform:true,budget:150,currency:'USD'}
assert.equal(leads.reviewedJobs([abroad,abroad],'contracts').length,1)
for(const delta of [{url:abroad.url+'?x'},{requiresLicense:true},{replyOnPlatform:false},{budget:0},{title:'Licensed contract lawyer'},{verifiedAt:'2000-01-01'}])assert.equal(leads.reviewedJobs([{...abroad,...delta}],'contracts').length,0)
export async function exercise({write,reopen,ui,team}){
for(const lang of ['ru','en']){
  const dest=lang==='en'?team:''
  const target=dest?'Synthetic team':'Personal'
  const nodes={},buttons=[{},{},{},{}],signal={value:'none'},draft={},record={querySelectorAll:()=>buttons,
    querySelector:k=>k==='select'?signal:k==='textarea'?draft:{},lastElementChild:{}}
  let picked=0
  const fields={hot:{},feed:{files:[],click(){picked++}},source:{value:'fl'},profile:{value:'law'},space:{add(){this.loaded=true},value:dest,selectedOptions:[{textContent:target}]}}
  const form={elements:fields,querySelector:()=>({})}
  const root={isConnected:true,querySelector:()=>form,children:[{},{},{append(){}}]}
  const el=k=>k==='#prospects'?root:nodes[k]??={classList:{toggle(){}},close(){},lastElementChild:{lastElementChild:{remove(){}}},querySelectorAll:()=>[]}
  let commits=0,consent=false,clock=Date.now()
  const TestDate=class extends Date{static now(){return clock}}
  const ctx=vm.createContext({crypto,lang,account:'synthetic',Date:TestDate,cloud:true,ready:true,busy:false,locale:()=>lang,NodeFilter:{SHOW_TEXT:4},
    Option:class{},window:{},scrollTo(){},document:{querySelector:el,body:el('body'),createElement:()=>record,documentElement:{},
      createTreeWalker:()=>({nextNode:()=>false})},confirm:()=>consent,boot(){},async persist(){commits++;await write(ctx.snapshot().rows[0]);ctx.baseline=ctx.snapshot()},
    supa:{rpc:async(_,{op,args})=>{
      if(op==='add'){commits++;assert.equal(args.team,dest)}
      return {data:await ui(op,args)}
    },functions:{invoke:async(_,v)=>({data:await (await request(v.body,lang)).json()})}}})
  for(const file of ['icons.js','i18n.js','prospects.js','app.js'])vm.runInContext(read(file),ctx)
  vm.runInContext('db={dark:false,goal:10,rows:[]};this.snapshot=()=>db',ctx)
  ctx.go(13)
  for(let i=0;i<100&&!fields.space.loaded;i++)await new Promise(resolve=>setTimeout(resolve,5))
  assert.ok(root.innerHTML.includes(lang==='ru'?'Найти клиентов':'Find prospects'))
  assert.ok(!root.innerHTML.includes('value="ted"')&&!root.innerHTML.includes('value="api"'))
  const invoke=ctx.supa.functions.invoke
  const submit=()=>form.onsubmit({preventDefault(){}})
  let sent, requests=0
  ctx.supa.functions.invoke=async(_,v)=>{requests++;sent=v.body;return {data:{jobs:[]}}}
  await Promise.all([submit(),submit()])
  assert.equal(requests,1)
  assert.equal(sent.source,'fl')
  fields.profile.value='armenia'
  form.onchange({target:fields.profile})
  await submit()
  assert.equal(requests,1) // same public feed for both filters
  assert.equal(sent.source,'fl')
  fields.source.value='ru'
  form.onchange({target:fields.source})
  await submit()
  assert.equal(picked,1)
  let pending
  form.requestSubmit=()=>{pending=submit()}
  fields.hot.onclick()
  await pending
  assert.equal(fields.source.value,'all')
  assert.equal(picked,1)
  assert.equal(sent.source,'all')
  assert.equal(sent.subset.join(','),'jobicy,fh-rss,freelancer-rss')
  for(const source of ['fh-rss','freelancer-rss']){
    fields.source.value=source
    await submit()
    assert.equal(requests,2)
  }
  fields.source.value='jobicy'
  await submit()
  fields.source.value='all'
  await submit()
  assert.equal(requests,2)
  clock+=61000
  for(const status of [401,403,429,502]){
    ctx.supa.functions.invoke=async()=>({error:{context:{status}}})
    await submit()
    assert.ok(root.children[1].textContent.includes(String(status)))
  }
  ctx.supa.functions.invoke=invoke
  fields.profile.value='law'
  fields.source.value='api' // retained adapter regression, hidden in UI
  form.onchange({target:fields.profile})
  await submit()
  assert.ok(record.innerHTML.includes('000001-2026'))
  buttons[0].onclick()
  assert.ok(draft.value.includes('Example'))
  await buttons[2].onclick()
  assert.equal(commits,0)
  consent=true
  await Promise.all([buttons[2].onclick(),buttons[2].onclick()])
  assert.equal(commits,1)
  const saved=dest?await ui('list',{team,kind:'Contacts'}):await reopen()
  assert.equal(saved.filter(r=>r.note.includes('000001-2026')&&r.note.includes('Hello Example')).length,1)
}
console.log('PASS prospects, RU/EN entry, consent, dedupe, provider denial, isolation of AI payload, no send')

}

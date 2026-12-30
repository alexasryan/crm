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
  assert.equal(sent.source,'jobicy')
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

{
 const owner='00000000-0000-4000-8000-000000000001',other=owner.slice(0,-1)+'2'
 const now=Math.floor(Date.now()/1000),future=new Date(Date.now()+86400000).toISOString()
 const marker='SyntheticPrivate'
 for(const source of ['freelancehunt','freelancer']){
  const hunt=source==='freelancehunt'
  let calls=0
  const cfg={PRISM_PROJECT_OWNER_ID:owner,PRISM_FH_ACCESS:'read-approved',PRISM_FREELANCER_ACCESS:'read-approved',PRISM_FH_TOKEN:marker,PRISM_FREELANCER_OAUTH:marker}
  async function probe({id=owner,team=null,allowed=true,active=true,status=200,action='search',confirmed=true}={}){
   return handle(new Request('https://example.org',{method:'POST',headers:{origin:'https://alexasryan.github.io',authorization:'Bearer synthetic'},body:JSON.stringify({action,team,source})}),
    k=>!active&&k.endsWith('ACCESS')?'':cfg[k],async(u,o)=>{
     if(u.endsWith('/auth/v1/user'))return Response.json({id,email_confirmed_at:confirmed?'today':null})
     if(u.endsWith('/rpc/reserve_prospect'))return Response.json(allowed)
     calls++
     assert.equal(o.method,'GET');assert.equal(o.redirect,'error')
     assert.equal(o.headers[hunt?'Authorization':'Freelancer-OAuth-V1'],hunt?'Bearer '+marker:marker)
     assert.ok(u.startsWith(hunt?'https://api.freelancehunt.com/v2/projects':'https://www.freelancer.com/api/projects/0.1/projects/active/?query=legal'))
     if(status!==200)return Response.json({detail:marker},{status})
     const data=[{}, {budget:null},{status:hunt?{id:21}:'closed'},{published_at:'2000-01-01',time_submitted:1},{expired_at:'2000-01-01',time_end:1},{description:'Licensed attorney only'},{type:'hourly',is_only_for_plus:true}].map((delta,i)=>{
       const id=123+i
       return hunt?{id,attributes:{name:'Contract review',description:marker,budget:{amount:200,currency:'UAH'},status:{id:11},published_at:fixture.date,expired_at:future,...delta},links:{self:{web:'https://freelancehunt.com/project/example/'+id+'.html'}}}:
        {id,title:'Contract review',description:marker,budget:{minimum:250},currency:{code:'USD'},status:'active',type:'fixed',time_submitted:now,time_end:now+86400,seo_url:'legal/example-'+id,...delta}
     })
     return Response.json(hunt?{data}:{status:'success',result:{projects:data}})
    })
  }
  assert.deepEqual((await (await probe({action:'sources',id:other})).json()).enabled,[])
  for(const params of [{id:other},{team:other},{active:false}])assert.equal((await probe(params)).status,403)
  assert.equal((await probe({confirmed:false})).status,401)
  assert.equal((await probe({allowed:false})).status,429)
  assert.equal(calls,0)
  const result=await (await probe()).json()
  assert.equal(result.jobs.length,1)
  assert.equal(result.jobs[0].title,'Contract review')
  assert.ok(!JSON.stringify(result).includes(marker))
  for(const status of [401,403,502,429]){
   const response=await (await probe({status})).json()
   assert.equal(response.errors[source],status)
   assert.ok(!JSON.stringify(response).includes(marker))
  }
  assert.equal(calls,5)
 }
 console.log('PASS private read adapters: owner, team and quota denial, stale, expired, budget, scope and redaction')
}

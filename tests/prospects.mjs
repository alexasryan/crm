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
assert.equal(lookup([{...fixture,tender:{...fixture.tender,title:'Armenian citizenship assistance'}}],'armenia').length,1)
assert.equal(lookup([fixture],'law',Date.now()+2*86400000).length,0)
const review={action:'qualify',profile:'law',signal:'call',match:'title',language:'ru',note:'DO_NOT_FORWARD'}
let calls=0
async function request(body,id,key=true,fail=false){
  return handle(new Request('https://example.org',{method:'POST',headers:{origin:'https://alexasryan.github.io',authorization:'Bearer synthetic'},body:JSON.stringify(body)}),
    k=>k==='PRISM_AI_FREE_APPROVED'?'yes':key?'synthetic':'',async(url,init)=>{
      if(String(url).endsWith('/auth/v1/user'))return Response.json({id,email_confirmed_at:'today'})
      if(String(url).startsWith('https://www.find-tender.service.gov.uk/'))return Response.json(feed)
      calls++
      assert.equal(url,'https://api.tokenrouter.com/v1/chat/completions')
      assert.equal(JSON.parse(init.body).model,'deepseek/deepseek-v4.1-flash-1214-free')
      assert.ok(!init.body.includes('DO_NOT_FORWARD'))
      if(fail)return new Response(null,{status:429})
      return Response.json({choices:[{message:{content:JSON.stringify({score:75,ready:true,reason:'test',draft:'hello'})}}]})
    })
}
assert.equal((await request(review,null)).status,401)
assert.equal((await request(review,'x',false)).status,503)
assert.equal((await request({action:'send'},'x')).status,400)
assert.equal((await request({...review,profile:'unknown'},'x')).status,400)
assert.equal(calls,0)
assert.equal((await request(review,'x',true,true)).status,502)
assert.equal((await request(review,'x')).status,429)
assert.equal((await (await request(review,'y')).json()).ready,true)
assert.equal((await (await request({...review,signal:'declined'},'z')).json()).draft,'')
assert.equal(calls,3)
for(const lang of ['ru','en']){
  const nodes={},buttons=[{},{},{},{}],signal={value:'none'},draft={},record={querySelectorAll:()=>buttons,
    querySelector:k=>k==='select'?signal:k==='textarea'?draft:{},lastElementChild:{}}
  const fields={feed:{files:[]},source:{value:'api'},profile:{value:'law'},space:{add(){},value:'',selectedOptions:[{textContent:'Personal'}]}}
  const form={elements:fields,querySelector:()=>({})}
  const root={isConnected:true,querySelector:()=>form,children:[{},{},{append(){}}]}
  const el=k=>k==='#prospects'?root:nodes[k]??={classList:{toggle(){}},close(){},lastElementChild:{lastElementChild:{remove(){}}},querySelectorAll:()=>[]}
  let commits=0,consent=false
  const ctx=vm.createContext({crypto,lang,cloud:true,ready:true,busy:false,locale:()=>lang,NodeFilter:{SHOW_TEXT:4},
    window:{},scrollTo(){},document:{querySelector:el,body:el('body'),createElement:()=>record,documentElement:{},
      createTreeWalker:()=>({nextNode:()=>false})},confirm:()=>consent,boot(){},persist(){commits++;ctx.baseline=ctx.snapshot()},
    supa:{rpc:async()=>({data:[]}),functions:{invoke:async(_,v)=>({data:await (await request(v.body,'u')).json()})}}})
  for(const file of ['icons.js','i18n.js','prospects.js','app.js'])vm.runInContext(read(file),ctx)
  vm.runInContext('db={dark:false,goal:10,rows:[]};this.snapshot=()=>db',ctx)
  ctx.go(13)
  assert.ok(root.innerHTML.includes(lang==='ru'?'Найти клиентов':'Find prospects'))
  await form.onsubmit({preventDefault(){}})
  assert.ok(record.innerHTML.includes('000001-2026'))
  buttons[0].onclick()
  assert.ok(draft.value.includes('Example'))
  await buttons[2].onclick()
  assert.equal(commits,0)
  consent=true
  await buttons[2].onclick()
  await buttons[2].onclick()
  assert.equal(commits,1)
  assert.ok(ctx.snapshot().rows[0].note.includes('000001-2026'))
}
console.log('PASS prospects, RU/EN entry, consent, dedupe, provider denial, isolation of AI payload, no send')

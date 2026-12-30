import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {telegram} from '../supabase/functions/prism-telegram/handler.mjs'
const key=crypto.randomUUID(),seen=new Set(),messages=[]
let calls=0,status=200
const fh='https://freelancehunt.com/en/project/example/234567.html',fr='https://www.freelancer.com/projects/legal/example'
function rss(url,category='Legal Services',title='Contract review',date=new Date().toUTCString()){
 const item='<item><title><![CDATA['+title+']]></title><category>'+category+'</category><link>'+url+'</link><pubDate>'+date+'</pubDate><description><![CDATA[<b>Synthetic private@example.org</b> Budget: $100]]></description></item>'
 return '<rss><channel>'+item+item+'</channel></rss>'
}
async function request(url,opt){
 if(url==='https://freelancehunt.com/en/projects.rss'||url==='https://www.freelancer.com/rss.xml'){
   assert.equal(opt.headers,undefined)
   return new Response(rss(url.includes('hunt')?fh:fr),{status})
 }
 if(url.endsWith('/bot_click')){
  const {p}=JSON.parse(opt.body)
  if(p.chat!=='1234')return Response.json(null)
  if(p.cmd==='deliver')return Response.json(p.chat)
  if(seen.has(p.id))return Response.json(null)
  seen.add(p.id)
  return Response.json({state:p.event===9?'limited':p.cmd})
 }
 if(url==='https://jobicy.com/api/jobs/status?ids=987')return Response.json({jobs:[{id:987,status:'active'}]})
 if(url==='https://jobicy.com/api/jobs?type=contract&tag=legal%2Cimmigration%2Ccitizenship%2Ccompliance%2Ccontract+drafting%2Clegal+research&count=100&order=match')return Response.json({jobs:[{id:987,jobTitle:'Contract review',jobTypeSlugs:['contract'],url:'https://jobicy.com/jobs/987-demo',pubDate:new Date().toISOString(),jobDescription:'One-off project budget: USD 400'}]},{status})
 if(url.startsWith('https://www.fl.ru/')){
   assert.equal(opt.headers,undefined)
   calls++
   const item='<item><title><![CDATA[Example]]></title><category>Юриспруденция</category><description><![CDATA[Ищу юриста, оплачу]]></description><link>https://www.fl.ru/projects/123456/test.html</link><pubDate>'+new Date().toUTCString()+'</pubDate></item>'
   return new Response('<rss><channel>'+item+item+'</channel></rss>',{status})
 }
 if(url.endsWith('sendMessage')){
  const m=JSON.parse(opt.body)
  assert.equal(m.chat_id,'1234')
  assert.equal(m.reply_markup.inline_keyboard.length,3)
  assert.ok(!m.text.includes('Example'))
  messages.push(m.text)
 }
 return Response.json({ok:true})
}
async function click(event,cmd,chat=1234,user=1234,type='private'){
 const res=await telegram(new Request('https://example.org/telegram',{method:'POST',headers:{'content-type':'application/json','x-telegram-bot-api-secret-token':createHmac('sha256',key).update('prism-telegram-webhook-v1').digest('hex')},body:JSON.stringify({update_id:event,callback_query:{id:String(event),data:cmd,from:{id:user,is_bot:false},message:{from:{is_bot:true},chat:{type,id:chat}}}})}),k=>k==='SUPABASE_URL'?'https://mock.invalid':key,request)
 assert.equal(res.status,204)
}
await click(1,'law',99,99)
await click(2,'law',1234,88)
await click(3,'law',1234,1234,'group')
assert.equal(calls,0)
await click(4,'law')
await click(4,'law')
assert.equal(messages.length,1)
assert.ok(messages[0].includes(fr)&&messages[0].includes(fh))
assert.ok(messages[0].includes('https://jobicy.com/jobs/987-demo'))
assert.equal(messages[0].split('123456').length,2)
await click(5,'armenia')
assert.match(messages.at(-1),/нет/)
status=403
await click(6,'law')
assert.match(messages.at(-1),/403/)
status=502
await click(7,'law')
assert.match(messages.at(-1),/недоступна/)
await click(8,'status')
await click(9,'law')
assert.equal(calls,4)
assert.match(messages.at(-1),/Лимит/)
console.log('PASS callback isolation, replay, dedupe, 403, errors, limits and status')

const {projects,contracts}=await import('../supabase/functions/_shared/projects.mjs')
const offer={id:123,jobTitle:'Legal research',jobTypeSlugs:['contract'],url:'https://jobicy.com/jobs/123-review',pubDate:new Date().toISOString(),jobDescription:'One-off project budget: USD 400'}
for(const jobTitle of ['Legal research','Contract review','Russian compliance','Armenian citizenship','гражданство Армении','Հայաստանի քաղաքացիություն'])
 assert.equal(contracts({jobs:[{...offer,jobTitle}]}).length,1)
for(const patch of [{expiryDate:'2020-01-01'},{expiryDate:'invalid'},{salaryPeriod:'yearly'},{jobTitle:'Licensed legal research'},{jobDescription:'Ongoing'},{jobTypeSlugs:['full-time']},{pubDate:'2020-01-01'},{url:'https://jobicy.com.example/jobs/x'}])
 assert.equal(contracts({jobs:[{...offer,...patch}]}).length,0)
const partial=await projects('all',async(u,o)=>{
 assert.equal(o.headers,undefined)
 if(u.endsWith('/status?ids=123'))return Response.json({jobs:[{id:123,status:'active'}]})
 return u.includes('jobicy')?Response.json({jobs:[offer,offer]}):new Response(null,{status:403})
})
assert.equal(partial.jobs.length,1)
assert.equal(partial.errors.fl,403)
console.log('PASS public contracts, paid intent, eligibility exclusions, isolated failure and dedupe')

assert.equal(partial.checked.jobicy,2)
for(const status of ['unknown','closed']){
 const r=await projects('jobicy',async u=>Response.json({jobs:u.includes('/status?')?[{id:123,status}]:[offer]}))
 assert.equal(r.jobs.length,0)
 assert.equal(r.checked.jobicy,1)
}
let retries=0
const throttled=async()=>{retries++;return new Response(null,{status:429,headers:{'retry-after':'120'}})}
for(let i=0;i<2;i++)assert.equal((await projects('jobicy',throttled)).errors.jobicy,429)
assert.equal(retries,1)

for(const [name,url] of [['fh-rss',fh],['freelancer-rss',fr]]){
 const result=await projects(name,async()=>new Response(rss(url)))
 assert.equal(result.checked[name],2)
 assert.equal(result.jobs.length,1)
 assert.equal(result.jobs[0].url,url)
 assert.ok(!JSON.stringify(result).includes('private@'))
 for(const xml of [rss(url+'?a'),rss(url.replace('https://','https://bad.')),rss(url,'Photography','Logo'),rss(url,'Legal Services','Licensed attorney'),rss(url,'Legal Services','Contract review','2000-01-01')]){
  assert.equal((await projects(name,async()=>new Response(xml))).jobs.length,0)
 }
}
const two=await projects('all',async u=>u.includes('hunt')?new Response(rss(fh)):new Response(null,{status:429}),['fh-rss','freelancer-rss'])
assert.equal(two.jobs.length,1)
assert.equal(two.errors['freelancer-rss'],429)
assert.deepEqual(Object.keys(two.checked),['fh-rss'])
console.log('PASS public legal RSS, isolated throttling, date, category, original, privacy and owner menu')

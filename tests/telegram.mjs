import {download} from '../supabase/functions/prism-telegram-file/handler.mjs'
import assert from 'node:assert/strict'
import {telegram} from '../supabase/functions/prism-telegram/handler.mjs'
import {createHmac} from 'node:crypto'
export async function checkTelegram(db,a,b){
 const query=async(sql,args=[])=>(await db.query(sql,args)).rows[0]?.v
 const as=async(role,id,cb)=>{
  await db.exec("set role "+role+";set request.uid='"+id+"'")
  try{return await cb()}finally{await db.exec("reset role")}
 }
 const settings=(id,op,url=null)=>as('authenticated',id,()=>query("select telegram_settings($1,$2) v",[op,url]))
 const worker=(op,payload)=>as('service_role',a,()=>query("select telegram_worker($1,$2::jsonb) v",[op,JSON.stringify(payload)]))
 await assert.rejects(as('authenticated',a,()=>query("select telegram_worker('next','{}')")))
 const secret=crypto.randomUUID(),dispatch=secret+secret
 const header=createHmac('sha256',secret).update('prism-telegram-webhook-v1').digest('hex')
 let direct=false
 const env=k=>({PRISM_TELEGRAM_DIRECT:direct?'1':'0',SUPABASE_SERVICE_ROLE_KEY:'fake',SUPABASE_URL:'https://synthetic.invalid',PRISM_TELEGRAM_BOT_TOKEN:secret,PRISM_TELEGRAM_DISPATCH_SECRET:dispatch})[k]
 let sends=0,throttle=false
 const mock=async(url,opt)=>{
   const input=JSON.parse(opt.body)
   if(url.startsWith('https://synthetic.invalid/'))return Response.json(await worker(input.op,input.payload))
   assert.equal(input.chat_id,'1234')
   assert.ok(!/Ready to hire|ExampleSender|600 EUR|8899/.test(input.text))
   sends++
   return throttle?Response.json({error_code:429},{status:429}):Response.json({ok:true})
 }
 const send=(code,token=header,type='private')=>telegram(new Request('https://mock.invalid/prism-telegram'+(code==='dispatch'?'/dispatch':''),{
  method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Bot-Api-Secret-Token':token,'x-prism-dispatch':token},
  body:JSON.stringify({update_id:123,message:{text:'/start '+code,chat:{id:1234,type},from:{id:1234,is_bot:false}}})
 }),env,mock)
 await assert.rejects(settings(a,'code'))
 await db.query('insert into prism.bot_route(person,intake) values($1,true)',[a])
 const old=(await settings(a,'code')).code
 await db.exec("update prism.tg_owner set expires=now()-interval '1 hour'")
 assert.equal((await send(old)).status,204)
 const code=(await settings(a,'code')).code
 assert.equal((await send(code,'wrong')).status,403)
 assert.equal((await send('dispatch','wrong')).status,403)
 await send(code,header,'group')
 await send('f'.repeat(32))
 assert.equal(sends,0)
 assert.equal((await send(code)).status,204)
 await send(code)
 assert.equal(sends,1)
 assert.equal((await settings(a,'status')).linked,true)
 await assert.rejects(settings(b,'status'))
 await assert.rejects(settings(b,'queue'))
 await assert.rejects(settings(a,'confirm','https://www.fl.ru/projects/1234567/example.html'))
 const date=Math.floor(Date.now()/1000)
 const paid='Оплачу помощь с гражданством Армении\n500 EUR\n'+new Date(Date.now()+86400000).toISOString().slice(0,16)+'Z'
 const intake=async(n,text,extra={})=>telegram(new Request('https://mock.invalid/prism-telegram',{method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Bot-Api-Secret-Token':header},
   body:JSON.stringify({update_id:n,message:{text,date,message_id:n,chat:{id:8899,type:'private'},from:{id:8899,is_bot:false,username:'ExampleSender'},...extra}})}),env,mock)
 const total=()=>query("select count(*)::int v from prism.tg_outbox where category<>'test'")
 assert.equal((await intake(1,'Срочно оплачу юридическую помощь\n100 EUR\n'+new Date(Date.now()+86400000).toISOString().slice(0,16)+'Z')).status,204)
 assert.equal(await total(),0)
 const gate=(who,chat,ticket=crypto.randomUUID(),wait=null)=>query("select public.public_ai_gate($1,$2,$3,$4) v",[who,chat,ticket,wait])
 await assert.rejects(as('authenticated',a,()=>gate(a,null)))
 await as('service_role',a,async()=>{
  assert.equal(await gate(b,null),null)
  assert.equal(await gate(a,'9999'),null)
  const ticket=crypto.randomUUID()
  assert.equal((await gate(a,'1234',ticket)).status,'ok')
  assert.equal((await gate(a,null)).status,'busy')
  await gate(a,null,ticket,new Date(Date.now()+60000).toISOString())
  assert.equal((await gate(a,null)).status,'limited')
 })
 // The singleton route masks unscoped updates in PGlite, which lacks safeupdate.
 const definition=await query("select pg_get_functiondef('prism.settings_v10(text,text)'::regprocedure) v")
 for(const value of [true,false]){
  assert.ok(definition.includes('update prism.bot_route set automatic='+value+' where person=owner_id;'))
 }
 for(const [action,expected] of [['auto_on',true],['auto_off',false],['auto_on',true]]){
  const status=await settings(a,action)
  assert.equal(status.automatic,expected)
  assert.equal(status.enabled,true)
  assert.equal(status.linked,true)
  await assert.rejects(settings(b,expected?'auto_off':'auto_on'),{code:'42501'})
  await assert.rejects(settings(b,'status'),{code:'42501'})
  assert.equal((await settings(a,'status')).automatic,expected)
 }
 const {cycle}=await import('../supabase/functions/prism-jobicy/handler.mjs')
 const cronEnv=k=>({PRISM_AI_OWNER_ID:a,PRISM_JOBICY_ENABLED:'yes',PRISM_TELEGRAM_DISPATCH_SECRET:dispatch,PRISM_TELEGRAM_BOT_TOKEN:secret,SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_ROLE_KEY:'fake'})[k]
 let fetched=0,alerts=0,batch=[123]
 const tick=async(stamp=Math.floor(Date.now()/1000),good=true)=>{
  const msg='prism-jobicy-v1:'+stamp+':'+crypto.randomUUID()
  const mac=createHmac('sha256',good?dispatch:'wrong').update(msg).digest('hex')
  return cycle(new Request('https://example.invalid',{method:'POST',body:msg+':'+mac}),cronEnv,async(url,opt)=>{
   if(url.endsWith('/jobicy_step')){
    const {person_id,op,nonce,ids=[],hot=[],wait_until=null}=JSON.parse(opt.body)
    const result=await as('service_role',a,()=>query("select public.jobicy_step($1,$2,$3,$4,$5,$6) v",[person_id,op,nonce,ids,hot,wait_until]))
    return Response.json(result)
   }
   if(url.startsWith('https://jobicy.com/api/jobs/status'))return Response.json({jobs:batch.map(id=>({id,status:'active'}))})
   if(url.startsWith('https://jobicy.com/api/jobs?')){
    fetched++
    return Response.json({jobs:batch.map(id=>({id,url:'https://jobicy.com/jobs/'+id+'-example',jobTypeSlugs:['contract'],pubDate:new Date().toISOString(),jobTitle:'Armenian citizenship',jobDescription:'Will pay for one-off project budget: USD 400 deadline: '+new Date(Date.now()+172800000).toISOString().slice(0,10)}))})
   }
   if(url.endsWith('sendMessage')){
    if(JSON.parse(opt.body).chat_id!=='1234')throw Error()
    alerts++
    return Response.json({ok:true})
   }
   throw Error()
  })
 }
 assert.equal((await tick(10)).status,403)
 assert.equal((await tick(undefined,false)).status,403)
 await db.query("insert into prism.jobicy_cycle(person,enabled) values($1,true)",[a])
 assert.equal(await as('authenticated',b,()=>query('select public.jobicy_status() v')),null)
 assert.equal((await as('authenticated',a,()=>query('select public.jobicy_status() v'))).enabled,true)
 await assert.rejects(as('authenticated',a,()=>query("select public.jobicy_step($1,'claim',gen_random_uuid()) v",[a])))
 assert.equal((await tick()).status,204)
 assert.equal(fetched,1);assert.equal(alerts,0)
 await tick();assert.equal(fetched,1)
 batch.push(124)
 const due=()=>db.query("update prism.jobicy_cycle set due=now() where person=$1",[a])
 await due();assert.equal((await tick()).status,204);assert.equal(alerts,1)
 await due();await tick();assert.equal(alerts,1)
 await settings(a,'auto_off')
 await due();await tick();assert.equal(fetched,3)
 await settings(a,'auto_on')
 console.log('PASS signed Jobicy tick, cold seed, hourly lock, one owner alert, replay and opt-out')
 console.log('PASS scoped auto_on/off, owner status and denied foreign changes')
 await intake(2,'Вопрос о гражданстве Армении')
 await intake(3,paid,{forward_origin:{}})
 await intake(4,paid,{date:date-3*86400})
 await intake(5,paid,{from:{id:8899,is_bot:false}})
 await intake(6,'',{document:{file_id:'Synthetic_ID',file_name:'x.html',file_size:3},caption:'Synthetic document'})
 assert.equal(await total(),0)
 const actual=paid.replace('500','600')
 assert.equal((await intake(7,actual)).status,204)
 assert.equal((await intake(7,actual)).status,204)
 await intake(8,actual)
 assert.equal(await total(),1)
 assert.equal((await settings(a,'queue')).entries.length,8)
 await intake(9,'Test')
 await intake(10,'Test')
 assert.equal((await intake(11,'Test')).status,429)
 assert.equal(sends,1)
 throttle=true
 for(let i=0;i<4;i++){
  await db.exec("update prism.tg_outbox set due=now()")
  assert.equal((await send('dispatch',dispatch)).status,204)
 }
 assert.equal(sends,4)
 assert.equal(await query("select state v from prism.tg_outbox where category='armenia'"),'failed')
 await db.exec("update prism.bot_intake set received=now()-interval '2 minutes'")
 const urgent='Срочно оплачу юридическую помощь\n9500 RUB\n'+new Date(Date.now()+86400000).toISOString().slice(0,16)+'Z'
 await intake(12,urgent)
 assert.equal(await total(),2)
 await settings(a,'auto_off')
 await send('dispatch',dispatch)
 assert.equal(sends,4)
 await intake(13,urgent.replace('9500','8000'))
 assert.equal(await total(),2)
 await settings(a,'auto_on')
 throttle=false
 direct=true
 await intake(14,urgent.replace('9500','7000'))
 assert.equal(sends,5)
 await intake(14,urgent.replace('9500','7000'))
 assert.equal(sends,5)
 direct=false
 await send('dispatch',dispatch)
 await send('dispatch',dispatch)
 assert.equal(sends,5)
 assert.equal(await query("select state v from prism.tg_outbox where event_key='inbox:14'"),'sent')
 await db.query("update auth.users set banned_until=now()+interval '1 hour' where id=$1",[a])
 await assert.rejects(settings(a,'queue'))
 assert.equal((await intake(15,'Wait for owner recovery')).status,503)
 await db.query("update auth.users set banned_until=null where id=$1",[a])
 const attachment=(actor,id,reserve)=>as('service_role',a,()=>query('select telegram_attachment($1,$2,$3) v',[actor,id,reserve]))
 await assert.rejects(attachment(b,6,true))
 await assert.rejects(as('authenticated',a,()=>query("select telegram_attachment(auth.uid(),6,true)")))
 const inbox=await settings(a,'queue')
 assert.ok(!JSON.stringify(inbox).includes('Synthetic_ID'))
 assert.equal(inbox.entries.find(x=>x.id==='6').attachment.label,'x.html')
 const callFile=async(actor,id,mode='normal')=>{
  const req=new Request('https://mock.invalid/file',{method:'POST',headers:{Origin:'https://alexasryan.github.io',Authorization:'Bearer synthetic'},body:JSON.stringify({id})})
  return download(req,k=>k==='SUPABASE_ANON_KEY'?'anon':env(k),async(url,opts)=>{
   if(url.endsWith('/auth/v1/user'))return Response.json({id:actor,email_confirmed_at:'ok'})
   if(url.endsWith('/rpc/telegram_attachment')){
    const p=JSON.parse(opts.body)
    try{return Response.json(await attachment(p.actor,p.request_no,p.reserve))}catch{return new Response(null,{status:403})}
   }
   assert.equal(opts.redirect,'error')
   if(url.endsWith('/getFile'))return Response.json({ok:true,result:{file_size:mode==='large'?21000000:3,file_path:mode==='path'?'../bad':'documents/file_1.html'}})
   assert.ok(url.endsWith('/documents/file_1.html'))
   return new Response(mode==='oversize'?'html':'abc',{headers:{'Content-Type':'text/html'}})
  })
 }
 assert.equal((await callFile(b,'6')).status,403)
 assert.equal((await callFile(a,'6?')).status,400)
 const file=await callFile(a,'6')
 assert.equal(file.status,200)
 assert.equal(file.headers.get('content-type'),'application/octet-stream')
 assert.match(file.headers.get('content-disposition'),/^attachment/)
 assert.match(file.headers.get('cache-control'),/no-store/)
 assert.equal(await file.text(),'abc')
 assert.equal((await callFile(a,'6')).status,429)
 for(const [mode,status] of [['large',413],['oversize',413],['path',410]]){
  await db.exec('update prism.bot_files set last_download=null')
  assert.equal((await callFile(a,'6',mode)).status,status)
 }
 await intake(16,'',{photo:[{file_id:'bad/url'}]})
 assert.equal((await callFile(a,'16')).status,403)
 await assert.rejects(settings(b,'forget_file','6'))
 await settings(a,'off')
 assert.equal((await callFile(a,'6')).status,403)
 await settings(a,'on')
 await settings(a,'forget_file','6')
 await intake(6,'',{document:{file_id:'Synthetic_ID'}})
 assert.equal((await callFile(a,'6')).status,403)
 const edit=async(event,message,extra={},sender=8899,stamp=date+1)=>telegram(new Request('https://mock.invalid/prism-telegram',{method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Bot-Api-Secret-Token':header},
   body:JSON.stringify({update_id:event,edited_message:{message_id:message,date,edit_date:stamp,chat:{id:sender,type:'private'},from:{id:sender,is_bot:false,username:'ExampleSender'},...extra}})}),env,mock)
 const entry=async id=>(await settings(a,'queue')).entries.find(x=>x.id===String(id))
 const document={file_id:'New_File_Ref',file_name:'changed.pdf',file_size:3}
 await db.exec("update prism.bot_intake set received=now()-interval '2 minutes'")
 assert.equal((await edit(101,6,{caption:'Changed',document})).status,204)
 assert.equal((await entry(6)).body,'Changed')
 assert.equal((await entry(6)).attachment,undefined)
 assert.equal((await callFile(a,'6')).status,403)
 await edit(101,6,{caption:'Replay',document})
 assert.equal((await entry(6)).body,'Changed')
 await edit(102,6,{caption:'Newer',document},8899,date+3)
 await edit(103,6,{caption:'Late',document},8899,date+2)
 assert.equal((await entry(6)).body,'Newer')
 assert.equal((await entry(6)).attachment,undefined)
 await edit(104,6,{caption:'Group',chat:{id:8899,type:'group'}})
 await edit(105,6,{text:'Bot',from:{id:8899,is_bot:true}})
 assert.equal((await entry(6)).body,'Newer')
 await edit(106,6,{text:'Other sender'},9991)
 assert.equal((await entry(106)).review,true)
 assert.equal((await entry(6)).body,'Newer')
 await assert.rejects(settings(b,'queue'))
 await settings(a,'auto_on')
 const initial=await total()
 await edit(107,80,{text:paid})
 assert.equal((await entry(107)).review,true)
 assert.equal((await entry(107)).category,null)
 await intake(80,urgent)
 assert.equal(await entry(80),undefined)
 await edit(108,80,{text:'Same second wins'})
 await edit(107,80,{text:paid})
 assert.equal((await entry(107)).body,'Same second wins')
 assert.equal((await entry(107)).review,true)
 assert.equal(await total(),initial)
 await intake(81,'',{document})
 await edit(109,81,{document:{...document,file_name:'v2.pdf',file_id:'Second_File_Ref'},caption:'v2'})
 assert.equal((await entry(81)).attachment.label,'v2.pdf')
 assert.equal((await entry(81)).body,'v2')
 assert.equal(JSON.stringify(await entry(81)).includes('Second_File_Ref'),false)
 await edit(110,81,{document,caption:'Protected',has_protected_content:true})
 assert.equal((await entry(81)).attachment,undefined)
 await intake(82,urgent.replace('9500','6600'))
 assert.equal(await total(),initial+1)
 await db.exec('begin')
 await edit(111,82,{text:paid})
 assert.equal((await entry(82)).category,null)
 await db.exec('rollback')
 assert.equal((await entry(82)).category,'law')
 await edit(111,82,{text:paid})
 assert.equal((await entry(82)).category,null)
 assert.equal(await query("select state v from prism.tg_outbox where event_key='inbox:82'"),'cancelled')
 await send('dispatch',dispatch)
 assert.equal(sends,5)
 await edit(112,82,{text:'/start '+code},8899,date+2)
 assert.equal((await entry(82)).body,'')
 assert.equal(sends,5)
 console.log('PASS edited Telegram text, media, missing originals, version order, tombstones, rollback and cancellation')
 const click=(event,chat='1234')=>as('service_role',a,()=>query("select bot_click($1::jsonb) v",[JSON.stringify({chat,event,cmd:'law',id:String(event).padStart(64,'0')})]))
 await db.exec("update prism.prospect_budget set uses=0,last_use=now()-interval '2 minutes' where operation='search'")
 assert.equal(await click(901,'9999'),null)
 assert.equal((await click(902)).state,'law')
 assert.equal(await click(902),null)
 assert.equal((await click(903)).state,'limited')
 await assert.rejects(as('authenticated',b,()=>query("select bot_click('{}')")))
 console.log('PASS private file authorization, size, path, replay, disable, forget and headers')
 await settings(a,'off')
 await assert.rejects(settings(a,'auto_on'))
 assert.equal((await settings(a,'unlink')).linked,false)
 await send(code)
 assert.equal(sends,5)
 console.log('PASS Telegram verified bind, expiration, replay, private-only, foreign identity, dedupe, capped retries, off and unlink')
}

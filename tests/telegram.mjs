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
 const env=k=>({SUPABASE_SERVICE_ROLE_KEY:'fake',SUPABASE_URL:'https://synthetic.invalid',PRISM_TELEGRAM_BOT_TOKEN:secret,PRISM_TELEGRAM_DISPATCH_SECRET:dispatch})[k]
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
 await settings(a,'auto_on')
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
 await intake(14,urgent.replace('9500','7000'))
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
 console.log('PASS private file authorization, size, path, replay, disable, forget and headers')
 await settings(a,'off')
 await assert.rejects(settings(a,'auto_on'))
 assert.equal((await settings(a,'unlink')).linked,false)
 await send(code)
 assert.equal(sends,5)
 console.log('PASS Telegram verified bind, expiration, replay, private-only, foreign identity, dedupe, capped retries, off and unlink')
}

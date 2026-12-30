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
   assert.ok(!input.text.includes('Ready to hire'))
   sends++
   return throttle?Response.json({error_code:429},{status:429}):Response.json({ok:true})
 }
 const send=(code,token=header,type='private')=>telegram(new Request('https://mock.invalid/prism-telegram'+(code==='dispatch'?'/dispatch':''),{
  method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Bot-Api-Secret-Token':token,'x-prism-dispatch':token},
  body:JSON.stringify({update_id:123,message:{text:'/start '+code,chat:{id:1234,type},from:{id:1234,is_bot:false}}})
 }),env,mock)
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
 assert.equal((await settings(b,'status')).linked,false)
 await send((await settings(b,'code')).code)
 assert.equal((await settings(b,'status')).linked,false)
 await db.exec("update prism.watch_settings set enabled=true")
 const original='https://www.fl.ru/projects/1234567/example.html'
 await assert.rejects(settings(b,'confirm',original))
 await assert.rejects(settings(a,'confirm','https://example.org'))
 await settings(a,'confirm',original)
 await assert.rejects(settings(a,'confirm',original))
 throttle=true
 for(let i=0;i<4;i++){
  await db.exec("update prism.tg_outbox set due=now()")
  assert.equal((await send('dispatch',dispatch)).status,204)
 }
 assert.equal(sends,4)
 assert.equal(await query("select state v from prism.tg_outbox where category='armenia'"),'failed')
 await settings(a,'off')
 await assert.rejects(settings(a,'confirm',original))
 assert.equal((await settings(a,'unlink')).linked,false)
 await send(code)
 assert.equal(sends,4)
 console.log('PASS Telegram verified bind, expiration, replay, private-only, foreign identity, dedupe, capped retries, off and unlink')
}

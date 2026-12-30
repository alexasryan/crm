import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {telegram} from '../supabase/functions/prism-telegram/handler.mjs'
const key=crypto.randomUUID(),seen=new Set(),messages=[]
let calls=0,status=200
async function request(url,opt){
 if(url.endsWith('/bot_click')){
  const {p}=JSON.parse(opt.body)
  if(p.chat!=='1234')return Response.json(null)
  if(p.cmd==='deliver')return Response.json(p.chat)
  if(seen.has(p.id))return Response.json(null)
  seen.add(p.id)
  return Response.json({state:p.event===9?'limited':p.cmd})
 }
 if(url.startsWith('https://www.fl.ru/')){
   assert.equal(opt.headers,undefined)
   calls++
   const item='<item><title><![CDATA[Example]]></title><category>Юриспруденция</category><description><![CDATA[Ищу юриста]]></description><link>https://www.fl.ru/projects/123456/test.html</link><pubDate>'+new Date().toUTCString()+'</pubDate></item>'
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

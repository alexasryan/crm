import {scorePublic} from '../_shared/public-ai.mjs'
import {projects} from '../_shared/projects.mjs'
const keys={inline_keyboard:[['Юридические заказы','law'],['Гражданство Армении','armenia'],['Статус поиска','status']].map(([text,callback_data])=>[{text,callback_data}])}
async function buttons(update,authorize,request,token,env){
 const c=update.callback_query,m=c?c.message:update.message,user=c?c.from:m?.from,chat=m?.chat?.id
 if(!Number.isSafeInteger(chat)||chat<=0||m.chat.type!=='private'||user?.id!==chat||user.is_bot!==false||
    !Number.isSafeInteger(update.update_id)||update.edited_message||m.forward_origin||
    (c&&(!c.id||m.from?.is_bot!==true||!['law','armenia','status'].includes(c.data))))return done(204)
 const p={cmd:c?c.data:'menu',chat:String(chat),event:update.update_id,id:hex(await crypto.subtle.digest('SHA-256',bytes(c?'callback:'+c.id:'menu:'+update.update_id)))}
 const state=await authorize(p)
 if(!state)return done(204)
 const post=(method,obj)=>request('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),headers:{'Content-Type':'application/json'},body:JSON.stringify(obj)})
 if(c)await post('answerCallbackQuery',{callback_query_id:c.id}).catch(()=>{})
 const labels={menu:'Выберите направление поиска на Freelancer.com (20), Freelancehunt (50), FL.ru и Jobicy (разовые контракты).',limited:'Лимит поиска. Интервал 60 секунд, до 10 запросов в день на человека и 50 на проект.',error:'Лента недоступна. Поиск не выполнен.',403:'FL.ru отказал в доступе (403). Поиск не выполнен.',empty:'Кандидатов в ленте нет (0).',ok:'Есть кандидаты для ручной проверки. Оплата и доступность не подтверждены.'}
 let result=state.state,links=''
 if(result==='status')labels.status='Последний ручной поиск: '+(labels[state.previous]||'нет результата')
 if(['law','armenia'].includes(result)){
  try{
   const {jobs,errors,checked}=await projects('all',request)
   for(const name of ['fl','jobicy','fh-rss','freelancer-rss'])links+='\n'+(name==='fl'?'FL.ru':name==='freelancer-rss'?'Freelancer.com':name==='fh-rss'?'Freelancehunt':'Jobicy')+' · '+(errors[name]||'проверено '+checked[name])
   links+='\nJobicy · первая страница, задержка 3 ч'
   if(Object.keys(errors).length===4)result='error'
   else{
    const found=new Map()
    for(const j of jobs){
      const am=/гражданств[аоуе] армении|armenian citizenship|citizenship of armenia|հայաստանի քաղաքացիություն/i.test(j.title+' '+j.evidence)
      if(am!==(result==='armenia')||j.url.length>320||/\d{8}/.test(j.url.split('/').pop())||/licensed attorney|bar admission|лицензи|статус адвоката/i.test(j.title+' '+j.evidence))continue
      found.set(j.url,(j.source==="fl"?"FL.ru":j.source==="freelancer-rss"?"Freelancer.com":j.source==="fh-rss"?"Freelancehunt":"Jobicy")+" · "+j.date.slice(0,10))
  
    }
    links+='\nНа проверку · '+found.size+' (до 5 ссылок)' 
    result=found.size?'ok':'empty'
    const entries=[...found]
    const first=[...new Map(entries.map(x=>[new URL(x[0]).hostname,x])).values()]
    entries.splice(0,entries.length,...first,...entries.filter(x=>!first.includes(x)))
    const selected=entries.slice(0,5).map(([url])=>jobs.find(j=>j.url===url))
    const ai=await scorePublic(selected,p.cmd,{verifiedBot:true,chat:p.chat},env,request)
    if(selected.length)links+='\nИИ · '+({ok:'оценка приоритета',off:'выключен',busy:'занят',limited:'лимит провайдера до '+ai.until,price:'тариф не подтверждён',unavailable:'недоступен',empty:'нет подходящих заявок'})[ai.status]
    for(const [url,date] of entries.slice(0,5)){
      const score=selected.find(j=>j.url===url)?.aiScore
      links+='\n'+date+(Number.isInteger(score)?' · ИИ '+score+'/100':'')+' · '+url
    }
   }
  }catch{result='error'}
 }
 if(await authorize({...p,cmd:'deliver',result})===p.chat)
   await post('sendMessage',{chat_id:p.chat,text:labels[result]+links+'\nhttps://alexasryan.github.io/crm/',reply_markup:keys,link_preview_options:{is_disabled:true}})
 return done(204)
}
// No free-text inference. Only a direct, complete paid request with a future UTC deadline.
function qualify(body){
  const match=/^(Оплачу помощь с гражданством Армении|Срочно оплачу юридическую помощь|I will pay for Armenian citizenship assistance|Urgent: I will pay for legal help)\n([1-9][0-9]{0,7}) (RUB|AMD|USD|EUR)\n(\d{4}-\d\d-\d\dT\d\d:\d\dZ)$/.exec(body.trim())
  if(!match||!Number.isFinite(Date.parse(match[4]))||new Date(match[4]).toISOString().slice(0,16)!==match[4].slice(0,16))return {}
  return {category:/Армении|Armenian/.test(match[1])?'armenia':'law',deadline:match[4]}
}
async function senderKey(token,id){
  const k=await crypto.subtle.importKey('raw',bytes(token),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  return hex(await crypto.subtle.sign('HMAC',k,bytes('prism-intake-v1:'+id)))
}
const bytes=s=>new TextEncoder().encode(s)
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('')
const done=status=>new Response(null,{status,headers:{'cache-control':'no-store'}})
async function valid(token,header){
  if(!token||!/^[a-f0-9]{64}$/.test(header||''))return false
  const key=await crypto.subtle.importKey('raw',bytes(token),{name:'HMAC',hash:'SHA-256'},false,['verify'])
  return crypto.subtle.verify('HMAC',key,Uint8Array.from(header.match(/../g),b=>parseInt(b,16)),bytes('prism-telegram-webhook-v1'))
}
async function read(req){
  if(!req.body||Number(req.headers.get('content-length'))>16384)throw Error()
  const reader=req.body.getReader(),buffer=new Uint8Array(16384)
  let length=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if(value.length+length>buffer.length){await reader.cancel();throw Error()}
    buffer.set(value,length);length+=value.length
  }
  return JSON.parse(new TextDecoder().decode(buffer.subarray(0,length)))
}
export async function telegram(req,env,request=fetch){
  if(req.method!=='POST')return done(405)
  const token=env('PRISM_TELEGRAM_BOT_TOKEN'),key=env('SUPABASE_SERVICE_ROLE_KEY')
  if(!token||!key||!env('SUPABASE_URL'))return done(503)
  const dispatch=new URL(req.url).pathname.endsWith('/dispatch')
  const secret=dispatch?env('PRISM_TELEGRAM_DISPATCH_SECRET'):null
  if(dispatch?(!secret||secret.length<40||req.headers.get('x-prism-dispatch')!==secret):
    !await valid(token,req.headers.get('x-telegram-bot-api-secret-token')))return done(403)
  if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return done(415)
  let update
  try{update=await read(req)}catch{return done(400)}
  async function rpc(op,payload){
    const r=await request(env('SUPABASE_URL')+'/rest/v1/rpc/'+(op==='buttons'?'bot_click':'telegram_worker'),{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
      headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key},body:JSON.stringify(op==='buttons'?{p:payload}:{op,payload})})
    if(!r.ok)throw Error()
    return r.status===204?null:r.json()
  }
  try{
    let payload={},direct=false
    if(!dispatch){
      if(update?.callback_query||/^\/(start|menu)(@KonturTriadaBot)?$/i.test(update?.message?.text||''))return await buttons(update,p=>rpc('buttons',p),request,token,env)
      const edited=update?.edited_message!=null
      if(edited&&update.message!=null)return done(400)
      const m=edited?update.edited_message:update?.message,id=m?.chat?.id
      if(!Number.isSafeInteger(update?.update_id)||!Number.isSafeInteger(id)||id<=0||m.chat.type!=='private'||
        m.from?.id!==id||m.from.is_bot!==false||m.sender_chat)return done(204)
      const code=!edited&&/^\/start ([a-f0-9]{32})$/.exec(m.text)?.[1]
      if(!code){
        let body=String(m.text??m.caption??'')
        const command=/^\/start(?:@\w+)?(?:\s|$)/i.test(body.trim())||/^\/(?:help|settings)$/.test(body.trim())
        if(command&&!edited)return done(204)
        if(command)body=''
        if(edited&&(!Number.isSafeInteger(m.edit_date)||m.edit_date<m.date||m.edit_date>Date.now()/1000+300))return done(400)
        if(!Number.isSafeInteger(m.message_id)||!Number.isSafeInteger(m.date)||body.length>4096)return done(400)
        const media=['animation','photo','document','voice','video','audio','contact','location','video_note','sticker'].find(k=>m[k])||(m.text?'text':'unsupported')
        const part=media==='photo'&&Array.isArray(m.photo)?m.photo.at(-1):m[media]
        const file=!command&&!m.has_protected_content&&typeof part?.file_id==='string'&&/^[\w-]{8,512}$/.test(part.file_id)?
          {ref:part.file_id,label:String(part.file_name||'').replace(/[\\/\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'_').slice(0,100),
            bytes:Number.isSafeInteger(part.file_size)&&part.file_size>0?part.file_size:null}:undefined
        const handle=/^[a-zA-Z][a-zA-Z0-9_]{4,31}$/.test(m.from.username||'')?m.from.username:null
        const intent=!edited&&!m.forward_origin&&!m.forward_date&&!m.via_bot&&!m.is_automatic_forward&&!m.reply_to_message&&media==='text'&&handle?qualify(body):{}
        const status=await rpc(edited?'edit':'receive',{edited:m.edit_date,command,update:update.update_id,message:m.message_id,published:m.date,
          chat:String(id),sender:await senderKey(token,id),handle,media,body,file,
          ...intent})
        // Only wake the existing owner outbox. Never derive a destination from the sender.
        direct=status==='stored'&&!!intent.category&&env('PRISM_TELEGRAM_DIRECT')==='1'
        if(!direct)return done(status==='limited'?429:['stored','duplicate','ignored'].includes(status)?204:503)
      }
      else if(m.forward_origin||m.forward_date||m.via_bot)return done(204)
      else payload={chat:String(id),digest:hex(await crypto.subtle.digest('SHA-256',bytes(code)))}
    }
    for(let i=0;i<(dispatch?4:1);i++){
      const item=await rpc(dispatch||direct?'next':'bind',payload)
      if(!item)break
      if(!/^[1-9]\d{0,15}$/.test(item.chat)||!item.claim)throw Error()
      const test=item.category==='test'
      if(!test&&(!['law','armenia'].includes(item.category)||!/^inbox:\d+$/.test(item.url)||!(Date.parse(item.deadline)>Date.now())||
        !(Date.parse(item.published)>=Date.now()-172800000&&Date.parse(item.published)<=Date.now())))throw Error()
      const text=(test?'Prism CRM · Уведомления подключены.':(item.category==='armenia'?'Гражданство Армении':'Срочный юридический заказ')+
         ' · Telegram · '+new Date(item.published).toISOString().slice(0,10)+'\nСрок UTC: '+new Date(item.deadline).toISOString().slice(0,16)+'\nЗаявка №'+item.url.slice(6))+'\nhttps://alexasryan.github.io/crm/#telegram'
      // Ambiguous network outcomes are not replayed. Retry only explicit throttling.
      let outcome='failed'
      try{
        const r=await request('https://api.telegram.org/bot'+token+'/sendMessage',{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'Content-Type':'application/json'},
          body:JSON.stringify({chat_id:item.chat,text,reply_markup:keys,link_preview_options:{is_disabled:true}})})
        const result=await r.json()
        if(r.ok&&result.ok===true)outcome='sent'
        else if(r.status===429&&result.error_code===429&&Number(result.parameters?.retry_after||0)<=300)outcome='retry'
      }catch{}
      await rpc('finish',{claim:item.claim,outcome})
      if(outcome!=='sent')break
    }
    return done(204)
  }catch{return done(503)}
}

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
    const r=await request(env('SUPABASE_URL')+'/rest/v1/rpc/telegram_worker',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
      headers:{'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key},body:JSON.stringify({op,payload})})
    if(!r.ok)throw Error()
    return r.status===204?null:r.json()
  }
  try{
    let payload={}
    if(!dispatch){
      const m=update?.message,id=m?.chat?.id
      if(!Number.isSafeInteger(update?.update_id)||!Number.isSafeInteger(id)||id<=0||m.chat.type!=='private'||
        m.from?.id!==id||m.from.is_bot!==false||m.forward_origin||m.sender_chat||typeof m.text!=='string')return done(204)
      const code=/^\/start ([a-f0-9]{32})$/.exec(m.text)?.[1]
      if(!code)return done(204)
      payload={chat:String(id),digest:hex(await crypto.subtle.digest('SHA-256',bytes(code)))}
    }
    for(let i=0;i<(dispatch?4:1);i++){
      const item=await rpc(dispatch?'next':'bind',payload)
      if(!item)break
      if(!/^[1-9]\d{0,15}$/.test(item.chat)||!item.claim)throw Error()
      const test=item.category==='test'
      if(!test&&(!['law','armenia'].includes(item.category)||!/^https:\/\/www\.fl\.ru\/projects\/\d{5,10}\/[a-z0-9_-]+\.html$/.test(item.url)||
        !(Date.parse(item.published)>=Date.now()-172800000&&Date.parse(item.published)<=Date.now())))throw Error()
      const text=(test?'Prism CRM · Уведомления подключены.':(item.category==='armenia'?'Гражданство Армении':'Срочный юридический заказ')+
        ' · FL.ru · '+new Date(item.published).toISOString().slice(0,10)+'\n'+item.url)+'\nhttps://alexasryan.github.io/crm/'
      // Ambiguous network outcomes are not replayed. Retry only explicit throttling.
      let outcome='failed'
      try{
        const r=await request('https://api.telegram.org/bot'+token+'/sendMessage',{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'Content-Type':'application/json'},
          body:JSON.stringify({chat_id:item.chat,text,link_preview_options:{is_disabled:true}})})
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

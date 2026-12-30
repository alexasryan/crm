import {projects} from '../_shared/projects.mjs'
import {scorePublic} from '../_shared/public-ai.mjs'
const bytes=s=>new TextEncoder().encode(s)
const done=status=>new Response(null,{status})
export async function cycle(req,env,request=fetch){
 if(req.method!=='POST')return done(405)
 if(Number(req.headers.get('content-length'))>160)return done(413)
 try{
  const key=env('PRISM_TELEGRAM_DISPATCH_SECRET')
  if(!key||key.length<40||env('PRISM_JOBICY_ENABLED')!=='yes')return done(403)
  const reader=req.body?.getReader()
  if(!reader)return done(403)
  let text=''
  while(true){
   const {done:end,value}=await reader.read()
   if(end)break
   if(text.length+value.length>160){await reader.cancel();return done(413)}
   text+=new TextDecoder().decode(value)
  }
  const match=/^(prism-jobicy-v1:(\d{10}):([0-9a-f-]{36})):([0-9a-f]{64})$/.exec(text)
  if(!match||Math.abs(Date.now()/1000-Number(match[2]))>30)return done(403)
  const h=await crypto.subtle.importKey('raw',bytes(key),{name:'HMAC',hash:'SHA-256'},false,['verify'])
  if(!await crypto.subtle.verify('HMAC',h,Uint8Array.from(match[4].match(/../g),x=>parseInt(x,16)),bytes(match[1])))return done(403)
  const owner=env('PRISM_AI_OWNER_ID'),service=env('SUPABASE_SERVICE_ROLE_KEY'),token=env('PRISM_TELEGRAM_BOT_TOKEN')
  if(!owner||!service||!token)return done(503)
  const step=async(op,data={})=>{
   const r=await request(env('SUPABASE_URL')+'/rest/v1/rpc/jobicy_step',{method:'POST',redirect:'error',signal:AbortSignal.timeout(1800),
    headers:{apikey:service,authorization:'Bearer '+service,'Content-Type':'application/json'},
    body:JSON.stringify({person_id:owner,op,nonce:match[3],...data})})
   if(!r.ok)throw Error()
   return r.json()
  }
  if(!await step('claim'))return done(204)
  const feed=await projects('jobicy',request)
  if(feed.errors.jobicy){
   await step('source_failed',{wait_until:feed.retryAt?new Date(feed.retryAt).toISOString():null})
   return done(503)
  }
  const now=Date.now()
  const hot=feed.jobs.filter(j=>j.explicitPay&&now-Date.parse(j.date)<=172800000&&Date.parse(j.deadline)>now&&
   (j.title==='Armenian citizenship'||Date.parse(j.deadline)-now<=172800000))
  const result=await step('commit',{ids:feed.jobs.map(j=>j.id),hot:hot.map(j=>j.id)})
  const fresh=hot.filter(j=>result?.fresh?.includes(j.id))
  if(!fresh.length)return done(204)
  const ai=await scorePublic(fresh,'all',{user:owner,team:null},env,request)
  const chat=await step('destination')
  if(!/^[1-9]\d{0,15}$/.test(chat))return done(204)
  let sent=false,wait_until=null
  try{
   const body='Jobicy · новые заявки на проверку: '+fresh.length+'\n'+fresh.slice(0,5).map(j=>j.title+' · '+j.date.slice(0,10)+' · '+j.evidence+
     (Number.isInteger(j.aiScore)?' · ИИ '+j.aiScore+'/100':'')+'\n'+j.url).join('\n')+
     (ai.status==='ok'?'':'\nИИ недоступен')+'\nhttps://alexasryan.github.io/crm/'
   const response=await request('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',redirect:'error',signal:AbortSignal.timeout(3500),
    headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:body,link_preview_options:{is_disabled:true}})})
   const data=await response.json()
   sent=response.ok&&data.ok===true
   if(response.status===429&&Number.isSafeInteger(data.parameters?.retry_after))wait_until=new Date(Date.now()+1000*data.parameters.retry_after).toISOString()
  }catch{}
  await step(sent?'sent':'send_failed',{wait_until})
  return done(sent?204:503)
 }catch{return done(503)}
}

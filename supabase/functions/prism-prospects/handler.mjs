import {projects} from '../_shared/projects.mjs'
async function searchTed(request){
  const day=offset=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10).replaceAll('-','')
  const query='classification-cpv = 79100000 AND notice-type = cn-standard AND deadline-receipt-tender-date-lot >= '+day(1)+' AND publication-date >= '+day(-29)
  const res=await request('https://api.ted.europa.eu/v3/notices/search',{
    method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(15000),
    body:JSON.stringify({query,scope:'ACTIVE',page:1,limit:100,fields:['publication-number','publication-date','buyer-name','buyer-country','notice-title','deadline-receipt-tender-date-lot','deadline-receipt-tender-time-lot','classification-cpv','notice-type']})
  })
  if(!res.ok)throw Error()
  const {notices,totalNoticeCount}=await res.json()
  if(!Array.isArray(notices)||notices.length>100)throw Error()
  const ted=[]
  for(const n of notices){
    const id=n['publication-number'],date=n['publication-date']?.slice(0,10)
    const name=Object.values(n['buyer-name']||{}).flat()[0],title=n['notice-title']?.eng
    const cpv=n['classification-cpv']?.find(c=>/^791\d{5}$/.test(c))
    const country=n['buyer-country']?.[0]
    if(!/^\d{1,8}-\d{4}$/.test(id)||!cpv||!date||!title||!name||!/^[A-Z]{3}$/.test(country)||n['notice-type']!=='cn-standard')continue
    const dates=n['deadline-receipt-tender-date-lot'],times=n['deadline-receipt-tender-time-lot']
    if(!Array.isArray(dates)||!Array.isArray(times)||dates.length!==times.length)continue
    const ends=dates.map((d,i)=>Date.parse(d.slice(0,10)+'T'+times[i])).filter(ms=>ms>Date.now())
    if(ends.length)ted.push({id,date,country,cpv,name:name.slice(0,100),title:title.slice(0,250),end:new Date(Math.min(...ends)).toISOString()})
  }
  return {ted,more:totalNoticeCount>notices.length}
}
const endpoint='https://api.tokenrouter.com/v1/chat/completions'
const model='deepseek/deepseek-v4.1-flash-1214-free'
// Only accept the reviewed zero base ratio and its output multiplier.
function zeroRate(p){
  if(p?.success!==true||!Array.isArray(p.data))return false
  const rows=p.data.filter(x=>x.model_name===model)
  const r=rows[0]
  return rows.length===1 && r.quota_type===0 && r.model_price===0 && r.model_ratio===0 &&
    r.completion_ratio===1 && r.completion_ratio_configured===false &&
    r.supported_endpoint_types.includes('openai') &&
    Object.keys(r).every(k=>["model_name","icon","tags","vendor_id","quota_type","model_ratio","model_price","owner_by","completion_ratio","enable_groups","supported_endpoint_types","completion_ratio_configured"].includes(k)) &&
    [p.candidates_pricing,p.tiered_pricing,p.video_generation_pricing].every(x=>
      x && typeof x==='object' && !Array.isArray(x) && !JSON.stringify(x).includes(model))
}
// Deploy with gateway JWT verification. Check the caller with Auth too.
const origin='https://alexasryan.github.io'
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Cache-Control':'no-store'}
const reply=(body,status=200)=>Response.json(body,{headers,status})
export async function handle(req,env,request=fetch){
  if(req.headers.get('origin')!==origin)return reply({},403)
  if(req.method==='OPTIONS')return new Response(null,{headers})
  if(req.method!=='POST')return reply({},405)
  const authorization=req.headers.get('authorization')
  if(!authorization?.startsWith('Bearer '))return reply({},401)
  try{
    const user=await request(env('SUPABASE_URL')+'/auth/v1/user',{headers:{authorization,apikey:env('SUPABASE_ANON_KEY')},redirect:'error',signal:AbortSignal.timeout(5000)})
    const caller=user.ok && await user.json()
    if(!caller.id||!caller.email_confirmed_at)return reply({},401)
    const {action,profile,signal,match,language,team=null,source="api"}=await req.json()
    if(team!==null && (typeof team!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(team)))return reply({},400)
    const personal=team===null&&caller.id===env('PRISM_PROJECT_OWNER_ID')&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(caller.id)
    const enabled=personal?Object.keys(markets).filter(k=>env(markets[k].approval)==='read-approved'&&!!env(markets[k].secret)):[]
    if(action==='sources')return reply({enabled})
    if(action==='search'&&Object.hasOwn(markets,source)&&!enabled.includes(source))return reply({},403)
    async function reserve(){
      const check=await request(env('SUPABASE_URL')+'/rest/v1/rpc/reserve_prospect',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
        headers:{authorization,apikey:env('SUPABASE_ANON_KEY'),'Content-Type':'application/json'},
        body:JSON.stringify({operation_name:action,destination:team})})
      if(!check.ok)return reply({},403)
      if(await check.json()!==true)return reply({},429)
    }
    if(action==='qualify'){
      const key=env('PRISM_AI_API_KEY')
      if(!key || env('PRISM_AI_FREE_APPROVED')!=='yes')return reply({error:'ai_off'},503)
      // Closed vocabulary only. Never forward CRM text, names, IDs or raw replies.
      if(!['law','armenia'].includes(profile)||!['none','call','price','declined','unclear'].includes(signal)||
        !['title','description'].includes(match)||!['ru','en'].includes(language))return reply({},400)
      const blocked=await reserve()
      if(blocked)return blocked
      const rates=await request('https://api.tokenrouter.com/api/pricing',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)})
      if(!rates.ok||!zeroRate(await rates.json()))return reply({error:'rate_unverified'},503)
      const response=await request(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
        body:JSON.stringify({model,max_tokens:900,messages:[
          {role:'system',content:'Review a live UK tender. law means legal services, armenia means Armenian citizenship assistance. Only evidence is a keyword in title or description and a user-selected reply signal. In requested language explain fit, uncertainty and whether to involve a manager. Never infer a private need, promise results or suggest bypassing procurement. For declined recommend no contact. Return only JSON with score (integer 0-100), reason (short string), ready (boolean only true on explicit call request), draft (short English message for official tender channel, empty if declined).'},
          {role:'user',content:JSON.stringify({profile,signal,match,language})}
        ]})})
      if(!response.ok)throw Error()
      const result=await response.json()
      if(result.model!==model)throw Error()
      const {score,reason,ready,draft}=JSON.parse(result.choices[0].message.content)
      if(!Number.isInteger(score)||score<0||score>100||typeof reason!=='string'||typeof ready!=='boolean'||typeof draft!=='string')throw Error()
      return reply({score,reason:reason.slice(0,500),ready:ready&&signal==='call',draft:signal==='declined'?'':draft.slice(0,700)})
    }
    if(action!=='search')return reply({},400)
    const blocked=await reserve()
    if(blocked)return blocked
    if(enabled.includes(source)||source==='all'&&enabled.length){
      const selected=source==='all'?enabled:[source]
      const [result,...extra]=await Promise.all([
        source==='all'?projects(source,request):{jobs:[],checked:{},errors:{}},
        ...selected.map(k=>readMarket(k,env,request))
      ])
      for(const part of extra){
        if(part.error)result.errors[part.source]=part.error
        else {result.checked[part.source]=part.checked;result.jobs.push(...part.jobs)}
      }
      return reply(result)
    }
    if(['all','fl','jobicy'].includes(source))return reply(await projects(source,request))
    if(!['api','ted','both'].includes(source)||profile==='armenia')return reply({},400)
    async function uk(){
    const url=new URL('https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages')
    url.searchParams.set('updatedFrom',new Date(Date.now()-7*86400000).toISOString().slice(0,19))
    url.searchParams.set('stages','tender')
    url.searchParams.set('limit','100')
    const res=await request(url,{redirect:'error',signal:AbortSignal.timeout(10000)})
    if(!res.ok)throw Error()
    const {releases,links}=await res.json()
    if(!Array.isArray(releases)||releases.length>100)throw Error()
    return {more:Boolean(links?.next),releases:releases.map(({id,date,tag,buyer,tender:t})=>({id,date,tag,buyer:{name:buyer?.name},
      tender:{title:t?.title,status:t?.status,tenderPeriod:{endDate:t?.tenderPeriod?.endDate},description:String(t?.description||'').slice(0,4000)}}))}
    }
    const names=source==='both'?['api','ted']:[source]
    const results=await Promise.allSettled(names.map(s=>s==='ted'?searchTed(request):uk()))
    const data={releases:[],ted:[],failed:[],more:false}
    results.forEach((r,i)=>{
      if(r.status==='rejected')data.failed.push(names[i])
      else Object.assign(data,r.value,{more:data.more||r.value.more})
    })
    if(data.failed.length===names.length)throw Error()
    return reply(data)
  }catch{return reply({error:'unavailable'},502)}
}

// No user-controlled URLs, filters, authorization headers, or employer data.
const markets={
 freelancehunt:{approval:'PRISM_FH_ACCESS',secret:'PRISM_FH_TOKEN',url:'https://api.freelancehunt.com/v2/projects'},
 freelancer:{approval:'PRISM_FREELANCER_ACCESS',secret:'PRISM_FREELANCER_OAUTH',url:'https://www.freelancer.com/api/projects/0.1/projects/active/?query=legal&limit=20&offset=0'}
}
const backoff=new Map()
async function readMarket(source,env,request){
 const cfg=markets[source],hunt=source==='freelancehunt'
 if(backoff.get(source)>Date.now())return {source,error:429}
 try{
  const key=env(cfg.secret)
  if(!key||/\s/.test(key))return {source,error:401}
  const r=await request(cfg.url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(6000),
   headers:hunt?{Authorization:'Bearer '+key,Accept:'application/json'}:{'Freelancer-OAuth-V1':key,Accept:'application/json'}})
  if(r.status===429){
   const wait=r.headers.get('retry-after')
   backoff.set(source,Math.max(Date.now()+60000,(/^\d+$/.test(wait)?Date.now()+Number(wait)*1000:Date.parse(wait))||0))
  }
  if(!r.ok)return {source,error:[401,403,429].includes(r.status)?r.status:502}
  const reader=r.body.getReader(),decoder=new TextDecoder()
  let raw='',size=0
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   if((size+=value.length)>1500000){await reader.cancel();throw Error()}
   raw+=decoder.decode(value,{stream:true})
  }
  const json=JSON.parse(raw+decoder.decode())
  const rows=hunt?json.data:json.result?.projects
  if(!Array.isArray(rows)||rows.length>100||!hunt&&json.status!=='success')throw Error()
  const jobs=new Map(),now=Date.now()
  for(const row of rows){
   const x=hunt?row.attributes:row
   if(!x||!Number.isSafeInteger(row.id)||row.id<=0||!x.status)throw Error()
   if(hunt?(!Number.isInteger(x.status.id)||!('published_at' in x)||!('expired_at' in x)):
      (typeof x.status!=='string'||!('time_submitted' in x)||!('time_end' in x)))throw Error()
   if(hunt?(x.status.id!==11||x.is_only_for_plus||x.is_hidden):
      (x.status!=='active'||x.type!=='fixed'||x.deleted||x.is_private||x.is_contest||x.is_local||x.award_status==='awarded'))continue
   const time=hunt?Date.parse(x.published_at):x.time_submitted*1000
   const expiry=hunt?Date.parse(x.expired_at):x.time_end*1000
   if(!Number.isFinite(time)||time>now||now-time>=604800000||!Number.isFinite(expiry)||expiry<=now)continue
   const budget=hunt?x.budget?.amount:x.budget?.minimum,unit=hunt?x.budget?.currency:x.currency?.code
   if(!Number.isFinite(budget)||budget<=0||budget>1e8||!['USD','EUR','GBP','UAH','AMD','PLN','CAD','AUD','INR','RUB'].includes(unit))continue
   const url=hunt?row.links?.self?.web:'https://www.freelancer.com/projects/'+x.seo_url
   if(!url||!hunt&&typeof x.seo_url!=='string')throw Error()
   if(typeof url!=='string'||url.length>230||/\d{8}/.test(url.split('/').at(-2)))continue
   if(hunt?(!/^https:\/\/freelancehunt\.com\/(?:ua\/|en\/|pl\/)?project\/[a-z0-9_-]+\/\d+\.html$/.test(url)||!url.endsWith('/'+row.id+'.html')):
     !/^https:\/\/www\.freelancer\.com\/projects\/[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(url))continue
   const body=hunt?x.description:(x.description||x.preview_description)
   if(typeof body!=='string'||!body.trim())continue
   if(/@|https?:|\d[\d ()+-]{8}|\b(?:private|confidential|nda)\b/i.test(body))continue
   const s=String(hunt?x.name:x.title)+' '+body
   if(/licensed|licen[cs]e required|bar admission|admitted to|solicitor|attorney|local counsel|certified|адвокат|лицензи|ліцензі|լիցենզի|штат|вакан|депозит|full.time|part.time|ongoing|recurring|deposit|unpaid|hourly|pro bono|salary|weekly|monthly|subscription|permanent/i.test(s))continue
   const title=[
    ['Armenian citizenship',/armenian citizenship|citizenship of armenia|гражданств[аоуе] армении|громадянств[ао] вірменії|հայաստանի քաղաքացիություն/i],
    ['Russian compliance',/russian (law|compliance)|российск.{0,5} прав|комплаенс|ՌԴ օրենսդրություն/i],
    ['Legal research',/legal research|правов.{0,6} исследован|правов.{0,6} досліджен|իրավական հետազոտ/i],
    ['Contract review',/contract (drafting|review)|(?:draft|review)(?:ing)? (?:a |the )?(?:contract|agreement)|договор|договір|պայմանագիր/i]
   ].find(([,pattern])=>pattern.test(s))?.[0]
   if(!title)continue
   jobs.set(url,{source,url,title,date:new Date(time).toISOString(),expires:new Date(expiry).toISOString(),
     evidence:(hunt?'':'≥ ')+budget+' '+unit+' · '+new Date(expiry).toISOString().slice(0,10)})
  }
  return {source,checked:rows.length,jobs:[...jobs.values()]}
 }catch{return {source,error:502}}
}

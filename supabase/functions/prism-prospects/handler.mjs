// Fixed public legal-project RSS. Project status and fees require on-platform verification.
const flFeed='https://www.fl.ru/rss/?subcategory=120&category=13'
function parseJobs(xml,now=Date.now()){
  if(xml.length>1000000||!xml.includes('<rss')||!xml.includes('</rss>')||/<!DOCTYPE/i.test(xml))throw Error()
  const jobs=[]
  for(const chunk of xml.split('<item>').slice(1,101)){
    const get=key=>chunk.split('<'+key+'>')[1]?.split('</'+key+'>')[0]?.replace(/^<!\[CDATA\[|\]\]>$/g,'').trim()||''
    const url=get('link'),title=get('title'),date=get('pubDate'),evidence=get('description')
    if(!/^https:\/\/www\.fl\.ru\/projects\/\d{5,10}\/[a-z0-9_-]+\.html$/.test(url)||
      !get('category').includes('Юриспруденция')||!(Date.parse(date)<=now&&now-Date.parse(date)<7*86400000)||
      !title||!evidence||/https?:|@|\d[\d ()-]{8}|ваканси|депозит|подписк|бесплат|зарплат|штат|предлагаю|платный доступ/i.test(title+evidence))continue
    const intent=/ищу|нужен|нужна|требуется|оплачу|готов[аы]? (нанять|оплатить)|looking for|will pay|փնտրում եմ/i.test(evidence)
    if(!intent)continue
    jobs.push({url,title:title.slice(0,120),date:new Date(date).toISOString(),evidence:evidence.slice(0,400)})
  }
  return jobs
}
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
  return rows.length===1 && Array.isArray(r.enable_groups)&&r.enable_groups.includes('default') && r.quota_type===0 && r.model_price===0 && r.model_ratio===0 &&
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
    const {action,profile,signal,match,language,timing='unknown',budget='unknown',team=null,source="api"}=await req.json()
    if(team!==null && (typeof team!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(team)))return reply({},400)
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
      if(!['law','armenia','contracts','research','compliance'].includes(profile)||!['soon','later','unknown'].includes(timing)||!['listed','unknown'].includes(budget)||!['none','call','price','declined','unclear'].includes(signal)||
        !['title','description'].includes(match)||!['ru','en'].includes(language))return reply({},400)
      const blocked=await reserve()
      if(blocked)return blocked
      const rates=await request('https://api.tokenrouter.com/api/pricing',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)})
      if(!rates.ok||!zeroRate(await rates.json()))return reply({error:'rate_unverified'},503)
      const response=await request(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
        body:JSON.stringify({model,max_tokens:900,messages:[
          {role:'system',content:'Assess freelance project fit from anonymized categorical signals only. compliance means Russian law. Armenia means Armenian citizenship service. soon means deadline within 24h, listed budget does not prove payment. Explain uncertainty, urgency and qualification checks in requested language. No invented facts or eligibility promises. JSON only with score integer 0-100, reason short string, ready boolean true only on explicit call request, draft short neutral platform-only question or empty if declined.'},
          {role:'user',content:JSON.stringify({profile,signal,match,language,timing,budget})}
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
    if(source==='fl'){
      const r=await request(flFeed,{redirect:'error',signal:AbortSignal.timeout(8000)})
      if(!r.ok)throw Error()
      return reply({jobs:parseJobs(await r.text())})
    }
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

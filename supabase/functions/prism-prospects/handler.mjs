import {scorePublic} from '../_shared/public-ai.mjs'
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
    const {action,profile,signal,match,language,team=null,source="api",subset}=await req.json()
    if(team!==null && (typeof team!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(team)))return reply({},400)
    async function reserve(){
      const check=await request(env('SUPABASE_URL')+'/rest/v1/rpc/reserve_prospect',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
        headers:{authorization,apikey:env('SUPABASE_ANON_KEY'),'Content-Type':'application/json'},
        body:JSON.stringify({operation_name:action,destination:team})})
      if(!check.ok)return reply({},403)
      if(await check.json()!==true)return reply({},429)
    }
    if(action!=='search')return reply({},400)
    const blocked=await reserve()
    if(blocked)return blocked
    if(['all','fl','jobicy','fh-rss','freelancer-rss'].includes(source)){
      const feed=await projects(source,request,subset)
      feed.ai=await scorePublic(feed.jobs,profile,{user:caller.id,team},env,request)
      return reply(feed)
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

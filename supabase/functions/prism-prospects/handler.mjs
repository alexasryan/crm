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
    const {action,profile,signal,match,language,team=null}=await req.json()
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
    const url=new URL('https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages')
    url.searchParams.set('updatedFrom',new Date(Date.now()-7*86400000).toISOString().slice(0,19))
    url.searchParams.set('stages','tender')
    url.searchParams.set('limit','100')
    const res=await request(url,{redirect:'error',signal:AbortSignal.timeout(10000)})
    if(!res.ok)throw Error()
    const {releases,links}=await res.json()
    if(!Array.isArray(releases)||releases.length>100)throw Error()
    return reply({more:Boolean(links?.next),releases:releases.map(({id,date,tag,buyer,tender:t})=>({id,date,tag,buyer:{name:buyer?.name},
      tender:{title:t?.title,status:t?.status,tenderPeriod:{endDate:t?.tenderPeriod?.endDate},description:String(t?.description||'').slice(0,4000)}}))})
  }catch{return reply({error:'unavailable'},502)}
}

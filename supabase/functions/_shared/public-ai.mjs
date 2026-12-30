const endpoint='https://api.tokenrouter.com/v1/chat/completions'
const model='deepseek/deepseek-v4.1-flash-1214-free'
// Only accept the reviewed zero base ratio and its output multiplier.
function zeroRate(p){
  if(p?.success!==true||!Array.isArray(p.data))return false
  const rows=p.data.filter(x=>x.model_name===model)
  const r=rows[0]
  return rows.length===1 && r.quota_type===0 && r.model_price===0 && r.model_ratio===0 &&
    r.completion_ratio===1 && r.completion_ratio_configured===false &&
    Array.isArray(r.enable_groups)&&r.enable_groups.includes('default')&&Array.isArray(r.supported_endpoint_types)&&r.supported_endpoint_types.includes('openai') &&
    Object.keys(r).every(k=>["model_name","icon","tags","vendor_id","quota_type","model_ratio","model_price","owner_by","completion_ratio","enable_groups","supported_endpoint_types","completion_ratio_configured"].includes(k)) &&
    [p.candidates_pricing,p.tiered_pricing,p.video_generation_pricing].every(x=>
      x && typeof x==='object' && !Array.isArray(x) && !JSON.stringify(x).includes(model))
}

function signals(job,now){
 const time=Date.parse(job.date)
 if(!(time<=now&&now-time<604800000)||job.expires&&!(Date.parse(job.expires)>now))return null
 const s=job.title+' '+job.evidence
 const category=/гражданств[аоуе] армении|armenian citizenship|citizenship of armenia|հայաստանի քաղաքացիություն/i.test(s)?'citizenship':
 /russian (law|compliance)|комплаенс|152-фз/i.test(s)?'compliance':
 /contract|agreement|договор|պայմանագիր/i.test(s)?'contract':
 /legal research|правов.{0,6} исследован|իրավական հետազոտ/i.test(s)?'research':'legal'
 return {category,age:now-time<172800000?'recent':'older',
  budget:/\b(?:USD|EUR|GBP|RUB|AMD)\s*[1-9]|[1-9]\d*\s*(?:руб|₽|USD|EUR|AMD)/i.test(s)?'listed':'unknown',
  intent:/will pay|оплачу|готов[аы]? оплатить|պատրաստ եմ վճարել/i.test(s)?'payment':'project',
  deadline:job.expires?(Date.parse(job.expires)-now<86400000?'soon':'later'):'unknown',license:'unverified'}
}
export async function scorePublic(jobs,profile,identity,env,request){
 try{
  const owner=env('PRISM_AI_OWNER_ID')
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(owner||'')||
     !(identity.chat?identity.verifiedBot===true:identity.user===owner&&identity.team===null))return {status:'off'}
  const now=Date.now(),batch=[],seen=new Set()
  for(const job of jobs){
   const info=signals(job,now)
   if(!info||seen.has(job.url)||profile!=='all'&&(profile==='law'?info.category==='citizenship':info.category!==(profile==='armenia'?'citizenship':profile==='contracts'?'contract':profile)))continue
   seen.add(job.url);batch.push({job,info})
   if(batch.length===8)break
  }
  if(!batch.length)return {status:'empty'}
  if(env('PRISM_AI_FREE_APPROVED')!=='yes')return {status:'off'}
  const key=env('PRISM_AI_API_KEY'),service=env('SUPABASE_SERVICE_ROLE_KEY')
  if(!key||!service)return {status:'off'}
  const ticket=crypto.randomUUID()
  const gate=async(wait_until=null)=>{
   const r=await request(env('SUPABASE_URL')+'/rest/v1/rpc/public_ai_gate',{method:'POST',redirect:'error',signal:AbortSignal.timeout(2000),
    headers:{apikey:service,authorization:'Bearer '+service,'Content-Type':'application/json'},
    body:JSON.stringify({owner_id:owner,chat_id:identity.chat||null,ticket,wait_until})})
   if(!r.ok)throw Error()
   return r.json()
  }
  const lock=await gate()
  if(lock?.status==='limited')return {status:'limited',until:lock.until}
  if(lock?.status!=='ok')return {status:lock?.status==='busy'?'busy':'off'}
  async function limited(r){
   const value=r.headers.get('retry-after')
   const time=/^\d+$/.test(value)?Date.now()+Number(value)*1000:Date.parse(value)
   const until=new Date(Number.isFinite(time)&&time>Date.now()?time:Date.now()+60000).toISOString()
   await gate(until)
   return {status:'limited',until}
  }
  const rates=await request('https://api.tokenrouter.com/api/pricing',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(3000)})
  if(rates.status===429)return await limited(rates)
  if(!rates.ok||!zeroRate(await rates.json()))return {status:'price'}
  const r=await request(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6500),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({model,max_tokens:640,messages:[
    {role:'system',content:'Prioritize public freelance opportunities for manual review. Return only JSON {"scores":[integer,...]} in input order. Score 0-100. Favor explicit intent to pay, confirmed budget and recency. Reduce uncertainty for known scope. Unknown eligibility always needs review. Do not infer identity or nationality.'},
    {role:'user',content:JSON.stringify(batch.map(x=>x.info))}]})})
  if(r.status===429)return await limited(r)
  if(!r.ok)throw Error()
  const data=await r.json(),choice=data.choices?.[0],content=choice?.message?.content
  if(data.model!==model||choice.finish_reason!=='stop'||typeof content!=='string'||content.length>1024)throw Error()
  const obj=JSON.parse(content),scores=obj.scores
  if(Object.keys(obj).length!==1||!Array.isArray(scores)||scores.length!==batch.length||
    scores.some(x=>!Number.isInteger(x)||x<0||x>100))throw Error()
  batch.forEach(({job},i)=>{job.aiScore=scores[i]})
  return {status:'ok',count:scores.length}
 }catch{return {status:'unavailable'}}
}

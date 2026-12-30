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

const jobicy='https://jobicy.com/api/jobs'
const query=new URLSearchParams({type:'contract',tag:'legal,immigration,citizenship,compliance,contract drafting,legal research',count:'100',order:'match'})
const endpoints={fl:flFeed,jobicy:jobicy+'?'+query}
const blockedUntil=new Map()
const restricted=/licen[cs]ed|licen[cs]e required|admitted to|must be certified|bar admission|admitted to|member of the bar|attorney required|qualified solicitor|local counsel|адвокат|лицензи|аттестац|լիցենզի|արտոնագ|deposit|pay to apply|full[- ]time|permanent position|ongoing (?:role|work|engagement)|recurring|weekly commitment|monthly retainer|permanent role|part[- ]time/i
export function contracts(data,now=Date.now()){
 if(!Array.isArray(data?.jobs)||data.jobs.length>100||data.jobs.some(j=>!Array.isArray(j?.jobTypeSlugs)))throw Error()
 const rows=[]
 for(const j of data.jobs){
  if(j?.jobTypeSlugs?.length!==1||j.jobTypeSlugs[0]!=='contract'||j.salaryPeriod||j.closed||j.expired||
     !/^https:\/\/jobicy\.com\/jobs\/[a-z0-9-]{2,200}\/?$/.test(j.url)||typeof j.jobDescription!=='string'||typeof j.jobTitle!=='string')continue
  if(!Number.isSafeInteger(j.id)||j.id<=0||!j.url.startsWith('https://jobicy.com/jobs/'+j.id+'-'))continue
  if(j.expiryDate!=null&&(typeof j.expiryDate!=='string'||!(Date.parse(j.expiryDate)>now)))continue
  const time=Date.parse(j.pubDate)
  if(!(time<=now&&now-time<604800000))continue
  const s=(j.jobTitle+' '+j.jobDescription.slice(0,60000).replace(/<[^>]{0,1024}>/g,' ')).replace(/\s+/g,' ')
  if(restricted.test(s)||/unpaid|pro bono|volunteer|per (hour|year|month)|annually|hourly|no budget|expired|applications closed/i.test(s)||
    !/one[- ](time|off)|single project|разов|մեկանգամյա/i.test(s))continue
  const money=s.match(/(?:project budget|fixed (?:fee|price)|budget|бюджет|բյուջե)\s*[:=-]?\s*(USD|EUR|GBP|AMD|RUB|\$|€|£)\s*([1-9]\d{0,5})(?![\d.,]\d|\d)/i)
  if(!money)continue
  const terms=[/armenian citizenship|citizenship of armenia|гражданств[аоуе] армении|հայաստանի քաղաքացիություն/i,
   /russian (?:compliance|law)|российск.{0,5} прав|комплаенс|ՌԴ օրենսդրություն/i,
   /legal research|правов.{0,6} исследован|իրավական հետազոտ/i,
   /contract (?:drafting|review)|(?:draft|review)(?:ing)? (?:a |the )?(?:contract|agreement)|договор|պայմանագիր/i]
  const title=['Armenian citizenship','Russian compliance','Legal research','Contract review'][terms.findIndex(re=>re.test(s))]
  if(!title)continue
  const deadline=s.match(/deadline\s*:?\s*(\d{4}-\d\d-\d\d)\b/i)?.[1]
  if(/deadline/i.test(s)&&!(deadline&&Date.parse(deadline)>now))continue
  const geo=['USA','United States','Europe','UK','Anywhere','Canada','Germany','France','Worldwide'].includes(j.jobGeo)?' · '+j.jobGeo:''
  rows.push({id:j.id,expires:j.expiryDate||null,url:j.url,title,date:new Date(time).toISOString(),evidence:'Jobicy'+geo+' · '+money[1].toUpperCase()+' '+money[2]+(deadline?' · '+deadline:'')})
 }
 return rows
}
export async function projects(source,request){
 const names=source==='all'?['fl','jobicy']:[source]
 const parts=await Promise.all(names.map(async name=>{
  if(!Object.hasOwn(endpoints,name))throw Error()
  if(blockedUntil.get(name)>Date.now())return {name,error:429}
  try{
   const options={redirect:'error',signal:AbortSignal.timeout(6500)}
   async function read(url){
   const r=await request(url,options)
   if(r.status===429){
    const wait=r.headers.get('retry-after')
    blockedUntil.set(name,Math.max(Date.now()+60000,(/^\d+$/.test(wait)?Date.now()+Number(wait)*1000:Date.parse(wait))||0))
   }
   if(!r.ok)throw r.status
   const reader=r.body.getReader(),decoder=new TextDecoder()
   let n=0,body=''
   while(true){
    const {value,done}=await reader.read()
    if(done)break
    if((n+=value.length)>4000000){await reader.cancel();throw Error()}
    body+=decoder.decode(value,{stream:true})
   }
   return body+decoder.decode()
   }
   const body=await read(endpoints[name])
   if(name==='fl'&&!body.includes('</channel>'))throw Error()
   const page=name==='jobicy'?JSON.parse(body):null
   let rows=name==='fl'?parseJobs(body):contracts(page)
   const checked=page?page.jobs.length:Math.min(100,body.split('<item>').length-1)
   if(page&&rows.length){
    const ids=[...new Set(rows.map(x=>x.id))]
    const status=JSON.parse(await read(jobicy+'/status?ids='+ids.join(',')))
    if(status.success===false||!Array.isArray(status.jobs)||status.jobs.length!==ids.length)throw Error()
    rows=rows.filter(x=>status.jobs.some(y=>y.id===x.id&&y.status==='active'))
   }
   return {name,checked,jobs:rows.filter(j=>!restricted.test(j.title+' '+j.evidence)).map(j=>({...j,source:name}))}
  }catch(code){return {name,error:[403,429].includes(code)?code:502}}
 }))
 return {checked:Object.fromEntries(parts.filter(p=>!p.error).map(p=>[p.name,p.checked])),jobs:[...new Map(parts.flatMap(p=>p.jobs||[]).map(j=>[j.url,j])).values()],errors:Object.fromEntries(parts.filter(p=>p.error).map(p=>[p.name,p.error]))}
}

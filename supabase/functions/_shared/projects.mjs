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
// Public English RSS only. Match locally; never send descriptions or names to clients.
function legalRSS(xml,freelancer,now=Date.now()){
 if(!/<rss\b/i.test(xml)||!xml.includes('</channel>')||!xml.includes('</rss>')||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error()
 const results=new Map()
 for(const match of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
  const part=match[1]
  if(part.length>24000)continue
  const values=tag=>Array.from(part.matchAll(new RegExp('<'+tag+'\\b[^>]*>([\\s\\S]*?)</'+tag+'>','gi')),m=>m[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g,'').trim())
  if(!freelancer&&!values('category').some(x=>/^Legal Services$/i.test(x)))continue
  const url=values('link')[0]||'',slug=freelancer?url.match(/^https:\/\/www\.freelancer\.com\/projects\/[a-z0-9_-]{1,65}\/([a-z0-9_-]{1,175})\/?$/i):url.match(/^https:\/\/freelancehunt\.com\/en\/project\/([a-z0-9_-]{1,175})\/([1-9]\d{0,10})\.html$/i)
  if(!slug||/\d{7}|(?:\d[-_]){5}/.test(slug[1]))continue
  const time=Date.parse(values('pubDate')[0])
  if(!(time<=now&&now-time<604800000))continue
  const s=[values('title')[0],values('description')[0]].join(' ').replace(/<[^>]*>|&(?:lt|gt|nbsp|amp);/gi,' ').replace(/\s+/g,' ').trim()
  if(!s||restricted.test(s)||/pro bono|unpaid|free advice|vacancy|job opening|salary|ongoing|subscription|full.time|attorney|штат|вакан|зарплат|безкоштов|бесплат|депозит|підписк|постійна робота|пропоную послуги|предлагаю услуги/i.test(s))continue
  const title=/armenian citizenship|citizenship of armenia|гражданств[аоуе] армении|громадянств[ао] вірменії|հայաստանի քաղաքացիություն/i.test(s)?'Armenian citizenship':
   /russian (law|compliance)|российск.{0,5} прав|комплаенс|російськ.{0,5} прав/i.test(s)?'Russian compliance':
   /legal research|правов.{0,6} исследован|правов.{0,6} досліджен|իրավական հետազոտ/i.test(s)?'Legal research':
   /\b(contracts?|agreements?)\b|договор|договір|угод[аиу]|պայմանագիր/i.test(s)?'Contract / agreement':'Legal Services'
  if(freelancer){
   const tags=[...values('category'),...values('coop:keyword')].join(' ')
   if(!/\b(?:legal|lawyer|law|contract drafting|contract review|immigration law|paralegal|legal research|legal writing|legal consultation|legal assistance|legal advice|legal analysis|legal documentation|legal translation|corporate law|legal services|legal contracts|contracts)\b/i.test(tags)&&
      !/armenian citizenship|citizenship of armenia|russian (?:law|compliance)|legal research|contract (?:drafting|review)/i.test(s))continue
   if(!/\bbudget\s*:/i.test(s)||/hourly|per hour|\/hr|per month|smart contract|blockchain|web development|copyright.free|legal disclaimer only/i.test(s))continue
  }
  const canonical=url.replace(/\/$/,'')
  results.set(freelancer?canonical:slug[2],{url:canonical,date:new Date(time).toISOString(),title,evidence:freelancer?'Freelancer.com · RSS':'Freelancehunt · Legal Services'})
 }
 return [...results.values()]
}
const endpoints={'freelancer-rss':'https://www.freelancer.com/rss.xml','fh-rss':'https://freelancehunt.com/en/projects.rss',fl:flFeed,jobicy:jobicy+'?'+query}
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
  rows.push({id:j.id,deadline:deadline||null,explicitPay:/will pay|ready to hire|оплачу|готов оплатить|պատրաստ եմ վճարել/i.test(s)&&!/not ready|will not|never pay|не готов|не оплачу/i.test(s),expires:j.expiryDate||null,url:j.url,title,date:new Date(time).toISOString(),evidence:'Jobicy'+geo+' · '+money[1].toUpperCase()+' '+money[2]+(deadline?' · '+deadline:'')})
 }
 return rows
}
function publicList(name,body,page,active){
 const urls={
  fl:/^https:\/\/www\.fl\.ru\/projects\/\d{5,10}\/[a-z0-9_-]+\.html$/i,
  'fh-rss':/^https:\/\/freelancehunt\.com\/en\/project\/[a-z0-9_-]{1,175}\/\d{1,11}\.html$/i,
  'freelancer-rss':/^https:\/\/www\.freelancer\.com\/projects\/[a-z0-9_-]{1,65}\/[a-z0-9_-]{1,175}$/i,
  jobicy:/^https:\/\/jobicy\.com\/jobs\/[a-z0-9-]{2,200}$/i
 }
 const clean=x=>String(x||'').replace(/<!\[CDATA\[|\]\]>/g,'').replace(/&(?:lt|gt);/gi,x=>x==='&lt;'?'<':'>').replace(/<[^>]*>|&(?:#\w+|\w+);|[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim()
 const rows=page?page.jobs:Array.from(body.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi),m=>{
  const field=k=>clean(m[1].match(new RegExp('<'+k+'\\b[^>]*>([\\s\\S]*?)</'+k+'>','i'))?.[1])
  return {url:field('link'),jobTitle:field('title'),pubDate:field('pubDate'),jobDescription:field('description')}
 })
 const out=[]
 for(const j of rows.slice(0,name==='fh-rss'?50:name==='freelancer-rss'?20:100)){
  const url=String(j.url||'').replace(/\/$/,'')
  if(!urls[name].test(url)||/\d{8}/.test(url.split('/').pop().replace(/^\d+-/,''))&&name!=='fh-rss')continue
  const title=clean(j.jobTitle),bodyText=clean(j.jobDescription),s=title+' '+bodyText
  const published=Date.parse(j.pubDate)
  const date=Number.isFinite(published)?new Date(published).toISOString():null
  const hidden=/@|https?:|www\.|t\.me|wa\.me|\d[\d ().+-]{6}|\b(?:whatsapp|telegram|email|skype)\b/i.test(title)
  const budget=s.match(/(?:budget|бюджет|fixed fee)\s*:?\s*((?:[A-Z]{3}|[$€£₽])\s*\d{1,6}(?:[.,]\d{1,2})?(?:\s*[-–]\s*[$€£₽]?\s*\d{1,6})?(?:\s*(?:USD|EUR|UAH|RUB|GBP|AUD|CAD|INR))?|\d{1,6}\s*(?:USD|EUR|UAH|RUB|GBP|AUD|CAD|INR|руб|₽))/i)?.[1]||''
  const reason=restricted.test(s)||/ваканси|зарплат|штат|hourly|salary|full.time|recurring/i.test(s)?'restricted':
    !date||published>Date.now()||Date.now()-published>=604800000||j.expiryDate!=null&&!(Date.parse(j.expiryDate)>Date.now())||active?.get(j.id)==='closed'?'stale':'other'
  out.push({source:name,url,date,title:hidden?null:title.slice(0,180),budget,reason})
 }
 return out
}
export async function projects(source,request,subset){
 const names=source==='all'?Object.keys(endpoints).filter(k=>!Array.isArray(subset)||subset.includes(k)):[source]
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
   let rows=name==='fl'?parseJobs(body):page?contracts(page):legalRSS(body,name==='freelancer-rss')
   const checked=page?page.jobs.length:name!=='fl'?(body.match(/<item\b/gi)||[]).length:Math.min(100,body.split('<item>').length-1)
   let active
   if(page&&rows.length){
    const ids=[...new Set(rows.map(x=>x.id))]
    const status=JSON.parse(await read(jobicy+'/status?ids='+ids.join(',')))
    if(status.success===false||!Array.isArray(status.jobs)||status.jobs.length!==ids.length)throw Error()
    active=new Map(status.jobs.map(x=>[x.id,x.status]))
    rows=rows.filter(x=>status.jobs.some(y=>y.id===x.id&&y.status==='active'))
   }
   const listings=publicList(name,body,page,active)
   const eligible=new Set(listings.filter(x=>x.reason==='other').map(x=>x.url))
   return {name,checked,listings,jobs:rows.filter(j=>eligible.has(j.url.replace(/\/$/,''))).filter(j=>!restricted.test(j.title+' '+j.evidence)).map(j=>({...j,source:name}))}
  }catch(code){return {name,error:[403,429].includes(code)?code:502}}
 }))
 return {retryAt:blockedUntil.get("jobicy")||null,listings:[...new Map(parts.flatMap(p=>p.listings||[]).map(x=>[x.url,x])).values()],checked:Object.fromEntries(parts.filter(p=>!p.error).map(p=>[p.name,p.checked])),jobs:[...new Map(parts.flatMap(p=>p.jobs||[]).map(j=>[j.url,j])).values()],errors:Object.fromEntries(parts.filter(p=>p.error).map(p=>[p.name,p.error]))}
}

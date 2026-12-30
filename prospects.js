// Only project public procurement facts. Never ingest the parties/contact directory.
function shortlist(releases, profile, now=Date.now()) {
  if (!Array.isArray(releases) || releases.length>500 || !['law','armenia'].includes(profile)) throw Error()
  if(profile==='armenia')return []
  const seen=new Map()
  for(const r of releases){
    const t=r?.tender, name=r?.buyer?.name, title=t?.title, end=t?.tenderPeriod?.endDate
    if(typeof r?.id!=='string'||!/^\d{6}-\d{4}$/.test(r?.id)||typeof name!=='string'||!name.trim()||typeof title!=='string'||
      !Array.isArray(r.tag)||!r.tag.includes('tender')||t.status!=='active'||!(Date.parse(end)>now)||
      !(Date.parse(r.date)<=now && Date.parse(r.date)>=now-30*86400000))continue
    const law=/\b(legal (advi[cs]e|services|support|representation|counsel)|solicitors?|litigation services)\b/i
    const test=law
    const excerpt=[title,...String(t.description||'').split(/[.\n]/)].find(s=>test.test(s)&&!/@|\d[\d ()+-]{7}/.test(s))
    if(!excerpt||/software|recruitment|not seeking|no requirement|training only/i.test(title+' '+excerpt))continue
    const key=r.id
    if(seen.has(key)&&seen.get(key).date>=r.date)continue
    const pos=Math.max(0,excerpt.search(test)-60)
    seen.set(key,{name:name.trim().slice(0,100),title:title.slice(0,170),evidence:excerpt.slice(pos,pos+220).trim(),
      url:'https://www.find-tender.service.gov.uk/Notice/'+r.id,date:new Date(r.date).toISOString().slice(0,10),
      end:new Date(end).toISOString(),score:test.test(title)?90:65})
  }
  return [...seen.values()].sort((a,b)=>b.score-a.score).slice(0,40)
}
function permitted(text,profile){
 if(/licensed|licen[cs]e required|admitted to|bar admission|member of the bar|qualified solicitor|attorney required|local counsel|must be certified|адвокат|лицензи|аттестац|արտոնագ|լիցենզի|full.time|vacancy|штат|ваканси|оплатите доступ|deposit|предоплата исполнител/i.test(text))return false
 const am=/гражданств[аоуе] армении|citizenship of armenia|armenian (citizenship|repatriation)|հայաստանի քաղաքացիություն|ՀՀ քաղաքացիություն/i.test(text)
 if(am||profile==='armenia')return am&&profile==='armenia'
 const terms={contracts:/contract|agreement|договор|պայմանագիր/i,research:/legal research|правов.{0,6} исследован|իրավական հետազոտ/i,compliance:/russian (law|compliance)|комплаенс|152-фз|российск.{0,5} прав|ՌԴ օրենսդրություն/i}
 return profile==='law'||!!terms[profile]?.test(text)
}
function reviewedJobs(entries,profile,now=Date.now()){
  if(!Array.isArray(entries)||entries.length>100)throw Error()
  const rows=new Map()
  for(const j of entries){
    const {url,title,date,end,evidence,budget='',currency=''}=j
    const international=typeof url==='string'&&url.length<=350&&/^https:\/\/www\.(upwork\.com\/jobs\/[a-zA-Z0-9_~-]+|freelancer\.com\/projects\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+|weblancer\.net\/freelance\/[a-z0-9-]+\/[a-z0-9-]+\/?)$/.test(url)
    if(international&&(!/^[A-Z]{2}$/.test(j.country)||j.replyOnPlatform!==true||j.requiresLicense!==false||!budget))continue
    if(typeof url!=='string'||!international&&!/^https:\/\/www\.fl\.ru\/projects\/\d{5,10}\/[a-z0-9_-]+\.html$/.test(url)||
      typeof title!=='string'||!title.trim()||title.length>120||typeof evidence!=='string'||evidence.length>500||
      j.active!==true||j.kind!=='project'||!international&&j.country!=='RU'||!Number.isFinite(Date.parse(date))||
      !/T.*(Z|[+-]\d\d:\d\d)$/.test(date)||Date.parse(date)>now||now-Date.parse(date)>7*86400000||
      !(Date.parse(end)>now)||!(Date.parse(j.verifiedAt)>=Date.parse(date)&&Date.parse(j.verifiedAt)<=now&&now-Date.parse(j.verifiedAt)<86400000)||
      (budget!==''&&(!Number.isFinite(budget)||budget<=0||!['RUB','USD','EUR','AMD'].includes(currency))))continue
    const s=title+' '+evidence
    if(!permitted(s,profile))continue
    if(/ваканси|штат|зарплат|депозит|подписк|платный доступ|предлагаю|не готов|бесплат|резюме|job vacancy|deposit|for free|@|\+?\d[\d ()-]{8}/i.test(s))continue
    const paid=/готов[аы]? (заплатить|оплатить|нанять)|ищу платн|оплачу|will pay|ready to hire|պատրաստ եմ վճարել/i.test(evidence)
    const hire=/ищу|нужен|нужна|требуется|looking for|փնտրում եմ/i.test(evidence)
    const citizenship=profile==='armenia'
    if(!(paid||(hire&&budget>0))||
      (!citizenship&&!/юрист|правов|договор|арбитраж|претензи|иск[аоу ]|lawyer|legal|contract|agreement|compliance|комплаенс|152-фз|իրավական|պայմանագիր|փաստաբան/i.test(s)))continue
    rows.set(url,{url,title,name:title.slice(0,100),date,end,evidence,job:true,locale:/[Ա-ֆ]/.test(evidence)?'HY':/[а-яё]/i.test(evidence)?'RU':'EN',platform:url.split('/')[2]+' · '+j.country,hot:citizenship&&now-Date.parse(date)<=48*3600000,
      price:budget?budget+' '+currency:''})
  }
  return [...rows.values()].sort((a,b)=>Number(b.hot)-Number(a.hot))
}
function tedRows(entries,now=Date.now()){
  const rows=new Map()
  for(const x of entries){
    if(!/^\d{1,8}-\d{4}$/.test(x.id)||!/^[A-Z]{3}$/.test(x.country)||!/^791\d{5}$/.test(x.cpv)||
      !(Date.parse(x.end)>now&&Date.parse(x.date)<=now)||typeof x.name!=='string'||typeof x.title!=='string')continue
    const url='https://ted.europa.eu/en/notice/-/detail/'+x.id
    rows.set(url,{...x,url,evidence:'TED · '+x.country+' · CPV '+x.cpv})
  }
  return [...rows.values()]
}
function listingPage(rows,mode,page){
 const filtered=rows.filter(x=>mode==='all'||mode==='review'&&x.match||mode==='ai'&&Number.isInteger(x.score))
 const pages=Math.max(1,Math.ceil(filtered.length/15))
 const index=Math.min(pages-1,Math.max(0,page))
 return {count:filtered.length,pages,index,visible:filtered.slice(index*15,index*15+15)}
}
const Prospects=(()=>{
  const t=(ru,en)=>lang==='ru'?ru:en
  async function team(op,args={}){
    const {data,error}=await supa.rpc('team_ui',{op,args})
    if(error)throw error
    return data
  }
  async function edge(body){
    const {data,error}=await supa.functions.invoke('prism-prospects',{body})
    if(error)throw error
    if(!data)throw Error()
    return data
  }
  async function mount(root){
    const identity=account
    const live=()=>root.isConnected && page===13 && ready && cloud && account===identity
    root.innerHTML=card(`<form class="stack">
      <label>${t('Услуга','Service')}<select name="profile"><option value="law">${t('Юридические услуги','Legal services')}</option><option value="armenia">${t('Гражданство Армении','Armenian citizenship')}</option><option value="contracts">${t('Договоры','Contracts')}</option><option value="research">${t('Правовые исследования','Legal research')}</option><option value="compliance">Russian compliance</option></select></label>
      <label>${t('Источник','Source')}<select name="source"><option value="all">${t('Все доступные','All available')}</option><option value="freelancer-rss">Freelancer.com · RSS</option><option value="fh-rss">Freelancehunt · RSS</option><option value="jobicy">Jobicy · ${t('Разовые контракты','One-off contracts')}</option><option value="fl">FL.ru · RSS · RU</option><option value="ru">${t('Импорт · РФ, Европа, США и другие страны','Import · Russia, Europe, US and worldwide')}</option></select></label>
      <small>${t('Не подключены · ручной поиск и проверка требований к квалификации','Disconnected · search manually and verify qualifications')} · <a target="_blank" rel="noreferrer" href="https://www.upwork.com/freelance-jobs/legal-research/">Upwork</a> · <a target="_blank" rel="noreferrer" href="https://www.weblancer.net/freelance/">Weblancer</a> · Freelancehunt (API) · GetFreelancer (RSS)</small>
      <input type="file" accept=".json" name="feed" hidden aria-label="JSON">
      <button type="button" name="hot">${t('Проверить свежие · гражданство Армении','Check recent · Armenian citizenship')} · 48 h</button>
      <small>${t('Freelancer.com (20 последних проектов), Freelancehunt (50 последних), FL.ru и Jobicy (первая страница, до 100 совпадений за 7 дней, задержка 3 ч). Импорт также с Upwork, Freelancer и Weblancer. Проверьте заказ на площадке перед импортом.','Freelancer.com (latest 20 projects), Freelancehunt (latest 50), FL.ru and Jobicy (first page, up to 100 matches over 7 days, 3 h delay). Import also supports Upwork, Freelancer and Weblancer. Verify each project before import.')}</small>
      <a href="PROSPECTS.md" target="_blank" rel="noopener">${t('Формат импорта JSON','JSON import format')}</a>
      <label>${t('Куда добавить контакт','Add contact to')}<select name="space"><option value="">${tr('Personal')}</option></select></label>
      <small role="status"></small>
      <button class="primary">${t('Найти клиентов','Find prospects')}</button>
      <small>${t('ИИ оценивает до 8 заявок при новом поиске владельца. FL.ru, Freelancehunt и Freelancer.com — только вручную.','AI reviews up to 8 matches per fresh owner search. FL.ru, Freelancehunt and Freelancer.com are manual only.')}</small>
      <small data-cycle>Jobicy · ${t('статус расписания неизвестен','schedule status unknown')}</small>
      <small>WhatsApp · Email · Telegram · Instagram · LinkedIn — ${t('не подключены. Только черновики.','disconnected. Drafts only.')}</small>
    </form>`)+ '<div role="status"></div><div class="stack"></div>'
    const form=root.querySelector('form'), f=form.elements, status=root.children[1], list=root.children[2]
    const cycle=form.querySelector('[data-cycle]')
    if(cycle?.nodeType===1)supa.rpc('jobicy_status').then(({data,error})=>{
      if(!live()||error)return
      const last=data?.last?new Date(data.last).toLocaleString(locale()):'—'
      cycle.textContent='Jobicy · '+(data?.enabled?t('разрешён цикл 5 мин, запрос не чаще раза в час. Последний результат ','5 min cycle permitted, at most one fetch per hour. Last result ')+last+' · '+data.result:t('фоновый поиск выключен','background search off'))
    }).catch(()=>{})
    let generation=0,hotOnly=false,running=false
    const cached=new Map(),submitButton=form.querySelector('button.primary')
    const hint=()=>t('Выберите JSON до 5 МБ, затем запустите поиск.','Choose a JSON file up to 5 MB, then run the search.')
    if(f.hot)f.hot.onclick=()=>{
      f.profile.value='armenia'
      if(f.source.value==='ru')f.source.value='all'
      form.onchange()
      hotOnly=true
      form.requestSubmit()
    }
    form.onchange=e=>{
      if(e?.target!==f.feed)hotOnly=false
      const armenia=f.profile.value==='armenia'
      if(e?.target===f.source)f.feed.value=''

      generation++
      f.feed.hidden=!['file','ru'].includes(f.source.value)
      list.innerHTML=''
      status.textContent=!f.feed.hidden?hint():armenia?t('Проверка запросов. Оплата и активность требуют проверки.','Review requests. Verify payment and availability.'):''
    }
    form.onsubmit=async e=>{
      e.preventDefault()
      if(running)return
      const n=++generation, profile=f.profile.value, space=f.space.value
      const target=f.space.selectedOptions[0].textContent
      const current=()=>live()&&generation===n
      list.innerHTML=''
      const source=f.source.value, file=f.feed.files[0]
      const importing=['file','ru'].includes(source)
      if(importing&&!file){
        status.textContent=hint()
        f.feed.hidden=false
        f.feed.click()
        return
      }
      if(importing&&file.size>5000000){status.textContent=hint();return}
      let checking=!!space
      running=true;submitButton.disabled=true;f.hot.disabled=true
      status.textContent=tr('Loading…')
      try{
        if(space && !(await team('rights',{team:space,kind:'Contacts'})).add){
          if(current())status.textContent=t('Нет права создавать контакты в этой команде.','No permission to create contacts in this team.')
          return
        }
        checking=false
        if(!current())return
        let feed,updated
        const names=source==='all'?['fl','jobicy','fh-rss','freelancer-rss']:['fl','jobicy','fh-rss','freelancer-rss'].includes(source)?[source]:[]
        if(names.length){
          const key=name=>JSON.stringify([space,name])
          const missing=names.filter(name=>!(Date.now()-cached.get(key(name))?.updated<60000))
          if(missing.length){
            const data=await edge({action:'search',source:missing.length>1?'all':missing[0],subset:missing,profile,team:space||null})
            if(!live())return
            if(!Array.isArray(data.jobs))throw Error()
            for(const name of missing)cached.set(key(name),{updated:Date.now(),listings:(data.listings||data.jobs).filter(j=>(j.source||'fl')===name),ai:data.ai,checked:data.checked?.[name],error:data.errors?.[name],jobs:data.jobs.filter(j=>(j.source||'fl')===name)})
          }
          const parts=names.map(name=>cached.get(key(name)))
          updated=Math.min(...parts.map(x=>x.updated))
          feed={jobs:parts.flatMap(x=>x.jobs)}
          if(!current())return
          const info=names.map((name,i)=>(name==='fl'?'FL.ru':name==='freelancer-rss'?'Freelancer.com':name==='fh-rss'?'Freelancehunt':'Jobicy')+' · '+(parts[i].error?t('недоступно ','unavailable ')+Number(parts[i].error):t('проверено ','checked ')+(parts[i].checked??'—'))).join(' / ')
          if(parts.every(x=>x.error)){status.textContent=info;return}
          const items=feed.jobs.filter(j=>(!j.expires||Date.parse(j.expires)>Date.now())&&(!hotOnly||(Date.parse(j.date)<=Date.now()&&Date.now()-Date.parse(j.date)<=172800000))&&(j.source==='freelancer-rss'?/^https:\/\/www\.freelancer\.com\/projects\/[a-z0-9_-]{1,65}\/[a-z0-9_-]{1,175}$/i:j.source==='fh-rss'?/^https:\/\/freelancehunt\.com\/en\/project\/[a-z0-9_-]{1,175}\/[1-9]\d{0,10}\.html$/i:j.source==='jobicy'?/^https:\/\/jobicy\.com\/jobs\/[a-z0-9-]{2,200}\/?$/:/^https:\/\/www\.fl\.ru\/projects\/\d+\/[a-z0-9_-]+\.html$/).test(j.url)&&
            permitted(j.title+' '+j.evidence,profile))
          status.textContent=info+' · '+t('Найдено для проверки','Found for review')+' · '+items.length+(updated?' · '+t('Обновлено','Updated')+' '+new Date(updated).toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit',second:'2-digit'}):'')
          if(items.length){
            const count=items.filter(j=>Number.isInteger(j.aiScore)).length
            const ai=parts.find(x=>x.ai?.status==='limited')?.ai||parts.find(x=>x.ai?.status==='unavailable')?.ai||parts[0].ai
            const reason={limited:t('лимит провайдера до ','provider limit until ')+new Date(ai?.until).toLocaleString(locale()),off:t('выключен','off'),price:t('тариф не подтверждён','price unverified'),busy:t('занят','busy'),ok:t('оценено ','scored ')+count,empty:t('нет оценки','not scored')}
            status.textContent+=' · '+t('ИИ','AI')+' · '+(reason[ai?.status]||t('недоступен','unavailable'))
          }
          const match=new Map(items.map(j=>[j.url.replace(/\/$/,''),j]))
          const rows=parts.flatMap(p=>p.listings).filter(x=>/^https:\/\/(?:www\.fl\.ru\/projects|freelancehunt\.com\/en\/project|www\.freelancer\.com\/projects|jobicy\.com\/jobs)\/[a-z0-9_./-]+$/i.test(x.url)&&!x.url.includes('..')).map(x=>{
            const job=match.get(x.url)
            return {...x,match:!!job,score:job?.aiScore}
          }).sort((x,y)=>Number(y.match)-Number(x.match)||(y.score??-1)-(x.score??-1)||(Date.parse(y.date)||0)-(Date.parse(x.date)||0))
          const labels={'fh-rss':'Freelancehunt','freelancer-rss':'Freelancer.com',jobicy:'Jobicy',fl:'FL.ru'}
          let mode=hotOnly?'review':'all'
          function show(page){
            if(!current())return
            const {count,pages,index,visible}=listingPage(rows,mode,page)
            const controls=()=>'<div class="actions" style="display:flex;flex-wrap:wrap;gap:6px">'+
              [['all',t('Все','All'),rows.length],['review',t('На проверку','Review'),items.length],['ai',t('С оценкой ИИ','AI scored'),rows.filter(x=>Number.isInteger(x.score)).length]].map(([key,label,size])=>'<button type="button" data-mode="'+key+'" aria-pressed="'+(mode===key)+'" '+(mode===key?'disabled':'')+'>'+label+' · '+size+'</button>').join('')+'</div>'
            const nav=()=>'<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button type="button" data-step="-1" '+(index?'':'disabled')+'>'+t('Назад','Previous')+'</button><span>'+ (index+1)+' / '+pages+'</span><button type="button" data-step="1" '+(index+1<pages?'':'disabled')+'>'+t('Далее','Next')+'</button></div>'
            list.innerHTML=controls()+nav()+visible.map(x=>card('<small>'+esc(labels[x.source]||'FL.ru')+' · '+(x.date?esc(new Date(x.date).toLocaleDateString(locale())):'—')+'</small><a style="overflow-wrap:anywhere" target="_blank" rel="noopener noreferrer" href="'+esc(x.url)+'">'+esc(x.title||t('Открыть оригинал','Open original'))+'</a><p>'+esc(x.budget||t('Бюджет не подтверждён','Budget unverified'))+'</p><small>'+
              (Number.isInteger(x.score)?t('ИИ ','AI ')+x.score+'/100 · ':'')+
              (x.match?t('Проверить условия, оплату и срок','Check terms, payment and deadline'):x.reason==='restricted'?t('Не подходит · вакансия или ограничения','Not suitable · position or restrictions'):x.reason==='stale'?t('Срок или актуальность не подтверждены','Expired or freshness unverified'):t('Вне отбора · проверьте оригинал','Outside shortlist · check original'))+'</small>')).join('')+(count>15?nav():'')
            list.onclick=e=>{
              const data=e.target?.dataset
              if(data?.mode){mode=data.mode;show(0)}
              else if(data?.step){show(index+Number(data.step));list.scrollIntoView?.({block:'start'})}
            }
          }
          show(0)
          return
        }
        feed=importing?JSON.parse(await file.text()):await edge({action:'search',source,profile,team:space||null})
        if(!current())return
        const rows=source==='ru'?reviewedJobs(feed,profile).filter(x=>!hotOnly||x.hot):
          [...shortlist(feed.releases,profile),...(['both','ted'].includes(source)?tedRows(feed.ted):[])]
        const failures=source!=='ru'&&source!=='file'&&feed.failed?.length?' · '+t('Недоступно','Unavailable')+': '+feed.failed.join(', '):''
        const summary=count=>t('На проверку','Review')+' · '+count+(source==='ru'?' · '+t('Горячие','Hot')+' '+rows.filter(x=>x.hot).length:'')+(feed.more?t(' · Только первая страница',' · First page only'):'')+failures
        status.textContent=summary(rows.length)
        const countries=[...new Set(rows.map(x=>x.country).filter(Boolean))].sort()
        const cards=[]
        if(countries.length){
          const picker=document.createElement('select')
          picker.setAttribute('aria-label',t('Страна заказчика TED','TED buyer country'))
          picker.add(new Option(t('Все страны TED','All TED countries'),''))
          const names=new Intl.DisplayNames([lang],{type:'region'})
          const codes='AUTAT BELBE BGRBG HRVHR CYPCY CZECZ DNKDK ESTEE FINFI FRAFR DEUDE GRCGR HUNHU IRLIE ITAIT LVALV LTULT LUXLU MLTMT NLDNL POLPL PRTPT ROURO SVKSK SVNSI ESPES SWESE NORNO ISLIS LIELI CHECH GBRGB'.split(' ')
          for(const c of countries){
            const code=codes.find(v=>v.startsWith(c))
            picker.add(new Option(code?names.of(code.slice(3)):c,c))
          }
          picker.onchange=()=>{
            for(const [item,c] of cards)item.style.display=picker.value&&c!==picker.value?'none':''
            status.textContent=summary(cards.filter(([item])=>item.style.display!=='none').length)
          }
          list.append(picker)
        }
        for(const x of rows){
          const item=document.createElement('div')
          item.className='card stack'
          item.innerHTML=`<small>${x.job?(x.hot?'🔥 ':'')+(profile==='armenia'?t('Заявка на гражданство Армении','Armenian citizenship request'):t('Юридическая подработка','Legal project'))+' · '+esc(x.platform)+' · '+esc(x.price||t('Бюджет не указан','Budget not stated')):x.cpv?'TED · '+x.country:'UK · Find a Tender'}</small><h2>${esc(x.name)}</h2><a href="${x.url}" target="_blank" rel="noopener noreferrer">${esc(x.date)} · ${esc(x.title)}</a>
          <p>${esc(x.evidence)}</p><small>${t('Срок','Deadline')} · ${new Date(x.end).toLocaleString(locale())}</small>
          <p>${x.cpv?t('Проверьте юридический лот и его срок','Verify the legal lot and its deadline'):x.job?t('Отклик только на площадке','Respond on platform only'):t('Оценка по правилам','Rule score')+' · '+x.score+'/100'}</p>
          <small>${x.job?t('Проверьте активность заказа','Check that the project is open'):t('Сверьте оригинал и используйте только указанный там канал закупки.','Verify the original and use only its designated procurement channel.')}</small>
          <label>${t('Ответ · вручную','Reply · manual')}<select>
          <option value="none">${t('Нет ответа','No reply')}</option><option value="price">${t('Запрос цены','Price request')}</option><option value="call">${t('Просят звонок','Call requested')}</option><option value="unclear">${t('Неясно','Unclear')}</option><option value="declined">${t('Отказ','Declined')}</option></select></label>
          <button>${t('Подготовить черновик','Prepare draft')} · ${x.job?x.locale:"EN"}</button>
          <button>${t('Оценить с ИИ','AI review')}</button><p role="status"></p>
          <label>${t('Черновик · не отправляется','Draft · never sent')}<textarea rows="4"></textarea></label>
          <button class="primary">${t('Добавить контакт','Add contact')} · ${esc(target)}</button>
          <button>${t('Пропустить','Skip')}</button><small role="status"></small>`
          list.append(item)
          cards.push([item,x.country])
          const [prepare,ai,accept,skip]=item.querySelectorAll('button')
          const signal=item.querySelector('select'),draft=item.querySelector('textarea'),review=item.querySelector('p[role]'),state=item.lastElementChild
          ai.hidden=true
          ai.disabled=true
          let reason=''
          signal.onchange=()=>{
            reason=review.textContent=draft.value=''
            prepare.disabled=signal.value==='declined'
          }
          prepare.onclick=()=>{
            if(x.job){draft.value=x.locale==='HY'?'Բարև Ձեզ։ Խնդրում եմ հստակեցնել աշխատանքի ծավալը և ակնկալվող արդյունքը։':x.locale==='EN'?'Hello, could you clarify the scope and expected deliverable for this project?':'Здравствуйте! Готов обсудить задачу «'+x.title+'». Уточните, пожалуйста, объём работы и ожидаемый результат.';return}
            draft.value='Hello '+x.name+' team, regarding “'+x.title+'”, '+
              ({none:'could you confirm the process for submitting a proposal?',price:'could you confirm the required pricing format?',call:'what time would suit you for a call within the permitted process?',unclear:'could you clarify the scope required?'}[signal.value]||'')
          }
          accept.onclick=async()=>{
            if(!current()||busy||item.inert||accept.disabled)return
            if(Date.parse(x.end)<=Date.now()){state.textContent=t('Срок истёк','Deadline passed');return}
            const note=[x.url,x.date,x.title,x.evidence,signal.selectedOptions?.[0]?.textContent||signal.value,reason,draft.value.slice(0,900)].join('\n')
            if(!space&&db.rows.some(r=>r.type==='Contacts'&&r.note.split('\n').includes(x.url))){
              state.textContent=t('Уже есть в CRM','Already in CRM')
              return
            }
            if(!confirm(t('Сохранить контакт с заметкой и черновиком? ','Save contact with note and draft? ')+target+' · '+x.name))return
            item.inert=true
            try{
              if(space)await team('add',{team:space,kind:'Contacts',name:x.name,note})
              else{
                const row={id:uid(),name:x.name,type:'Contacts',company:'',contact:'',time:'12:00',day:now,status:'Lead',amount:0,note}
                const next={...db,rows:[row,...db.rows]}
                if(!valid(next))throw Error()
                db=next
                await save()
                if(!baseline?.rows.some(r=>r.id===row.id))throw Error()
              }
              accept.disabled=true
              item.textContent=t('Контакт сохранён','Contact saved')+' · '+target+' · '+x.name
            }catch{state.textContent=t('Не сохранено. Проверьте дубли, доступ и соединение.','Not saved. Check duplicates, permissions and connection.')}
            finally{item.inert=false}
          }
          skip.onclick=()=>{item.remove();cards.splice(cards.findIndex(([node])=>node===item),1);status.textContent=summary(cards.filter(([node])=>node.style.display!=='none').length)}
        }
      }catch(err){
        if(!current())return
        const code=err?.context?.status||err?.status
        const reason={
          400:t('Проверьте услугу и источник.','Check service and source.'),
          401:t('Сессия истекла. Войдите снова.','Session expired. Sign in again.'),
          403:t('Доступ запрещён. Проверьте аккаунт и права команды.','Access denied. Check account and team permissions.'),
          429:t('Лимит поиска. Повторите через минуту или после обновления дневного лимита.','Search limit reached. Retry in a minute or after the daily reset.'),
          502:t('Источник временно недоступен. Повторите позже.','Source unavailable. Try later.')
        }[code]
        status.textContent=reason?source+' · '+code+' · '+reason:checking?t('Не удалось проверить права команды.','Could not verify team permissions.'):importing?t('Неверный формат JSON. Проверьте пример импорта.','Invalid JSON. Check the sample format.'):t('Нет ответа сервера. Проверьте соединение.','No server response. Check the connection.')
      }finally{running=false;submitButton.disabled=false;f.hot.disabled=false}
    }
    try{
      for(const g of await team('teams')) f.space.add(new Option(g.label,g.id))
    }catch{form.querySelector('small').textContent=t('Команды недоступны','Teams unavailable')}
  }
  return {mount}
})()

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
  const sources=[
    ['FL.ru','RU · RSS','https://www.fl.ru/rss/?subcategory=120&category=13','Публичные разовые проекты · только отклик на площадке','Public projects · reply only on platform'],


    ['Reddit · LinkedIn','—','','Нет разрешения на коммерческий сбор','No commercial collection approval'],
    ['Pravoved · HH · Upwork · Kwork','—','','Нет подключённого источника заказов','No project feed connected']
  ]
  function watch(panel){
    const groups={
      law:'иск, договор, претензия, арбитраж, юридическая помощь, нужен юрист, юрист, lawyer, legal advice, փաստաբան, իրավաբանական օգնություն',
      armenia:'гражданство Армении, гражданства Армении, Armenian citizenship, citizenship by descent, Armenian repatriation, citizenship of Armenia, Հայաստանի քաղաքացիություն, ՀՀ քաղաքացիություն, հայրենադարձություն'
    }
    panel.innerHTML='<summary>'+t('Мониторинг · каждые 5 минут','Monitoring · every 5 minutes')+'</summary><div class="stack"><p>'+
      t('Личная очередь · только FL.ru. Форумы не подключены. Оценка ИИ выключена.','Personal queue · FL.ru only. No forums connected. AI off.')+'</p>'+
      sources.map(([name,region,url,ru,en])=>'<small>'+(url?'<a rel="noopener" target="_blank" href="'+url+'">'+name+'</a>':name)+' · '+region+' · '+t(ru,en)+'</small>').join('')+
      '<select aria-label="'+t('Группа','Group')+'"><option value="law">'+t('Юридическая подработка','Legal projects')+'</option><option value="armenia">'+t('Гражданство Армении','Armenian citizenship')+'</option></select>'+
      '<label>'+t('До 30 выражений через запятую · RU/EN/HY','Up to 30 comma-separated phrases · RU/EN/HY')+'<textarea rows="4"></textarea></label>'+
      '<button disabled type="button"></button><button type="button">'+t('Обновить','Refresh')+'</button><div role="status"></div><div class="stack"></div></div>'
    const category=panel.querySelector('select'),terms=panel.querySelector('textarea'),[toggle,refresh]=panel.querySelectorAll('button')
    const info=panel.querySelector('[role=status]'),queue=panel.lastElementChild.lastElementChild
    let enabled=false
    async function sync(change){
      if(refresh.disabled)return
      toggle.disabled=refresh.disabled=terms.disabled=category.disabled=true
      queue.innerHTML=''
      info.textContent=tr('Loading…')
      const key=category.value
      terms.value=terms.value||groups[key]
      try{
        const {data,error}=await supa.rpc('prospect_watch',{category_name:key,turn_on:change?!enabled:null,
          keywords:change?terms.value.split(',').map(w=>w.trim()).filter(Boolean):null})
        if(error||!data?.queue)throw Error()
        enabled=data.enabled
        terms.value=(data.words||groups[key].split(', ')).join(', ')
        toggle.textContent=enabled?t('Пауза','Pause'):t('Запустить','Start')
        toggle.disabled=!data.approved&&!enabled
        const date=s=>new Date(s).toLocaleString(locale())
        info.textContent=(!data.approved?t('Планировщик отключён','Scheduler disabled'):enabled?t('Включено','Enabled'):t('На паузе','Paused'))+
          (enabled&&data.approved&&data.due?' · '+t('Следующий запуск ','Next run ')+date(data.due):'')+
          ' · '+t('На проверку ','Review ')+data.queue.length
        queue.innerHTML=data.queue.map((x,index)=>card('<a target="_blank" rel="noopener noreferrer" href="'+esc(x.url)+'">'+esc(x.title)+'</a><p>'+esc(date(x.published))+' · '+esc(x.excerpt)+'</p><small>'+t('Сверьте срок и оплату на FL.ru перед импортом.','Verify deadline and budget on FL.ru before import.')+'</small>')).join('')+
          '<details><summary>'+t('Журнал','History')+'</summary>'+data.history.map(x=>'<p>'+esc(date(x.at))+' · '+esc(x.status)+' · +'+Number(x.new)+'</p>').join('')+'</details>'
      }catch{info.textContent=t('Мониторинг недоступен. Проверьте подключение и фильтры.','Monitoring unavailable. Check connection and filters.')}
      finally{refresh.disabled=terms.disabled=category.disabled=false}
    }
    category.onchange=()=>{terms.value='';sync(false)}
    refresh.onclick=()=>sync(false)
    toggle.onclick=()=>sync(true)
    panel.ontoggle=()=>{if(panel.open)sync(false)}
  }
  async function mount(root){
    const identity=account
    const live=()=>root.isConnected && page===13 && ready && cloud && account===identity
    root.innerHTML=card(`<form class="stack">
      <label>${t('Услуга','Service')}<select name="profile"><option value="law">${t('Юридические услуги','Legal services')}</option><option value="armenia">${t('Гражданство Армении','Armenian citizenship')}</option><option value="contracts">${t('Договоры','Contracts')}</option><option value="research">${t('Правовые исследования','Legal research')}</option><option value="compliance">Russian compliance</option></select></label>
      <label>${t('Источник','Source')}<select name="source"><option value="fl">FL.ru · RSS · RU</option><option value="ru">${t('Импорт · РФ, Европа, США и другие страны','Import · Russia, Europe, US and worldwide')}</option></select></label>
      <small>${t('Не подключены · ручной поиск и проверка требований к квалификации','Disconnected · search manually and verify qualifications')} · <a target="_blank" rel="noreferrer" href="https://www.upwork.com/freelance-jobs/legal-research/">Upwork</a> · <a target="_blank" rel="noreferrer" href="https://www.freelancer.com/jobs/legal-research/">Freelancer</a> · <a target="_blank" rel="noreferrer" href="https://www.weblancer.net/freelance/">Weblancer</a></small>
      <input type="file" accept=".json" name="feed" hidden aria-label="JSON">
      <button type="button" name="hot">${t('Проверить свежие · гражданство Армении','Check recent · Armenian citizenship')} · 48 h</button>
      <small>${t('RSS только FL.ru. Импорт также с Upwork, Freelancer и Weblancer. Проверьте заказ на площадке перед импортом.','RSS only for FL.ru. Import also supports Upwork, Freelancer and Weblancer. Verify each project before import.')}</small>
      <a href="PROSPECTS.md" target="_blank" rel="noopener">${t('Формат импорта JSON','JSON import format')}</a>
      <label>${t('Куда добавить контакт','Add contact to')}<select name="space"><option value="">${tr('Personal')}</option></select></label>
      <small role="status"></small>
      <button class="primary">${t('Найти клиентов','Find prospects')}</button>
      <small>WhatsApp · Email · Telegram · Instagram · LinkedIn — ${t('не подключены. Только черновики.','disconnected. Drafts only.')}</small>
    </form>`)+ '<div role="status"></div><div class="stack"></div>'
    const form=root.querySelector('form'), f=form.elements, status=root.children[1], list=root.children[2]
    if(root.append){
      const panel=document.createElement('details')
      panel.className='card'
      root.append(panel)
      watch(panel)
    }
    let generation=0,hotOnly=false,running=false
    const cached=new Map(),submitButton=form.querySelector('button.primary')
    const hint=()=>t('Выберите JSON до 5 МБ, затем запустите поиск.','Choose a JSON file up to 5 MB, then run the search.')
    if(f.hot)f.hot.onclick=()=>{
      f.profile.value='armenia'
      f.source.value='fl'
      form.onchange()
      hotOnly=true
      form.requestSubmit()
    }
    form.onchange=e=>{
      if(e?.target!==f.feed)hotOnly=false
      const armenia=f.profile.value==='armenia'
      if(e?.target===f.source)f.feed.value=''
      if(armenia&&f.source.value!=='ru')f.source.value='fl'
      generation++
      f.feed.hidden=!['file','ru'].includes(f.source.value)
      list.innerHTML=''
      status.textContent=!f.feed.hidden?hint():armenia?t('FL.ru · проверка запросов. Оплата и активность требуют проверки.','FL.ru · review requests. Verify payment and availability.'):''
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
        const saved=source==='fl'&&cached.get(space)
        if(saved&&Date.now()-saved.updated<60000){feed=saved.feed;updated=saved.updated}
        else{
          feed=importing?JSON.parse(await file.text()):await edge({action:'search',source,profile,team:space||null})
          if(source==='fl'&&live()&&Array.isArray(feed.jobs)){updated=Date.now();cached.set(space,{feed,updated})}
        }
        if(!current())return
        if(source==='fl'){
          const items=feed.jobs.filter(j=>(!hotOnly||(Date.parse(j.date)<=Date.now()&&Date.now()-Date.parse(j.date)<=172800000))&&/^https:\/\/www\.fl\.ru\/projects\/\d+\/[a-z0-9_-]+\.html$/.test(j.url)&&
            permitted(j.title+' '+j.evidence,profile))
          status.textContent=t('RSS · проверить оплату и доступность на FL.ru. Подтверждённых горячих · 0. На проверку','RSS · verify payment and availability on FL.ru. Verified hot · 0. Review')+' · '+items.length+(updated?' · '+t('Обновлено','Updated')+' '+new Date(updated).toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit',second:'2-digit'}):'')
          list.innerHTML=items.map(j=>card('<a target="_blank" rel="noopener noreferrer" href="'+esc(j.url)+'">'+esc(j.title)+'</a><p>'+esc(j.date)+'</p><p>'+esc(j.evidence)+'</p><small>'+t('Бюджет и срок не подтверждены. Отклик только на площадке. После проверки используйте импорт.','Budget and deadline unverified. Respond on-platform only. Import after verification.')+'</small>')).join('')
          return
        }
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
          ai.hidden=!x.job
          ai.textContent=t('Оценить при подключённом ИИ','Review if AI enabled')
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
          ai.onclick=async()=>{
            if(!current()||ai.disabled)return
            if(!confirm(t('Передать TokenRouter только категории услуги, совпадения, языка, срока, наличия бюджета и ответа?','Share only service, match, language, deadline, budget presence and reply categories with TokenRouter?')))return
            ai.disabled=signal.disabled=accept.disabled=true
            try{
              const r=await edge({action:'qualify',team:space||null,signal:signal.value,profile,language:lang,match:permitted(x.title,profile)?'title':'description',timing:Date.parse(x.end)-Date.now()<86400000?'soon':'later',budget:x.price?'listed':'unknown'})
              reason='AI · '+r.score+'/100 · '+r.reason+(r.ready?t(' · Передать менеджеру',' · Refer to manager'):'')
              review.textContent=reason
              draft.value=r.draft
            }catch{review.textContent=t('ИИ недоступен. Используйте ручной черновик.','AI unavailable. Use a manual draft.')}
            finally{ai.disabled=signal.disabled=accept.disabled=false}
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

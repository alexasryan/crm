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
function reviewedJobs(entries,profile,now=Date.now()){
  if(!Array.isArray(entries)||entries.length>100)throw Error()
  const rows=new Map()
  for(const j of entries){
    const {url,title,date,end,evidence,budget='',currency=''}=j
    if(typeof url!=='string'||!/^https:\/\/www\.fl\.ru\/projects\/\d{5,10}\/[a-z0-9_-]+\.html$/.test(url)||
      typeof title!=='string'||!title.trim()||title.length>120||typeof evidence!=='string'||evidence.length>500||
      j.active!==true||j.kind!=='project'||j.country!=='RU'||!Number.isFinite(Date.parse(date))||
      !/T.*(Z|[+-]\d\d:\d\d)$/.test(date)||Date.parse(date)>now||now-Date.parse(date)>7*86400000||
      !(Date.parse(end)>now)||!(Date.parse(j.verifiedAt)<=now&&now-Date.parse(j.verifiedAt)<86400000)||
      (budget!==''&&(!Number.isFinite(budget)||budget<=0||!['RUB','USD','EUR','AMD'].includes(currency))))continue
    const s=title+' '+evidence
    if(/ваканси|штат|зарплат|депозит|подписк|платный доступ|предлагаю|не готов|бесплат|резюме|job vacancy|deposit|for free|@|\+?\d[\d ()-]{8}/i.test(s))continue
    const paid=/готов[аы]? (заплатить|оплатить|нанять)|ищу платн|оплачу|will pay|ready to hire|պատրաստ եմ վճարել/i.test(evidence)
    const hire=/ищу|нужен|нужна|требуется|looking for|փնտրում եմ/i.test(evidence)
    const citizenship=/гражданств[аоуе] (армении|ра\b)|armenian citizenship|citizenship of armenia|հայաստանի քաղաքացիություն/i.test(s)
    if(!(paid||(hire&&budget>0))||citizenship!==(profile==='armenia')||
      (!citizenship&&!/юрист|правов|договор|арбитраж|претензи|иск[аоу ]|lawyer|legal|փաստաբան/i.test(s)))continue
    rows.set(url,{url,title,name:title.slice(0,100),date,end,evidence,job:true,hot:citizenship&&now-Date.parse(date)<=48*3600000,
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
  async function mount(root){
    const live=()=>root.isConnected && page===13 && ready && cloud
    root.innerHTML=card(`<form class="stack">
      <label>${t('Услуга','Service')}<select name="profile"><option value="law">${t('Юридические услуги','Legal services')}</option><option value="armenia">${t('Гражданство Армении','Armenian citizenship')}</option></select></label>
      <label>${t('Источник','Source')}<select name="source"><option value="fl">FL.ru · RSS · RU</option><option value="ru">${t('Россия · заказы FL.ru · импорт','Russia · FL.ru projects · import')}</option></select></label>
      <input type="file" accept=".json" name="feed" hidden aria-label="JSON">
      <button type="button" name="hot">${t('Проверить свежие · гражданство Армении','Check recent · Armenian citizenship')} · 48 h</button>
      <small>${t('Только фриланс на FL.ru. Проверьте заказ на площадке перед импортом.','FL.ru freelance projects only. Verify each project before import.')}</small>
      <a href="PROSPECTS.md" target="_blank" rel="noopener">${t('Формат импорта JSON','JSON import format')}</a>
      <label>${t('Куда добавить контакт','Add contact to')}<select name="space"><option value="">${tr('Personal')}</option></select></label>
      <small role="status"></small>
      <button class="primary">${t('Найти клиентов','Find prospects')}</button>
      <small>WhatsApp · Email · Telegram · Instagram · LinkedIn — ${t('не подключены. Только черновики.','disconnected. Drafts only.')}</small>
    </form>`)+ '<div role="status"></div><div class="stack"></div>'
    const form=root.querySelector('form'), f=form.elements, status=root.children[1], list=root.children[2]
    let generation=0,hotOnly=false,cache=null,loading=false,until=0,timer
    const identity=typeof account==='string'?account:''
    const sameUser=()=>live()&&(!identity||account===identity)
    const find=form.querySelector('button.primary')
    function controls(){
      if(!sameUser())return
      const wait=Math.max(0,Math.ceil((until-Date.now())/1000))
      const fl=f.source.value==='fl'
      if(find)find.disabled=loading||!!(fl&&wait)
      if(f.hot)f.hot.disabled=loading||!!wait
      if(wait&&fl)status.textContent=t('Лимит поиска. Повторите вручную через ','Search limit. Retry manually in ')+wait+t(' с. Возможен дневной лимит.',' s. A daily limit may also apply.')
      if(!wait&&timer){
        clearInterval(timer)
        timer=null
        if(fl&&!loading)status.textContent=t('Можно повторить поиск. При дневном лимите повторите завтра (UTC).','Retry now. If the daily limit was reached, retry tomorrow (UTC).')
      }
    }
    const hint=()=>t('Выберите JSON до 5 МБ, затем запустите поиск.','Choose a JSON file up to 5 MB, then run the search.')
    if(f.hot)f.hot.onclick=()=>{
      if(loading||!sameUser()||until>Date.now())return
      f.profile.value='armenia'
      f.source.value='fl'
      form.onchange()
      hotOnly=true
      form.requestSubmit()
    }
    form.onchange=e=>{
      if(e?.target===f.space)cache=null
      if(e?.target!==f.feed)hotOnly=false
      const armenia=f.profile.value==='armenia'
      if(e?.target===f.source)f.feed.value=''
      if(armenia&&f.source.value!=='ru')f.source.value='fl'
      generation++
      f.feed.hidden=!['file','ru'].includes(f.source.value)
      list.innerHTML=''
      status.textContent=!f.feed.hidden?hint():armenia?t('FL.ru · проверка запросов. Оплата и активность требуют проверки.','FL.ru · review requests. Verify payment and availability.'):''
      controls()
    }
    form.onsubmit=async e=>{
      e.preventDefault()
      if(loading||!sameUser())return
      if(f.source.value==='fl'&&until>Date.now()){controls();return}
      const n=++generation, profile=f.profile.value, space=f.space.value
      const target=f.space.selectedOptions[0].textContent
      const current=()=>sameUser()&&generation===n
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
      loading=true
      controls()
      let checking=!!space
      status.textContent=tr('Loading…')
      try{
        if(space && !(await team('rights',{team:space,kind:'Contacts'})).add){
          cache=null
          if(current())status.textContent=t('Нет права создавать контакты в этой команде.','No permission to create contacts in this team.')
          return
        }
        checking=false
        if(!current())return
        const reuse=identity&&source==='fl'&&cache?.space===space&&Date.now()-cache.at<60000
        const feed=importing?JSON.parse(await file.text()):reuse?cache.feed:await edge({action:'search',source,profile,team:space||null})
        if(source==='fl'&&!reuse&&sameUser()&&space===f.space.value&&Array.isArray(feed.jobs))cache={space,at:Date.now(),feed}
        if(!current())return
        if(source==='fl'){
          const items=feed.jobs.filter(j=>(!hotOnly||(Date.parse(j.date)<=Date.now()&&Date.now()-Date.parse(j.date)<=172800000))&&/^https:\/\/www\.fl\.ru\/projects\/\d+\/[a-z0-9_-]+\.html$/.test(j.url)&&
            /гражданств[аоуе] армении|citizenship of armenia|armenian citizenship|հայաստանի քաղաքացիություն/i.test(j.title+' '+j.evidence)===(profile==='armenia'))
          status.textContent=t('Обновлено ','Updated ')+new Date(cache.at).toLocaleTimeString(locale())+' · '+t('RSS · проверить оплату и доступность на FL.ru. Подтверждённых горячих · 0. На проверку','RSS · verify payment and availability on FL.ru. Verified hot · 0. Review')+' · '+items.length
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
          item.innerHTML=`<small>${x.job?(x.hot?'🔥 ':'')+(profile==='armenia'?t('Заявка на гражданство Армении','Armenian citizenship request'):t('Юридическая подработка','Legal project'))+' · FL.ru · '+esc(x.price||t('Бюджет не указан','Budget not stated')):x.cpv?'TED · '+x.country:'UK · Find a Tender'}</small><h2>${esc(x.name)}</h2><a href="${x.url}" target="_blank" rel="noopener noreferrer">${esc(x.date)} · ${esc(x.title)}</a>
          <p>${esc(x.evidence)}</p><small>${t('Срок','Deadline')} · ${new Date(x.end).toLocaleString(locale())}</small>
          <p>${x.cpv?t('Проверьте юридический лот и его срок','Verify the legal lot and its deadline'):x.job?t('Отклик только на FL.ru','Respond only on FL.ru'):t('Оценка по правилам','Rule score')+' · '+x.score+'/100'}</p>
          <small>${x.job?t('Проверьте активность заказа','Check that the project is open'):t('Сверьте оригинал и используйте только указанный там канал закупки.','Verify the original and use only its designated procurement channel.')}</small>
          <label>${t('Ответ · вручную','Reply · manual')}<select>
          <option value="none">${t('Нет ответа','No reply')}</option><option value="price">${t('Запрос цены','Price request')}</option><option value="call">${t('Просят звонок','Call requested')}</option><option value="unclear">${t('Неясно','Unclear')}</option><option value="declined">${t('Отказ','Declined')}</option></select></label>
          <button>${t('Подготовить черновик','Prepare draft')} · ${x.job?"RU":"EN"}</button>
          <button>${t('Оценить с ИИ','AI review')}</button><p role="status"></p>
          <label>${t('Черновик · не отправляется','Draft · never sent')}<textarea rows="4"></textarea></label>
          <button class="primary">${t('Добавить контакт','Add contact')} · ${esc(target)}</button>
          <button>${t('Пропустить','Skip')}</button><small role="status"></small>`
          list.append(item)
          cards.push([item,x.country])
          const [prepare,ai,accept,skip]=item.querySelectorAll('button')
          const signal=item.querySelector('select'),draft=item.querySelector('textarea'),review=item.querySelector('p[role]'),state=item.lastElementChild
          ai.hidden=true
          let reason=''
          signal.onchange=()=>{
            reason=review.textContent=draft.value=''
            prepare.disabled=signal.value==='declined'
          }
          prepare.onclick=()=>{
            if(x.job){draft.value='Здравствуйте! Готов обсудить задачу «'+x.title+'». Уточните, пожалуйста, объём работы и ожидаемый результат.';return}
            draft.value='Hello '+x.name+' team, regarding “'+x.title+'”, '+
              ({none:'could you confirm the process for submitting a proposal?',price:'could you confirm the required pricing format?',call:'what time would suit you for a call within the permitted process?',unclear:'could you clarify the scope required?'}[signal.value]||'')
          }
          ai.onclick=async()=>{
            if(!current()||ai.disabled)return
            if(!confirm(t('Передать TokenRouter только категории услуги, совпадения, языка и ответа?','Share only service, match, language and reply categories with TokenRouter?')))return
            ai.disabled=signal.disabled=accept.disabled=true
            try{
              const r=await edge({action:'qualify',team:space||null,signal:signal.value,profile,language:lang,match:x.score===90?'title':'description'})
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
        if(checking||code===401||code===403)cache=null
        if(Number(code)===429&&source==='fl'&&!checking){
          until=Date.now()+60000
          timer=setInterval(()=>{if(!sameUser())clearInterval(timer);else controls()},1000)
          return
        }
        const reason={
          400:t('Проверьте услугу и источник.','Check service and source.'),
          401:t('Сессия истекла. Войдите снова.','Session expired. Sign in again.'),
          403:t('Доступ запрещён. Проверьте аккаунт и права команды.','Access denied. Check account and team permissions.'),
          429:t('Лимит поиска. Повторите через минуту или после обновления дневного лимита.','Search limit reached. Retry in a minute or after the daily reset.'),
          502:t('Источник временно недоступен. Повторите позже.','Source unavailable. Try later.')
        }[code]
        status.textContent=reason?source+' · '+code+' · '+reason:checking?t('Не удалось проверить права команды.','Could not verify team permissions.'):importing?t('Неверный формат JSON. Проверьте пример импорта.','Invalid JSON. Check the sample format.'):t('Нет ответа сервера. Проверьте соединение.','No server response. Check the connection.')
      }finally{loading=false;controls()}
    }
    try{
      for(const g of await team('teams')) f.space.add(new Option(g.label,g.id))
    }catch{form.querySelector('small').textContent=t('Команды недоступны','Teams unavailable')}
  }
  return {mount}
})()

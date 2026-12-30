// Only project public procurement facts. Never ingest the parties/contact directory.
function shortlist(releases, profile, now=Date.now()) {
  if (!Array.isArray(releases) || releases.length>500 || !['law','armenia'].includes(profile)) throw Error()
  const seen=new Map()
  for(const r of releases){
    const t=r?.tender, name=r?.buyer?.name, title=t?.title, end=t?.tenderPeriod?.endDate
    if(typeof r?.id!=='string'||!/^\d{6}-\d{4}$/.test(r?.id)||typeof name!=='string'||!name.trim()||typeof title!=='string'||
      !Array.isArray(r.tag)||!r.tag.includes('tender')||t.status!=='active'||!(Date.parse(end)>now)||
      !(Date.parse(r.date)<=now && Date.parse(r.date)>=now-30*86400000))continue
    const law=/\b(legal (advi[cs]e|services|support|representation|counsel)|solicitors?|litigation services)\b/i
    const armenia=/\b(armenian (citizenship|nationality)|citizenship (of|in) armenia)\b/i
    const test=profile==='law'?law:armenia
    const excerpt=[title,...String(t.description||'').split(/[.\n]/)].find(s=>test.test(s)&&!/@|\d[\d ()+-]{7}/.test(s))
    if(!excerpt||/software|recruitment|not seeking|no requirement|training only/i.test(title+' '+excerpt))continue
    const key=name.trim().toLowerCase()+'|'+title.trim().toLowerCase()
    if(seen.has(key)&&seen.get(key).date>=r.date)continue
    const pos=Math.max(0,excerpt.search(test)-60)
    seen.set(key,{name:name.trim().slice(0,100),title:title.slice(0,170),evidence:excerpt.slice(pos,pos+220).trim(),
      url:'https://www.find-tender.service.gov.uk/Notice/'+r.id,date:new Date(r.date).toISOString().slice(0,10),
      end:new Date(end).toISOString(),score:test.test(title)?90:65})
  }
  return [...seen.values()].sort((a,b)=>b.score-a.score).slice(0,40)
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
    if(error||!data)throw Error()
    return data
  }
  async function mount(root){
    const live=()=>root.isConnected && page===13 && ready && cloud
    root.innerHTML=card(`<form class="stack">
      <label>${t('Услуга','Service')}<select name="profile"><option value="law">${t('Юридические услуги','Legal services')}</option><option value="armenia">${t('Гражданство Армении','Armenian citizenship')}</option></select></label>
      <label>${t('Источник','Source')}<select name="source"><option value="api">Find a Tender · UK API</option><option value="file">Find a Tender · OCDS JSON</option></select></label>
      <input type="file" accept=".json" name="feed" hidden aria-label="OCDS JSON">
      <label>${t('Куда добавить контакт','Add contact to')}<select name="space"><option value="">${tr('Personal')}</option></select></label>
      <small role="status"></small>
      <button class="primary">${t('Найти клиентов','Find prospects')}</button>
      <small>${t('Ручной запуск · до 100 публикаций за 7 дней из API. Автозапуск, HH, Threads, Instagram и Telegram не подключены.','Manual search · up to 100 notices from 7 days via API. Scheduling, HH, Threads, Instagram and Telegram disconnected.')}</small>
      <small>Find a Tender · Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank" rel="noreferrer">Open Government Licence v3.0</a></small>
      <small>WhatsApp · Email · Telegram · Instagram · LinkedIn — ${t('не подключены. Только черновики.','disconnected. Drafts only.')}</small>
    </form>`)+ '<div role="status"></div><div class="stack"></div>'
    const form=root.querySelector('form'), f=form.elements, status=root.children[1], list=root.children[2]
    let generation=0
    form.onchange=()=>{
      generation++
      f.feed.hidden=f.source.value!=='file'
      list.innerHTML=''
      status.textContent=''
    }
    form.onsubmit=async e=>{
      e.preventDefault()
      const n=++generation, profile=f.profile.value, space=f.space.value
      const target=f.space.selectedOptions[0].textContent
      const current=()=>live()&&generation===n
      list.innerHTML=''
      status.textContent=tr('Loading…')
      try{
        if(space && !(await team('rights',{team:space,kind:'Contacts'})).add)throw Error()
        if(!current())return
        const file=f.feed.files[0]
        if(f.source.value==='file'&&(!file||file.size>5000000))throw Error()
        const feed=f.source.value==='file'?JSON.parse(await file.text()):await edge({action:'search',team:space||null})
        if(!current())return
        const rows=shortlist(feed.releases,profile)
        status.textContent=t('На проверку','Review')+' · '+rows.length+' / '+feed.releases.length+(feed.more?t(' · Только первая страница',' · First page only'):'')
        for(const x of rows){
          const item=document.createElement('div')
          item.className='card stack'
          item.innerHTML=`<h2>${esc(x.name)}</h2><a href="${x.url}" target="_blank" rel="noopener noreferrer">${x.date} · ${esc(x.title)}</a>
          <p>${esc(x.evidence)}</p><small>${t('Срок','Deadline')} · ${new Date(x.end).toLocaleString(locale())}</small>
          <p>${t('Оценка по правилам','Rule score')} · ${x.score}/100 · ${x.score===90?t('услуга в заголовке','service in title'):t('услуга в описании','service in description')}</p>
          <small>${t('Сверьте оригинал и используйте только указанный там канал закупки.','Verify the original and use only its designated procurement channel.')}</small>
          <label>${t('Ответ · вручную','Reply · manual')}<select>
          <option value="none">${t('Нет ответа','No reply')}</option><option value="price">${t('Запрос цены','Price request')}</option><option value="call">${t('Просят звонок','Call requested')}</option><option value="unclear">${t('Неясно','Unclear')}</option><option value="declined">${t('Отказ','Declined')}</option></select></label>
          <button>${t('Подготовить черновик','Prepare draft')} · EN</button>
          <button>${t('Оценить с ИИ','AI review')}</button><p role="status"></p>
          <label>${t('Черновик · не отправляется','Draft · never sent')}<textarea rows="4"></textarea></label>
          <button class="primary">${t('Добавить контакт','Add contact')} · ${esc(target)}</button>
          <button>${t('Пропустить','Skip')}</button><small role="status"></small>`
          list.append(item)
          const [prepare,ai,accept,skip]=item.querySelectorAll('button')
          const signal=item.querySelector('select'),draft=item.querySelector('textarea'),review=item.querySelector('p[role]'),state=item.lastElementChild
          let reason=''
          signal.onchange=()=>{
            reason=review.textContent=draft.value=''
            prepare.disabled=signal.value==='declined'
          }
          prepare.onclick=()=>{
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
            if(!space&&db.rows.some(r=>r.type==='Contacts'&&r.note.includes(x.url))){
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
          skip.onclick=()=>item.remove()
        }
      }catch{if(current())status.textContent=t('Поиск недоступен. Проверьте источник, файл и право создания контактов.','Search unavailable. Check source, file and contact creation rights.')}
    }
    try{
      for(const g of await team('teams')) f.space.add(new Option(g.label,g.id))
    }catch{form.querySelector('small').textContent=t('Команды недоступны','Teams unavailable')}
  }
  return {mount}
})()

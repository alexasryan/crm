// Personal data stays in app.js. This page only calls the team API.
const Teams=(()=>{
 const t=(en,ru)=>lang==='ru'?ru:en
 const kinds=['Contacts','Companies','Deals','Tasks']
 let group,people=[],kind=kinds[0],offset=0,query='',items=[],rights={},serial=0
 const rpc=async(op,args={})=>{
  const {data,error}=await supa.rpc('team_ui',{op,args})
  if(error)throw Error()
  return data
 }
 const action=(label,fn,c='')=>'<button type="button" class="'+c+'" onclick="Teams.run(\''+fn+'\')">'+esc(label)+'</button>'
 const select=(name,arr,chosen)=>'<select name="'+name+'">'+arr.map(([v,l])=>'<option value="'+esc(v)+'" '+(v===chosen?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select>'
 const field=(label,html)=>'<label>'+esc(label)+html+'</label>'
 const input=(name,value='',type='text')=>'<input required maxlength="100" name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+(type==='number'?'min="0" max="999999999"':'')+'>'
 const form=(fn,html,label)=>'<form class=stack onsubmit="event.preventDefault();Teams.run(\''+fn+'\',this)">'+html+'<button class=primary>'+esc(label)+'</button></form>'
 const names=()=>kinds.map(k=>[k,tr(k)])
 let groups=[],active='open',pending=false
 const panel=()=>document.getElementById('team-panel')
 function leave(){serial++;pending=false;group=null;people=[];items=[];groups=[];query='';offset=0;active='open'}
 function mount(){serial++;pending=false;run(group?'list':'open')}
 function show(html){
  const root=panel()
  if(!root)return
  const tab=(label,fn)=>action(label,fn,active===fn?'primary':'')
  root.innerHTML='<div class="row workspaces"><button onclick="go(0)">← '+tr('Personal')+'</button>'+tab(t('All teams','Все команды'),'open')+groups.map(g=>action(g.label,'enter:'+g.id,group?.id===g.id?'selected':'')).join('')+'</div><div class="row spread"><h2 tabindex="-1">'+esc(group?.label||t('My teams','Мои команды'))+'</h2>'+action(t('My ChatGPT','Мой ChatGPT'),'link')+'</div>'+
   (group?'<div class="row teamnav">'+tab(t('Records','Записи'),'records')+tab(tr('Tasks'),'tasks')+(group.owner?tab(t('Employees','Сотрудники'),'members')+tab(t('Permissions','Права'),'permissions')+tab(t('Audit','Журнал'),'audit'):'')+'</div>':'')+
   '<div class="team-content">'+html+'</div>'
  root.removeAttribute('aria-busy')
  root.querySelector('h2')?.focus({preventScroll:true})
  window.scrollTo(0,0)
 }
 async function run(command,el){
  if(!cloud||pending||!panel())return
  const n=++serial,[op,arg]=command.split(':'),data=el?Object.fromEntries(new FormData(el)):{}
  const call=async(fn,x={})=>{
   let result=await rpc(fn,{...x,team:group?.id})
   if(n!==serial||!cloud)throw Error()
   return result
  }
  pending=true
  panel().setAttribute('aria-busy','true')
  try{
   if(op==='link'||op==='issue'||op==='finish'){
    active='link'
    const message='<p>'+t('Use only your own ChatGPT account and private Prism plugin. Access to Sites is separate. Never use another person’s code.','Используйте только свой аккаунт ChatGPT и личный плагин Prism. Доступ к Sites предоставляется отдельно. Не вводите чужие коды.')+'</p>'
    if(mode==='off'){show(message+'<p>'+t('Enable ChatGPT access in Settings first.','Сначала разрешите доступ ChatGPT в настройках.')+'</p><button onclick="go(10)">'+tr('Settings')+'</button>');return}
    if(op==='link'){show(message+action(t('Generate my code','Создать мой код'),'issue','primary'));return}
    if(op==='finish'&&!confirm(t('Link your own chat with the selected permissions? ','Подключить свой чат с выбранными правами? ')+tr(mode)))return
    const result=await supa.rpc('my_link',{reply:op==='finish'?data.reply.trim():null})
    if(n!==serial)return
    if(result.error)throw Error()
    if(result.data.linked){show('<h3>'+t('Your ChatGPT is linked','Ваш ChatGPT подключён')+'</h3><p>'+t('Turn access off in Settings to unlink.','Для разрыва связи отключите доступ в настройках.')+'</p>');return}
    show(message+'<p>'+t('Within five minutes, send this request to your own Prism plugin. Paste its reply below.','За пять минут отправьте этот запрос своему плагину Prism и вставьте ответ ниже.')+'</p><textarea aria-label="ChatGPT" readonly onclick="this.select()">Prism begin_pairing request_code='+esc(result.data.request_code)+'</textarea>'+form('finish',field(t('Confirmation code','Код подтверждения'),input('reply')),t('Confirm link','Подтвердить связь')))
    return
   }
   if(op==='tasks'||op==='records'){kind=op==='tasks'?'Tasks':'Contacts';offset=0;query=''}
   if(op==='newStaff'){
    active='members'
    show('<h3>'+t('Add employee','Новый сотрудник')+'</h3><p>'+t('The employee registers with this email, verifies it and chooses their own password. Send the invitation code privately.','Сотрудник сам регистрируется с этой почтой, подтверждает адрес и задаёт пароль. Передайте код приглашения лично.')+'</p>'+form('invite',field(t('Employee name','Имя сотрудника'),input('display_name'))+field(t('Unique email','Уникальный email'),input('email','','email')),t('Generate invitation','Создать приглашение')))
    return
   }
   if(op==='open'||op==='create'||op==='accept'){
    group=null;people=[];items=[];query='';offset=0
    if(op!=='open')await call(op,data)
    groups=await call('teams');active='open'
    show('<p>'+t('New teams start empty. Personal records stay private.','Новые команды пусты. Личные записи остаются отдельными.')+'</p>'+groups.map(g=>action(g.label+(g.owner?' · '+t('Owner','Владелец'):''),'enter:'+g.id)).join('')+form('create',field(t('New team','Новая команда'),input('label').replace('100','80')),t('Create','Создать'))+form('accept',field(t('Invitation code','Код приглашения'),input('code')),t('Join','Вступить')))
    return
   }
   if(op==='enter'){
    items=[];people=[];rights={}
    groups=await call('teams');group=groups.find(g=>g.id===arg)
    if(!group)throw Error()
    kind=kinds[0];offset=0;query=''
   }
   if(op==='invite'||op==='cancel'){
    const result=await call(op,data)
    show(result.code?'<p>'+t('Share privately with the specified recipient. Valid once for 24 hours. No email was sent.','Передайте лично указанному сотруднику. Код действует один раз в течение суток. Письмо не отправлялось.')+'</p><input readonly onclick="this.select()" value="'+esc(result.code)+'">':t('Invitation cancelled','Приглашение отменено'))
    return
   }
   if(op==='audit'){
    active='audit';const rows=await call('audit')
    const actions={invite:'Приглашение',accept:'Вступление',create:'Создание команды',revoke:'Отзыв',grant:'Права',cancel:'Отмена',assign:'Назначение',edit:'Правка',delete:'Удаление',list:'Просмотр',summary:'Сводка',stage:'Этап',add:'Создание'}
    show(rows.map(r=>'<div class=card>'+esc(new Date(r.at).toLocaleString(locale()))+' · '+esc(r.via)+' · '+esc(t(r.action,actions[r.action]||r.action))+' '+esc(tr(r.kind||''))+'<br><small>'+esc(r.actor)+' → '+esc(r.target||'')+'</small></div>').join(''))
    return
   }
   if(op==='grant'||op==='revoke'){
    if(!confirm(t('Apply access changes?','Применить изменения доступа?')))return
    await call(op,{...data,person:arg,...Object.fromEntries(['add','edit','delete','mcp'].map(k=>[k,data[k]==='on']))})
   }
   if(['members','permissions','grant','revoke'].includes(op)){
    people=await call('members')
    active=op==='permissions'||op==='grant'?'permissions':'members'
    show((active==='members'?action(t('+ Employee','+ Сотрудник'),'newStaff','primary'):'<p>'+t('Choose an employee to set permissions by record type.','Выберите сотрудника, чтобы настроить права по типам записей.')+'</p>')+
      (people.map((p,i)=>action((p.display_name||'')+' · '+p.email,'person:'+i,'item')).join('')||'<p>'+t('No employees yet','Сотрудников пока нет')+'</p>')+
      (active==='members'?'<details><summary>'+t('Cancel invitation','Отозвать приглашение')+'</summary>'+form('cancel',field('Email',input('email','','email')),t('Cancel invitation','Отозвать код'))+'</details>':''))
    return
   }
   if(op==='person'){
    active='permissions';const p=people[+arg]
    show('<b>'+esc(p.display_name||p.email)+'</b><div class="rights-grid">'+kinds.map(k=>{
     const g=p.rights?.find(x=>x.kind===k)||{}
     return form('grant:'+p.id,'<h3>'+tr(k)+'</h3><input type=hidden name=kind value="'+k+'">'+field(t('Read and action scope','Область чтения и действий'),select('scope',[['none',t('None','Нет доступа')],['own',t('Own','Свои')],['assigned',t('Own + assigned','Свои и назначенные')],['all',t('All team records','Все записи команды')]],g.scope))+['add','edit','delete','mcp'].map((x,i)=>'<label class=row><input type=checkbox name="'+x+'" '+(g[x==='mcp'?x:'can_'+x]?'checked':'')+'>'+[t('Create','Создание'),t('Edit','Изменение'),t('Delete','Удаление'),'ChatGPT'][i]+'</label>').join(''),tr('Save'))
    }).join('')+'</div>'+action(t('Revoke membership','Исключить сотрудника'),'revoke:'+p.id,'danger'))
    return
   }
   if(op==='record'){
    const x=arg?items[+arg]:null
    if(group.owner&&x)people=await call('members')
    if(x&&!rights.edit){show('<div class="card stack"><h3>'+esc(x.name)+'</h3><p>'+esc(x.note)+'</p><b>'+tr(x.status)+' · '+esc(x.day)+(kind==='Deals'?' · '+money(x.amount):'')+'</b></div>'+(rights.delete?action(tr('Delete'),'delete:'+arg,'danger'):''));return}
    show(form(x?'edit:'+arg:'add',field(tr('Name'),input('name',x?.name))+field(tr('Date'),input('day',x?.day||now,'date'))+(kind==='Deals'?field('USD',input('amount',x?.amount||0,'number')):'')+(x&&['Tasks','Deals'].includes(kind)?field(tr('Status'),select('stage',(kind==='Tasks'?['Open','Done']:stages).map(s=>[s,tr(s)]),x.status)):'')+field(t('Notes','Заметки'),'<textarea maxlength=3000 name=note>'+esc(x?.note)+'</textarea>'),tr('Save'))+(group.owner&&x?form('assign:'+arg,field(t('Assignee','Назначить'),select('person',[['',tr('None')],...people.map(p=>[p.id,p.email])],x.assignee)),t('Assign','Назначить')):'')+(x&&rights.delete?action(tr('Delete'),'delete:'+arg,'danger'):''))
    return
   }
   if(['add','edit','assign','delete'].includes(op)){
    if(op==='delete'&&!confirm(t('Remove this record?','Удалить запись?')))return
    const x=items[+arg]
    await call(op,{kind,...data,person:data.person||null,id:x?.id,rev:x?.rev})
   }
   if(op==='filter'){kind=data.kind;query=data.query;offset=0}
   if(op==='page')offset=+arg
   active=kind==='Tasks'?'tasks':'records';const filters=form('filter',field(t('Section','Раздел'),select('kind',names(),kind))+field(tr('Search'),input('query',query).replace('required','')),t('Show','Показать'))
   try{rights=await call('rights',{kind});items=await call('list',{kind,query,offset})}
   catch{if(n===serial)show(filters+'<p>'+t('No access or unavailable.','Нет доступа или раздел недоступен.')+'</p>');return}
   show(filters+(rights.add?action('+ '+tr(kind),'record'):'')+(items.map((x,i)=>action(x.name+' · '+tr(x.status)+' · '+new Date(x.day+'T12:00').toLocaleDateString(locale()),'record:'+i)).join('')||tr('No records'))+'<div class=row>'+(offset?action('←','page:'+(offset-25)):'')+(items.length===25?action('→','page:'+(offset+25)):'')+'</div>')
  }catch{if(n===serial)show('<p role=alert>'+t('Check access, duplicate email, invitation or record version.','Проверьте права, уникальность почты, код или версию записи.')+'</p>'+action(t('Teams','Команды'),'open'))}
  finally{if(n===serial){pending=false;panel()?.removeAttribute('aria-busy')}}
 }
 return {run,leave,mount}
})()

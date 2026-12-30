import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const run = (q) => db.exec(q),
  rows = async (q) => (await db.query(q)).rows;
const [a, b, r] = [1, 2, 3].map(
  (n) => "00000000-0000-4000-8000-00000000000" + n,
);
await run(
  `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz default now(),deleted_at timestamptz,banned_until timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.uid',true),'')::uuid$$;grant usage on schema auth to authenticated;`,
);
for (const file of fs.readdirSync("supabase/migrations").sort())
  await run(fs.readFileSync("supabase/migrations/" + file, "utf8"));
await run(
  `insert into auth.users(id,email) values('${a}','a@example.org'),('${b}','b@example.org');set role authenticated;set request.uid='${a}'`,
);
const prefs = `'{"lang":"ru","dark":false,"goal":10000,"access_mode":"read"}'`;
const add = `'[{"id":"${r}","type":"Contacts","name":"Alice","day":"2026-01-01","amount":0,"time":"12:00","status":"Lead","note":""}]'`;
await run(`select commit_changes(0,${add},'{}',${prefs})`);
assert.equal((await rows("select * from contacts")).length, 1);
await assert.rejects(run(`select commit_changes(0,${add},'{}',${prefs})`));
await run(`set request.uid='${b}'`);
assert.equal((await rows(`select * from records where id='${r}'`)).length, 0);
await assert.rejects(run(`update records set name='X' where id='${r}'`));
await assert.rejects(run(`delete from records where id='${r}'`));
await run(
  `select commit_changes(0,'[]','{${r}}',${prefs});set request.uid='${a}'`,
);
assert.equal((await rows("select * from contacts"))[0].name, "Alice");
await run("set role anon");
await assert.rejects(run("select snapshot()"));
await assert.rejects(run("select * from records"));
console.log("PASS signup, owner read, conflict, isolation, ID tampering, anon");

import { mcp } from "../server/mcp.mjs";
const proof = crypto.randomUUID().replaceAll("-", "").repeat(2);
await run(
  `reset role; insert into prism.bridge values(sha256(convert_to('${proof}','UTF8')));set role anon`,
);
const call = (mail, op, args = {}) =>
  db.query("select prism_tool($1,$2,$3) as value", [mail, op, args]);
await assert.rejects(call("sites:a", "list_contacts"));
await db.query("select set_config('request.headers',$1,false)", [
  JSON.stringify({ "x-prism-proof": proof }),
]);
const begin=async s=>(await call(s,"begin_pairing",{confirmed:true})).rows[0].value.pairing_reference
const confirmCode=async (uid,ref)=>{
 await run("set role authenticated;set request.uid='"+uid+"'")
 try{return await db.query('select confirm_prism_pair($1)',[ref])}finally{await run('set role anon')}
}
await assert.rejects(call("sites:a","get_dashboard_summary"))
let one=await begin('sites:a'),two=await begin('sites:a')
await assert.rejects(confirmCode(a,one))
await confirmCode(a,two)
await assert.rejects(confirmCode(b,two))
const three=await begin('sites:b')
await run("reset role;update prism.pairs set expires=now()-interval '1 minute' where workspace is null;set role anon")
await assert.rejects(confirmCode(b,three))
await confirmCode(b,await begin('sites:b'))
await run("set request.uid='"+a+"'")
assert.equal(
  (await call("sites:a", "search_contacts", { query: "ali" })).rows[0]
    .value.length,
  1,
);
assert.equal(
  (await call("sites:b", "get_contact", { id: r })).rows[0].value.length,
  0,
);
await assert.rejects(
  call("sites:a", "create_task", { name: "Demo", confirmed: true }),
);
const consent = async (mode) =>
  run(
    `set role authenticated;select commit_changes((select revision from workspaces),'[]','{}',${prefs.replace("read", mode)});set role anon`,
  );
await consent("write");
const env = { PRISM_PROOF: proof, PRISM_PUBLIC: "unit-test" };
const request = (method, name, args, auth = true) =>
  new Request("https://test.invalid/mcp", {
    method: "POST",
    headers: auth
      ? {
          "oai-authenticated-user-email": "other@example.org",
          "oai-authenticated-user-id": "a",
        }
      : {},
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: { name, arguments: args },
    }),
  });
const send = async (url, { body }) => {
  let { mail, op, args } = JSON.parse(body);
  try {
    return Response.json((await call(mail, op, args)).rows[0].value);
  } catch {
    return new Response(null, { status: 403 });
  }
};
assert.equal(
  (await mcp(request("tools/list", null, {}, false), env)).status,
  401,
);
assert.equal(
  (await (await mcp(request("tools/list"), env)).json()).result.tools.length,
  18,
);
assert.ok(
  (
    await (
      await mcp(
        request("tools/call", "create_task", {
          name: "Demo",
          day: "2026-12-29",
        }),
        env,
        send,
      )
    ).json()
  ).error,
);
assert.match(
  (
    await (
      await mcp(
        request("tools/call", "create_task", {
          name: "Demo",
          day: "2026-12-29",
          confirmed: true,
        }),
        env,
        send,
      )
    ).json()
  ).result.content[0].text,
  /saved/,
);
await consent("off");
assert.equal(
  (await mcp(request("tools/call", "list_contacts", {}), env, send)).status,
  403,
);
console.log(
  "PASS MCP discovery, search, ID isolation, denial, confirmed write, revoke",
);
await consent('write')
await assert.rejects(call('sites:a','list_tasks'))
await assert.rejects(confirmCode(a,two))
console.log('PASS expiry, supersession, replay, distinct email, revoke + re-enable')
const ui=async (person,op,args={})=>{
 await run("set role authenticated; set request.uid='"+person+"'")
 try{return (await db.query("select team_ui($1,$2) v",[op,args])).rows[0].v}
 finally{await run('set role anon')}
}
const bot=async (subject,op,args={})=>(await db.query('select prism_team_tool($1,$2,$3) v',[subject,op,args])).rows[0].v
const {team}=await ui(a,'create',{label:'Studio'})
const owner=(op,args={})=>ui(a,op,{team,...args}), staff=(op,args={})=>ui(b,op,{team,...args})
const {code}=await owner('invite',{display_name:'Sam',email:'b@example.org'})
await assert.rejects(owner('invite',{display_name:'Sam',email:'B@Example.org'}))
await assert.rejects(ui(a,'accept',{code}))
await ui(b,'accept',{code})
assert.equal((await owner('members'))[0].display_name,'Sam')
await assert.rejects(owner('invite',{email:'b@example.org',display_name:'Another'}))
await assert.rejects(staff('invite',{email:'c@example.org',display_name:'Another'}))
await assert.rejects(ui(b,'accept',{code}))
await assert.rejects(staff('grant',{person:b,kind:'Contacts',scope:'all'}))
await assert.rejects(staff('members'))
await assert.rejects(staff('audit'))
await assert.rejects(run('select * from prism.items'))
await run('set role authenticated')
await assert.rejects(run('select * from prism.items'))
await assert.rejects(run("select prism.team_call(null,false,'teams','{}')"))
await run('set role anon')
await assert.rejects(run("select team_ui('teams','{}')"))
await confirmCode(a,await begin('sites:a'))
await assert.rejects(bot('sites:forged','list_contacts',{team}))
const second=(await ui(b,'create',{label:'Other'})).team
await assert.rejects(ui(a,'list',{team:second,kind:'Contacts'}))
assert.equal((await owner('list',{kind:'Contacts'})).length,0)
for(const [kind,method] of Object.entries({Contacts:'list_contacts',Companies:'list_companies',Deals:'list_deals',Tasks:'list_tasks'})){
 const grant=opts=>owner('grant',{person:b,kind,...opts})
 const {id}=await owner('add',{kind,name:'Restricted'})
 await assert.rejects(staff('list',{kind}))
 await assert.rejects(bot('sites:b',method,{team}))
 await grant({scope:'own',add:true})
 let mine=await staff('add',{kind,name:'Own'})
 assert.equal((await staff('list',{kind})).length,1)
 await assert.rejects(staff('edit',{kind,id:mine.id,name:'Blocked',rev:1}))
 await assert.rejects(bot('sites:b',method,{team}))
 await owner('assign',{id,kind,person:b,rev:1})
 await grant({scope:'assigned',edit:true,mcp:true})
 assert.equal((await bot('sites:b',method,{team})).length,2)
 await assert.rejects(bot('sites:b','team_edit_record',{team,kind,id,name:'Denied',confirmed:true,rev:2}))
 await staff('edit',{kind,id,name:'OK',rev:2})
 await assert.rejects(staff('edit',{kind,id,name:'Replay',rev:2}))
 await assert.rejects(staff('delete',{kind,id,rev:3}))
 await grant({scope:'all',delete:true,edit:true,add:true,mcp:true})
 await owner('add',{kind,name:'Unassigned'})
 assert.equal((await staff('list',{kind})).length,3)
 await staff('delete',{kind,id:mine.id,rev:1})
}
await run("set request.uid='"+b+"'")
await consent('write')
for(const op of ['create_contact','create_task','create_deal','team_create_company']){
 await assert.rejects(bot('sites:b',op,{team,name:'Denied'}))
 await bot('sites:b',op,{team,name:'Synthetic',confirmed:true})
}
for(const op of ['get_dashboard_summary','list_calendar_events','search_contacts','search_deals','get_contact','get_deal','list_my_teams'])await bot('sites:b',op,{team})
const deal=(await bot('sites:b','search_deals',{team,query:'Synthetic'}))[0]
await bot('sites:b','update_deal_stage',{team,id:deal.id,rev:deal.rev,stage:'Proposal',confirmed:true})
await bot('sites:b','team_edit_record',{team,id:deal.id,kind:'Deals',rev:deal.rev+1,name:'Changed',confirmed:true})
await assert.rejects(bot('sites:b','delete',{team,id:deal.id,confirmed:true}))
await consent('off')
await assert.rejects(bot('sites:b','list_deals',{team}))
await consent('write')
await assert.rejects(bot('sites:b','list_deals',{team}))
await confirmCode(b,await begin('sites:b'))
await owner('revoke',{person:b})
await assert.rejects(staff('list',{kind:'Deals'}))
await assert.rejects(bot('sites:b','list_deals',{team}))
assert.ok((await owner('audit')).some(x=>x.action==='revoke'))
await ui(b,'accept',await owner('invite',{display_name:'Sam',email:'b@example.org'}))
await assert.rejects(staff('list',{kind:'Deals'}))
assert.equal((await call('sites:a','list_contacts')).rows[0].value.length,1)
console.log('PASS teams, grants, assignment, isolation, MCP, revocation, rejoin, personal regression')
// Check the worker routing and the rendering controller against the same isolated DB.
let routed=false
const transport=async (url,options)=>{
 assert.ok(url.endsWith('/prism_team_tool'))
 const {mail,op,args}=JSON.parse(options.body)
 routed=true
 return Response.json(await bot(mail,op,args))
}
assert.equal((await mcp(request('tools/call','list_contacts',{team}),env,transport)).status,200)
assert.equal(routed,true)
await assert.rejects(bot('sites:b','team_edit_record',{team,kind:'Contacts',rev:1,id:r,name:'blocked',confirmed:true}))
const oldCode=await owner('invite',{display_name:'Sam',email:'c@example.org'})
await owner('cancel',{email:'c@example.org'})
assert.equal((await rows("select count(*)::int n from public.profiles").catch(()=>[])).length,0)
await run('reset role')
assert.equal((await rows("select count(*)::int n from prism.invites where not used"))[0].n,0)
await run('set role anon')
import vm from 'node:vm'
const teamSource=fs.readFileSync('teams.js','utf8')
for(const lang of ['en','ru']){
 let dialog={querySelector(){},setAttribute(){},removeAttribute(){}}
 const ctx={lang,window:{scrollTo(){}},document:{getElementById:()=>dialog},cloud:true,busy:false,now:'2026-12-28',locale:()=>lang,tr:x=>x,esc:x=>String(x).replaceAll('<','&lt;'),confirm:()=>true,dialog,FormData:class {constructor(obj){return Object.entries(obj)}},supa:{rpc:async(name,{op,args})=>{assert.equal(name,'team_ui');return {data:await ui(a,op,args)}}}}
 vm.runInNewContext(teamSource+';this.dispatch=Teams.run',ctx)
 await ctx.dispatch('open')
 assert.match(dialog.innerHTML,/Studio/)
 await ctx.dispatch('enter:'+team)
 assert.match(dialog.innerHTML,/Unassigned/)
 await ctx.dispatch('members')
 assert.match(dialog.innerHTML,/b@example.org/)
 await ctx.dispatch('newStaff')
 assert.match(dialog.innerHTML,/display_name/)
 assert.doesNotMatch(dialog.innerHTML,/type="password"/)
 await ctx.dispatch('permissions')
 await ctx.dispatch('person:0')
 assert.equal((dialog.innerHTML.match(/type=checkbox/g)||[]).length,16)
 await ctx.dispatch('audit')
 assert.match(dialog.innerHTML,/CRM/)
 await ctx.dispatch('list')
 await ctx.dispatch('record')
 assert.match(dialog.innerHTML,/name="name"/)
 await ctx.dispatch('add',{name:'<script>synthetic</script>',day:'2026-12-28'})
 assert.match(dialog.innerHTML,/&lt;script>/)
 assert.ok(!dialog.innerHTML.includes('<script>'))
 await ctx.dispatch('filter',{kind:'Companies',query:''})
 assert.match(dialog.innerHTML,/Unassigned/)
}
console.log('PASS worker route + RU/EN controller with synthetic Postgres')
const issueLink=async user=>{
 await run("set role authenticated;set request.uid='"+user+"'")
 try{return (await db.query("select my_link(null) v")).rows[0].v}finally{await run("set role anon")}
}
const finish=async (user,code)=>{
 await run("set role authenticated;set request.uid='"+user+"'")
 try{return (await db.query('select my_link($1) v',[code])).rows[0].v}finally{await run('set role anon')}
}
const reply=async (ref,subject='sites:new')=>(await db.query("select answer_link($1,'begin_pairing',$2) v",[subject,{request_code:ref,confirmed:true}])).rows[0].v.confirmation_code
assert.ok((await issueLink(a)).linked)
await run("set request.uid='"+b+"'")
await consent('off')
await consent('read')
const stale=(await issueLink(b)).request_code
const active=(await issueLink(b)).request_code
await assert.rejects(reply(stale))
await assert.rejects(reply(active,'sites:a'))
const back=await reply(active)
await assert.rejects(reply(active))
await assert.rejects(finish(a,back))
await run("set request.uid='"+b+"'")
await consent('off')
await consent('read')
await assert.rejects(finish(b,back))
const expired=(await issueLink(b)).request_code
await run("reset role;update prism.link_requests set expires=now()-interval '1 second';set role anon")
await assert.rejects(reply(expired))
const ticket=(await issueLink(b)).request_code
const response=await mcp(request('tools/call','begin_pairing',{request_code:ticket,confirmed:true}),env,async(url,opt)=>{
 assert.ok(url.endsWith('/answer_link'))
 const result=await reply(JSON.parse(opt.body).args.request_code)
 return Response.json({confirmation_code:result})
})
const answer=JSON.parse((await response.json()).result.content[0].text).confirmation_code
assert.ok((await finish(b,answer)).linked)
await assert.rejects(finish(b,answer))
assert.ok((await issueLink(a)).linked)
await run("set request.uid='"+b+"'")
await consent('off')
await assert.rejects(call('sites:new','list_contacts'))
console.log('PASS named invite, duplicate denial, pairing, wrong user, expiry, replay, revoke, owner preservation')
// Exercise the page entry point and both navigation paths without any browser storage.
for(const lang of ['ru','en']){
 const nodes={}
 function element(id){
  return nodes[id] ||= {innerHTML:'',classList:{toggle(){}},lastElementChild:{lastElementChild:{remove(){}}},querySelector(){},querySelectorAll(){return []},showModal(){this.open=true},close(){this.open=false},setAttribute(){},removeAttribute(){}}
 }
 const context={lang,document:{getElementById:element,querySelector:element,documentElement:{},body:element('body'),createTreeWalker:()=>({nextNode:()=>false})},NodeFilter:{SHOW_TEXT:4},ready:true,cloud:true,crypto,localStorage:{getItem:()=>null},window:{scrollTo(){}},scrollTo(){},persist(){},boot(){},locale:()=>lang,busy:false,supa:{rpc:async(_,v)=>({data:await ui(a,v.op,v.args)})}}
 vm.createContext(context)
 for(const name of ['icons.js','i18n.js','teams.js','app.js'])vm.runInContext(fs.readFileSync(name,'utf8'),context)
 vm.runInContext('db=seed()',context)
 context.menu()
 assert.ok(nodes.dialog.innerHTML.includes(lang==='ru'?'Команды':'Teams'))
 context.go(12)
 await new Promise(resolve=>setImmediate(resolve))
 assert.match(nodes.nav.innerHTML,/go\(12\)/)
 assert.match(nodes.section.innerHTML,/team-panel/)
 assert.equal(nodes.dialog.open,false)
 context.go(0)
 assert.ok(!nodes.section.innerHTML.includes('team-panel'))
}
console.log('PASS personal/team switch and sidebar/More wiring')
const notice={kind:'Contacts',name:'Synthetic',note:'https://www.find-tender.service.gov.uk/Notice/000001-2026\nDemo'}
const fresh=(await ui(a,'create',{label:'Other'})).team
await assert.rejects(ui(b,'add',{...notice,team:fresh}))
await owner('add',notice)
await assert.rejects(owner('add',notice))
await ui(a,'add',{...notice,team:fresh})
assert.ok((await ui(a,'list',{kind:'Contacts',team:fresh})).some(x=>x.note===notice.note))
console.log('PASS isolated notice reload, duplicates, foreign team denied')
for(const url of ['https://ted.europa.eu/en/notice/-/detail/123456-2026','https://www.fl.ru/projects/123456/example.html']){
 const entry={...notice,note:url+'\ncheck'}
 await owner('add',entry)
 await assert.rejects(owner('add',entry))
 await ui(a,'add',{...entry,team:fresh})
}
const reserve=async(person,dest)=>{
 await run("set role authenticated;set request.uid='"+person+"'")
 try{return (await db.query("select reserve_prospect('qualify',$1) ok",[dest])).rows[0].ok}
 finally{await run("set role anon")}
}
await assert.rejects(reserve(b,fresh))
await assert.rejects(run("select reserve_prospect('search',null)"))
assert.equal(await reserve(a,fresh),true)
assert.equal(await reserve(a,null),false)
assert.equal(await reserve(b,null),true)
console.log('PASS authorized reservation, cooldown across destinations, deny anon and foreign team')
const {exercise}=await import('./prospects.mjs')
const personQuery=async(sql,params=[])=>{
 await run("set role authenticated;set request.uid='"+a+"'")
 try{return (await db.query(sql,params)).rows[0].v}
 finally{await run('set role anon')}
}
await exercise({
 team:(await ui(a,'create',{label:'Synthetic team'})).team,
 ui:(op,args)=>ui(a,op,args),
 write:row=>personQuery("select commit_changes((snapshot()->>'revision')::bigint,$1::jsonb,'{}',"+prefs+") v",[JSON.stringify([row])]),
 reopen:async()=> (await personQuery('select snapshot() v')).rows
})
// Only in the disposable PGlite database. No outbound access.
await run(`reset role; create schema net;create table net._http_response(id bigint,status_code int,headers jsonb,content text);
create sequence net.seq;
create function net.http_get(url text, headers jsonb,timeout_milliseconds int) returns bigint language sql as $$select nextval('net.seq')$$;
select prism.watch_tick();`)
const checkWatch=async(user,op=null)=>{
 await run("set role authenticated;set request.uid='"+user+"'")
 try{return (await db.query("select prospect_watch('armenia',$1,array['citizenship']) v",[op])).rows[0].v}
 finally{await run('reset role')}
}
await assert.rejects(checkWatch(a,true))
await run("update prism.watch_source set approved=true")
await checkWatch(a,true)
await run("set role authenticated")
await assert.rejects(run("select prism.watch_tick()"))
await run("reset role;select prism.watch_tick();select prism.watch_tick()")
assert.equal(Number((await rows("select last_value from net.seq"))[0].last_value),1)
const post=(id,quote)=>'<item><title><![CDATA[Armenian citizenship]]></title><link>https://www.fl.ru/projects/'+id+'/example.html</link><category>Юриспруденция</category><description><![CDATA['+quote+']]></description><pubDate>'+new Date(Date.now()-60000).toUTCString()+'</pubDate></item>'
const xml='<rss>'+post(1234567,'Ready to hire a lawyer for Armenian citizenship')+post(1234568,'General question')+post(1234569,'Will pay after deposit')+'</rss>'
for(const id of [1,2]){
 await db.query("insert into net._http_response values($1,200,'{}',$2)",[id,xml])
 await run("update prism.watch_source set due=null;select prism.watch_tick()")
 assert.equal((await checkWatch(a)).queue.length,1)
}
assert.equal((await checkWatch(b)).queue.length,0)
assert.equal((await checkWatch(a)).history[0].new,0)
await checkWatch(a,false)
await run("update prism.watch_source set due=null;select prism.watch_tick()")
assert.equal((await checkWatch(a)).due,null)
assert.equal((await checkWatch(a)).history[0].status,'timeout')
console.log('PASS watch offline, private dispatch, cooldown, paid intent, dedupe, isolation, pause, errors')
const {checkTelegram}=await import('./telegram.mjs')
await checkTelegram(db,a,b)
await db.close()

await import('./startup.mjs')



await import('./bot-menu.mjs')

for (const lang of ['ru','en']) {
 const el={isConnected:true},status={linked:false,intake:false,enabled:false,automatic:false}
 const ui={lang,ready:true,cloud:true,$:()=>el,tr:x=>x,btn:x=>x,supa:{rpc:async()=>({data:status})}}
 const code=fs.readFileSync('app.js','utf8')
 vm.runInNewContext(code.slice(code.indexOf('async function telegramPanel')),ui)
 await ui.telegramPanel()
 assert.ok(el.innerHTML.includes('https://t.me/KonturTriadaBot'))
 assert.ok(el.innerHTML.includes(lang==='ru'?'Приём выключен':'Intake off'))
 assert.ok(el.innerHTML.includes('telegram-inbox'))
 assert.ok(!el.innerHTML.includes('/start'))
 Object.assign(status,{linked:true,intake:true,enabled:true})
 await ui.telegramPanel()
 assert.ok(el.innerHTML.includes(lang==='ru'?'Автоуведомления выключены':'Automatic alerts off'))
 status.automatic=true
 await ui.telegramPanel()
 assert.ok(el.innerHTML.includes(lang==='ru'?'Автоуведомления разрешены':'Automatic alerts opted in'))
}
console.log('PASS RU/EN Telegram panel, linked, disabled intake, separate alert consent')

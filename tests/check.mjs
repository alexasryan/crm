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
const {code}=await owner('invite',{email:'b@example.org'})
await assert.rejects(ui(a,'accept',{code}))
await ui(b,'accept',{code})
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
await ui(b,'accept',await owner('invite',{email:'b@example.org'}))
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
const oldCode=await owner('invite',{email:'c@example.org'})
await owner('cancel',{email:'c@example.org'})
assert.equal((await rows("select count(*)::int n from public.profiles").catch(()=>[])).length,0)
await run('reset role')
assert.equal((await rows("select count(*)::int n from prism.invites where not used"))[0].n,0)
await run('set role anon')
import vm from 'node:vm'
const teamSource=fs.readFileSync('teams.js','utf8')
for(const lang of ['en','ru']){
 let dialog={classList:{add(){}},querySelector(){},addEventListener(){},showModal(){this.open=true}}
 const ctx={lang,cloud:true,busy:false,now:'2026-12-28',locale:()=>lang,tr:x=>x,esc:x=>String(x).replaceAll('<','&lt;'),confirm:()=>true,dialog,FormData:class {constructor(obj){return Object.entries(obj)}},supa:{rpc:async(name,{op,args})=>{assert.equal(name,'team_ui');return {data:await ui(a,op,args)}}}}
 vm.runInNewContext(teamSource+';this.dispatch=Teams.run',ctx)
 await ctx.dispatch('open')
 assert.match(dialog.innerHTML,/Studio/)
 await ctx.dispatch('enter:'+team)
 assert.match(dialog.innerHTML,/Unassigned/)
 await ctx.dispatch('members')
 assert.match(dialog.innerHTML,/b@example.org/)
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
await db.close()

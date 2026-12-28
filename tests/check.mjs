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

import { mcp, pairPage } from "../server/mcp.mjs";
const proof = crypto.randomUUID().replaceAll("-", "").repeat(2);
await run(
  `reset role; insert into prism.bridge values(sha256(convert_to('${proof}','UTF8')));set role anon`,
);
const call = (subject, op, args = {}) =>
  db.query("select prism_tool($1,$2,$3) as value", [subject, op, args]);
await assert.rejects(call("site-a", "list_contacts"));
await db.query("select set_config('request.headers',$1,false)", [
  JSON.stringify({ "x-prism-proof": proof }),
]);
const pair=async (who,action,fp=null)=>{
 await run("set role authenticated;set request.uid='"+who+"'");
 const value=(await db.query('select prism_pair($1,$2) as result',[action,fp])).rows[0].result
 await run('set role anon');return value
}
const origin='https://prism-crm-7g42.warmmacaron4.chatgpt.site'
const bridge={PRISM_PROOF:proof,PRISM_PUBLIC:'test'}
const code='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.slice(0,20)
const fp=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))).toString('hex')
const redeem=async(subject,body={code},source=origin)=>{
const headers={origin:source,'content-type':'application/json'}
if(subject)headers['oai-authenticated-user-id']=subject
const req=new Request(origin+'/link',{method:'POST',headers,body:JSON.stringify(body)})
return (await pairPage(req,bridge,async(url,{body})=>{
 const args=JSON.parse(body)
 assert.equal(args.subject,subject)
 assert.ok(!body.includes(code))
 return Response.json((await db.query('select prism_redeem($1,$2) as result',[args.subject,args.fingerprint])).rows[0].result)
})).status}
await assert.rejects(run("select prism_pair('status')"))
await assert.rejects(call('site-a','list_contacts'))
assert.equal(await pair(a,'issue',fp),'pending')
assert.equal(await pair(a,'issue','c'.repeat(64)),'slow')
await db.query("select set_config('request.headers','{}',false)")
await assert.rejects(db.query('select prism_redeem($1,$2)',['bad',fp]))
await db.query("select set_config('request.headers',$1,false)",[JSON.stringify({'x-prism-proof':proof})])
assert.equal(await pair(b,'status'),'none')
assert.equal(await redeem(null),401)
assert.equal(await redeem('site-a',{code,subject:'site-b'}),400)
assert.equal(await redeem('site-a',{code},'https://invalid.test'),403)
for(let i=0;i<5;i++)assert.equal(await redeem('wrong',{code:'Z'.repeat(20)}),403)
assert.equal(await redeem('wrong'),429)
await run("reset role; update prism.pairing set expires=now()-interval '1 second';set role anon")
assert.equal(await redeem('site-a'),403)
assert.equal(await pair(a,'cancel'),'none')
assert.equal(await pair(a,'issue',fp),'pending')
assert.equal(await redeem('site-a'),204)
assert.equal(await redeem('site-b'),403)
assert.equal(await redeem('site-a'),403)
assert.equal(await pair(a,'status'),'linked')
assert.equal(await pair(b,'cancel'),'none')
assert.equal(await pair(a,'status'),'linked')
await assert.rejects(call('site-b','list_contacts'))
const other='B'.repeat(20)
const otherFP=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(other))).toString('hex')
assert.equal(await pair(b,'issue',otherFP),'pending')
assert.equal(await redeem('site-b',{code:other}),204)
await pair(a,'status')
console.log("PASS owner-only challenge, anonymous, forged ID, CSRF, throttle, TTL, single use, subject isolation")
assert.equal(
  (await call("site-a", "search_contacts", { query: "ali" })).rows[0]
    .value.length,
  1,
);
assert.equal(
  (await call("site-b", "get_contact", { id: r })).rows[0].value.length,
  0,
);
await assert.rejects(
  call("site-a", "create_task", { name: "Demo", confirmed: true }),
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
          "oai-authenticated-user-email": "site-a",
          "oai-authenticated-user-id": "site-a",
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
  let { subject, op, args } = JSON.parse(body);
  try {
    return Response.json((await call(subject, op, args)).rows[0].value);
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
  14,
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
assert.equal(await pair(a,'status'),'none')
await consent('write')
await assert.rejects(call('site-a','list_contacts'))
assert.equal(await pair(b,'cancel'),'none')
await assert.rejects(call('site-b','list_contacts'))
await db.close();

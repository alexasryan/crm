import fs from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'
const read = name => fs.readFileSync(name,'utf8')
assert.match(read('index.html'),/<html[^>]+data-starting>/)
const tick = () => new Promise(resolve=>setImmediate(resolve))
async function check(kind,delay=0){
  const nodes={}, events={}, paints=[], storage=[]
  let hidden=true, changed, replaced=false, release
  const wait=new Promise(resolve=>release=resolve)
  function element(id){
    return nodes[id] ||= {
      set innerHTML(value){this.html=value;if(id==='section' && value) paints.push(value)},
      get innerHTML(){return this.html||''},
      lastElementChild:{lastElementChild:{remove(){}}},classList:{toggle(){}}, querySelector:element, querySelectorAll:()=>[],
      showModal(){this.open=true},close(){this.open=false},
      setAttribute(){},removeAttribute(k){if(k==='data-starting')hidden=false}
    }
  }
  const root=element('root')
  root.setAttribute=()=>{hidden=true}
  const user={id:'synthetic',email_confirmed_at:'today'}
  const session={user}
  let guest=kind==='guest'
  const auth={
    onAuthStateChange(fn){changed=fn},
    async getSession(){
      if(kind==='expired')return {data:{session:null},error:Error()}
      if(kind==='cold')await wait
      return {data:{session:guest?null:session}}
    },
    async getUser(){return {data:{user:kind==='wrong'?{...user,id:'other'}:user}}},
    async signInWithPassword(){guest=false;return {data:{session}}},
    async signOut(){return {}}
  }
  const client={auth,async rpc(){
    await wait
    if(kind==='offline')throw Error()
    return {data:{prefs:{dark:false,goal:1000,lang:'en'},rows:[]}}
  },from(){return this},select(){return this},order(){return this},limit(){return {data:[]}}}
  const ctx=vm.createContext({
    window:{prismClient:()=>client,addEventListener:(k,f)=>events[k]=f},
    location:{href:'https://example.org/',hash:'',replace(){replaced=true}},
    document:{documentElement:root,querySelector:element,getElementById:element,
      body:element('body'),createTreeWalker:()=>({nextNode:()=>false})},
    FormData:class{constructor(){return []}},NodeFilter:{SHOW_TEXT:4},
    localStorage:{getItem(k){if(k==='prism.lang')return kind==='cold'?'ru':'en'
      storage.push(k);return kind==='warm'?'invalid':null},
      setItem(k){if(k!=='prism.lang')storage.push(k)}},
    crypto,URL,scrollTo(){},structuredClone
  })
  const run=s=>vm.runInContext(s,ctx)
  for(const file of ['icons.js','cloud.js','i18n.js','teams.js','app.js'])run(read(file))
  await tick()
  if(delay)await new Promise(resolve=>setTimeout(resolve,delay))
  assert.ok(hidden && !paints.length && !storage.length,kind)
  const status=()=>element('#connection').innerHTML
  if(delay)assert.match(status(),kind==='cold'?/Загрузка/:/Loading/)
  if(kind==='switch')changed('SIGNED_IN',{user:{id:'other'}})
  release()
  await tick()
  if(['expired','offline','wrong','switch'].includes(kind)){
    assert.ok(hidden && !paints.length && !storage.length)
    if(kind==='switch')assert.ok(replaced)
    else assert.match(status(),/Retry/)
    if(kind==='offline'){
      kind='retry'
      await ctx.boot()
      assert.ok(!hidden && paints.length===1 && run('cloud'))
    }
    return
  }
  if(guest){
    assert.match(status(),/Sign in.*openDemo/)
    ctx.openDemo()
    assert.ok(!hidden && paints.length && storage.length)
    ctx.authForm()
    assert.ok(hidden && !element('section').innerHTML)
    await element('form').onsubmit({preventDefault(){}})
  } else assert.equal(storage.length,0)
  assert.ok(!hidden && run('cloud && ready && db.rows.length===0'),kind)
  assert.equal(paints.length,kind==='guest'?2:1)
  await ctx.logout()
  assert.ok(hidden && replaced && !element('section').innerHTML)
}
await Promise.all([check('cold',2000),check('warm',5000),...['expired','offline','wrong','switch','guest'].map(k=>check(k))])
console.log('PASS gated startup RU/EN, cold/warm, expired, offline, identity changes, demo, login/logout')

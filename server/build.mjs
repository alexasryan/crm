import fs from 'node:fs'
let code=fs.readFileSync('mcp.mjs','utf8')
const assets=Object.fromEntries(['index.html','app.js','icons.js','style.css','LICENSE'].map(n=>['/'+n,fs.readFileSync('dist/'+n,'utf8')]))
code+='\nconst files='+JSON.stringify(assets)+';\n'
code+=`export default {async fetch(request,env){
let path=new URL(request.url).pathname
if(path==='/link')return pairPage(request,env)
if(path==='/mcp')return mcp(request,env)
if(path==='/')path='/index.html'
if(!Object.hasOwn(files,path))return new Response('Not found',{status:404})
return new Response(files[path],{headers:{'Content-Type':(path.endsWith('.html')?'text/html':path.endsWith('.js')?'application/javascript':path.endsWith('.css')?'text/css':'text/plain')+'; charset=utf-8'}})
}}`
fs.writeFileSync('dist/server/index.js',code)

import {telegram} from './handler.mjs'
Deno.serve(req=>telegram(req,key=>Deno.env.get(key)).catch(()=>new Response(null,{status:503})))

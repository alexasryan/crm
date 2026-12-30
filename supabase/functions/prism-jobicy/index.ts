import {cycle} from './handler.mjs'
Deno.serve(req=>cycle(req,key=>Deno.env.get(key)))

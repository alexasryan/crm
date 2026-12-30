import {download} from './handler.mjs'
Deno.serve(req=>download(req,key=>Deno.env.get(key)))

const max=20_000_000
const origin='https://alexasryan.github.io'
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
  'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; sandbox",'Referrer-Policy':'no-referrer'}
const reject=status=>new Response(null,{status,headers})
export async function download(req,env,request=fetch){
  if(req.headers.get('origin')!==origin)return reject(403)
  if(req.method==='OPTIONS')return reject(204)
  if(req.method!=='POST')return reject(405)
  const auth=req.headers.get('authorization')
  if(!auth?.startsWith('Bearer '))return reject(401)
  const base=env('SUPABASE_URL'),key=env('SUPABASE_SERVICE_ROLE_KEY'),token=env('PRISM_TELEGRAM_BOT_TOKEN')
  if(!base||!key||!token||!env('SUPABASE_ANON_KEY'))return reject(503)
  try{
    const reader=req.body?.getReader()
    if(!reader)return reject(400)
    let text=''
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      if(text.length+value.length>96){await reader.cancel();return reject(400)}
      text+=new TextDecoder().decode(value)
    }
    let data
    try{data=JSON.parse(text)}catch{return reject(400)}
    if(typeof data?.id!=='string'||!/^\d{1,18}$/.test(data.id)||Object.keys(data).length!==1)return reject(400)
    const call=(url,opts={})=>request(url,{...opts,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)})
    const user=await call(base+'/auth/v1/user',{headers:{authorization:auth,apikey:env('SUPABASE_ANON_KEY')}})
    if(!user.ok)return reject(401)
    const {id:actor,email_confirmed_at}=await user.json()
    if(!actor||!email_confirmed_at)return reject(403)
    async function metadata(reserve){
      const r=await call(base+'/rest/v1/rpc/telegram_attachment',{method:'POST',
        headers:{apikey:key,authorization:'Bearer '+key,'Content-Type':'application/json'},
        body:JSON.stringify({actor,request_no:data.id,reserve})})
      return r.ok?r.json():null
    }
    const file=await metadata(true)
    if(file?.limited)return reject(429)
    if(!file||!/^[\w-]{8,512}$/.test(file.ref))return reject(403)
    if(file.bytes>max)return reject(413)
    const lookup=await call('https://api.telegram.org/bot'+token+'/getFile',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({file_id:file.ref})})
    if(!lookup.ok)return reject(410)
    const result=await lookup.json(),path=result.result?.file_path,size=result.result?.file_size
    if(!result.ok||typeof path!=='string'||!/^([a-zA-Z0-9_-]+\/){1,4}[a-zA-Z0-9_-]+(\.[a-zA-Z0-9]{1,12})?$/.test(path))return reject(410)
    if(!Number.isSafeInteger(size)||size<=0||size>max||file.bytes!=null&&file.bytes!==size)return reject(413)
    const response=await call('https://api.telegram.org/file/bot'+token+'/'+path)
    if(response.status!==200||!response.body)return reject(410)
    const stream=response.body.getReader(),buf=new Uint8Array(size)
    let length=0
    for(;;){
      const {done,value}=await stream.read()
      if(done)break
      if(length+value.length>size){await stream.cancel();return reject(413)}
      buf.set(value,length);length+=value.length
    }
    if(length!==size)return reject(502)
    if((await metadata(false))?.ref!==file.ref)return reject(403)
    return new Response(buf,{headers:{...headers,'Content-Type':'application/octet-stream',
      'Content-Disposition':'attachment; filename="prism-'+data.id+'.bin"'}})
  }catch{return reject(502)}
}

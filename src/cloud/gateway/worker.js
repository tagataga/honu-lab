const site='https://honu-lab.pages.dev'
const fail=(status,error)=>Response.json({error},{status,headers:{"Cache-Control":"no-store"}})
export default {
 async fetch(req,env){
  const url=new URL(req.url)
  if(url.origin!==site||req.headers.get('Origin')!==site||req.method!=='POST'||!['/api/convert','/api/check'].includes(url.pathname))return fail(403,'请从 Honu Lab 页面发起识谱。')
  const ip=req.headers.get('CF-Connecting-IP')||'shared'
  if(!(await env.LIMIT.limit({key:ip})).success)return fail(429,'请求频繁，请一分钟后再试。')
  const token=req.headers.get('Authorization')||''
  if(!env.ACCESS_HASH||!/^Bearer [A-Za-z0-9_-]{24,64}$/.test(token))return fail(401,'请填写有效的云端识谱访问码。')
  const actual=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token.slice(7)))
  const digest=Array.from(new Uint8Array(actual),n=>n.toString(16).padStart(2,'0')).join('')
  if(digest!==env.ACCESS_HASH)return fail(401,'访问码有误，请检查后重试。')
  const check=url.pathname==='/api/check'
  const pages=url.searchParams.get('pages')||''
  if(pages&&!/^[1-9]\d{0,3}(-[1-9]\d{0,3})?$/.test(pages))return fail(400,'页码格式错误。')
  if(Number(req.headers.get("content-length"))>33554432)return fail(413,'文件过大，请分段识别。')
  const target='http://omr.internal:17644'+(check?'/api/ready':'/api/convert?pages='+encodeURIComponent(pages))
  try{
   const r=await env.ORACLE.fetch(target,check?{method:'GET',redirect:'manual'}:{method:'POST',headers:{'X-PartLab':'omr','Content-Type':'application/octet-stream'},body:req.body,redirect:'manual',signal:req.signal})
   if(!r.ok&&!r.headers.get('Content-Type')?.includes('application/json'))return fail(503,'识谱服务连接失败，请稍后再试。')
   if(check)return Response.json({ready:!!(await r.json()).ready},{headers:{'Cache-Control':'no-store'}})
   return new Response(r.body,{status:r.status,headers:{'Content-Type':r.ok?'application/x-ndjson; charset=utf-8':'application/json; charset=utf-8','Cache-Control':'no-store, no-transform','X-Content-Type-Options':'nosniff'}})
  }catch{return fail(503,'云端识谱服务暂时不可用，请稍后重试。')}
 }
}

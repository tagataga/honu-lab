export default {
 async fetch(request,env){
  if(!new URL(request.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(request)
  try{return await env.GATEWAY.fetch(request)}
  catch{return Response.json({error:'识谱服务暂时不可用。'},{status:503})}
 }
}

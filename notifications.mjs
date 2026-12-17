
/** Optional HTTPS gateway. No delivery occurs without a URL and bearer token per channel. */
export async function notifyReply(customer,ticket,env=process.env,transport=fetch){
  if(!customer||customer.isDemo||ticket.isDemo||ticket.messages.at(-1)?.kind!=='reply') return [];
  const text='متروگیم · پیام تازه برای تیکت '+ticket.id+' در بخش پشتیبانی پنل شما ثبت شد.';
  const requests=[];
  for(const [channel,to] of [['SMS',customer.phone],['EMAIL',customer.email]]){
    const url=env['METRO_'+channel+'_URL'],token=env['METRO_'+channel+'_TOKEN'];
    if(!to||!url?.startsWith('https://')||!token) continue;
    requests.push((async()=>{
      try{
        const res=await transport(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
          headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',
            'Idempotency-Key':ticket.messages.at(-1).id||ticket.id},
          body:JSON.stringify({to,subject:'پشتیبانی متروگیم',text})});
        await res.body?.cancel();
        return res.ok;
      }catch{return false;}
    })());
  }
  return Promise.all(requests);
}

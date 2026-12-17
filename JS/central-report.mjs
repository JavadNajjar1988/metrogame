const monthFormat=new Intl.DateTimeFormat('fa-IR-u-nu-latn',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit'});
export const monthOf=at=>at?monthFormat.format(new Date(at)):'';
export function salesSummary(data,month=''){
  const real=new Set(data.customers.filter(c=>!c.isDemo).map(c=>c.id));
  const inside=at=>!month || monthOf(at)===month;
  const requests=data.requests.filter(r=>!r.isDemo&&real.has(r.customerId));
  const lost=requests.filter(r=>r.salesStatus==='lost'&&inside(r.closedAt||r.updatedAt));
  const cash=data.subscriptions.filter(s=>!s.isDemo&&real.has(s.customerId)).flatMap(s=>
    s.invoices.filter(i=>['paid','applied'].includes(i.state)&&inside(i.paidAt))
      .map(i=>({...i,center:s.centerName})));
  const sum=rows=>rows.reduce((n,x)=>n+x.amount,0);
  const reps=new Map();
  function rep(id){
    if(!reps.has(id))reps.set(id,{id,name:data.team.find(t=>t.id===id)?.name||'بدون مسئول',calls:0,leads:0,won:0,lost:0,revenue:0});
    return reps.get(id);
  }
  for(const member of data.team)if(member.role==='sales_rep')rep(member.id);
  for(const c of data.calls)if(real.has(c.customerId)&&inside(c.calledAt))rep(c.repId||'').calls++;
  for(const r of requests){
    const row=rep(r.assignedTo||'');
    if(inside(r.createdAt))row.leads++;
    if(r.salesStatus==='won'&&inside(r.closedAt||r.updatedAt))row.won++;
  }
  for(const r of lost)rep(r.assignedTo||'').lost++;
  for(const i of cash)rep(i.repId||'').revenue+=i.amount;
  const churn=data.subscriptions.filter(s=>real.has(s.customerId)&&!s.isDemo&&['expired','cancelled'].includes(s.status)&&inside(s.endsAt));
  return {cash,net:sum(cash),renewals:sum(cash.filter(x=>x.renewal)),lost,churn,reps:[...reps.values()]};
}

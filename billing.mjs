import {randomUUID} from 'node:crypto';
import {SUBSCRIPTION_PLANS} from './JS/control-center-logic.mjs';

const day=86400000;
function reject(message,status=409) {
  throw Object.assign(new Error(message),{status});
}
export function effective(sub,now=Date.now()) {
  if (!sub) return 'expired';
  if (sub.status==='suspended' && !(Date.parse(sub.endsAt)>now)) return 'expired';
  if (!['active','expiring'].includes(sub.status)) return sub.status;
  const left=Date.parse(sub.endsAt)-now;
  if (!Number.isFinite(left)) return sub.isDemo ? sub.status : 'expired';
  return left<=0?'expired':left<=7*day?'expiring':'active';
}
const date=iso=>new Date(iso).toLocaleDateString('fa-IR',{timeZone:'Asia/Tehran'});
export function view(sub,financial) {
  const {invoices,...rest}=sub;
  return {...rest,status:effective(sub),invoices:financial ? invoices || [] : []};
}
export function bill(store,sub,body,actor,time=Date.now()) {
  const at=new Date(time).toISOString();
  const {action}=body;
  const list=sub.invoices ||= [];
  const invoice=list.find(x=>x.id===body.invoiceId);
  const open=list.find(x=>['pending','paid'].includes(x.state));
  const status=effective(sub,time);
  if (body.revision!==undefined && body.revision!==(sub.revision || 0)) reject('اشتراک تغییر کرده است. پرونده را دوباره باز کنید.');
  if (sub.isDemo) reject('برای صدور صورتحساب از پرونده واقعی استفاده کنید.');
  if (action==='issue') {
    if (open) reject('ابتدا صورتحساب باز را تعیین تکلیف کنید.');
    const {planId}=body;
    const rate=store.rates?.[planId];
    if (rate && body.rateRevision!==rate.revision) reject('تعرفه تغییر کرده است. دوباره بررسی کنید.');
    const amount=rate ? rate.net : body.amount;
    const days=rate ? rate.days : body.days;
    if (rate && (body.amount!==amount || body.days!==days)) reject('مبلغ یا مدت با تعرفه مصوب سازگار نیست.',400);
    if (!Number.isSafeInteger(amount)||amount<1||amount>1e12||!Number.isInteger(days)||days<1||days>3660||
        typeof planId!=='string'||!Object.hasOwn(SUBSCRIPTION_PLANS,planId)) reject('مبلغ، مدت یا طرح معتبر نیست.',400);
    if (['active','expiring','suspended'].includes(status) && sub.planId!==planId) reject('تغییر طرح پس از پایان دوره امکان‌پذیر است.');
    const req=store.requests.find(r=>r.customerId===sub.customerId && !['lost','won'].includes(r.salesStatus));
    list.unshift({id:randomUUID(),amount,days,planId,base:rate?.base??amount,discount:rate?.discount??0,rateRevision:rate?.revision,repId:req?.assignedTo||store.customers?.find(c=>c.id===sub.customerId)?.assignedTo||'',renewal:Boolean(sub.endsAt),state:'pending',createdAt:at,issuedBy:actor,requestId:req?.id});
    if (!sub.endsAt) {
      sub.status='awaiting_payment';
      sub.planId=planId;
      if (req) Object.assign(req,{planId,pipelineStage:'awaiting_payment',salesStatus:'awaiting_payment',updatedAt:at});
    }
    sub.paymentStatus='pending_verification';
  } else if (['verify','fail','apply'].includes(action)) {
    if (!invoice || invoice!==open) reject('صورتحساب باز پیدا نشد.');
    if (action==='apply') {
      if (invoice.state!=='paid') reject('پرداخت تأیید نشده است.');
      const start=Math.max(time,Date.parse(sub.endsAt)||0);
      if (start>time && invoice.planId!==sub.planId) reject('دوره قبلی تمام نشده است.');
      const end=new Date(start+invoice.days*day).toISOString();
      Object.assign(invoice,{state:'applied',appliedBy:actor,appliedAt:at,from:new Date(start).toISOString(),until:end});
      if (!(start>time)) sub.startsAt=at;
      Object.assign(sub,{status:'active',planId:invoice.planId,endsAt:end,startDateLabel:date(sub.startsAt),
        expirationDateLabel:date(end),renewalStatus:'فعال',paymentStatus:'verified'});
      const req=store.requests.find(r=>r.id===invoice.requestId && r.customerId===sub.customerId);
      if (req) Object.assign(req,{paymentVerified:true,pipelineStage:'won',salesStatus:'won',closedAt:at,updatedAt:at,planId:invoice.planId});
    } else {
      if (invoice.state!=='pending') reject('این پرداخت قبلاً بررسی شده است.');
      if (action==='fail') {
        const reason=String(body.reason || '').trim().slice(0,250);
        if (!reason) reject('علت رد پرداخت را بنویسید.',400);
        Object.assign(invoice,{state:'failed',reason,failedBy:actor,failedAt:at});
        sub.paymentStatus='overdue';
      } else {
        const reference=String(body.reference||'').trim().normalize('NFKC').replace(/[۰-۹٠-٩]/g,c=>String(c.charCodeAt(0)&15)).toUpperCase();
        if (!/^[A-Z0-9]{5,64}$/.test(reference)||body.amount!==invoice.amount) reject('مبلغ واریز یا شماره پیگیری درست نیست.',400);
        if (store.subscriptions.some(s=>s.invoices?.some(x=>x.reference===reference))) reject('شماره پیگیری قبلاً ثبت شده است.');
        Object.assign(invoice,{state:'paid',reference,paidAt:at,verifiedBy:actor});
        sub.paymentStatus='verified';
      }
    }
  } else if (action==='suspend' && ['active','expiring'].includes(status)) {
    sub.status='suspended';
    sub.renewalStatus='معلق';
  } else if (action==='resume' && status==='suspended' && Date.parse(sub.endsAt)>time) {
    sub.status='active';
    sub.renewalStatus='فعال';
  } else if (action==='cancel' && !open && ['active','expiring','suspended'].includes(status)) {
    sub.status='cancelled';
    sub.endsAt=at;
    sub.expirationDateLabel=date(at);
    sub.renewalStatus='لغو شده';
  } else reject('این تغییر در وضعیت فعلی مجاز نیست.');
  sub.revision=(sub.revision || 0)+1;
  sub.updatedAt=at;
}

import { syncLedger, saveLedger, databaseEnabled, readDocument, saveDocument, workspace } from './database.mjs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { buildEmptyTenantDataDefaults } from './JS/tenant-provisioning.mjs';
import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_LOYALTY_CONFIG,
  sanitizeLoyaltyConfig,
  computeCustomerLoyalty,
  applyLoyaltyDiscountToTotal,
  estimatePlayedSecondsFromGameItems,
} from './JS/loyalty-engine.mjs';
import {
  createSeedTournaments,
  createSeedTeams,
  createSeedChallenges,
  normalizeTournamentRecord,
  sanitizeTournamentInput,
  sanitizeTeamInput,
  sanitizeChallengeInput,
  validateParticipantInput,
  acceptChallengeForCenter,
  updateChallengePrizeAgreement,
  buildTournamentFromChallenge,
  generateSingleEliminationBracket,
  recordBracketMatchWinner,
  computePrizeAgreementStatus,
  cleanText,
  LOCAL_GAMENET_ID,
  LOCAL_GAMENET_NAME,
  LOCAL_GAMENET_CITY,
} from './JS/tournaments-engine.mjs';
import {
  createSeedDirectChallenges,
  sanitizeDirectChallengeInput,
  acceptDirectChallenge,
  rejectDirectChallenge,
  proposeDirectChallengeChanges,
  confirmDirectChallengeTerms,
  buildHeadToHeadMatchFromDirectChallenge,
} from './JS/tournaments-competition.mjs';
import {
  buildBuffetPaymentPayload,
  computeInvoiceTotals,
  resolvePrimaryConsoleType,
} from './JS/invoice-helpers.mjs';
import { sanitizeLayout } from './JS/gamenet-3d-engine.mjs';

const directory = process.env.METROGAME_DATA_DIR || fileURLToPath(new URL('.', import.meta.url));
const tenantDataDirStorage = new AsyncLocalStorage();

export function runWithDataDir(dataDir, fn) {
  if (!dataDir) return fn();
  return tenantDataDirStorage.run(dataDir, fn);
}

function getActiveDataDir() {
  return tenantDataDirStorage.getStore() || directory;
}

const defaults = {
  'data.json': { consoles: [] },
  'Calender.json': [{ start: new Date().toISOString(), end: new Date().toISOString() }],
  'customer_data.json': {},
  'game_temporary.json': {},
  'buffet_temporary.json': {},
  'products.json': [],
  'reservations.json': [],
  'clickTime.json': [],
  'finishTime.json': [],
  'activity.json': [], 'register.json': {shifts:[],events:[]},
  'cashPay.json': [],
  'creditpay.json': [],
  'customerPay.json': [],
  'debtpay.json': [],
  'gamenet_layout.json': null,
  'loyalty_config.json': { ...DEFAULT_LOYALTY_CONFIG },
  'tournaments.json': createSeedTournaments(),
  'tournament_teams.json': createSeedTeams(),
  'tournament_challenges.json': createSeedChallenges(),
  'tournament_direct_challenges.json': createSeedDirectChallenges(),
};

export const isDataFile = name => Object.hasOwn(defaults, name);

const journal = '.pending-write.json';
let staged;

export async function readData(name) {
  if (databaseEnabled) return readDocument(name);
  if (staged?.has(name)) return structuredClone(staged.get(name));
  try {
    return JSON.parse((await readFile(join(getActiveDataDir(), name), 'utf8')).replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error.code === 'ENOENT') return structuredClone(getActiveDataDir() === directory ? defaults[name] : buildEmptyTenantDataDefaults()[name] ?? defaults[name]);
    throw error;
  }
}

async function writeData(name, value) {
  const target = join(getActiveDataDir(), name);
  const temporary = target + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, JSON.stringify(value), { encoding: 'utf8', flush: true });
    await rename(temporary, target);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

async function save(name, value) {
  if (databaseEnabled) return saveDocument(name, value);
  staged.set(name, structuredClone(value));
}

async function recoverWrites() {
  let entries;
  try {
    entries = Object.entries(JSON.parse(await readFile(join(getActiveDataDir(), journal), 'utf8')));
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  if (entries.some(([name]) => name!=='.sync.json' && !isDataFile(name))) throw new Error('Invalid transaction journal');
  for (const [name, value] of entries) await writeData(name, value);
  await unlink(join(getActiveDataDir(), journal));
}

async function update(name, change) {
  const data = await readData(name);
  const result = await change(data);
  await save(name, result);
}

const redirect = location => ({ location });
const ok = { status: 'ok' };
const same = (left, right) => String(left) === String(right);

function invalid(message) {
  throw Object.assign(new Error(message), { status: 400 });
}

function normalizeDigits(str) {
  return String(str ?? '')
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632));
}

function field(form, key) {
  const raw = form.get(key);
  const value = typeof raw === 'string' ? normalizeDigits(raw).trim() : '';
  if (!value) invalid('مقدار الزامی وارد نشده است.');
  return value;
}

function number(form, key, minimum = 0) {
  const cleaned = field(form, key).replace(/[,٬\s]/g, '');
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < minimum) invalid('مقدار عددی معتبر نیست.');
  return value;
}

function idFor(used) {
  if (used.size >= 100000) invalid('شناسهٔ آزاد وجود ندارد.');
  let id;
  do {
    id = String(randomInt(100000)).padStart(5, '0');
  } while (used.has(id));
  return id;
}

const invoiceLedgers = {
  cash: 'cashPay.json',
  pos: 'creditpay.json',
  acount: 'customerPay.json',
  debt: 'debtpay.json',
};

function money(value,allowZero=false){
  if (!Number.isSafeInteger(value) || value<(allowZero?0:1) || value>1e12) invalid('مبلغ صحیح به تومان وارد کنید.');
  return value;
}
function currentShift(book,actor){
  const shift=book.shifts.at(-1);
  if (!shift || shift.closedAt) invalid('ابتدا صندوق را باز کنید.');
  if (shift.holder!==actor.username && !['owner','manager'].includes(actor.role)) invalid('صندوق در اختیار شما نیست.');
  return shift;
}
function addEvent(book,actor,kind,values){
  const shift=currentShift(book,actor);
  const event={id:randomUUID(),shift:shift.id,at:new Date().toISOString(),actor:actor.username,
    kind,cash:0,pos:0,credit:0,...values};
  book.events.push(event);
  shift.expected+=event.cash;
  return event;
}
async function recordFunds(form,kind,values){
  const book=await readData('register.json');
  if(kind==='withdraw' && currentShift(book,form.actor).expected+values.cash<0) invalid('وجه نقد کافی نیست.');
  addEvent(book,form.actor,kind,values);
  await save('register.json',book);
}
function distribution(method,amount,form){
  money(amount);
  const parts={cash:0,pos:0,credit:0};
  if(method==='mixed'){
    for(const key of Object.keys(parts)) parts[key]=money(number(form,key),true);
    if(parts.cash+parts.pos+parts.credit!==amount || Object.values(parts).filter(Boolean).length<2)
      invalid('مجموع سهم‌های پرداخت باید برابر مبلغ صورت‌حساب باشد.');
  } else if(method!=='debt') parts[method==='acount'?'credit':method]=amount;
  return parts;
}
async function postSale(entry,rows,parts){
  let game=entry.gameTotal;
  const items=structuredClone(rows);
  for(const [key,amount] of Object.entries(parts)){
    if(!amount) continue;
    const method=key==='credit'?'acount':key;
    const gameTotal=Math.min(game,amount);
    game-=gameTotal;
    let left=amount-gameTotal;
    const Buffet=[];
    for (const row of items){
      const take=Math.min(row[1],left);
      if(take) Buffet.push([row[0],take]);
      row[1]-=take;
      left-=take;
    }
    if(left) invalid('جمع ردیف‌های فاکتور معتبر نیست.');
    await update(invoiceLedgers[method],list=>[...list,{...entry,method,originalMethod:entry.method,payable:amount,gameTotal,Buffet}]);
  }
}
async function registerAction(form){
  const actor=form.actor;
  const action=field(form,'action');
  const book=await readData('register.json');
  const id=field(form,'requestId');
  if(!/^[a-f0-9-]{32,36}$/i.test(id)) invalid('شناسه عملیات معتبر نیست.');
  if(book.events.some(e=>e.requestId===id)) return ok;
  const at=new Date().toISOString();
  const reason=()=>field(form,'reason').slice(0,240);
  if(action==='open'){
    const last=book.shifts.at(-1);
    if(last && !last.closedAt) invalid('صندوق باز است.');
    if(last?.next && last.next!==actor.username && !['owner','manager'].includes(actor.role)) invalid('این شیفت به کاربر دیگری تحویل شده است.');
    const opening=money(number(form,'amount'),true);
    book.shifts.push({id:randomUUID(),openedAt:at,holder:actor.username,opening,expected:opening,
      handoverDifference:last?.next ? opening-last.counted : 0});
    addEvent(book,actor,'open',{requestId:id,amount:opening});
  } else {
    const shift=currentShift(book,actor);
    if(field(form,'shift')!==shift.id) invalid('شیفت تغییر کرده است. صفحه را تازه کنید.');
    if(action==='close'){
      const counted=money(number(form,'amount'),true);
      const next=String(form.get('next')||'').trim().toLowerCase();
      if(next && !actor.holders?.includes(next)) invalid('نام تحویل‌گیرنده معتبر نیست.');
      addEvent(book,actor,'close',{requestId:id,amount:counted,reason:next});
      Object.assign(shift,{closedAt:at,closedBy:actor.username,counted,next,difference:counted-shift.expected});
    } else if(action==='expense'){
      const amount=money(number(form,'amount'));
      if(amount>shift.expected) invalid('موجودی صندوق کافی نیست.');
      addEvent(book,actor,'expense',{requestId:id,cash:-amount,reason:reason()});
    } else if(['refund','void'].includes(action)){
      if(!['manager','owner'].includes(actor.role)) invalid('فقط مدیر یا مالک مجاز است.');
      const original=book.events.find(e=>e.id===field(form,'source'));
      if(!original || !['sale','collection','debt'].includes(original.kind) ||
          book.events.some(e=>e.source===original.id)) invalid('تراکنش قابل بازگشت نیست.');
      if(original.kind==='debt'){
        const debts=await readData('debtpay.json');
        const keep=debts.filter(d=>!Object.values(d).some(x=>x.operationId===original.operationId));
        if(action!=='void'||keep.length===debts.length) invalid('بدهی وصول شده یا معتبر نیست.');
        await save('debtpay.json',keep);
      } else {
        if (original.cash>shift.expected) invalid('وجه نقد کافی نیست.');
        for(const ledger of ['cashPay.json','creditpay.json','customerPay.json']){
          const list=await readData(ledger);
          const row=list.find(r=>r.operationId===original.operationId);
          if(!row) continue;
          await save(ledger,[...list,{...row,operationId:id,reverses:original.operationId,paydate:at,
            gameTotal:-row.gameTotal,payable:-row.payable,Buffet:row.Buffet.map(([k,n])=>[k,-n])}]);
        }
      }
      if(original.customerId){
        const customers=await readData('customer_data.json');
        const c=customers[original.customerId];
        if(!c) invalid('پرونده مشتری پیدا نشد.');
        c.accountCharge=Number(c.accountCharge)+original.credit;
        c.totalPlaySeconds=Math.max(0,c.totalPlaySeconds-(original.played||0));
        c.usedRewards=Math.max(0,c.usedRewards-(original.reward||0));
        await save('customer_data.json',customers);
      }
      addEvent(book,actor,action,{requestId:id,source:original.id,operationId:original.operationId,
        cash:-original.cash,pos:-original.pos,credit:-original.credit,reason:reason(),table:original.table});
    } else invalid('عملیات صندوق معتبر نیست.');
  }
  await save('register.json',book);
  return ok;
}

async function settleInvoice(form) {
  const tableNumber = field(form, 'tableNumber');
  const operationId = field(form, 'operationId');
  const method = field(form, 'method');
  if ((!Object.hasOwn(invoiceLedgers, method) && method!=='mixed') || !/^[a-f0-9]{32}$/.test(operationId)) {
    invalid('شناسه یا روش تسویه معتبر نیست.');
  }
  const ledgers = await Promise.all(Object.values(invoiceLedgers).map(readData));
  const recorded = ledgers.flatMap((list, index) => index === 3 ? list.flatMap(Object.values) : list)
    .find(entry => entry?.operationId === operationId);
  if (recorded) {
    const source=(await readData('register.json')).events.find(e=>e.operationId===operationId);
    if(source && (source.amount!==number(form,'expectedPayable') ||
        (source.customerId||'')!==normalizeDigits(form.get('customerId')).trim() ||
        (method==='mixed' && ['cash','pos','credit'].some(k=>source[k]!==number(form,k))))) invalid('اطلاعات رسید تکراری یکسان نیست.');
    if (recorded.tableNumber !== tableNumber || (recorded.collectedDebt ? 'debt' : recorded.originalMethod || recorded.method) !== method) invalid('شناسهٔ تسویه تکراری است.');
    return ok;
  }

  if ((await readData('register.json')).events.some(e=>e.operationId===operationId)) invalid('شناسه قبلاً استفاده شده است.');
  const [games, buffets, reservations, customers, config] = await Promise.all([
    'game_temporary.json', 'buffet_temporary.json', 'reservations.json',
    'customer_data.json', 'loyalty_config.json',
  ].map(readData));
  let gameItems = Array.isArray(games[tableNumber]) ? games[tableNumber] : [];
  const buffetItems = Object.hasOwn(buffets, tableNumber) ? buffets[tableNumber] : [];
  const active = reservations.find(item => same(item.tableNumber, tableNumber));
  const settlesActive = !gameItems.length && Boolean(active);
  if (settlesActive) {
    invalid('ابتدا بازی را از بخش میزها پایان دهید.');
  }
  const totals = computeInvoiceTotals(gameItems, buffetItems);
  const customerId = normalizeDigits(form.get('customerId')).trim();
  const customer = Object.hasOwn(customers, customerId) ? customers[customerId] : null;
  const redeem = form.get('redeemReward') === '1';
  if ((customerId || method === 'acount' || redeem) && !customer) invalid('مشتری پیدا نشد.');
  const loyalty = customer && computeCustomerLoyalty(customer, config);
  if (redeem && !loyalty.hasRewardReady) invalid('پاداش قابل استفاده نیست.');
  const discount = applyLoyaltyDiscountToTotal(totals.rawTotal, loyalty?.discountPercent, redeem);
  if (discount.payable <= 0 || discount.payable !== number(form, 'expectedPayable')) {
    throw Object.assign(new Error('مبلغ یا اقلام صورت‌حساب تغییر کرده است. صفحه را دوباره بارگذاری کنید.'), { status: 409 });
  }
  const parts=distribution(method,discount.payable,form);
  if (parts.credit) {
    if(!customer) invalid('برای پرداخت اعتباری مشتری را انتخاب کنید.');
    const balance = Number(customer.accountCharge);
    if (!Number.isFinite(balance) || balance < parts.credit) invalid('موجودی حساب کافی نیست.');
    customer.accountCharge = balance - parts.credit;
  }
  if (customer) {
    customer.totalPlaySeconds = loyalty.totalPlaySeconds + estimatePlayedSecondsFromGameItems(gameItems);
    customer.usedRewards = loyalty.usedRewards + Number(redeem && discount.discountAmount > 0);
    await save('customer_data.json', customers);
  }
  const entry = {
    operationId, tableNumber, method, customerId: customerId || null,
    payable: discount.payable,
    discountAmount: discount.discountAmount,
    gameTotal: Math.max(0, discount.payable - totals.buffetTotal),
    consoleType: resolvePrimaryConsoleType({ gameItems, reservationsList: reservations, tableNumber }),
    paydate: new Date().toISOString(),
  };
  const buffetRows = buildBuffetPaymentPayload(buffetItems);
  // Allocate any discount beyond game charges across buffet rows.
  let adjustment = Math.max(0, totals.buffetTotal - discount.payable);
  for (const row of buffetRows) {
    const reduction = Math.min(row[1], adjustment);
    row[1] -= reduction;
    adjustment -= reduction;
  }
  await recordFunds(form,method==='debt'?'debt':'sale',{...parts,operationId,table:tableNumber,amount:discount.payable,
    customerId,played:estimatePlayedSecondsFromGameItems(gameItems),reward:Number(redeem && discount.discountAmount>0)});
  const ledger = invoiceLedgers[method];
  if (method === 'debt') {
    const debtorname = field(form, 'debtorname');
    await update(ledger, list => {
      const debtorId = idFor(new Set(list.flatMap(Object.keys)));
      return [...list, { [debtorId]: {
        ...entry, debtorId, debtorname, totalBuffetPrice: Math.min(totals.buffetTotal, discount.payable), BuffetPrice: buffetRows,
      } }];
    });
  } else {
    await postSale(entry,buffetRows,parts);
  }
  delete games[tableNumber];
  delete buffets[tableNumber];
  await save('game_temporary.json', games);
  await save('buffet_temporary.json', buffets);
  if (settlesActive) await closeReservation(tableNumber);
  return ok;
}

async function closeReservation(tableNumber) {
  for (const name of ['clickTime.json', 'finishTime.json', 'reservations.json']) {
    await update(name, list => list.filter(item => !same(item.tableNumber, tableNumber)));
  }
}

function buffet(form) {
  const rows = new Map();
  for (const [key, value] of form) {
    const match = /^BuffetPrice\[(\d+)\]\[(\d+)\]$/.exec(key);
    if (!match) continue;
    const [, row, column] = match;
    if (!rows.has(row)) rows.set(row, []);
    if (column === '0' || column === '1') rows.get(row)[Number(column)] = value;
  }
  return [...rows.values()].filter(([type, amount]) =>
    Object.hasOwn(productTypes, type) && amount != null && Number.isFinite(Number(amount)) && Number(amount) >= 0);
}

function payment(form) {
  return {
    gameTotal: number(form, 'gameTotal'),
    Buffet: buffet(form),
    consoleType: field(form, 'consoleType'),
    paydate: field(form, 'paydate'),
  };
}

const productTypes = {
  cold_drink: ['100', 'fa-whiskey-glass-ice'],
  hot_drink: ['200', 'fa-mug-hot'],
  snack: ['300', 'fa-cookie-bite'],
  fastfood: ['400', 'fa-burger'],
  other: ['500', 'fa-burrito'],
};

const prices = {
  one_player_price: 'priceForOne',
  two_player_price: 'priceForTwo',
  three_player_price: 'priceForThree',
  four_player_price: 'priceForFour',
};

async function addPayment(name, form) {
  const entry = payment(form);
  await update(name, list => [...list, entry]);
  return ok;
}

async function changeCredit(form, subtract) {
  const id = field(form, 'customerId');
  const amount = number(form, subtract ? 'totalcost' : 'accountCharge');
  const requestId=field(form,'requestId');
  if(!/^[a-f0-9-]{32,36}$/i.test(requestId)) invalid('شناسه عملیات معتبر نیست.');
  const prior=(await readData('register.json')).events.find(e=>e.requestId===requestId);
  if(prior){
    if(prior.customerId!==id || prior.cash!==(subtract?-amount:amount)) invalid('شناسه عملیات تکراری است.');
    return ok;
  }
  const customers = await readData('customer_data.json');
  if (!Object.hasOwn(customers, id)) return { error: 'مشتری وجود ندارد.' };
  const customer = customers[id];
  const balance = Number(customer.accountCharge) + (subtract ? -amount : amount);
  if (!Number.isFinite(balance)) invalid('موجودی حساب معتبر نیست.');
  if (balance < 0) return { error: 'حساب را شارژ کنید.' };
  if (amount) await recordFunds(form,subtract?'withdraw':'deposit',{requestId,customerId:id,cash:(subtract?-1:1)*money(amount)});
  customer.accountCharge = balance;
  await save('customer_data.json', customers);
  return { message: 'عملیات موفقیت‌آمیز', customerName: customer.customerName };
}

const nowSeconds=()=>Math.floor(Date.now()/1000);
function validTable(value) {
  if (!/^[\p{L}0-9 _-]{1,36}$/u.test(value) || Object.hasOwn(Object.prototype,value)) invalid('شماره میز معتبر نیست.');
  return value;
}
async function tableState(table) {
  const [reservations,clicks,finishes]=await Promise.all(['reservations.json','clickTime.json','finishTime.json'].map(readData));
  const match=x=>same(x.tableNumber,table);
  const reservation=reservations.find(match);
  if (!reservation) invalid('رزرو میز پیدا نشد.');
  const prepaid=reservation.prePayment==='pre-payment';
  const timer=finishes.find(match)||clicks.find(match);
  const rate=Number(reservation.rate || (await readData('data.json')).consoles.find(c=>c.name===reservation.consoleType)?.[reservation.priceType]) || 60000;
  return {reservations,reservation,clicks,finishes,prepaid,timer,rate};
}
async function startTimer(form, prepaid) {
  const tableNumber=field(form,'tableNumber');
  const state=await tableState(tableNumber);
  if (prepaid!==state.prepaid) invalid('نوع زمان‌سنج با رزرو مطابقت ندارد.');
  if (state.timer) return prepaid ? {finishTime:state.timer.finishTime} : ok;
  const startTime=form.eventTime ?? nowSeconds();
  if (prepaid) {
    const duration=Math.round(Number(state.reservation.prePaymentCost)*3600/state.rate);
    if (!Number.isSafeInteger(duration) || duration<1) invalid('مبلغ برای شروع زمان‌سنج کافی نیست.');
    const finishTime=startTime+duration;
    await save('finishTime.json',[...state.finishes,{tableNumber,startTime,finishTime}]);
    return {finishTime};
  }
  await save('clickTime.json',[...state.clicks,{tableNumber,clickTime:startTime}]);
  return ok;
}
async function changeTable(form) {
  const table=field(form,'tableNumber');
  const action=field(form,'action');
  const {reservations,reservation,clicks,finishes,timer}=await tableState(table);
  const now=form.eventTime ?? nowSeconds();
  if (action==='move') {
    const target=validTable(field(form,'target'));
    if (reservations.some(x=>same(x.tableNumber,target))) invalid('میز مقصد رزرو شده است.');
    for (const name of ['game_temporary.json','buffet_temporary.json']) {
      const items=await readData(name);
      if (items[target]?.length) invalid('میز مقصد صورت‌حساب باز دارد.');
      if (Object.hasOwn(items,table)) {
        items[target]=items[table];
        delete items[table];
        await save(name,items);
      }
    }
    reservation.tableNumber=target;
    if (timer) timer.tableNumber=target;
    await save('reservations.json',reservations);
  } else if (action==='pause' && timer && !timer.pausedAt && !(timer.finishTime<=now)) {
    timer.pausedAt=now;
  } else if (action==='resume' && timer?.pausedAt) {
    const delay=Math.max(0,now-timer.pausedAt);
    for (const key of ['clickTime','startTime','finishTime']) if (timer[key]) timer[key]=Number(timer[key])+delay;
    delete timer.pausedAt;
  } else invalid('وضعیت زمان‌سنج تغییر کرده است.');
  await save('clickTime.json',clicks);
  await save('finishTime.json',finishes);
  return ok;
}

async function appendForTable(name, form, entry) {
  const table = field(form, 'tableNumber');
  await update(name, data => {
    const entries = Object.hasOwn(data, table) ? data[table] : [];
    return { ...data, [table]: [...entries, entry] };
  });
  return ok;
}

async function removeFromFile(name, keep, location) {
  await update(name, list => list.filter(keep));
  return redirect(location);
}

async function removeTemporary(name, form) {
  const table = field(form, 'factor_name');
  const rawIndex = form.get('itemIndex');
  const hasIndex = rawIndex !== null && String(rawIndex).trim() !== '';
  if (name==='buffet_temporary.json') {
    const rows=(await readData(name))[table] || [];
    const products=await readData('products.json');
    for (const row of hasIndex?[rows[Number(normalizeDigits(rawIndex))]]:rows) {
      if (!row?.tracked) continue;
      const product=products.find(x=>same(x.productCode,row.productCode));
      if (!product) invalid('کالای سفارش پیدا نشد.');
      product.stock+=row.quantity;
    }
    await save('products.json',products);
  }
  await update(name, data => {
    const tables = { ...data };
    if (hasIndex) {
      const idx = Number(normalizeDigits(String(rawIndex)).trim());
      const currentList = Object.hasOwn(tables, table) && Array.isArray(tables[table]) ? tables[table] : null;
      if (!currentList || !Number.isInteger(idx) || idx < 0 || idx >= currentList.length) {
        invalid('ردیف مورد نظر برای حذف در سرور یافت نشد.');
      }
      const nextList = currentList.filter((_, i) => i !== idx);
      if (nextList.length > 0) {
        tables[table] = nextList;
      } else {
        delete tables[table];
      }
      return tables;
    }
    delete tables[table];
    return tables;
  });
  return hasIndex ? ok : redirect('/dashboard');
}

const knownConsoles = new Set([
  'ps50',
  'ps4',
  'xbox',
  'computer',
  'pool-table',
  'foosball',
  'jewelry',
]);


const ledger=async()=> (await (databaseEnabled?syncLedger():readData('.sync.json'))) || {versions:{},done:{}};
const persistLedger=value=>databaseEnabled?saveLedger(value):save('.sync.json',value);
const sign=(key,value)=>createHmac('sha256',key).update(JSON.stringify(value)).digest('hex');
const seconds=()=>Math.floor(Date.now()/1000);
const conflict=()=>{throw Object.assign(new Error('تغییر هم‌زمان یا انقضای نسخه میز؛ بررسی اپراتور لازم است.'),{status:409});};

export async function floorSnapshot(key,at=seconds(),book=undefined){
  book ||= await ledger();
  const [reservations,clicks,finishes,games,data]=await Promise.all(
    ['reservations.json','clickTime.json','finishTime.json','game_temporary.json','data.json'].map(readData));
  const consoles=data.consoles.map(c=>({name:c.name,title:c.title,rates:Object.fromEntries(
    Object.keys(prices).map(k=>[k,Number(c[k])]).filter(([,v])=>Number.isSafeInteger(v)&&v>0))}));
  const timers=new Map([...clicks,...finishes].map(t=>[String(t.tableNumber),t]));
  const rows=reservations.map(r=>({table:String(r.tableNumber),console:r.consoleType,
    rate:Number(r.rate)||consoles.find(c=>c.name===r.consoleType)?.rates[r.priceType]||60000,
    prepaid:r.prePayment==='pre-payment',amount:Number(r.prePaymentCost)||0,timer:timers.get(String(r.tableNumber))||null}));
  const blocked=Object.keys(games).filter(k=>games[k]?.length);
  const proof=(table,row)=>sign(key,[at,table,book.versions[table]||'',row||consoles]);
  const proofs=Object.fromEntries(Object.keys(book.versions).map(k=>[k,proof(k)]));
  for(const row of rows) proofs[row.table]=proof(row.table,row);
  return {at,scope:sign(key,'operator'),rows,blocked,consoles,proofs,empty:proof('')};
}

async function replay(form){
  let batch;
  try { batch=JSON.parse(form.get('batch')); } catch { invalid('صف نامعتبر است.'); }
  const {table,at,proof,events,id,scope}=batch||{};
  const key=form.actor.syncKey;
  if(!key || scope!==sign(key,'operator')) conflict();
  if(typeof id!=='string'||typeof table!=='string'||validTable(table)!==normalizeDigits(table).trim()||
     !/^[a-f0-9-]{36}$/.test(String(id))||!Array.isArray(events)||!events.length||events.length>200)
    invalid('عملیات آفلاین معتبر نیست.');
  const book=await ledger();
  const digest=sign(key,batch);
  if(book.done[id]){
    if(book.done[id].digest!==digest) conflict();
    return {duplicate:true};
  }
  const now=seconds();
  if(!Number.isSafeInteger(at)||at<now-86400||at>now) conflict();
  const current=await floorSnapshot(key,at,book);
  if((current.proofs[table]||current.empty)!==proof||current.blocked.includes(table)) conflict();
  let last=at;
  for(const event of events){
    if(!Number.isSafeInteger(event?.time)||event.time<last||event.time>now+2) invalid('زمان عملیات معتبر نیست.');
    const f=new URLSearchParams({tableNumber:table});
    f.eventTime=last=event.time;
    f.actor=form.actor;
    if(event.kind==='new'){
      if(!current.consoles.some(c=>c.name===event.device&&Object.hasOwn(c.rates,event.price)&&c.rates[event.price]===event.rate)) conflict();
      f.set('consoleType',event.device);
      f.set('priceType',event.price);
      if((await routes['process.php'](f)).error) conflict();
      await startTimer(f,false);
    }else if(event.kind==='start'){
      const state=await tableState(table);
      if(state.timer) conflict();
      await startTimer(f,state.prepaid);
    }else if(['pause','resume'].includes(event.kind)){
      f.set('action',event.kind);
      await changeTable(f);
    }else if(event.kind==='finish' && event===events.at(-1)){
      await routes['finish_session.php'](f);
    }else invalid('ترتیب رویدادهای میز معتبر نیست.');
  }
  for(const [k,v] of Object.entries(book.done)) if(v.at<now-90000) delete book.done[k];
  book.done[id]={digest,at:now};
  book.versions[table]=id;
  await persistLedger(book);
  return {synced:true};
}

const routes = {
  'offline-sync.php':replay,
  'register.php':registerAction,
  'table_action.php':changeTable,
  'collect_debt.php':async form=>{
    const id=field(form,'debtorId');
    const method=field(form,'method');
    if (!['cash','pos'].includes(method)) invalid('روش دریافت معتبر نیست.');
    const debts=await readData('debtpay.json');
    const index=debts.findIndex(x=>Object.hasOwn(x,id));
    if (index<0) invalid('بدهی پیدا نشد یا قبلاً تسویه شده است.');
    const debt=debts[index][id];
    if (debt.operationId && debt.operationId!==form.get('operationId')) invalid('بدهی تغییر کرده است.');
    const {BuffetPrice,paydate,...record}=debt;
    const amount=debt.payable ?? Number(debt.gameTotal)+Number(debt.totalBuffetPrice);
    const book=await readData('register.json');
    const original=book.events.find(e=>e.kind==='debt' && e.operationId===debt.operationId);
    addEvent(book,form.actor,'collection',{...distribution(method,amount,form),operationId:debt.operationId || randomUUID(),
      table:debt.tableNumber,source:original?.id,customerId:debt.customerId,played:original?.played,reward:original?.reward});
    await save('register.json',book);
    await update(invoiceLedgers[method],list=>[...list,{...record,operationId:book.events.at(-1).operationId,method,Buffet:BuffetPrice,
      incurredAt:paydate,paydate:new Date().toISOString(),collectedDebt:true}]);
    debts.splice(index,1);
    await save('debtpay.json',debts);
    return ok;
  },
  'inventory.php':async form=>{
    const products=await readData('products.json');
    const product=products.find(x=>same(x.productCode,field(form,'productCode')));
    const count=number(form,'quantity',1);
    if (!product || !Number.isSafeInteger(count) || !Number.isSafeInteger((product.stock??0)+count)) invalid('تعداد معتبر نیست.');
    product.stock=(product.stock??0)+count;
    await save('products.json',products);
    return ok;
  },
  'settle_invoice.php': settleInvoice,
  'process.php': async form => {
    const rawTable = form.get('tableNumber') ?? form.get('table-number');
    const tableNumber = typeof rawTable === 'string' ? normalizeDigits(rawTable).trim() : '';
    validTable(tableNumber);
    if ((await readData('game_temporary.json'))[tableNumber]?.length) invalid('ابتدا صورت‌حساب قبلی میز را تسویه کنید.');
    const reservations = await readData('reservations.json');
    if (reservations.some(item => same(item.tableNumber, tableNumber))) {
      return { error: 'شماره میز تکراری است.' };
    }
    const priceType = field(form, 'priceType');
    const consoleType = field(form, 'consoleType');
    const { consoles } = await readData('data.json');
    const isValidConsole =
      knownConsoles.has(consoleType) || consoles.some(item => item.name === consoleType);
    if (!Object.hasOwn(prices, priceType) || !isValidConsole) {
      invalid('تعرفه یا کنسول معتبر نیست.');
    }
    const rawPreCost = form.get('pre-payment-cost');
    const prePaymentCost =
      typeof rawPreCost === 'string' ? normalizeDigits(rawPreCost).replace(/[,٬\s]/g, '').trim() : null;
    const isPre = form.get('pre-payment') === 'pre-payment' || form.get('paymentType') === 'pre-payment';
    if (isPre && (!Number.isSafeInteger(Number(prePaymentCost)) || Number(prePaymentCost) <= 0)) {
      invalid('مبلغ پیش‌پرداخت معتبر نیست.');
    }
    const rawCustomerId = form.get('customerId');
    let linkedCustomerId = null;
    if (typeof rawCustomerId === 'string' && rawCustomerId.trim()) {
      const cleanCustomerId = normalizeDigits(rawCustomerId).trim();
      const customers = await readData('customer_data.json');
      if (Object.hasOwn(customers, cleanCustomerId)) {
        linkedCustomerId = cleanCustomerId;
      }
    }
    await save('reservations.json', [...reservations, {
      tableNumber,
      rate:Number(consoles.find(c=>c.name===consoleType)?.[priceType])||60000,
      consoleType,
      priceType,
      paymentType: form.get('paymentType'),
      prePaymentCost: isPre ? (prePaymentCost || '0') : null,
      postPayment: isPre ? null : (form.get('post-payment') || 'post-payment'),
      prePayment: isPre ? 'pre-payment' : null,
      customerId: linkedCustomerId,
    }]);
    return ok;
  },
  'timing.php': form => startTimer(form, false),
  'timer.php': form => startTimer(form, true),
  'charging.php': async form => {
    const table = field(form, 'tableNumber');
    const seconds = number(form, 'charge_Time', 1);
    if (!Number.isSafeInteger(seconds) || seconds>86400) invalid('مدت شارژ نامعتبر است.');
    const state=await tableState(table);
    if (state.timer?.pausedAt) invalid('ابتدا بازی را ادامه دهید.');
    const nowSec = Math.floor(Date.now() / 1000);
    const timers = await readData('finishTime.json');
    const timer = timers.find(item => same(item.tableNumber, table));
    if (timer) {
      const baseFinish = Math.max(Number(timer.finishTime) || nowSec, nowSec);
      timer.finishTime = baseFinish + seconds;
      state.reservation.prePaymentCost=String(Math.round((timer.finishTime-timer.startTime)*state.rate/3600));
      await save('reservations.json',state.reservations);
      await save('finishTime.json', timers);
      return { finishTime: timer.finishTime };
    }

    // Fallback: allow extending an unstarted pre-payment table or adding a timed block to a post-payment table
    const reservations = await readData('reservations.json');
    const reservation = reservations.find(item => same(item.tableNumber, table));
    if (!reservation) invalid('زمان‌سنج میز پیدا نشد.');

    const hourlyPrice=state.rate;

    const clickTimes = await readData('clickTime.json');
    const existingClick = clickTimes.find(item => same(item.tableNumber, table));
    const isPre = reservation.prePayment === 'pre-payment' || reservation.paymentType === 'pre-payment';

    let startTime = nowSec;
    let finishTime = nowSec + seconds;

    if (isPre) {
      const plannedCost = Math.max(0, Number(reservation.prePaymentCost) || 0);
      const plannedSec = plannedCost > 0 ? Math.round((plannedCost / hourlyPrice) * 3600) : 0;
      finishTime = nowSec + plannedSec + seconds;
    } else if (existingClick && Number(existingClick.clickTime) > 0) {
      const clickSec = Number(existingClick.clickTime);
      // Preserve active session start if within the last 24h; otherwise start fresh timed block
      startTime = clickSec <= nowSec && nowSec - clickSec < 86400 ? clickSec : nowSec;
      finishTime = nowSec + seconds;
      await save(
        'clickTime.json',
        clickTimes.filter(item => !same(item.tableNumber, table))
      );
    }

    const totalSec = Math.max(60, finishTime - startTime);
    const updatedCost = Math.round(((totalSec / 3600) * hourlyPrice) / 1000) * 1000;
    reservation.prePayment = 'pre-payment';
    reservation.postPayment = null;
    reservation.paymentType = 'pre-payment';
    reservation.prePaymentCost = String(Math.max(0, updatedCost));

    await save('reservations.json', reservations);
    timers.push({ startTime: String(startTime), finishTime, tableNumber: String(table) });
    await save('finishTime.json', timers);
    return { finishTime, convertedToPrePayment: !isPre };
  },
  'delete_reservation.php': async form => {
    const table=field(form,'tableNumber');
    if ((await tableState(table)).timer) invalid('برای میز در حال بازی از پایان بازی استفاده کنید.');
    await closeReservation(table);
    return redirect('/dashboard');
  },
  'finish_session.php': async form => {
    const tableNumber = field(form, 'tableNumber');
    const reservations = await readData('reservations.json');
    const reservation = reservations.find(item => same(item.tableNumber, tableNumber));
    if (!reservation) {
      const games = await readData('game_temporary.json');
      if (Array.isArray(games[tableNumber]) && games[tableNumber].length) return ok;
      invalid('رزرو فعال میز پیدا نشد.');
    }
    const {timer,rate,prepaid}=await tableState(tableNumber);
    if (!timer) invalid('ابتدا زمان‌سنج میز را شروع کنید.');
    const seconds=prepaid ? timer.finishTime-timer.startTime : Math.max(60,(timer.pausedAt || form.eventTime || nowSeconds())-timer.clickTime);
    if (!Number.isFinite(seconds)||seconds<=0) invalid('زمان بازی معتبر نیست.');
    form.set('playedSeconds',String(seconds));
    form.set('gameCost',String(Math.round(rate*seconds/3600)));
    form.set('consoleType', reservation.consoleType);
    form.set('priceType', reservation.priceType);
    form.set('customerId', reservation.customerId || '');
    await routes['game_temporary.php'](form);
    await closeReservation(tableNumber);
    return ok;
  },
  'console_costs.php': async form => {
    const name = field(form, 'optionsRadios');
    const title = field(form, 'optionsRadios_title');
    const data = await readData('data.json');
    if (data.consoles.some(console=>console.name===name)) invalid('این دستگاه از قبل تعریف شده است.');
    {
      const entry = { name, title };
      for (const [key,input] of Object.entries(prices)) {
        const rate=number(form,input,1);
        if (!Number.isSafeInteger(rate)) invalid('تعرفه معتبر نیست.');
        entry[key]=String(rate);
      }
      data.consoles.push(entry);
      await save('data.json', data);
    }
    return redirect('console.html');
  },
  'delete_console.php': async form => {
    const name = field(form, 'consoleId');
    const reservations = await readData('reservations.json');
    if (reservations.some(item => item.consoleType === name)) invalid('این کنسول رزرو فعال دارد.');
    await update('data.json', data => ({ ...data, consoles: data.consoles.filter(item => item.name !== name) }));
    return redirect('console.html');
  },
  'buffet.php': async form => {
    const productType = field(form, 'optionsRadios');
    if (!Object.hasOwn(productTypes, productType)) invalid('نوع محصول معتبر نیست.');
    const [prefix, iconName] = productTypes[productType];
    const title = field(form, 'title-tag');
    const unitPrice = number(form, 'unitPrice',1);
    const stock=form.get('stock')?.trim() ? number(form,'stock') : null;
    if (!Number.isSafeInteger(unitPrice) || (stock!==null&&!Number.isSafeInteger(stock))) invalid('مبلغ یا موجودی معتبر نیست.');
    await update('products.json', products => {
      const codes = new Set(products.map(product => String(product.productCode)));
      const available = Array.from({ length: 100 }, (_, index) => prefix + index).filter(code => !codes.has(code));
      if (!available.length) invalid('شناسهٔ آزاد برای این گروه وجود ندارد.');
      return [...products, { productCode: available[randomInt(available.length)], productType, title, unitPrice, iconName, stock }];
    });
    return redirect('buffet.html');
  },
  'delete_product.php': async form => {
    const id = field(form, 'id');
    if (Object.values(await readData('buffet_temporary.json')).some(rows=>rows.some(x=>same(x.productCode,id)))) invalid('محصول در صورت‌حساب باز است.');
    return removeFromFile('products.json', item => !same(item.productCode, id), 'buffet.html');
  },
  'buffet_temporary.php': async form => {
    const productCode = field(form, 'productCode');
    const products = await readData('products.json');
    const product = products.find(item => same(item.productCode, productCode));
    if (!product) invalid('محصول پیدا نشد.');
    const { title, unitPrice, productType } = product;
    const table=validTable(field(form,'tableNumber'));
    if (!(await readData('reservations.json')).some(r=>same(r.tableNumber,table))) invalid('میز سفارش فعال نیست.');
    const quantity = number(form, 'quantity', 1);
    if (!Number.isInteger(quantity)) invalid('تعداد محصول باید عدد صحیح باشد.');
    const tracked=product.stock!=null;
    if (tracked) {
      if (quantity>product.stock) invalid('موجودی بوفه کافی نیست.');
      product.stock-=quantity;
      await save('products.json',products);
    }
    return appendForTable('buffet_temporary.json', form, { productCode, title, unitPrice, productType, quantity,tracked });
  },
  'game_temporary.php': async form => {
    const consoleType = field(form, 'consoleType');
    const priceType = field(form, 'priceType');
    const { consoles } = await readData('data.json');
    const selected = consoles.find(item => item.name === consoleType);
    const isValidConsole = Boolean(selected) || knownConsoles.has(consoleType);
    if (!isValidConsole || !Object.hasOwn(prices, priceType)) invalid('تعرفه یا کنسول معتبر نیست.');
    const gameCost = number(form, 'gameCost');
    const consoleRate = selected && selected[priceType] ? selected[priceType] : '60000';
    const rawPlayed = form.get('playedSeconds');
    const parsedPlayed =
      typeof rawPlayed === 'string' && rawPlayed.trim()
        ? Math.max(0, Math.min(864000, Math.floor(Number(normalizeDigits(rawPlayed).trim()) || 0)))
        : 0;
    const rawCustomerId = form.get('customerId');
    const cleanCustomerId =
      typeof rawCustomerId === 'string' && rawCustomerId.trim()
        ? normalizeDigits(rawCustomerId).trim()
        : '';
    return appendForTable('game_temporary.json', form, {
      cosoleprice: consoleRate,
      gameCost,
      consoleType,
      priceType,
      playedSeconds: parsedPlayed,
      customerId: cleanCustomerId || null,
    });
  },
  'delete_game_temperory.php': form => removeTemporary('game_temporary.json', form),
  'delete_buffet_temperory.php': form => removeTemporary('buffet_temporary.json', form),
  'costomers.php': async form => {
    const customerName = field(form, 'costomerName');
    const accountCharge = form.get('acountCharge') ? number(form, 'acountCharge') : 0;
    await update('customer_data.json', async customers => {
      const customerId = idFor(new Set(Object.keys(customers)));
      if(accountCharge) await recordFunds(form,'deposit',{customerId,cash:money(accountCharge)});
      return {
        ...customers,
        [customerId]: {
          customerId,
          customerName,
          accountCharge,
          totalPlaySeconds: 0,
          usedRewards: 0,
        },
      };
    });
    return redirect('acounts.html');
  },
  'delete_customer.php': async form => {
    const id = field(form, 'customerId');
    await update('customer_data.json', data => {
      const customers = { ...data };
      const key = Object.keys(customers).find(key => same(customers[key].customerId, id));
      if (key !== undefined) delete customers[key];
      return customers;
    });
    return redirect('acounts.html');
  },
  'costumercharge.php': form => changeCredit(form, true),
  'editCustomerCharge.php': form => changeCredit(form, false),
  'cashPay.php': form => addPayment('cashPay.json', form),
  'creditpay.php': form => addPayment('creditpay.json', form),
  'customerpay.php': form => addPayment('customerPay.json', form),
  'debtpay.php': async form => {
    const { Buffet, ...entry } = payment(form);
    const totalBuffetPrice = number(form, 'totalBuffetPrice');
    const debtorname = field(form, 'debtorname');
    await update('debtpay.json', list => {
      const debtorId = idFor(new Set(list.flatMap(Object.keys)));
      return [...list, { [debtorId]: { ...entry, totalBuffetPrice, BuffetPrice: Buffet, debtorname, debtorId } }];
    });
    return ok;
  },
  'delete_debtors.php': form => {
    const id = field(form, 'debtorId');
    return removeFromFile('debtpay.json', item => !Object.hasOwn(item, id), 'Debtors.html');
  },
  'Calender.php': async form => {
    const start = field(form, 'start');
    const end = field(form, 'end');
    if (!Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end)) || Date.parse(start) > Date.parse(end)) {
      invalid('بازهٔ تاریخ معتبر نیست.');
    }
    await save('Calender.json', [{ start, end }]);
    return ok;
  },
  'save_layout.php': async form => {
    const raw = form.get('layout');
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 180000) {
      invalid('دادهٔ چیدمان سه‌بعدی معتبر نیست.');
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      invalid('قالب JSON چیدمان معتبر نیست.');
    }
    const hasFloors = Array.isArray(parsed?.floors) && parsed.floors.length > 0 && parsed.floors.length <= 4;
    const hasLegacy = parsed?.room && Array.isArray(parsed.items) && parsed.items.length <= 160;
    if (Array.isArray(parsed?.floors) ? !hasFloors : !hasLegacy) {
      invalid('ساختار چیدمان سه‌بعدی معتبر نیست.');
    }
    await save('gamenet_layout.json', { ...sanitizeLayout(parsed), locked: Boolean(parsed.locked), updatedAt: new Date().toISOString() });
    return ok;
  },
  'loyalty_config.php': async form => {
    const milestoneHours = number(form, 'milestoneHours', 1);
    const discountPercent = number(form, 'discountPercent', 1);
    const config = sanitizeLoyaltyConfig({ milestoneHours, discountPercent });
    await save('loyalty_config.json', config);
    return { status: 'ok', config };
  },
  'customer_loyalty.php': async form => {
    const customerId = field(form, 'customerId');
    const rawAddSeconds = form.get('addSeconds');
    const rawAddHours = form.get('addHours');
    const redeemReward = form.get('redeemReward') === '1' || form.get('redeemReward') === 'true';

    let addSeconds = 0;
    if (typeof rawAddSeconds === 'string' && rawAddSeconds.trim() !== '') {
      const parsed = Number(normalizeDigits(rawAddSeconds).replace(/[,٬\s]/g, '').trim());
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 864000) {
        invalid('مدت زمان بازی معتبر نیست.');
      }
      addSeconds = Math.floor(parsed);
    } else if (typeof rawAddHours === 'string' && rawAddHours.trim() !== '') {
      const parsedHours = Number(normalizeDigits(rawAddHours).replace(/[,٬\s]/g, '').trim());
      if (!Number.isFinite(parsedHours) || parsedHours < 0 || parsedHours > 240) {
        invalid('تعداد ساعت بازی معتبر نیست.');
      }
      addSeconds = Math.round(parsedHours * 3600);
    }

    const [customers, rawConfig] = await Promise.all([
      readData('customer_data.json'),
      readData('loyalty_config.json'),
    ]);
    if (!Object.hasOwn(customers, customerId)) {
      return { error: 'مشتری با این کد اشتراک پیدا نشد.' };
    }

    const config = sanitizeLoyaltyConfig(rawConfig);
    const customer = customers[customerId];
    const currentSeconds = Math.max(0, Math.floor(Number(customer.totalPlaySeconds) || 0));
    const currentUsed = Math.max(0, Math.floor(Number(customer.usedRewards) || 0));

    // Verify available reward BEFORE adding current session's seconds if redeeming now
    if (redeemReward) {
      const beforeStatus = computeCustomerLoyalty(
        { totalPlaySeconds: currentSeconds, usedRewards: currentUsed },
        config
      );
      if (beforeStatus.availableRewards <= 0) {
        return { error: 'این مشتری در حال حاضر جایزه تخفیف آماده استفاده ندارد.' };
      }
      customer.usedRewards = currentUsed + 1;
    } else {
      customer.usedRewards = currentUsed;
    }

    customer.totalPlaySeconds = currentSeconds + addSeconds;
    await save('customer_data.json', customers);

    const loyalty = computeCustomerLoyalty(customer, config);
    return {
      status: 'ok',
      customerId,
      customerName: customer.customerName,
      loyalty,
    };
  },
  'tournaments_api.php': async form => {
    const action = field(form, 'action');
    const [rawTrn, rawTeams, rawChallenges, rawDirect] = await Promise.all([
      readData('tournaments.json'),
      readData('tournament_teams.json'),
      readData('tournament_challenges.json'),
      readData('tournament_direct_challenges.json'),
    ]);
    const tournaments = (Array.isArray(rawTrn) ? rawTrn : createSeedTournaments()).map(normalizeTournamentRecord);
    const teams = Array.isArray(rawTeams) ? rawTeams : createSeedTeams();
    const challenges = Array.isArray(rawChallenges) ? rawChallenges : createSeedChallenges();
    const directChallenges = Array.isArray(rawDirect) ? rawDirect : createSeedDirectChallenges();

    const bundleResp = (extra = {}) => ({
      status: 'ok',
      tournaments,
      teams,
      challenges,
      directChallenges,
      ...extra,
    });

    /* --- TOURNAMENTS (Internal & Inter-Center, Online & Physical) --- */
    if (action === 'create') {
      const sanitized = sanitizeTournamentInput({
        title: form.get('title'),
        category: form.get('category'),
        gameId: form.get('gameId'),
        customGameName: form.get('customGameName'),
        platform: form.get('platform'),
        venue: form.get('venue'),
        format: form.get('format'),
        scope: form.get('scope'),
        maxSlots: form.get('maxSlots'),
        entryFee: form.get('entryFee'),
        prizeType: form.get('prizeType'),
        prizePoolValue: form.get('prizePoolValue'),
        prizeFirst: form.get('prizeFirst'),
        prizeSecond: form.get('prizeSecond'),
        prizeThird: form.get('prizeThird'),
        startDate: form.get('startDate'),
        registrationDeadline: form.get('registrationDeadline'),
        lobbyCode: form.get('lobbyCode'),
        rules: form.get('rules'),
      });
      if (sanitized.error) invalid(sanitized.error);

      // Optional initial participants (e.g. from internal customer selection or team selection)
      const initialParticipants = [];
      const rawInit = form.get('initialParticipants');
      if (typeof rawInit === 'string' && rawInit.trim().startsWith('[')) {
        try {
          const parsedList = JSON.parse(rawInit);
          if (Array.isArray(parsedList)) {
            const tempTrn = { ...sanitized.value, participants: initialParticipants };
            for (const item of parsedList.slice(0, sanitized.value.maxSlots)) {
              const v = validateParticipantInput(item, tempTrn);
              if (!v.error) {
                initialParticipants.push({
                  id: 'p-' + randomUUID().slice(0, 8),
                  ...v.value,
                  registeredAt: new Date().toISOString(),
                });
              }
            }
          }
        } catch {
          // Ignore malformed optional seed participants
        }
      }

      const autoGenerate = form.get('autoGenerateBracket') === '1' && initialParticipants.length >= 2;
      const created = normalizeTournamentRecord({
        id: 'trn-' + randomUUID().slice(0, 8),
        ...sanitized.value,
        status: autoGenerate ? 'live' : 'registration',
        createdAt: new Date().toISOString(),
        participants: initialParticipants,
        bracket: autoGenerate
          ? generateSingleEliminationBracket(initialParticipants, sanitized.value.maxSlots)
          : null,
      });
      const updated = [created, ...tournaments].slice(0, 80);
      await save('tournaments.json', updated);
      return { status: 'ok', tournament: created, tournaments: updated, teams, challenges };
    }

    if (action === 'register_player') {
      const tournamentId = field(form, 'tournamentId');
      const idx = tournaments.findIndex((t) => same(t.id, tournamentId));
      if (idx === -1) invalid('تورنومنت مورد نظر پیدا نشد.');

      const target = tournaments[idx];
      const validated = validateParticipantInput(
        {
          playerName: form.get('playerName'),
          onlineId: form.get('onlineId'),
          gamenetId: form.get('gamenetId') || LOCAL_GAMENET_ID,
          gamenetName: form.get('gamenetName') || LOCAL_GAMENET_NAME,
          city: form.get('city') || LOCAL_GAMENET_CITY,
          customerId: form.get('customerId') || '',
          members: form.get('members') || '',
        },
        target
      );
      if (validated.error) invalid(validated.error);

      const participant = {
        id: 'p-' + randomUUID().slice(0, 8),
        ...validated.value,
        registeredAt: new Date().toISOString(),
      };
      target.participants = [...(Array.isArray(target.participants) ? target.participants : []), participant];
      await save('tournaments.json', tournaments);
      return bundleResp({ tournament: target, participant });
    }

    if (action === 'remove_player') {
      const tournamentId = field(form, 'tournamentId');
      const participantId = field(form, 'participantId');
      const target = tournaments.find((t) => same(t.id, tournamentId));
      if (!target) invalid('تورنومنت مورد نظر پیدا نشد.');
      if (target.status === 'completed') invalid('تورنومنت پایان‌یافته قابل ویرایش نیست.');
      target.participants = (target.participants || []).filter((p) => !same(p.id, participantId));
      await save('tournaments.json', tournaments);
      return bundleResp({ tournament: target });
    }

    if (action === 'generate_bracket') {
      const tournamentId = field(form, 'tournamentId');
      const target = tournaments.find((t) => same(t.id, tournamentId));
      if (!target) invalid('تورنومنت مورد نظر پیدا نشد.');
      if (!Array.isArray(target.participants) || target.participants.length < 2) {
        invalid('برای قرعه‌کشی و ساخت جدول حداقل ۲ بازیکن یا تیم لازم است.');
      }
      target.bracket = generateSingleEliminationBracket(target.participants, target.maxSlots);
      target.status = 'live';
      await save('tournaments.json', tournaments);
      return bundleResp({ tournament: target });
    }

    if (action === 'record_result') {
      const tournamentId = field(form, 'tournamentId');
      const matchId = field(form, 'matchId');
      const winnerSide = field(form, 'winnerSide');
      const scoreA = form.get('scoreA');
      const scoreB = form.get('scoreB');
      const target = tournaments.find((t) => same(t.id, tournamentId));
      if (!target) invalid('تورنومنت مورد نظر پیدا نشد.');

      const result = recordBracketMatchWinner(target.bracket, matchId, winnerSide, scoreA, scoreB);
      if (result.error) invalid(result.error);

      target.bracket = result.bracket;
      if (result.completed) {
        target.status = 'completed';
        target.completedDateLabel = new Intl.DateTimeFormat('fa-IR', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }).format(new Date());

        if (target.sourceDirectChallengeId) {
          const dcIdx = directChallenges.findIndex((dc) => same(dc.id, target.sourceDirectChallengeId));
          if (dcIdx !== -1) {
            directChallenges[dcIdx].status = 'completed';
            directChallenges[dcIdx].result = {
              winnerGamenetId: result.champion?.gamenetId || '',
              winnerGamenetName: result.champion?.gamenetName || '',
              winnerName: result.champion?.playerName || '',
              scoreA: target.bracket.finalScore?.scoreA ?? 0,
              scoreB: target.bracket.finalScore?.scoreB ?? 0,
              verified: true,
              completedAt: target.bracket.completedAt || new Date().toISOString(),
            };
            directChallenges[dcIdx].updatedAt = new Date().toISOString();
            await save('tournament_direct_challenges.json', directChallenges);
          }
        }
      }
      await save('tournaments.json', tournaments);
      return bundleResp({ tournament: target });
    }

    if (action === 'update_live_score') {
      const tournamentId = field(form, 'tournamentId');
      const matchId = field(form, 'matchId');
      const target = tournaments.find((t) => same(t.id, tournamentId));
      if (!target || !target.bracket || !Array.isArray(target.bracket.rounds)) {
        invalid('تورنومنت یا جدول مسابقه پیدا نشد.');
      }

      const rawA = Number(normalizeDigits(form.get('scoreA') ?? 0));
      const rawB = Number(normalizeDigits(form.get('scoreB') ?? 0));
      if (
        !Number.isFinite(rawA) ||
        !Number.isFinite(rawB) ||
        rawA < 0 ||
        rawB < 0 ||
        rawA > 999 ||
        rawB > 999
      ) {
        invalid('امتیاز زنده واردشده معتبر نیست.');
      }

      let foundMatch = null;
      for (const round of target.bracket.rounds) {
        const m = (round.matches || []).find((item) => item.id === matchId);
        if (m) {
          foundMatch = m;
          break;
        }
      }
      if (!foundMatch) invalid('دیدار مورد نظر پیدا نشد.');
      if (foundMatch.status !== 'ready' || !foundMatch.playerA || !foundMatch.playerB) {
        invalid('امکان تغییر امتیاز زنده فقط برای دیدارهای در جریان وجود دارد.');
      }

      foundMatch.scoreA = Math.floor(rawA);
      foundMatch.scoreB = Math.floor(rawB);
      await save('tournaments.json', tournaments);
      return bundleResp({ tournament: target });
    }

    if (action === 'update_tournament_prize') {
      const tournamentId = field(form, 'tournamentId');
      const modeAction = cleanText(form.get('modeAction'), 30) || 'confirm';
      const target = tournaments.find((t) => same(t.id, tournamentId));
      if (!target) invalid('تورنومنت مورد نظر پیدا نشد.');

      if (modeAction === 'propose') {
        const summary = cleanText(form.get('summary'), 160);
        if (summary.length < 3) invalid('شرح جایزه پیشنهادی را وارد کنید.');
        target.prizeAgreement = {
          ...(target.prizeAgreement || {}),
          status: 'proposed',
          summary,
          prizeType: cleanText(form.get('prizeType'), 30) || target.prizeType || 'playtime',
          proposedByGamenetId: LOCAL_GAMENET_ID,
          proposedByGamenetName: LOCAL_GAMENET_NAME,
          confirmedGamenetIds: [LOCAL_GAMENET_ID],
        };
        target.prizes = { ...(target.prizes || {}), first: summary };
      } else {
        const allIds = new Set(target.prizeAgreement?.confirmedGamenetIds || []);
        allIds.add(LOCAL_GAMENET_ID);
        if (modeAction === 'finalize_all') {
          (target.participants || []).forEach((p) => {
            if (p.gamenetId) allIds.add(String(p.gamenetId));
          });
        }
        target.prizeAgreement = {
          ...(target.prizeAgreement || {}),
          confirmedGamenetIds: Array.from(allIds),
        };
        target.prizeAgreement.status =
          modeAction === 'finalize_all' ? 'agreed' : computePrizeAgreementStatus(target);
      }

      await save('tournaments.json', tournaments);
      return bundleResp({ tournament: target });
    }

    if (action === 'delete') {
      const tournamentId = field(form, 'tournamentId');
      const next = tournaments.filter((t) => !same(t.id, tournamentId));
      await save('tournaments.json', next);
      return { status: 'ok', tournaments: next, teams, challenges };
    }

    /* --- MY GAMING CENTER'S REPRESENTATIVE TEAMS --- */
    if (action === 'create_team') {
      const sanitized = sanitizeTeamInput({
        name: form.get('name'),
        category: form.get('category'),
        gameId: form.get('gameId'),
        customGameName: form.get('customGameName'),
        entryType: form.get('entryType'),
        members: form.get('members'),
        onlineTag: form.get('onlineTag'),
        notes: form.get('notes'),
      });
      if (sanitized.error) invalid(sanitized.error);

      const createdTeam = {
        id: 'team-' + randomUUID().slice(0, 8),
        ...sanitized.value,
        createdAt: new Date().toISOString(),
      };
      const nextTeams = [createdTeam, ...teams].slice(0, 60);
      await save('tournament_teams.json', nextTeams);
      return { status: 'ok', team: createdTeam, tournaments, teams: nextTeams, challenges };
    }

    if (action === 'promote_winner_to_team') {
      const tournamentId = field(form, 'tournamentId');
      const target = tournaments.find((t) => same(t.id, tournamentId));
      if (!target || !target.bracket?.champion) {
        invalid('این مسابقه هنوز برنده نهایی ندارد.');
      }
      const champ = target.bracket.champion;
      const members =
        Array.isArray(champ.members) && champ.members.length > 0
          ? champ.members
          : [{ name: champ.playerName, customerId: null, role: 'قهرمان داخلی' }];
      const createdTeam = {
        id: 'team-' + randomUUID().slice(0, 8),
        name: champ.playerName,
        category: target.category,
        mode: target.mode,
        gameId: target.gameId,
        gameName: target.gameName,
        entryType: members.length > 1 ? 'team' : 'individual',
        onlineTag: target.mode === 'online' ? champ.onlineId || '' : '',
        members,
        notes: `برگزیده شده از «${target.title}»`,
        gamenetId: LOCAL_GAMENET_ID,
        gamenetName: LOCAL_GAMENET_NAME,
        city: LOCAL_GAMENET_CITY,
        createdAt: new Date().toISOString(),
      };
      const nextTeams = [createdTeam, ...teams].slice(0, 60);
      await save('tournament_teams.json', nextTeams);
      return { status: 'ok', team: createdTeam, tournaments, teams: nextTeams, challenges };
    }

    if (action === 'delete_team') {
      const teamId = field(form, 'teamId');
      const nextTeams = teams.filter((tm) => !same(tm.id, teamId));
      await save('tournament_teams.json', nextTeams);
      return { status: 'ok', tournaments, teams: nextTeams, challenges };
    }

    /* --- PUBLIC CHALLENGES, ACCEPTANCE, PRIZE AGREEMENTS & AUTO-FORMATION --- */
    if (action === 'create_challenge') {
      const sanitized = sanitizeChallengeInput({
        title: form.get('title'),
        statement: form.get('statement'),
        category: form.get('category'),
        gameId: form.get('gameId'),
        customGameName: form.get('customGameName'),
        platform: form.get('platform'),
        venue: form.get('venue'),
        competitionScope: form.get('competitionScope'),
        entryType: form.get('entryType'),
        format: form.get('format'),
        maxCenters: form.get('maxCenters'),
        preferredDate: form.get('preferredDate'),
        registrationDeadline: form.get('registrationDeadline'),
        teamId: form.get('teamId'),
        teamName: form.get('teamName'),
        onlineTag: form.get('onlineTag'),
        members: form.get('members'),
        prizeType: form.get('prizeType'),
        suggestedPrize: form.get('suggestedPrize'),
        prizePoolValue: form.get('prizePoolValue'),
      });
      if (sanitized.error) invalid(sanitized.error);

      const createdChallenge = {
        id: 'chl-' + randomUUID().slice(0, 8),
        ...sanitized.value,
        createdAt: new Date().toISOString(),
      };
      const nextChallenges = [createdChallenge, ...challenges].slice(0, 60);
      await save('tournament_challenges.json', nextChallenges);
      return { status: 'ok', challenge: createdChallenge, tournaments, teams, challenges: nextChallenges };
    }

    if (action === 'accept_challenge') {
      const challengeId = field(form, 'challengeId');
      const idx = challenges.findIndex((c) => same(c.id, challengeId));
      if (idx === -1) invalid('چالش مورد نظر پیدا نشد.');

      const result = acceptChallengeForCenter(challenges[idx], {
        gamenetId: form.get('gamenetId') || LOCAL_GAMENET_ID,
        gamenetName: form.get('gamenetName') || LOCAL_GAMENET_NAME,
        city: form.get('city') || LOCAL_GAMENET_CITY,
        teamId: form.get('teamId') || '',
        teamName: form.get('teamName'),
        onlineId: form.get('onlineId') || '',
        members: form.get('members'),
        confirmPrize: form.get('confirmPrize'),
        counterPrize: form.get('counterPrize') || '',
        counterPrizeType: form.get('counterPrizeType') || '',
      });
      if (result.error) invalid(result.error);

      challenges[idx] = result.challenge;
      await save('tournament_challenges.json', challenges);
      return bundleResp({ challenge: result.challenge });
    }

    if (action === 'propose_prize' || action === 'confirm_prize') {
      const challengeId = field(form, 'challengeId');
      const idx = challenges.findIndex((c) => same(c.id, challengeId));
      if (idx === -1) invalid('چالش مورد نظر پیدا نشد.');

      const result = updateChallengePrizeAgreement(challenges[idx], {
        actionType:
          action === 'propose_prize'
            ? 'propose'
            : form.get('finalizeAll') === '1'
              ? 'finalize_all'
              : 'confirm',
        gamenetId: form.get('gamenetId') || LOCAL_GAMENET_ID,
        gamenetName: form.get('gamenetName') || LOCAL_GAMENET_NAME,
        summary: form.get('summary') || '',
        prizeType: form.get('prizeType') || '',
        prizePoolValue: form.get('prizePoolValue'),
      });
      if (result.error) invalid(result.error);

      challenges[idx] = result.challenge;
      await save('tournament_challenges.json', challenges);
      return bundleResp({ challenge: result.challenge });
    }

    if (action === 'form_tournament') {
      const challengeId = field(form, 'challengeId');
      const idx = challenges.findIndex((c) => same(c.id, challengeId));
      if (idx === -1) invalid('چالش مورد نظر پیدا نشد.');

      const generatedId = 'trn-' + randomUUID().slice(0, 8);
      const built = buildTournamentFromChallenge(
        challenges[idx],
        {
          title: form.get('title') || '',
          startDate: form.get('startDate') || '',
          registrationDeadline: form.get('registrationDeadline') || '',
          venue: form.get('venue') || '',
          platform: form.get('platform') || '',
          maxSlots: form.get('maxSlots') || '',
          format: form.get('format') || '',
          prizeSummary: form.get('prizeSummary') || '',
          prizeSecond: form.get('prizeSecond') || '',
          prizeThird: form.get('prizeThird') || '',
          confirmPrizeNow: form.get('confirmPrizeNow') || '',
          rules: form.get('rules') || '',
        },
        generatedId
      );
      if (built.error) invalid(built.error);

      challenges[idx].status = 'formed';
      challenges[idx].formedTournamentId = built.tournament.id;
      if (built.tournament.prizeAgreement?.status === 'agreed') {
        challenges[idx].prizeAgreement.status = 'agreed';
      }

      const nextTournaments = [built.tournament, ...tournaments].slice(0, 80);
      await Promise.all([
        save('tournaments.json', nextTournaments),
        save('tournament_challenges.json', challenges),
      ]);
      return {
        status: 'ok',
        tournament: built.tournament,
        challenge: challenges[idx],
        tournaments: nextTournaments,
        teams,
        challenges,
      };
    }

    if (action === 'delete_challenge') {
      const challengeId = field(form, 'challengeId');
      const nextChallenges = challenges.filter((c) => !same(c.id, challengeId));
      await save('tournament_challenges.json', nextChallenges);
      return { status: 'ok', tournaments, teams, challenges: nextChallenges, directChallenges };
    }

    /* --- DIRECT GAMING CENTER CHALLENGES ("چالش مستقیم") --- */
    if (action === 'create_direct_challenge') {
      const sanitized = sanitizeDirectChallengeInput({
        targetGamenetId: form.get('targetGamenetId'),
        targetGamenetName: form.get('targetGamenetName'),
        category: form.get('category'),
        gameId: form.get('gameId'),
        customGameName: form.get('customGameName'),
        mode: form.get('mode'),
        entryType: form.get('entryType'),
        format: form.get('format'),
        platform: form.get('platform'),
        venue: form.get('venue'),
        proposedDate: form.get('proposedDate'),
        proposedTime: form.get('proposedTime'),
        prizeType: form.get('prizeType'),
        prizeSummary: form.get('prizeSummary'),
        notes: form.get('notes'),
        teamId: form.get('teamId'),
        teamName: form.get('teamName'),
        onlineId: form.get('onlineId'),
        members: form.get('members'),
      });
      if (sanitized.error) invalid(sanitized.error);

      const created = {
        id: 'dch-' + randomUUID().slice(0, 8),
        ...sanitized.value,
        createdAt: new Date().toISOString(),
      };
      const nextDirect = [created, ...directChallenges].slice(0, 80);
      await save('tournament_direct_challenges.json', nextDirect);
      return {
        status: 'ok',
        directChallenge: created,
        tournaments,
        teams,
        challenges,
        directChallenges: nextDirect,
      };
    }

    if (action === 'accept_direct_challenge') {
      const directId = field(form, 'directId');
      const idx = directChallenges.findIndex((dc) => same(dc.id, directId));
      if (idx === -1) invalid('چالش مستقیم مورد نظر پیدا نشد.');

      const accepted = acceptDirectChallenge(directChallenges[idx], {
        teamId: form.get('teamId') || '',
        teamName: form.get('teamName') || '',
        onlineId: form.get('onlineId') || '',
        members: form.get('members') || '',
      });
      if (accepted.error) invalid(accepted.error);

      let createdMatch = null;
      let nextTournaments = tournaments;
      if (!accepted.challenge.linkedTournamentId) {
        const built = buildHeadToHeadMatchFromDirectChallenge(
          accepted.challenge,
          'trn-h2h-' + randomUUID().slice(0, 6)
        );
        if (!built.error) {
          accepted.challenge.linkedTournamentId = built.tournament.id;
          createdMatch = built.tournament;
          nextTournaments = [built.tournament, ...tournaments].slice(0, 80);
        }
      }

      directChallenges[idx] = accepted.challenge;
      await Promise.all([
        save('tournament_direct_challenges.json', directChallenges),
        ...(createdMatch ? [save('tournaments.json', nextTournaments)] : []),
      ]);
      return {
        status: 'ok',
        directChallenge: accepted.challenge,
        tournament: createdMatch,
        tournaments: nextTournaments,
        teams,
        challenges,
        directChallenges,
      };
    }

    if (action === 'reject_direct_challenge') {
      const directId = field(form, 'directId');
      const idx = directChallenges.findIndex((dc) => same(dc.id, directId));
      if (idx === -1) invalid('چالش مستقیم مورد نظر پیدا نشد.');

      const rejected = rejectDirectChallenge(directChallenges[idx], {
        reason: form.get('reason') || '',
      });
      if (rejected.error) invalid(rejected.error);

      directChallenges[idx] = rejected.challenge;
      await save('tournament_direct_challenges.json', directChallenges);
      return bundleResp({ directChallenge: rejected.challenge });
    }

    if (action === 'propose_direct_changes') {
      const directId = field(form, 'directId');
      const idx = directChallenges.findIndex((dc) => same(dc.id, directId));
      if (idx === -1) invalid('چالش مستقیم مورد نظر پیدا نشد.');

      const proposed = proposeDirectChallengeChanges(directChallenges[idx], {
        proposerGamenetId: form.get('proposerGamenetId') || LOCAL_GAMENET_ID,
        proposedDate: form.get('proposedDate'),
        proposedTime: form.get('proposedTime'),
        mode: form.get('mode'),
        venue: form.get('venue'),
        format: form.get('format'),
        prizeType: form.get('prizeType'),
        prizeSummary: form.get('prizeSummary'),
        notes: form.get('notes'),
        teamId: form.get('teamId') || '',
        teamName: form.get('teamName') || '',
        onlineId: form.get('onlineId') || '',
        members: form.get('members') || '',
      });
      if (proposed.error) invalid(proposed.error);

      directChallenges[idx] = proposed.challenge;
      await save('tournament_direct_challenges.json', directChallenges);
      return bundleResp({ directChallenge: proposed.challenge });
    }

    if (action === 'confirm_direct_terms') {
      const directId = field(form, 'directId');
      const idx = directChallenges.findIndex((dc) => same(dc.id, directId));
      if (idx === -1) invalid('چالش مستقیم مورد نظر پیدا نشد.');

      const confirmed = confirmDirectChallengeTerms(directChallenges[idx], {
        gamenetId: form.get('gamenetId') || LOCAL_GAMENET_ID,
        confirmBoth: form.get('confirmBoth') || '',
        teamId: form.get('teamId') || '',
        teamName: form.get('teamName') || '',
        onlineId: form.get('onlineId') || '',
        members: form.get('members') || '',
      });
      if (confirmed.error) invalid(confirmed.error);

      let createdMatch = null;
      let nextTournaments = tournaments;
      if (confirmed.bothAgreed && !confirmed.challenge.linkedTournamentId) {
        const built = buildHeadToHeadMatchFromDirectChallenge(
          confirmed.challenge,
          'trn-h2h-' + randomUUID().slice(0, 6)
        );
        if (!built.error) {
          confirmed.challenge.linkedTournamentId = built.tournament.id;
          createdMatch = built.tournament;
          nextTournaments = [built.tournament, ...tournaments].slice(0, 80);
        }
      }

      directChallenges[idx] = confirmed.challenge;
      await Promise.all([
        save('tournament_direct_challenges.json', directChallenges),
        ...(createdMatch ? [save('tournaments.json', nextTournaments)] : []),
      ]);
      return {
        status: 'ok',
        directChallenge: confirmed.challenge,
        bothAgreed: confirmed.bothAgreed,
        tournament: createdMatch,
        tournaments: nextTournaments,
        teams,
        challenges,
        directChallenges,
      };
    }

    if (action === 'delete_direct_challenge') {
      const directId = field(form, 'directId');
      const nextDirect = directChallenges.filter((dc) => !same(dc.id, directId));
      await save('tournament_direct_challenges.json', nextDirect);
      return { status: 'ok', tournaments, teams, challenges, directChallenges: nextDirect };
    }

    invalid('عملیات تورنومنت نامعتبر است.');
  },
};

export const isAction = name => Object.hasOwn(routes, name);

let pending = Promise.resolve();

export function readSnapshot(read) {
  if (databaseEnabled) return workspace(tenantDataDirStorage.getStore(), read);
  const result = pending.then(async () => {
    await recoverWrites();
    return read();
  });
  pending = result.catch(() => {});
  return result;
}

export function runAction(name, form, actor) {
  form.actor=actor;
  const apply=async()=>{
    const result=await routes[name](form);
    if(name==='offline-sync.php' && result.duplicate) return result;
    if(!result?.error && ['process.php','timing.php','timer.php','charging.php','table_action.php','delete_reservation.php','finish_session.php'].includes(name)){
      const book=await ledger();
      book.versions[normalizeDigits(form.get('tableNumber')??form.get('table-number')).trim()]=randomUUID();
      if(form.get('action')==='move') book.versions[field(form,'target')]=randomUUID();
      await persistLedger(book);
    }
    if(actor && !result?.error) await update('activity.json',rows=>[
      {username:actor.username,action:name,at:new Date().toISOString()},...rows.slice(0,249)
    ]);
    return result;
  };
  if (databaseEnabled) return workspace(tenantDataDirStorage.getStore(), apply, true);
  return readSnapshot(async () => {
    staged = new Map();
    try {
      const result = await apply();
      if (staged.size === 1) {
        const [[filename, value]] = staged;
        await writeData(filename, value);
      } else if (staged.size > 1) {
        await writeData(journal, Object.fromEntries(staged));
        await recoverWrites();
      }
      return result;
    } finally {
      staged = undefined;
    }
  });
}

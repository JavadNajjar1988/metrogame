import {createHmac, randomBytes, createHash} from 'node:crypto';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newSecret() {
  return Array.from(randomBytes(32), n => alphabet[n & 31]).join('');
}
export function otp(secret, step) {
  const bits = Array.from(secret, c => alphabet.indexOf(c).toString(2).padStart(5,'0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map(x => parseInt(x,2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', key).update(counter).digest();
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1000000).padStart(6,'0');
}
export const recoveryHash = code => createHash('sha256').update(code).digest('hex');
export const roles = ['manager','operator','cashier','accountant'];
const common = ['index.html','access.html','bundle.json','data.json','gamenet_layout.json'];
const floor = ['floor.json','offline-sync.php','table_action.php','Calender.json','game_temporary.json','reservations.json','products.json','clickTime.json','finishTime.json','buffet_temporary.json',
  'process.php','timing.php','timer.php','charging.php','delete_reservation.php','finish_session.php',
  'buffet_temporary.php','delete_buffet_temperory.php','Calender.php'];
const reports = ['register.html','register.json','income.html','Debtors.html','cashPay.json','creditpay.json','customerPay.json','debtpay.json','customer_data.json'];
const checkout = ['register.html','register.json','register.php','collect_debt.php','game_temporary.json','invoice.html','customer_data.json','loyalty_config.json','settle_invoice.php'];
const grants = {
  operator: floor,
  cashier: [...floor,...checkout,'Debtors.html','debtpay.json'],
  accountant: reports,
  manager: [...floor,...reports,...checkout,'costomers.php','acounts.html','buffet.html','console.html','tournaments.html',
    'inventory.php','delete_game_temperory.php','console_costs.php','delete_console.php','buffet.php','delete_product.php','delete_customer.php',
    'costumercharge.php','editCustomerCharge.php','delete_debtors.php','save_layout.php','loyalty_config.php',
    'customer_loyalty.php','tournaments_api.php','tournaments.json','tournament_teams.json','tournament_challenges.json','tournament_direct_challenges.json']
};
export function allowed(role,file) {
  // Legacy split writes cannot safely settle an invoice or collect a debt.
  if (['cashPay.php','creditpay.php','customerpay.php','debtpay.php','delete_debtors.php','game_temporary.php'].includes(file)) return false;
  return role === 'owner' || (roles.includes(role) && (common.includes(file) || grants[role].includes(file)));
}

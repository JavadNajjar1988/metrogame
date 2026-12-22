import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_CATALOG,
  formatToman,
  normalizePhone,
  isValidPhone,
  parseIdentifier,
  maskIdentifier,
  isValidOtpCode,
  validateCustomerProfile,
  isProfileComplete,
  mergeProfileDefaults,
  addPlanToCart,
  updateCartItemQuantity,
  removePlanFromCart,
  mergeCarts,
  calculateCartSummary,
  sanitizeReturnUrl,
  evaluateControlCenterAccess,
  toControlCenterPlanId,
} from './auth-commerce.mjs';

test('PLAN_CATALOG exposes all 4 plans with positive numeric Toman prices and control-center mappings', () => {
  assert.equal(PLAN_CATALOG.length, 4);
  assert.deepEqual(
    PLAN_CATALOG.map((p) => p.id),
    ['standard', 'silver', 'gold', 'ultimate']
  );
  for (const plan of PLAN_CATALOG) {
    assert.ok(plan.monthlyPrice > 0);
    assert.equal(plan.currency, 'تومان');
  }
  assert.equal(toControlCenterPlanId('standard'), 'basic');
  assert.equal(toControlCenterPlanId('ultimate'), 'ultimate');
  assert.equal(formatToman(1490000), '۱،۴۹۰،۰۰۰ تومان');
});

test('phone and email identifier parsing supports Persian digits and both registration methods', () => {
  assert.equal(normalizePhone('۰۹۱۲-۳۴۵-۶۷۸۹'), '09123456789');
  assert.equal(normalizePhone('+989123456789'), '09123456789');
  assert.equal(isValidPhone('09123456789'), true);
  assert.equal(isValidPhone('02112345678'), false);

  const phoneId = parseIdentifier('۰۹۳۵۱۲۳۴۵۶۷');
  assert.equal(phoneId.ok, true);
  assert.equal(phoneId.method, 'phone');
  assert.equal(phoneId.value, '09351234567');
  assert.equal(maskIdentifier('phone', phoneId.value), '0935***4567');

  const emailId = parseIdentifier('Player@Gmail.COM ');
  assert.equal(emailId.ok, true);
  assert.equal(emailId.method, 'email');
  assert.equal(emailId.value, 'player@gmail.com');
  assert.equal(maskIdentifier('email', emailId.value), 'pl***@gmail.com');

  assert.equal(parseIdentifier('not-valid').ok, false);
  assert.equal(isValidOtpCode('۱۲۳۴۵۶'), true);
  assert.equal(isValidOtpCode('12345'), false);
});

test('profile validation and auto-population handle phone-only and email-only registration', () => {
  const fromPhone = mergeProfileDefaults({}, 'phone', '09121112233');
  assert.equal(fromPhone.phone, '09121112233');
  assert.equal(fromPhone.email, '');
  assert.equal(isProfileComplete(fromPhone), false);

  const fromEmail = mergeProfileDefaults({}, 'email', 'Owner@MetroGame.ir');
  assert.equal(fromEmail.email, 'owner@metrogame.ir');
  assert.equal(fromEmail.phone, '');

  const valid = validateCustomerProfile({
    firstName: 'آرش',
    lastName: 'محمدی',
    centerName: 'گیم‌نت آلفا',
    phone: '۰۹۱۲ ۱۱۱ ۲۲۳۳',
    email: 'owner@metrogame.ir',
    city: 'تهران',
    preferredContact: 'telegram',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.normalized.phone, '09121112233');
  assert.equal(valid.normalized.preferredContact, 'telegram');
  assert.equal(isProfileComplete(valid.normalized), true);

  const optionalEmail = validateCustomerProfile({
    firstName: 'سارا',
    lastName: 'رضایی',
    centerName: 'کلاب ستاره',
    phone: '09351112233',
    email: '',
    city: 'اصفهان',
    preferredContact: 'whatsapp',
  });
  assert.equal(optionalEmail.ok, true);
  assert.equal(optionalEmail.normalized.preferredContact, 'whatsapp');

  const invalid = validateCustomerProfile({
    firstName: 'ا',
    lastName: '',
    centerName: '',
    phone: '123',
    email: 'bad-email',
    city: '',
  });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.firstName);
  assert.ok(invalid.errors.lastName);
  assert.ok(invalid.errors.centerName);
  assert.ok(invalid.errors.phone);
  assert.ok(invalid.errors.email);
  assert.ok(invalid.errors.city);
});

test('cart operations calculate totals accurately and merge visitor cart safely on login', () => {
  let cart = [];
  cart = addPlanToCart(cart, 'silver');
  assert.deepEqual(cart, [{ planId: 'silver', quantity: 1 }]);

  cart = addPlanToCart(cart, 'silver', 2);
  assert.deepEqual(cart, [{ planId: 'silver', quantity: 3 }]);

  cart = updateCartItemQuantity(cart, 'silver', 2);
  cart = addPlanToCart(cart, 'gold', 1);

  const summary = calculateCartSummary(cart);
  assert.equal(summary.itemCount, 2);
  assert.equal(summary.totalMonths, 3);
  assert.equal(summary.total, 1490000 * 2 + 2290000);

  const merged = mergeCarts([{ planId: 'standard', quantity: 1 }], [{ planId: 'ultimate', quantity: 1 }]);
  assert.equal(merged.length, 2);

  cart = removePlanFromCart(cart, 'gold');
  assert.equal(cart.length, 1);
  assert.equal(cart[0].planId, 'silver');
});

test('sanitizeReturnUrl blocks open redirects and staff-only destinations', () => {
  assert.equal(sanitizeReturnUrl('/checkout.html'), '/checkout.html');
  assert.equal(sanitizeReturnUrl('/profile.html?tab=subs'), '/profile.html?tab=subs');
  assert.equal(sanitizeReturnUrl('https://evil.example/steal'), '/profile.html');
  assert.equal(sanitizeReturnUrl('//evil.example'), '/profile.html');
  assert.equal(sanitizeReturnUrl('/control-center'), '/profile.html');
  assert.equal(sanitizeReturnUrl('/control-center.html'), '/profile.html');
  assert.equal(sanitizeReturnUrl('javascript:alert(1)'), '/profile.html');
});

test('RBAC denies customers from control-center routes with 403 and redirects anonymous visitors', () => {
  assert.deepEqual(evaluateControlCenterAccess({ hasStaffSession: true }), {
    allow: true,
    status: 200,
    action: 'allow',
  });
  assert.deepEqual(evaluateControlCenterAccess({ isPublicApi: true }), {
    allow: true,
    status: 200,
    action: 'allow',
  });
  assert.deepEqual(evaluateControlCenterAccess({ hasCustomerSession: true, isApi: false }), {
    allow: false,
    status: 403,
    action: 'deny_403',
  });
  assert.deepEqual(evaluateControlCenterAccess({ hasCustomerSession: true, isApi: true }), {
    allow: false,
    status: 403,
    action: 'deny_403',
  });
  assert.deepEqual(evaluateControlCenterAccess({ hasTenantSession: true, isApi: true }), {
    allow: false,
    status: 403,
    action: 'deny_403',
  });
  assert.deepEqual(evaluateControlCenterAccess({ isApi: false }), {
    allow: false,
    status: 302,
    action: 'redirect_support_login',
  });
  assert.deepEqual(evaluateControlCenterAccess({ isApi: true }), {
    allow: false,
    status: 401,
    action: 'deny_401',
  });
});

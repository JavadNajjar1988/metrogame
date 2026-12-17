import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NAVIGATION_SECTIONS,
  INTERNAL_ROLES,
  SALES_STATUSES,
  PIPELINE_STAGES,
  CALL_OUTCOMES,
  SUBSCRIPTION_PLANS,
  SUBSCRIPTION_STATUSES,
  SUPPORT_STATUSES,
  SUPPORT_CATEGORIES,
  hasRolePermission,
  sanitizePhoneForDialer,
  normalizeUsername,
  isValidUsername,
  validateTeamMemberInput,
  isSafeLogoDataUrl,
  validatePurchaseRequestInput,
  validateCallLogInput,
  validatePipelineStageTransition,
  validateTenantTicketInput,
  validateTenantReplyInput,
  doesTicketNeedSupportAttention,
  sanitizeTicketForCustomer,
  categorizeFollowUp,
  filterAndSortRequests,
  buildCustomerTimeline,
  computeDashboardKpis,
} from './control-center-logic.mjs';

test('Control Center defines all 8 required navigation sections, 9 distinct sales statuses, 8 pipeline stages, 4 plans, and separate 6 support statuses', () => {
  assert.equal(NAVIGATION_SECTIONS.length, 8);
  assert.deepEqual(
    NAVIGATION_SECTIONS.map((s) => s.id),
    ['overview', 'requests', 'customers', 'followups', 'subscriptions', 'support', 'analytics', 'settings']
  );

  assert.equal(SALES_STATUSES.length, 9);
  assert.equal(new Set(SALES_STATUSES.map((s) => s.id)).size, 9);
  assert.equal(new Set(SALES_STATUSES.map((s) => s.label)).size, 9);

  assert.equal(PIPELINE_STAGES.length, 8);
  assert.equal(CALL_OUTCOMES.length, 8);

  assert.deepEqual(Object.keys(SUBSCRIPTION_PLANS), ['basic', 'silver', 'gold', 'ultimate']);
  assert.equal(SUBSCRIPTION_PLANS.basic.label, 'عادی');
  assert.equal(SUBSCRIPTION_PLANS.silver.label, 'نقره‌ای');
  assert.equal(SUBSCRIPTION_PLANS.gold.label, 'طلایی');
  assert.equal(SUBSCRIPTION_PLANS.ultimate.label, 'ویژه');
  assert.equal(SUBSCRIPTION_STATUSES.length, 7);

  assert.equal(SUPPORT_STATUSES.length, 6);
  const salesIds = new Set(SALES_STATUSES.map((s) => s.id));
  for (const st of SUPPORT_STATUSES) {
    assert.equal(salesIds.has(st.id), false, `Support status ${st.id} must stay separate from sales statuses`);
  }
});

test('Role permissions enforce separation between admin, manager, sales_rep, and support_rep', () => {
  assert.equal(Object.keys(INTERNAL_ROLES).length, 5);
  assert.equal(hasRolePermission('finance','verify_payment'),true);
  assert.equal(hasRolePermission('finance','manage_settings'),false);
  assert.equal(hasRolePermission('admin', 'manage_settings'), true);
  assert.equal(hasRolePermission('manager', 'assign_owner'), true);
  assert.equal(hasRolePermission('manager', 'verify_payment'), true);
  assert.equal(hasRolePermission('manager', 'manage_settings'), false);
  assert.equal(hasRolePermission('sales_rep', 'move_pipeline'), true);
  assert.equal(hasRolePermission('sales_rep', 'verify_payment'), false);
  assert.equal(hasRolePermission('support_rep', 'manage_tickets'), true);
  assert.equal(hasRolePermission('support_rep', 'move_pipeline'), false);
});

test('sanitizePhoneForDialer normalizes Persian digits and rejects unsafe schemes', () => {
  assert.equal(sanitizePhoneForDialer('۰۹۱۲-۳۴۵-۶۷۸۹'), '09123456789');
  assert.equal(sanitizePhoneForDialer('+98 912 000 1122'), '+989120001122');
  assert.equal(sanitizePhoneForDialer('javascript:alert(1)'), '1');
  assert.equal(sanitizePhoneForDialer('   '), '');
});

test('validatePurchaseRequestInput and validateCallLogInput enforce clean validation', () => {
  const badReq = validatePurchaseRequestInput({ customerName: 'ا', centerName: '', phone: '123', email: 'bad-email' });
  assert.equal(badReq.ok, false);
  assert.ok(badReq.errors.customerName);
  assert.ok(badReq.errors.centerName);
  assert.ok(badReq.errors.phone);
  assert.ok(badReq.errors.email);

  const okReq = validatePurchaseRequestInput({
    customerName: 'آرش محمدی',
    centerName: 'گیم‌نت آلفا',
    phone: '۰۹۱۲۳۴۵۶۷۸۹',
    email: 'arash@example.com',
    planId: 'ultimate',
    source: 'landing_page',
  });
  assert.equal(okReq.ok, true);
  assert.equal(okReq.normalized.planId, 'ultimate');

  const badCall = validateCallLogInput({ customerId: 'c1', outcome: 'invalid', calledAt: 'nope', summary: 'x' });
  assert.equal(badCall.ok, false);
  assert.ok(badCall.errors.outcome);
  assert.ok(badCall.errors.calledAt);
  assert.ok(badCall.errors.summary);

  const okCall = validateCallLogInput({
    customerId: 'c1',
    outcome: 'ready_to_purchase',
    calledAt: '2026-11-30T10:00:00Z',
    summary: 'مشتری پلن ویژه را انتخاب کرد و درخواست پیش‌فاکتور داد.',
    nextFollowUpAt: '2026-12-01T10:00:00Z',
    repId: 'staff-1',
  });
  assert.equal(okCall.ok, true);
});

test('validatePipelineStageTransition blocks unverified payments from becoming Won and requires loss reason for Lost', () => {
  const unverifiedWon = validatePipelineStageTransition({
    targetStage: 'won',
    paymentVerified: false,
    roleId: 'admin',
  });
  assert.equal(unverifiedWon.ok, false);
  assert.equal(unverifiedWon.requiresPaymentVerification, true);

  const repTryingWon = validatePipelineStageTransition({
    targetStage: 'won',
    paymentVerified: true,
    roleId: 'sales_rep',
  });
  assert.equal(repTryingWon.ok, false);

  const verifiedAdminWon = validatePipelineStageTransition({
    targetStage: 'won',
    paymentVerified: true,
    roleId: 'manager',
  });
  assert.equal(verifiedAdminWon.ok, true);
  assert.equal(verifiedAdminWon.nextStatus, 'won');

  const lostNoReason = validatePipelineStageTransition({
    targetStage: 'lost',
    lossReason: '',
    roleId: 'sales_rep',
  });
  assert.equal(lostNoReason.ok, false);
  assert.equal(lostNoReason.requiresLossReason, true);

  const lostWithReason = validatePipelineStageTransition({
    targetStage: 'lost',
    lossReason: 'عدم تطابق با بودجه فعلی مجموعه',
    roleId: 'sales_rep',
  });
  assert.equal(lostWithReason.ok, true);
  assert.equal(lostWithReason.nextStatus, 'lost');
});

test('categorizeFollowUp classifies overdue, today, upcoming, and completed accurately', () => {
  const now = '2026-11-30T12:00:00.000Z';
  assert.equal(categorizeFollowUp({ status: 'completed', scheduledAt: '2026-11-28T09:00:00.000Z' }, now), 'completed');
  assert.equal(categorizeFollowUp({ status: 'pending', scheduledAt: '2026-11-30T09:00:00.000Z' }, now), 'overdue');
  assert.equal(categorizeFollowUp({ status: 'pending', scheduledAt: '2026-11-30T15:30:00.000Z' }, now), 'today');
  assert.equal(categorizeFollowUp({ status: 'pending', scheduledAt: '2026-12-03T10:00:00.000Z' }, now), 'upcoming');
});

test('filterAndSortRequests, buildCustomerTimeline, and computeDashboardKpis produce consistent structured views', () => {
  const now = '2026-11-30T12:00:00.000Z';
  const dataset = {
    team: [{ id: 'u1', name: 'سارا راد' }],
    requests: [
      { id: 'r1', customerId: 'c1', customerName: 'امیر', centerName: 'آرنا', phone: '09121112233', planId: 'ultimate', salesStatus: 'new_request', pipelineStage: 'new_leads', assignedTo: '', contactAttempts: 0, createdAt: '2026-11-30T08:00:00Z' },
      { id: 'r2', customerId: 'c2', customerName: 'رضا', centerName: 'پارس', phone: '09124445566', planId: 'gold', salesStatus: 'won', pipelineStage: 'won', assignedTo: 'u1', contactAttempts: 2, createdAt: '2026-11-10T08:00:00Z', closedAt: '2026-11-20T10:00:00Z' },
    ],
    calls: [
      { id: 'cl1', customerId: 'c1', outcome: 'no_answer', calledAt: '2026-11-30T09:00:00Z', summary: 'پاسخ نداد', repId: 'u1' },
    ],
    followUps: [
      { id: 'f1', customerId: 'c1', planId: 'ultimate', status: 'pending', scheduledAt: '2026-11-30T10:00:00Z', assignedTo: 'u1' },
      { id: 'f2', customerId: 'c2', planId: 'gold', status: 'completed', scheduledAt: '2026-11-29T10:00:00Z', completedAt: '2026-11-29T10:30:00Z', assignedTo: 'u1' },
    ],
    subscriptions: [
      { id: 's1', customerId: 'c2', planId: 'gold', status: 'active', paymentStatus: 'verified', createdAt: '2026-11-20T10:00:00Z' },
    ],
    tickets: [
      { id: 't1', customerId: 'c2', subject: 'نصب پرینتر', status: 'escalated', priority: 'high', assignedTo: 'u1', createdAt: '2026-11-25T10:00:00Z' },
    ],
    activities: [],
  };

  const unassigned = filterAndSortRequests(dataset.requests, { assignedTo: 'unassigned' });
  assert.equal(unassigned.length, 1);
  assert.equal(unassigned[0].id, 'r1');

  const timeline = buildCustomerTimeline('c1', dataset);
  assert.equal(timeline.length, 3);
  assert.equal(timeline[0].kind, 'followup');

  const kpis = computeDashboardKpis(dataset, now);
  assert.equal(kpis.newRequests, 1);
  assert.equal(kpis.awaitingFirstContact, 1);
  assert.equal(kpis.unassignedRequests, 1);
  assert.equal(kpis.overdueFollowUps, 1);
  assert.equal(kpis.activeSubscriptions, 1);
  assert.equal(kpis.openTickets, 1);
  assert.equal(kpis.escalatedTickets, 1);
  assert.equal(kpis.monthlyWonCount, 1);
});

test('normalizeUsername and isValidUsername enforce strict login username format', () => {
  assert.equal(normalizeUsername('  @Admin  '), 'admin');
  assert.equal(normalizeUsername('Ali.Sales_۰۱'), 'ali.sales_01');
  assert.equal(isValidUsername('admin'), true);
  assert.equal(isValidUsername('@sara.mgr-2'), true);
  assert.equal(isValidUsername('ab'), false);
  assert.equal(isValidUsername('.invalid'), false);
  assert.equal(isValidUsername('user with space'), false);
  assert.equal(isValidUsername('کاربر'), false);
});

test('validateTeamMemberInput enforces unique usernames, optional passwords, and allows self-editing', () => {
  const existingTeam = [
    { id: 'staff-1', name: 'آرش کریمی', username: 'admin', role: 'admin' },
    { id: 'staff-2', name: 'سارا رادمنش', username: 'sara.mgr', role: 'manager' },
  ];

  const dup = validateTeamMemberInput(
    { name: 'رضا احمدی', username: '@SARA.MGR', role: 'sales_rep' },
    existingTeam
  );
  assert.equal(dup.ok, false);
  assert.ok(dup.errors.username);

  const shortPass = validateTeamMemberInput(
    { name: 'رضا احمدی', username: 'reza.sales', password: '123', role: 'sales_rep' },
    existingTeam
  );
  assert.equal(shortPass.ok, false);
  assert.ok(shortPass.errors.password);

  const selfEdit = validateTeamMemberInput(
    { name: 'سارا رادمنش', username: 'sara.mgr', role: 'manager', email: 'sara@gamedistrict.ir' },
    existingTeam,
    'staff-2'
  );
  assert.equal(selfEdit.ok, true);
  assert.equal(selfEdit.normalized.username, 'sara.mgr');

  const noUsernameMember = validateTeamMemberInput(
    { name: 'مریم کاظمی', username: '', role: 'support_rep' },
    existingTeam
  );
  assert.equal(noUsernameMember.ok, true);
  assert.equal(noUsernameMember.normalized.username, '');
});

test('isSafeLogoDataUrl and validatePurchaseRequestInput allow safe raster logos and reject SVG/unsafe inputs', () => {
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  assert.equal(isSafeLogoDataUrl(tinyPng), true);
  assert.equal(isSafeLogoDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), false);
  assert.equal(isSafeLogoDataUrl('javascript:alert(1)'), false);

  const ok = validatePurchaseRequestInput({
    customerName: 'سینا رضایی',
    centerName: 'گیم‌نت نوا',
    city: 'اصفهان',
    phone: '09131112233',
    planId: 'standard',
    stationCount: '10 کنسول + 6 سیستم PC',
    contactChannel: 'whatsapp',
    requestedFeatures: ['buffet', 'studio3d'],
    logoDataUrl: tinyPng,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.normalized.planId, 'basic');
  assert.equal(ok.normalized.city, 'اصفهان');
  assert.equal(ok.normalized.stationCount, '10 کنسول + 6 سیستم PC');
  assert.equal(ok.normalized.logoDataUrl, tinyPng);

  const badLogo = validatePurchaseRequestInput({
    customerName: 'سینا رضایی',
    centerName: 'گیم‌نت نوا',
    phone: '09131112233',
    logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
  });
  assert.equal(badLogo.ok, false);
  assert.ok(badLogo.errors.logoDataUrl);
});

test('validateTenantTicketInput and validateTenantReplyInput enforce clean support submissions', () => {
  assert.ok(SUPPORT_CATEGORIES.length >= 4);

  const invalid = validateTenantTicketInput({ subject: 'کم', description: 'بد' });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.subject);
  assert.ok(invalid.errors.description);

  const valid = validateTenantTicketInput({
    subject: 'عدم اتصال چاپگر فیش بوفه',
    description: 'پس از ثبت سفارش بوفه، رسید روی چاپگر حرارتی چاپ نمی‌شود.',
    priority: 'high',
    category: 'پشتیبانی فنی',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.normalized.priority, 'high');
  assert.equal(valid.normalized.category, 'پشتیبانی فنی');

  const badPriorityFallback = validateTenantTicketInput({
    subject: 'درخواست ارتقا به پلن ویژه',
    description: 'می‌خواهیم بخش طراح سه‌بعدی را فعال کنیم.',
    priority: 'super_secret',
  });
  assert.equal(badPriorityFallback.ok, true);
  assert.equal(badPriorityFallback.normalized.priority, 'medium');

  assert.equal(validateTenantReplyInput({ body: ' ' }).ok, false);
  assert.equal(validateTenantReplyInput({ body: 'تشکر، مشکل حل شد' }).ok, true);
});

test('sanitizeTicketForCustomer strictly strips internal_note messages and internal staff IDs', () => {
  const internalTicket = {
    id: 'TKT-901',
    customerId: 'cust-1',
    centerName: 'گیم‌نت پارس',
    subject: 'درخواست ارتقای پلن',
    category: 'درخواست ارتقای پلن',
    status: 'awaiting_customer',
    priority: 'high',
    assignedTo: 'staff-5',
    createdAt: '2026-12-01T08:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    messages: [
      { id: 'm1', authorName: 'گیم‌نت پارس', kind: 'customer', body: 'لطفاً پلن ما را به ویژه ارتقا دهید.', createdAt: '2026-12-01T08:00:00Z' },
      { id: 'm2', authorName: 'پویا حیدری', kind: 'internal_note', body: 'یادداشت محرمانه تیم: ابتدا تسویه فاکتور بررسی شود.', createdAt: '2026-12-01T09:00:00Z' },
      { id: 'm3', authorName: 'پویا حیدری', kind: 'reply', body: 'پیش‌فاکتور ارتقا برای شما آماده شد.', createdAt: '2026-12-01T10:00:00Z' },
    ],
  };

  const safe = sanitizeTicketForCustomer(internalTicket);
  assert.equal(safe.id, 'TKT-901');
  assert.equal('assignedTo' in safe, false);
  assert.equal(safe.messages.length, 2);
  assert.equal(safe.messages.some((m) => m.body.includes('محرمانه')), false);
  assert.equal(safe.messages[1].authorName, 'تیم پشتیبانی مترو گیم');
  assert.equal(safe.hasUnreadSupportReply, true);
  assert.equal(safe.canReply, true);

  assert.equal(doesTicketNeedSupportAttention(internalTicket), false);
  const customerRepliedTicket = {
    ...internalTicket,
    status: 'in_progress',
    messages: [
      ...internalTicket.messages,
      { id: 'm4', authorName: 'گیم‌نت پارس', kind: 'customer', body: 'پرداخت انجام شد.', createdAt: '2026-12-01T11:00:00Z' },
    ],
  };
  assert.equal(doesTicketNeedSupportAttention(customerRepliedTicket), true);
  assert.equal(doesTicketNeedSupportAttention({ ...customerRepliedTicket, status: 'closed' }), false);
});




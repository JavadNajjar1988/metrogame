import {picker,attachment,download} from './support-files.mjs?v=support7';
/**
 * Dedicated Game-Net Tenant Workspace Runtime
 * Applies custom center branding (name, verified logo, city, plan badge),
 * live two-way Support Tickets drawer/modal connected directly to /control-center,
 * workspace logout control, and plan-based feature gating across all panel pages.
 */

import { canPlanAccessFeature, getRequiredPlanLabelForFeature } from './tenant-provisioning.mjs';

const SAFE_LOGO_REGEX = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]{16,240000}$/;

const SUPPORT_CATEGORIES = [
  'پشتیبانی فنی',
  'درخواست ارتقای پلن',
  'مالی و تمدید اشتراک',
  'راهنما و آموزش',
  'گزارش خطا',
];

const SUPPORT_PRIORITIES = [
  { id: 'low', label: 'عادی' },
  { id: 'medium', label: 'متوسط' },
  { id: 'high', label: 'بالا' },
  { id: 'urgent', label: 'فوری' },
];

const supportState = {
  tenant: null,
  tickets: [],
  unreadRepliesCount: 0,
  openCount: 0,
  selectedTicketId: null,
  mode: 'list', // 'list' | 'new'
  loading: false,
  pollTimer: null,
};

function isSafeLogo(url) {
  return typeof url === 'string' && SAFE_LOGO_REGEX.test(url.trim());
}

function getCurrentPageFilename() {
  const path = String(window.location.pathname || '/').split('/').pop() || 'index.html';
  return path.toLowerCase();
}

function formatSupportTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function updateSupportBadges() {
  const badge = document.getElementById('mgTenantSupportBadge');
  if (!badge) return;
  if (supportState.unreadRepliesCount > 0) {
    badge.textContent = `${supportState.unreadRepliesCount} پاسخ جدید`;
    badge.className = 'mg-tenant-support-badge is-unread';
    badge.hidden = false;
  } else if (supportState.openCount > 0) {
    badge.textContent = `${supportState.openCount} باز`;
    badge.className = 'mg-tenant-support-badge';
    badge.hidden = false;
  } else {
    badge.hidden = true;
  }
}

async function fetchTenantTickets({ silent = false } = {}) {
  if (!supportState.tenant) return;
  if (!silent) supportState.loading = true;
  try {
    const res = await fetch('/api/tenant/tickets', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return;
    const payload = await res.json();
    supportState.notices=payload.notices||[];
    supportState.tickets = Array.isArray(payload.tickets) ? payload.tickets : [];
    supportState.unreadRepliesCount = Number(payload.unreadRepliesCount || 0);
    supportState.openCount = Number(payload.openCount || 0);
    if (
      !supportState.selectedTicketId ||
      !supportState.tickets.some((t) => t.id === supportState.selectedTicketId)
    ) {
      supportState.selectedTicketId = supportState.tickets[0]?.id || null;
    }
    updateSupportBadges();
  } catch {
    // Keep last known state on transient network failure
  } finally {
    supportState.loading = false;
  }
}

function showDemoSupportModal() {
  const existing = document.getElementById('mgTenantSupportBackdrop');
  if (existing) existing.remove();

  const backdrop = document.createElement('div');
  backdrop.id = 'mgTenantSupportBackdrop';
  backdrop.className = 'mg-plan-upgrade-overlay';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'پشتیبانی مترو گیم');

  const card = document.createElement('div');
  card.className = 'mg-plan-upgrade-card';

  const kicker = document.createElement('span');
  kicker.className = 'mg-plan-upgrade-kicker';
  kicker.textContent = 'پشتیبانی مترو گیم';

  const title = document.createElement('h3');
  title.className = 'mg-plan-upgrade-title';
  title.textContent = 'ارسال تیکت مستقیم از پنل اختصاصی گیم‌نت';

  const body = document.createElement('p');
  body.className = 'mg-plan-upgrade-body';
  body.textContent =
    'در حال مشاهده نسخه دمو هستید. پس از ورود به پنل اختصاصی گیم‌نت خود، می‌توانید مستقیماً تیکت فنی یا درخواست ارتقای پلن ثبت کنید و پاسخ تیم پشتیبانی را همین‌جا دریافت نمایید.';

  const actions = document.createElement('div');
  actions.className = 'mg-plan-upgrade-actions';

  const loginLink = document.createElement('a');
  loginLink.href = '/login';
  loginLink.className = 'mg-btn mg-btn-primary';
  loginLink.textContent = 'ورود به پنل اختصاصی';

  const orderLink = document.createElement('a');
  orderLink.href = '/#pricing';
  orderLink.className = 'mg-btn mg-btn-secondary';
  orderLink.textContent = 'سفارش اشتراک';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mg-btn mg-btn-secondary';
  closeBtn.textContent = 'بستن';
  closeBtn.addEventListener('click', () => backdrop.remove());

  actions.append(loginLink, orderLink, closeBtn);
  card.append(kicker, title, body, actions);
  backdrop.appendChild(card);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) backdrop.remove();
  });
  document.body.appendChild(backdrop);
}

function buildStatusPill(label, tone) {
  const pill = document.createElement('span');
  pill.className = `mg-ts-pill is-${tone || 'neutral'}`;
  pill.textContent = label || '';
  return pill;
}

async function openTenantSupportModal(prefill = null) {
  if (!supportState.tenant) {
    showDemoSupportModal();
    return;
  }

  const existing = document.getElementById('mgTenantSupportBackdrop');
  if (existing) existing.remove();

  if (prefill) {
    supportState.mode = 'new';
  } else {
    supportState.mode = 'list';
  }

  const backdrop = document.createElement('div');
  backdrop.id = 'mgTenantSupportBackdrop';
  backdrop.className = 'mg-plan-upgrade-overlay mg-ts-overlay';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'مرکز پشتیبانی و تیکت‌ها');

  const modal = document.createElement('div');
  modal.className = 'mg-ts-modal';

  // Header
  const head = document.createElement('div');
  head.className = 'mg-ts-head';

  const headCopy = document.createElement('div');
  const title = document.createElement('h3');
  title.className = 'mg-ts-title';
  title.textContent = 'پشتیبانی و تیکت‌های مترو گیم';
  const sub = document.createElement('p');
  sub.className = 'mg-ts-subtitle';
  sub.textContent = `${supportState.tenant.centerName} · پاسخ مستقیم از تیم پشتیبانی`;
  headCopy.append(title, sub);

  const headActions = document.createElement('div');
  headActions.className = 'mg-ts-head-actions';

  const newTicketBtn = document.createElement('button');
  newTicketBtn.type = 'button';
  newTicketBtn.id = 'mgTsNewTicketBtn';
  newTicketBtn.className = 'mg-btn mg-btn-primary mg-ts-btn-sm';
  newTicketBtn.textContent = '+ تیکت جدید';

  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.id = 'mgTsRefreshBtn';
  refreshBtn.className = 'mg-btn mg-btn-secondary mg-ts-btn-sm';
  refreshBtn.textContent = 'به‌روزرسانی';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mg-ts-close-btn';
  closeBtn.setAttribute('aria-label', 'بستن پنجره پشتیبانی');
  closeBtn.textContent = '×';


  const guide=document.createElement('button');
  guide.type='button';
  guide.className=refreshBtn.className;
  guide.textContent='راهنما و اخبار';
  guide.onclick=()=>{supportState.mode='guide';renderModalContent();};
  headActions.style.flexWrap='wrap';
  headActions.append(newTicketBtn,guide,refreshBtn,closeBtn);
  head.append(headCopy, headActions);

  // Split Body
  const body = document.createElement('div');
  body.className = 'mg-ts-body';

  const listPane = document.createElement('div');
  listPane.className = 'mg-ts-list-pane';

  const detailPane = document.createElement('div');
  detailPane.className = 'mg-ts-detail-pane';

  body.append(listPane, detailPane);
  modal.append(head, body);
  backdrop.appendChild(modal);

  const closeModal = () => {
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') closeModal();
  };
  document.addEventListener('keydown', onKeyDown);
  closeBtn.addEventListener('click', closeModal);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  function renderModalContent(activePrefill = null) {
    // 1. Render ticket list
    listPane.textContent = '';
    const listTitle = document.createElement('div');
    listTitle.className = 'mg-ts-pane-label';
    listTitle.textContent = `تیکت‌های شما (${supportState.tickets.length})`;
    listPane.appendChild(listTitle);

    if (supportState.loading && supportState.tickets.length === 0) {
      const loadingEl = document.createElement('div');
      loadingEl.className = 'mg-ts-empty';
      loadingEl.textContent = 'در حال بارگذاری تیکت‌ها...';
      listPane.appendChild(loadingEl);
    } else if (supportState.tickets.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'mg-ts-empty';
      emptyEl.textContent = 'هنوز تیکتی ثبت نکرده‌اید. برای ارتباط با پشتیبانی روی «+ تیکت جدید» کلیک کنید.';
      listPane.appendChild(emptyEl);
    } else {
      for (const ticket of supportState.tickets) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          'mg-ts-ticket-row' +
          (supportState.mode === 'list' && supportState.selectedTicketId === ticket.id ? ' is-active' : '');

        const topRow = document.createElement('div');
        topRow.className = 'mg-ts-ticket-row-top';
        const code = document.createElement('span');
        code.className = 'mg-ts-code';
        code.dir = 'ltr';
        code.textContent = ticket.id;
        topRow.append(code, buildStatusPill(ticket.statusLabel, ticket.statusTone));

        const subj = document.createElement('strong');
        subj.className = 'mg-ts-ticket-subject';
        subj.textContent = ticket.subject;

        const meta = document.createElement('div');
        meta.className = 'mg-ts-ticket-meta';
        meta.append(document.createTextNode(ticket.category || 'پشتیبانی فنی'));
        if (ticket.hasUnreadSupportReply) {
          const pill=buildStatusPill('پاسخ جدید پشتیبانی', 'success');
          pill.dataset.unread=ticket.id;
          meta.append(pill);
        }

        btn.append(topRow, subj, meta);
        btn.addEventListener('click', () => {
          supportState.mode = 'list';
          supportState.selectedTicketId = ticket.id;
          renderModalContent();
        });
        listPane.appendChild(btn);
      }
    }

    // 2. Render detail pane (new ticket form OR selected conversation)
    detailPane.textContent = '';
    guide.textContent='راهنما و اخبار'+(supportState.notices?.length?' ('+supportState.notices.length+')':'');
    if(supportState.mode==='guide'){
      detailPane.style.overflowY='auto';
      detailPane.innerHTML='<h4>راهنمای پشتیبانی</h4><p>برای گزارش مشکل، «تیکت جدید» را بزنید. بخش مربوط، زمان وقوع و مراحل رسیدن به خطا را بنویسید. در صورت توقف کار مجموعه، اولویت فوری را انتخاب کنید.</p><p>قبل از فرستادن تصویر یا سند، رمزها و اطلاعات شخصی را بپوشانید. برای پیگیری، گفت‌وگو را از فهرست باز کنید. اگر تیکت بسته شده، در درخواست تازه کد قبلی را بنویسید.</p><h4>اخبار و تغییرات نسخه</h4>';
      for(const n of supportState.notices||[]){
        const el=document.createElement('p');
        el.style.whiteSpace='pre-wrap';
        el.style.overflowWrap='anywhere';
        el.textContent=new Date(n.createdAt).toLocaleDateString('fa-IR')+' · '+n.text;
        detailPane.append(el);
      }
      if(!supportState.notices?.length) detailPane.append('اطلاعیه‌ای منتشر نشده است.');
      return;
    }

    if (supportState.mode === 'new' || (!supportState.selectedTicketId && supportState.tickets.length === 0)) {
      const formTitle = document.createElement('h4');
      formTitle.className = 'mg-ts-detail-title';
      formTitle.textContent = 'ثبت تیکت پشتیبانی جدید';

      const form = document.createElement('form');
      form.id = 'mgTsNewTicketForm';
      form.className = 'mg-ts-form';
      form.noValidate = true;

      // Category chips
      const catGroup = document.createElement('div');
      catGroup.className = 'mg-ts-field';
      const catLabel = document.createElement('label');
      catLabel.textContent = 'دسته‌بندی درخواست';
      const chipWrap = document.createElement('div');
      chipWrap.className = 'mg-ts-chips';
      let selectedCategory = activePrefill?.category || SUPPORT_CATEGORIES[0];

      const catButtons = [];
      for (const cat of SUPPORT_CATEGORIES) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'mg-ts-chip' + (cat === selectedCategory ? ' is-selected' : '');
        chip.textContent = cat;
        chip.addEventListener('click', () => {
          selectedCategory = cat;
          catButtons.forEach((b) => b.classList.toggle('is-selected', b.textContent === cat));
        });
        catButtons.push(chip);
        chipWrap.appendChild(chip);
      }
      catGroup.append(catLabel, chipWrap);

      // Subject
      const subjGroup = document.createElement('div');
      subjGroup.className = 'mg-ts-field';
      const subjLabel = document.createElement('label');
      subjLabel.htmlFor = 'mgTsSubject';
      subjLabel.textContent = 'موضوع تیکت';
      const subjInput = document.createElement('input');
      subjInput.id = 'mgTsSubject';
      subjInput.type = 'text';
      subjInput.className = 'form-control mg-input';
      subjInput.placeholder = 'مثلاً: راهنمای تنظیم تعرفه VIP یا درخواست ارتقای پلن';
      subjInput.value = activePrefill?.subject || '';
      subjInput.required = true;
      subjGroup.append(subjLabel, subjInput);

      // Priority
      const prioGroup = document.createElement('div');
      prioGroup.className = 'mg-ts-field';
      const prioLabel = document.createElement('label');
      prioLabel.htmlFor = 'mgTsPriority';
      prioLabel.textContent = 'اولویت';
      const prioSelect = document.createElement('select');
      prioSelect.id = 'mgTsPriority';
      prioSelect.className = 'form-control mg-input';
      for (const p of SUPPORT_PRIORITIES) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.label;
        if (p.id === (activePrefill?.priority || 'medium')) opt.selected = true;
        prioSelect.appendChild(opt);
      }
      prioGroup.append(prioLabel, prioSelect);

      // Description
      const descGroup = document.createElement('div');
      descGroup.className = 'mg-ts-field';
      const descLabel = document.createElement('label');
      descLabel.htmlFor = 'mgTsDescription';
      descLabel.textContent = 'توضیحات کامل';
      const descArea = document.createElement('textarea');
      descArea.id = 'mgTsDescription';
      descArea.className = 'form-control mg-input mg-ts-textarea';
      descArea.rows = 4;
      descArea.placeholder = 'جزئیات سوال یا مشکل خود را بنویسید تا تیم پشتیبانی مترو گیم سریع‌تر بررسی کند...';
      descArea.value = activePrefill?.description || '';
      descArea.required = true;
      descGroup.append(descLabel, descArea);

      const errEl = document.createElement('p');
      errEl.className = 'mg-login-error';
      errEl.setAttribute('role', 'alert');

      const formFoot = document.createElement('div');
      formFoot.className = 'mg-ts-form-foot';
      const submitBtn = document.createElement('button');
      submitBtn.type = 'submit';
      submitBtn.className = 'mg-btn mg-btn-primary';
      submitBtn.textContent = 'ارسال تیکت به پشتیبانی';
      formFoot.appendChild(submitBtn);

      form.append(catGroup, subjGroup, prioGroup, descGroup, errEl, formFoot);
      errEl.insertAdjacentHTML('beforebegin',picker);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errEl.textContent = '';
        const subjectVal = subjInput.value.trim();
        const descVal = descArea.value.trim();
        if (subjectVal.length < 4) {
          errEl.textContent = 'موضوع تیکت را حداقل در ۴ کاراکتر وارد کنید.';
          subjInput.focus();
          return;
        }
        if (descVal.length < 4) {
          errEl.textContent = 'توضیحات تیکت را حداقل در ۴ کاراکتر بنویسید.';
          descArea.focus();
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = 'در حال ارسال...';
        try {
          const res = await fetch('/api/tenant/tickets', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              attachment:await attachment(form),
              subject: subjectVal,
              category: selectedCategory,
              priority: prioSelect.value,
              description: descVal,
            }),
          });
          const payload = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(payload.error || 'خطا در ثبت تیکت پشتیبانی.');
          }
          await fetchTenantTickets({ silent: true });
          supportState.selectedTicketId = payload.ticket?.id || supportState.tickets[0]?.id || null;
          supportState.mode = 'list';
          renderModalContent();
        } catch (err) {
          errEl.textContent = err.message || 'خطا در ارتباط با سرور پشتیبانی.';
          submitBtn.disabled = false;
          submitBtn.textContent = 'ارسال تیکت به پشتیبانی';
        }
      });

      detailPane.append(formTitle, form);
      subjInput.focus();
      return;
    }

    const active = supportState.tickets.find((t) => t.id === supportState.selectedTicketId);
    if (!active) {
      const emptyDetail = document.createElement('div');
      emptyDetail.className = 'mg-ts-empty';
      emptyDetail.textContent = 'یک تیکت را از لیست انتخاب کنید یا تیکت جدید ثبت کنید.';
      detailPane.appendChild(emptyDetail);
      return;
    }

    const dHead = document.createElement('div');
    dHead.className = 'mg-ts-detail-head';
    const dTitle = document.createElement('h4');
    dTitle.className = 'mg-ts-detail-title';
    dTitle.textContent = active.subject;

    const dBadges = document.createElement('div');
    dBadges.className = 'mg-ts-badges';
    const idTag = document.createElement('span');
    idTag.className = 'mg-ts-code';
    idTag.dir = 'ltr';
    idTag.textContent = active.id;
    dBadges.append(
      idTag,
      buildStatusPill(active.statusLabel, active.statusTone),
      buildStatusPill(`اولویت ${active.priorityLabel}`, active.priorityTone),
      buildStatusPill(active.category || 'پشتیبانی فنی', 'neutral')
    );
    dHead.append(dTitle, dBadges);

    const thread = document.createElement('div');
    thread.className = 'mg-ts-thread';
    for (const msg of active.messages || []) {
      const item = document.createElement('div');
      item.className = 'mg-ts-msg' + (msg.kind === 'reply' ? ' is-support' : ' is-customer');

      const msgTop = document.createElement('div');
      msgTop.className = 'mg-ts-msg-top';
      const author = document.createElement('strong');
      author.textContent = msg.kind === 'reply' ? 'تیم پشتیبانی مترو گیم' : 'شما';
      const time = document.createElement('span');
      time.textContent = formatSupportTime(msg.createdAt);
      msgTop.append(author, time);

      const msgBody = document.createElement('p');
      msgBody.textContent = msg.body;

      item.append(msgTop, msgBody);
      if(msg.attachment){
        const link=document.createElement('button');
        link.type='button';
        link.className='mg-btn mg-ts-btn-sm';
        link.textContent='دریافت '+msg.attachment.name;
        link.onclick=()=>download(msg.attachment).catch(e=>alert(e.message));
        item.append(link);
      }
      thread.appendChild(item);
    }

    detailPane.append(dHead, thread);
    if(active.hasUnreadSupportReply && !document.hidden){
      fetch('/api/tenant/tickets/read',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:active.id,messageId:active.messages.at(-1).id})}).then(res=>{
          if(res.ok && active.hasUnreadSupportReply && supportState.tickets.includes(active)){
            active.hasUnreadSupportReply=false;
            supportState.unreadRepliesCount=Math.max(0,supportState.unreadRepliesCount-1);
            updateSupportBadges();
            listPane.querySelector('[data-unread="'+CSS.escape(active.id)+'"]')?.remove();
          }
        }).catch(()=>{});
    }

    if (active.canReply) {
      const replyForm = document.createElement('form');
      replyForm.id = 'mgTsReplyForm';
      replyForm.className = 'mg-ts-reply-form';
      replyForm.noValidate = true;

      const replyInput = document.createElement('textarea');
      replyInput.id = 'mgTsReplyInput';
      replyInput.className = 'form-control mg-input mg-ts-textarea';
      replyInput.rows = 2;
      replyInput.placeholder = 'پاسخ یا اطلاعات تکمیلی خود را بنویسید...';
      replyInput.required = true;

      const replyErr = document.createElement('p');
      replyErr.className = 'mg-login-error';
      replyErr.setAttribute('role', 'alert');

      const replyActions = document.createElement('div');
      replyActions.className = 'mg-ts-form-foot';
      const sendBtn = document.createElement('button');
      sendBtn.type = 'submit';
      sendBtn.className = 'mg-btn mg-btn-primary mg-ts-btn-sm';
      sendBtn.textContent = 'ارسال پاسخ';
      replyActions.appendChild(sendBtn);

      replyForm.append(replyInput, replyErr, replyActions);
      replyErr.insertAdjacentHTML('beforebegin',picker);
      replyForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        replyErr.textContent = '';
        const text = replyInput.value.trim();
        if (text.length < 2) {
          replyErr.textContent = 'متن پیام را وارد کنید.';
          replyInput.focus();
          return;
        }
        sendBtn.disabled = true;
        sendBtn.textContent = 'در حال ارسال...';
        try {
          const res = await fetch(`/api/tenant/tickets/${encodeURIComponent(active.id)}/messages`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ body: text,attachment:await attachment(replyForm) }),
          });
          const payload = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(payload.error || 'خطا در ارسال پیام.');
          }
          await fetchTenantTickets({ silent: true });
          supportState.selectedTicketId = active.id;
          renderModalContent();
        } catch (err) {
          replyErr.textContent = err.message || 'خطا در ارسال پیام.';
          sendBtn.disabled = false;
          sendBtn.textContent = 'ارسال پاسخ';
        }
      });

      detailPane.appendChild(replyForm);
    } else {
      const closedNote = document.createElement('p');
      closedNote.className = 'mg-ts-closed-note';
      closedNote.textContent = 'این تیکت بسته شده است. برای پیگیری جدید یک تیکت تازه ثبت کنید.';
      detailPane.appendChild(closedNote);
    }

    requestAnimationFrame(() => {
      thread.scrollTop = thread.scrollHeight;
    });
  }

  newTicketBtn.addEventListener('click', () => {
    supportState.mode = 'new';
    renderModalContent();
  });

  refreshBtn.addEventListener('click', async () => {
    refreshBtn.disabled = true;
    await fetchTenantTickets({ silent: true });
    refreshBtn.disabled = false;
    renderModalContent();
  });

  document.body.appendChild(backdrop);
  await fetchTenantTickets({ silent: true });
  if(!backdrop.isConnected) return;
  renderModalContent(prefill);
  backdrop.refreshTickets=async()=>{
    const busy=()=>supportState.mode!=='list' || detailPane.querySelector('input[type=file]')?.files.length ||
      detailPane.querySelector('textarea')?.value || detailPane.contains(document.activeElement);
    if(busy()) return;
    const before=JSON.stringify(supportState.tickets);
    await fetchTenantTickets({silent:true});
    if(backdrop.isConnected && !busy() && before!==JSON.stringify(supportState.tickets)) renderModalContent();
  };
}

function showPlanUpgradeModal(featureLabel, requiredPlanLabel, currentPlanLabel) {
  let backdrop = document.getElementById('mgPlanUpgradeBackdrop');
  if (backdrop) backdrop.remove();

  backdrop = document.createElement('div');
  backdrop.id = 'mgPlanUpgradeBackdrop';
  backdrop.className = 'mg-plan-upgrade-overlay';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const card = document.createElement('div');
  card.className = 'mg-plan-upgrade-card';

  const kicker = document.createElement('span');
  kicker.className = 'mg-plan-upgrade-kicker';
  kicker.textContent = currentPlanLabel || 'محدودیت پلن فعلی';

  const title = document.createElement('h3');
  title.className = 'mg-plan-upgrade-title';
  title.textContent = `بخش «${featureLabel}» در پلن فعلی شما قفل است`;

  const body = document.createElement('p');
  body.className = 'mg-plan-upgrade-body';
  body.textContent = `برای دسترسی به ${featureLabel}، اشتراک مجموعه خود را به ${requiredPlanLabel} ارتقا دهید. می‌توانید همین الان درخواست ارتقا را مستقیم برای پشتیبانی مترو گیم بفرستید.`;

  const actions = document.createElement('div');
  actions.className = 'mg-plan-upgrade-actions';

  const requestUpgradeBtn = document.createElement('button');
  requestUpgradeBtn.type = 'button';
  requestUpgradeBtn.className = 'mg-btn mg-btn-primary';
  requestUpgradeBtn.textContent = 'درخواست ارتقا از پشتیبانی';
  requestUpgradeBtn.addEventListener('click', () => {
    backdrop.remove();
    openTenantSupportModal({
      category: 'درخواست ارتقای پلن',
      priority: 'high',
      subject: `درخواست ارتقا به ${requiredPlanLabel}`,
      description: `سلام، برای فعال‌سازی بخش «${featureLabel}» درخواست ارتقای اشتراک فعلی (${currentPlanLabel || 'پلن فعلی'}) به ${requiredPlanLabel} را داریم.`,
    });
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'mg-btn mg-btn-secondary';
  closeBtn.textContent = 'بازگشت به پیشخوان';
  closeBtn.addEventListener('click', () => {
    backdrop.remove();
    const page = getCurrentPageFilename();
    if (page !== '' && page !== 'index.html' && page !== 'dashboard') {
      window.location.href = '/dashboard#overview';
    } else if (window.location.hash === '#my-gamenet') {
      window.location.hash = '#overview';
    }
  });

  actions.append(requestUpgradeBtn, closeBtn);
  card.append(kicker, title, body, actions);
  backdrop.appendChild(card);

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeBtn.click();
  });

  document.body.appendChild(backdrop);
}

function showSuspendedOverlay(message) {
  let backdrop = document.getElementById('mgTenantSuspendedBackdrop');
  if (backdrop) backdrop.remove();

  backdrop = document.createElement('div');
  backdrop.id = 'mgTenantSuspendedBackdrop';
  backdrop.className = 'mg-plan-upgrade-overlay';
  backdrop.setAttribute('role', 'alertdialog');
  backdrop.setAttribute('aria-modal', 'true');

  const card = document.createElement('div');
  card.className = 'mg-plan-upgrade-card';

  const kicker = document.createElement('span');
  kicker.className = 'mg-plan-upgrade-kicker is-danger';
  kicker.textContent = 'اشتراک غیرفعال';

  const title = document.createElement('h3');
  title.className = 'mg-plan-upgrade-title';
  title.textContent = 'دسترسی به این پنل اختصاصی متوقف شده است';

  const body = document.createElement('p');
  body.className = 'mg-plan-upgrade-body';
  body.textContent = message || 'اشتراک گیم‌نت شما منقضی یا معلق شده است. برای تمدید یا فعال‌سازی مجدد با تیم پشتیبانی تماس بگیرید.';

  const actions = document.createElement('div');
  actions.className = 'mg-plan-upgrade-actions';

  const loginLink = document.createElement('a');
  loginLink.href = '/login';
  loginLink.className = 'mg-btn mg-btn-primary';
  loginLink.textContent = 'صفحه ورود پنل';

  const siteLink = document.createElement('a');
  siteLink.href = '/';
  siteLink.className = 'mg-btn mg-btn-secondary';
  siteLink.textContent = 'سایت اصلی';

  actions.append(loginLink, siteLink);
  card.append(kicker, title, body, actions);
  backdrop.appendChild(card);
  document.body.appendChild(backdrop);
}

function mountDemoSupportButton() {
  const footer = document.querySelector('.mg-sidebar-footer');
  if (!footer || document.getElementById('mgTenantSupportBtn')) return;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'mgTenantSupportBtn';
  btn.className = 'mg-tenant-support-btn';
  btn.textContent = 'پشتیبانی مترو گیم';
  btn.addEventListener('click', () => showDemoSupportModal());

  const logoutEl = footer.querySelector('.mg-logout-btn');
  if (logoutEl) {
    footer.insertBefore(btn, logoutEl);
  } else {
    footer.appendChild(btn);
  }
}

function applyTenantBranding(tenant) {
  if (!tenant) return;
  document.documentElement.dataset.tenantSlug = tenant.slug || '';
  document.documentElement.dataset.tenantPlan = tenant.planId || 'basic';

  const brandTitles = document.querySelectorAll('.mg-brand-title');
  brandTitles.forEach((el) => {
    el.textContent = tenant.centerName || 'پنل اختصاصی گیم‌نت';
  });

  const brandSubtitles = document.querySelectorAll('.mg-brand-subtitle');
  brandSubtitles.forEach((el) => {
    const parts = [tenant.planLabel];
    if (tenant.city) parts.push(tenant.city);
    el.textContent = parts.filter(Boolean).join(' · ');
  });

  const brandLinks = document.querySelectorAll('.mg-brand-link');
  brandLinks.forEach((el) => {
    el.title = `${tenant.centerName} — ${tenant.planLabel}`;
  });

  if (isSafeLogo(tenant.logoDataUrl)) {
    document.querySelectorAll('.mg-brand-logo').forEach((img) => {
      img.src = tenant.logoDataUrl;
      img.alt = `لوگوی ${tenant.centerName}`;
    });
    const iconLink = document.querySelector('link[rel="icon"]');
    if (iconLink) {
      iconLink.href = tenant.logoDataUrl;
    }
  }

  if (tenant.centerName) {
    document.title = `پنل مدیریت ${tenant.centerName}`;
  }

  // Update sidebar footer with dedicated workspace badge, live Support button, and logout button
  const footer = document.querySelector('.mg-sidebar-footer');
  if (footer) {
    footer.textContent = '';

    const box = document.createElement('div');
    box.className = 'mg-tenant-footer-card';

    const metaRow = document.createElement('div');
    metaRow.className = 'mg-tenant-footer-meta';

    const statusWrap = document.createElement('span');
    statusWrap.className = 'mg-tenant-footer-status';
    const dot = document.createElement('span');
    dot.className = 'mg-status-dot';
    statusWrap.append(dot, document.createTextNode(tenant.planLabel || 'پنل اختصاصی'));

    const userTag = document.createElement('span');
    userTag.className = 'mg-tenant-footer-user';
    userTag.dir = 'ltr';
    userTag.textContent = `@${tenant.username}`;

    metaRow.append(statusWrap, userTag);
    if (tenant.endsAt) {
      const expiry=document.createElement('small');
      expiry.textContent='پایان اشتراک '+new Date(tenant.endsAt).toLocaleDateString('fa-IR',{timeZone:'Asia/Tehran'});
      box.append(expiry);
    }

    const supportBtn = document.createElement('button');
    supportBtn.type = 'button';
    supportBtn.id = 'mgTenantSupportBtn';
    supportBtn.className = 'mg-tenant-support-btn';
    const supportLabel = document.createElement('span');
    supportLabel.textContent = 'پشتیبانی و تیکت‌ها';
    const supportBadge = document.createElement('span');
    supportBadge.id = 'mgTenantSupportBadge';
    supportBadge.className = 'mg-tenant-support-badge';
    supportBadge.hidden = true;
    supportBtn.append(supportLabel, supportBadge);
    supportBtn.addEventListener('click', () => openTenantSupportModal());

    const logoutBtn = document.createElement('button');
    logoutBtn.type = 'button';
    logoutBtn.id = 'mgTenantLogoutBtn';
    logoutBtn.className = 'mg-tenant-logout-btn';
    logoutBtn.textContent = 'خروج از پنل اختصاصی';
    logoutBtn.addEventListener('click', async () => {
      logoutBtn.disabled = true;
      if (supportState.pollTimer) {
        clearInterval(supportState.pollTimer);
        supportState.pollTimer = null;
      }
      try {
        await fetch('/api/tenant/logout', { method: 'POST', credentials: 'same-origin' });
      } catch {
        // Ignore network errors on logout
      }
      try { sessionStorage.removeItem('floor8'); localStorage.setItem('metroAccountChange',String(Date.now())); } catch {}
      window.location.href = `/login?tenant=${encodeURIComponent(tenant.slug)}`;
    });

    const access=document.createElement('a');
    access.className='mg-tenant-support-btn';
    access.href='/access.html';
    access.textContent=tenant.role==='owner'?'اشتراک و کارکنان':'امنیت حساب';
    box.append(metaRow, access);
    if(tenant.pages.includes('register')){
      const register=document.createElement('a');
      register.href='/register.html';
      register.className='mg-tenant-support-btn';
      register.textContent='صندوق و شیفت‌ها';
      box.append(register);
    }
    if (['owner','manager'].includes(tenant.role)) box.append(supportBtn);
    box.append(logoutBtn);
    footer.appendChild(box);
  }
}

function lockNavAnchor(anchor, featureId, featureLabel, tenant) {
  if (!anchor) return;
  const item = anchor.closest('.mg-nav-item') || anchor;
  item.classList.add('is-plan-locked');

  if (!anchor.querySelector('.mg-plan-lock-badge')) {
    const badge = document.createElement('span');
    badge.className = 'mg-plan-lock-badge';
    badge.textContent = 'ارتقا';
    anchor.appendChild(badge);
  }

  anchor.addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      showPlanUpgradeModal(featureLabel, getRequiredPlanLabelForFeature(featureId), tenant.planLabel);
    },
    true
  );
}

function applyTenantPlanGating(tenant) {
  if (!tenant) return;
  const planId = tenant.planId || 'basic';

  const gatedSections = [
    {
      featureId: 'studio3d',
      label: 'طراح سه‌بعدی گیم‌نت من',
      selectors: ['a[data-nav-view="my-gamenet"]', 'a[href*="#my-gamenet"]'],
      blockedHash: '#my-gamenet',
      blockedPage: '',
    },
    {
      featureId: 'tournaments',
      label: 'تورنومنت و شبکه رقابت',
      selectors: ['a[href="tournaments.html"]'],
      blockedHash: '',
      blockedPage: 'tournaments.html',
    },
    {
      featureId: 'loyalty',
      label: 'باشگاه مشتریان و اعتبار',
      selectors: ['a[href="acounts.html"]'],
      blockedHash: '',
      blockedPage: 'acounts.html',
    },
  ];

  const currentPage = getCurrentPageFilename();
  const currentHash = String(window.location.hash || '').toLowerCase();

  for (const sec of gatedSections) {
    if (canPlanAccessFeature(planId, sec.featureId)) continue;

    for (const sel of sec.selectors) {
      document.querySelectorAll(sel).forEach((anchor) => {
        lockNavAnchor(anchor, sec.featureId, sec.label, tenant);
      });
    }

    if (
      (sec.blockedPage && currentPage === sec.blockedPage) ||
      (sec.blockedHash && currentHash === sec.blockedHash)
    ) {
      showPlanUpgradeModal(sec.label, getRequiredPlanLabelForFeature(sec.featureId), tenant.planLabel);
    }
  }
}

export async function initTenantWorkspaceRuntime() {
  const page = getCurrentPageFilename();
  if (page === 'login.html') return null;

  try {
    const res = await fetch('/api/tenant/me', { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) {
      mountDemoSupportButton();
      return null;
    }
    const data = await res.json();
    if (data?.suspended) {
      showSuspendedOverlay(data.error);
      return null;
    }
    if (!data?.authenticated || !data?.tenant) {
      mountDemoSupportButton();
      return null;
    }
    window.__MG_ACTIVE_TENANT__ = data.tenant;
    supportState.tenant = data.tenant;
    if(data.tenant.role!=='accountant') import('./floor.js?v=9').catch(()=>{});
    applyTenantBranding(data.tenant);
    applyTenantPlanGating(data.tenant);

    document.querySelectorAll('a[href]').forEach(a=>{
      const page=new URL(a.href,location.href).pathname.slice(1);
      if (page.endsWith('.html') && page!=='login.html' && !data.tenant.pages.includes(page.slice(0,-5))) a.style.display='none';
    });
    if (!['owner','manager'].includes(data.tenant.role)) {
      document.querySelectorAll('[data-nav-view="my-gamenet"]').forEach(a=>a.style.display='none');
      window.dispatchEvent(new CustomEvent('mg:tenant-ready', { detail:data.tenant }));
      return data.tenant;
    }
    // Fetch live support ticket count and poll gently while tab is visible
    fetchTenantTickets({ silent: true });
    if (supportState.pollTimer) clearInterval(supportState.pollTimer);
    supportState.pollTimer = setInterval(() => {
      if(document.hidden) return;
      const modal=document.getElementById('mgTenantSupportBackdrop');
      if(modal) modal.refreshTickets?.();
      else fetchTenantTickets({silent:true});
    }, 25000);

    window.dispatchEvent(new CustomEvent('mg:tenant-ready', { detail: data.tenant }));
    return data.tenant;
  } catch {
    mountDemoSupportButton();
    return null;
  }
}

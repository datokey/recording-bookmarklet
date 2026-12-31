/* Ticket Prep — sumber bookmarklet. Disalin ke bilah bookmark sebagai javascript: URL. */
export const ticketPrepBookmarklet = async function ticketPrepBookmarklet() {
    'use strict';

    var APP_ID = 'ticket-prep';
    var SCHEMA_VERSION = 4;
    var LEGACY_SCHEMA_VERSION = 2; // payload lama (tanpa Nama Merchant) tetap diterima
    var LEGACY_SCHEMA_V3 = 3; // payload dengan Nama Merchant, tanpa Requester
    var FORM_NAME = 'General Ticket Form';
    var OUTBOUND_LOCK = '-';
    var HOST_ID = 'ticket-prep-panel-host';
    var ORIGINS = ['Customer Care', 'Merchant'];
    var ALLOWED_KEYS = ['privyId', 'nik', 'phone', 'email', 'merchant', 'requester', 'caseOrigin', 'outboundTicket', 'detailCases'];
    var V3_KEYS = ['privyId', 'nik', 'phone', 'email', 'merchant', 'caseOrigin', 'outboundTicket', 'detailCases'];
    var LEGACY_KEYS = ['privyId', 'nik', 'phone', 'email', 'caseOrigin', 'outboundTicket', 'detailCases'];
    var AUTO_FIELDS = ['Jenis Kasus', 'Jenis Log', 'Department'];
    var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    var ABORT = { ticketPrepAbort: true };

    // =========================================================================
    // KONFIGURASI SELECTOR "NAMA MERCHANT" (Zendesk)
    // -------------------------------------------------------------------------
    // Field Nama Merchant adalah lookup (combobox dengan pencarian), bukan
    // dropdown biasa. Jika Zendesk mengubah markup dan panel melaporkan
    // "Field tidak ditemukan di form.", sesuaikan nilai di bawah ini lalu
    // salin ulang bookmarklet dari aplikasi Ticket Prep.
    //
    //   fieldSelector  : pembungkus field lookup Nama Merchant (boleh field
    //                    wrapper-nya, container lookup, atau elemen di dalamnya;
    //                    tetap dicocokkan lewat label "Nama Merchant").
    //   label          : teks label field (tanpa tanda * dan tanpa beda huruf).
    //   triggerSelector: elemen yang menampilkan nilai terpilih ("-" = kosong).
    //   inputSelector  : input pencarian tempat nama merchant diketik.
    //   searchTimeoutMs: batas tunggu hasil pencarian (ms) untuk tiap percobaan.
    //   settleMs       : hasil dianggap final bila tidak berubah selama ini (ms).
    // =========================================================================
    var MERCHANT = {
      fieldSelector: '[data-test-id="lookup-relationship-field"]',
      label: 'Nama Merchant',
      triggerSelector: '[data-garden-id="dropdowns.combobox.trigger"]',
      inputSelector: 'input[role="combobox"][data-garden-id="dropdowns.combobox.input"]',
      searchTimeoutMs: 1600,
      settleMs: 450
    };

    // Field Requester adalah combobox pencarian user Zendesk. Bookmarklet hanya
    // memilih user yang sudah ada dengan nama persis; tidak pernah membuat user
    // baru lewat opsi "Add user".
    var REQUESTER = {
      fieldSelector: '[data-test-id="ticket-system-field-requester"]',
      label: 'Requester',
      triggerSelector: '[data-garden-id="dropdowns.combobox.trigger"]',
      inputSelector: 'input[role="combobox"]',
      searchTimeoutMs: 1800,
      settleMs: 450
    };

    var runId = (Number(window.__ticketPrepRunCounter) || 0) + 1;
    window.__ticketPrepRunCounter = runId;
    window.__ticketPrepActiveRun = runId;

    function isCurrent() {
      return window.__ticketPrepActiveRun === runId;
    }

    function ensureCurrent() {
      if (!isCurrent()) throw ABORT;
    }

    function sleep(ms) {
      return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    function clean(value) {
      return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    }

    function shorten(value, max) {
      var text = clean(value);
      var limit = max || 64;
      return text.length > limit ? text.slice(0, limit - 1) + '…' : text;
    }

    function normalizeLabel(value) {
      return clean(value).replace(/\s*\*+\s*$/, '').trim().toLowerCase();
    }

    var oldHost = document.getElementById(HOST_ID);
    if (oldHost && oldHost.parentNode) oldHost.parentNode.removeChild(oldHost);

    var PANEL_CSS = `
      *, *::before, *::after { box-sizing: border-box; }
      [hidden] { display: none !important; }
      .tp-panel { width: min(392px, calc(100vw - 32px)); max-height: min(84vh, 760px); display: flex; flex-direction: column; overflow: hidden; border: 1px solid #d5deec; border-radius: 16px; background: #fff; color: #13213a; box-shadow: 0 28px 70px rgba(10, 20, 40, .32), 0 3px 10px rgba(10, 20, 40, .08); font: 13px/1.45 "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, Arial, sans-serif; text-align: left; }
      .tp-head { flex: 0 0 auto; display: flex; align-items: center; gap: 9px; padding: 13px 12px 13px 14px; background: #101f3d; color: #fff; }
      .tp-logo { flex: 0 0 auto; width: 30px; height: 30px; display: grid; place-items: center; border-radius: 9px; background: linear-gradient(140deg, #3b72f5, #1e4ed8); }
      .tp-logo svg { display: block; width: 17px; height: 17px; }
      .tp-headtext { flex: 1 1 auto; min-width: 0; }
      .tp-title { font-size: 13.5px; font-weight: 700; line-height: 1.25; letter-spacing: -.01em; }
      .tp-sub { margin-top: 1px; color: #9fb3d8; font-size: 10.5px; line-height: 1.35; }
      .tp-badge { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 999px; background: rgba(255, 255, 255, .12); color: #dbe6ff; font-size: 10.5px; font-weight: 700; line-height: 1.4; white-space: nowrap; }
      .tp-badge::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
      .tp-badge[data-tone="ok"] { background: rgba(52, 211, 153, .16); color: #a7f3d0; }
      .tp-badge[data-tone="warn"] { background: rgba(251, 191, 36, .18); color: #fde68a; }
      .tp-badge[data-tone="danger"] { background: rgba(248, 113, 113, .2); color: #fecaca; }
      .tp-x { flex: 0 0 auto; width: 28px; height: 28px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 8px; background: transparent; color: #b9c8e6; font: inherit; font-size: 20px; line-height: 1; cursor: pointer; }
      .tp-x:hover { background: rgba(255, 255, 255, .12); color: #fff; }
      .tp-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 6px 14px 8px; }
      .tp-list { display: flex; flex-direction: column; }
      .tp-row { display: flex; align-items: flex-start; gap: 9px; padding: 8px 0; border-bottom: 1px solid #eef1f6; }
      .tp-row:last-child { border-bottom: 0; }
      .tp-ico { flex: 0 0 18px; width: 18px; height: 18px; display: grid; place-items: center; margin-top: 1px; border-radius: 50%; background: #eef2f8; color: #5d6d85; font-size: 11px; font-weight: 800; line-height: 1; }
      .tp-row[data-state="ok"] .tp-ico { background: #e2f5ee; color: #0c7a5b; }
      .tp-row[data-state="warn"] .tp-ico { background: #fff0d9; color: #a85a06; }
      .tp-row[data-state="fail"] .tp-ico { background: #fde8e6; color: #b52d24; }
      .tp-row[data-state="pending"] .tp-ico { background: #e8f0ff; color: #1e4ed8; }
      .tp-main { flex: 1 1 auto; min-width: 0; }
      .tp-name { font-size: 12.5px; font-weight: 650; line-height: 1.4; color: #13213a; }
      .tp-row-note { margin-top: 1px; color: #62728a; font-size: 11.5px; line-height: 1.45; overflow-wrap: anywhere; }
      .tp-row[data-state="fail"] .tp-row-note { color: #a12c24; }
      .tp-row[data-state="warn"] .tp-row-note { color: #8a4a05; }
      .tp-row[data-state="pending"] .tp-row-note { color: #4f6389; }
      .tp-spinner { display: block; width: 11px; height: 11px; border: 2px solid #c9d8fb; border-top-color: #1e4ed8; border-radius: 50%; animation: tp-spin .7s linear infinite; }
      @keyframes tp-spin { to { transform: rotate(360deg); } }
      .tp-msg { margin: 8px 0 4px; padding: 10px 11px; border: 1px solid #f1cfcb; border-radius: 10px; background: #fdf1ef; color: #8c2620; font-size: 12px; font-weight: 550; line-height: 1.5; overflow-wrap: anywhere; }
      .tp-foot { flex: 0 0 auto; display: flex; align-items: center; gap: 10px; padding: 11px 14px; border-top: 1px solid #e6ebf3; background: #f7f9fc; }
      .tp-footnote { flex: 1 1 auto; margin: 0; color: #5d6c83; font-size: 10.5px; line-height: 1.45; }
      .tp-footnote strong { color: #31425c; font-weight: 700; }
      .tp-close { flex: 0 0 auto; height: 30px; padding: 0 12px; border: 1px solid #c7d2e3; border-radius: 8px; background: #fff; color: #243651; font: inherit; font-size: 11.5px; font-weight: 650; cursor: pointer; }
      .tp-close:hover { background: #eef2f8; }
      .tp-x:focus-visible, .tp-close:focus-visible { outline: 2px solid #7ea6ff; outline-offset: 2px; }
      @media (max-width: 480px) { .tp-panel { max-height: 78vh; } }
      @media (prefers-reduced-motion: reduce) { .tp-spinner { animation: none; } }
    `;

    var PANEL_HTML = `
      <div class="tp-panel" role="dialog" aria-label="Ticket Prep - ringkasan pengisian" aria-modal="false">
        <div class="tp-head">
          <span class="tp-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2M13 11v2M13 17v2"/></svg>
          </span>
          <div class="tp-headtext">
            <div class="tp-title">Ticket Prep</div>
            <div class="tp-sub">Ringkasan pengisian tiket</div>
          </div>
          <span class="tp-badge" data-tone="running">Berjalan…</span>
          <button class="tp-x" type="button" aria-label="Tutup panel">×</button>
        </div>
        <div class="tp-body">
          <div class="tp-list" role="list"></div>
          <div class="tp-msg" role="alert" hidden></div>
        </div>
        <div class="tp-foot">
          <p class="tp-footnote"><strong>Tidak ada submit otomatis.</strong> Periksa semua field, lengkapi yang manual, lalu kirim tiket sendiri.</p>
          <button class="tp-close" type="button">Tutup</button>
        </div>
      </div>
    `;

    var host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; display: block;';
    var shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<style>' + PANEL_CSS + '</style>' + PANEL_HTML;
    document.body.appendChild(host);

    var els = {
      badge: shadow.querySelector('.tp-badge'),
      list: shadow.querySelector('.tp-list'),
      msg: shadow.querySelector('.tp-msg'),
      x: shadow.querySelector('.tp-x'),
      close: shadow.querySelector('.tp-close')
    };
    var rows = new Map();

    function closePanel() {
      if (isCurrent()) window.__ticketPrepActiveRun = 0;
      if (host.parentNode) host.parentNode.removeChild(host);
    }
    els.x.addEventListener('click', closePanel);
    els.close.addEventListener('click', closePanel);

    var ICONS = { pending: '', ok: '✓', skip: '–', warn: '!', fail: '✕' };

    function setBadge(text, tone) {
      if (!isCurrent()) return;
      els.badge.textContent = text;
      els.badge.setAttribute('data-tone', tone);
    }

    function setMessage(text) {
      if (!isCurrent()) return;
      if (!text) {
        els.msg.hidden = true;
        els.msg.textContent = '';
        return;
      }
      els.msg.hidden = false;
      els.msg.textContent = text;
    }

    function setRow(key, label, state, note) {
      if (!isCurrent()) return;
      var row = rows.get(key);
      if (!row) {
        row = { root: document.createElement('div'), ico: document.createElement('span'), name: document.createElement('div'), note: document.createElement('div'), state: '' };
        row.root.className = 'tp-row';
        row.root.setAttribute('role', 'listitem');
        row.ico.className = 'tp-ico';
        row.ico.setAttribute('aria-hidden', 'true');
        row.name.className = 'tp-name';
        row.note.className = 'tp-row-note';
        var main = document.createElement('div');
        main.className = 'tp-main';
        main.appendChild(row.name);
        main.appendChild(row.note);
        row.root.appendChild(row.ico);
        row.root.appendChild(main);
        els.list.appendChild(row.root);
        rows.set(key, row);
      }
      row.state = state;
      row.root.setAttribute('data-state', state);
      row.name.textContent = label;
      if (state === 'pending') {
        row.ico.textContent = '';
        var spinner = document.createElement('span');
        spinner.className = 'tp-spinner';
        row.ico.appendChild(spinner);
      } else {
        row.ico.textContent = ICONS[state] || '•';
      }
      row.note.textContent = note || '';
      row.note.hidden = !note;
    }

    function parsePayload(raw) {
      var data;
      try {
        data = JSON.parse(String(raw == null ? '' : raw).trim());
      } catch (err) {
        return { error: 'Clipboard tidak berisi JSON yang valid. Salin ulang payload dari aplikasi Ticket Prep.' };
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return { error: 'Payload tidak dikenali. Salin ulang payload dari aplikasi Ticket Prep.' };
      }
      if (data.app !== APP_ID) {
        return { error: 'Payload bukan dari aplikasi Ticket Prep (penanda app tidak cocok).' };
      }
      var isLegacyV2 = data.schemaVersion === LEGACY_SCHEMA_VERSION;
      var isLegacyV3 = data.schemaVersion === LEGACY_SCHEMA_V3;
      if (data.schemaVersion !== SCHEMA_VERSION && !isLegacyV2 && !isLegacyV3) {
        return { error: 'Versi payload tidak didukung. Gunakan aplikasi Ticket Prep versi terbaru.' };
      }
      var f = data.fields;
      if (!f || typeof f !== 'object' || Array.isArray(f)) {
        return { error: 'Payload tidak memiliki objek fields.' };
      }
      var allowedKeys = isLegacyV2 ? LEGACY_KEYS : isLegacyV3 ? V3_KEYS : ALLOWED_KEYS;
      var unknown = Object.keys(f).filter(function (key) { return allowedKeys.indexOf(key) === -1; });
      if (unknown.length) {
        return { error: 'Payload berisi field yang tidak dikenal: ' + shorten(unknown.join(', '), 80) + '.' };
      }
      var out = { schemaVersion: data.schemaVersion };
      var textKeys = [['privyId', 'PrivyID'], ['nik', 'NIK/Passport'], ['phone', 'Nomor HP']];
      for (var i = 0; i < textKeys.length; i += 1) {
        var key = textKeys[i][0];
        var label = textKeys[i][1];
        if (f[key] !== undefined && f[key] !== null && typeof f[key] !== 'string') {
          return { error: label + ' di payload harus berupa teks.' };
        }
        out[key] = typeof f[key] === 'string' ? f[key].trim() : '';
      }
      if (f.email !== undefined && f.email !== null && typeof f.email !== 'string') {
        return { error: 'Email di payload harus berupa teks.' };
      }
      out.email = typeof f.email === 'string' ? f.email.trim() : '';
      if (out.email && !EMAIL_RE.test(out.email)) {
        return { error: 'Format email di payload belum valid.' };
      }
      if (typeof f.caseOrigin !== 'string' || ORIGINS.indexOf(f.caseOrigin.trim()) === -1) {
        return { error: 'Case Origin di payload tidak dikenali.' };
      }
      out.caseOrigin = f.caseOrigin.trim();
      if (typeof f.outboundTicket !== 'string' || f.outboundTicket.trim() !== OUTBOUND_LOCK) {
        return { error: 'Outbound Ticket di payload harus "-".' };
      }
      out.outboundTicket = OUTBOUND_LOCK;
      if (typeof f.detailCases !== 'string' || !f.detailCases.trim()) {
        return { error: 'Detail Cases wajib diisi di payload.' };
      }
      out.detailCases = f.detailCases.trim();
      out.requester = '';
      if (isLegacyV2) {
        out.merchant = '';
      } else {
        if (typeof f.merchant !== 'string' || !f.merchant.trim()) {
          return { error: 'Nama Merchant wajib diisi di payload.' };
        }
        out.merchant = clean(f.merchant);
        if (out.merchant === OUTBOUND_LOCK) {
          return { error: 'Nama Merchant di payload tidak valid.' };
        }
        var expectedRequester = 'Agen ' + out.merchant;
        if (isLegacyV3) {
          out.requester = expectedRequester;
        } else {
          if (typeof f.requester !== 'string' || !f.requester.trim()) {
            return { error: 'Requester wajib diisi di payload.' };
          }
          out.requester = clean(f.requester);
          if (out.requester !== expectedRequester) {
            return { error: 'Requester di payload harus "Agen " diikuti Nama Merchant.' };
          }
        }
      }
      return { fields: out };
    }

    function isVisible(el) {
      if (!el || !el.isConnected) return false;
      var style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      var rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }

    function labelNames(el) {
      var names = new Set();
      function add(value) {
        var name = normalizeLabel(value);
        if (name) names.add(name);
      }
      var ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
      for (var i = 0; i < ids.length; i += 1) {
        var ref = document.getElementById(ids[i]);
        if (ref) add(ref.textContent);
      }
      if (el.labels) {
        for (var j = 0; j < el.labels.length; j += 1) add(el.labels[j].textContent);
      }
      add(el.getAttribute('aria-label'));
      return names;
    }

    function hasLabel(el, wanted) {
      return labelNames(el).has(normalizeLabel(wanted));
    }

    function findTextControl(label) {
      var skipped = ['hidden', 'file', 'checkbox', 'radio', 'submit', 'button', 'image', 'reset'];
      var controls = Array.prototype.slice.call(document.querySelectorAll('input, textarea'));
      for (var i = 0; i < controls.length; i += 1) {
        var el = controls[i];
        var type = (el.getAttribute('type') || '').toLowerCase();
        if (skipped.indexOf(type) !== -1) continue;
        if (isVisible(el) && hasLabel(el, label)) return el;
      }
      return null;
    }

    function findFaux(label) {
      var nodes = Array.prototype.slice.call(
        document.querySelectorAll('[data-garden-id="forms.faux_input"][aria-haspopup="listbox"]')
      );
      for (var i = 0; i < nodes.length; i += 1) {
        if (isVisible(nodes[i]) && hasLabel(nodes[i], label)) return nodes[i];
      }
      return null;
    }

    function findGardenTrigger(label) {
      var nodes = Array.prototype.slice.call(
        document.querySelectorAll('[data-garden-id="dropdowns.combobox.trigger"]')
      );
      for (var i = 0; i < nodes.length; i += 1) {
        if (isVisible(nodes[i]) && hasLabel(nodes[i], label)) return nodes[i];
      }
      return null;
    }

    function readText(el) {
      return clean(el ? (el.innerText || el.textContent) : '');
    }

    function visibleMenus() {
      var nodes = Array.prototype.slice.call(
        document.querySelectorAll('[data-garden-id="dropdowns.menu"], [role="listbox"]')
      ).filter(isVisible);
      return nodes.filter(function (node) {
        for (var i = 0; i < nodes.length; i += 1) {
          if (nodes[i] !== node && nodes[i].contains(node)) return false;
        }
        return true;
      });
    }

    function optionsIn(menus) {
      var found = [];
      var selector = '[role="option"], [data-garden-id="dropdowns.item"]';
      for (var i = 0; i < menus.length; i += 1) {
        var opts = menus[i].querySelectorAll(selector);
        for (var j = 0; j < opts.length; j += 1) {
          if (isVisible(opts[j]) && found.indexOf(opts[j]) === -1) found.push(opts[j]);
        }
      }
      if (!found.length) {
        found = Array.prototype.slice.call(document.querySelectorAll('[role="option"]')).filter(isVisible);
      }
      return found;
    }

    // Form Zendesk (React/Garden) merender field dan daftar opsi secara
    // bertahap. Jangan menyerah pada pembacaan pertama: tunggu field siap,
    // tunggu menu benar-benar terbuka, tunggu daftar opsi selesai dimuat, lalu
    // coba ulang buka + pilih bila perlu — semuanya dalam satu kali klik.
    var FIELD_WAIT_MS = 6000;      // batas tunggu field muncul & aktif di DOM
    var OPTION_WAIT_MS = 2800;     // batas tunggu opsi muncul di menu yang terbuka
    var FIELD_ATTEMPTS = 3;        // percobaan buka + pilih per field dalam satu kali jalan

    function isDisabled(el) {
      return !!(el && (el.disabled === true || el.getAttribute('aria-disabled') === 'true'));
    }

    async function waitForTextControl(label, timeout) {
      var end = Date.now() + timeout;
      while (true) {
        ensureCurrent();
        var el = findTextControl(label);
        if (el && !isDisabled(el)) return el;
        if (Date.now() >= end) return el || null;
        await sleep(80);
      }
    }

    async function waitForFaux(label, timeout) {
      var end = Date.now() + timeout;
      var disabledFallback = null;
      while (true) {
        ensureCurrent();
        var el = findFaux(label);
        if (el) {
          if (!isDisabled(el)) return el;
          disabledFallback = disabledFallback || el;
        }
        if (Date.now() >= end) return el || disabledFallback;
        await sleep(80);
      }
    }

    async function waitForGardenTrigger(label, timeout) {
      var end = Date.now() + timeout;
      while (true) {
        ensureCurrent();
        var el = findGardenTrigger(label);
        if (el) return el;
        if (Date.now() >= end) return null;
        await sleep(80);
      }
    }

    async function waitForLookupControl(config, timeout) {
      var end = Date.now() + timeout;
      while (true) {
        ensureCurrent();
        var control = findLookupControl(config);
        if (control) return control;
        if (Date.now() >= end) return null;
        await sleep(80);
      }
    }

    function menuPool(beforeMenus) {
      var menus = visibleMenus();
      var fresh = menus.filter(function (menu) { return beforeMenus.indexOf(menu) === -1; });
      return fresh.length ? fresh : menus;
    }

    // Menunggu menu benar-benar terbuka. Berbeda dari versi lama yang langsung
    // menganggap "ada opsi" = menu siap: menu yang baru terbuka bisa masih
    // kosong/berisi placeholder dan opsinya baru menyusul.
    async function waitForMenuState(beforeMenus, timeout) {
      var end = Date.now() + timeout;
      while (true) {
        ensureCurrent();
        var pool = menuPool(beforeMenus);
        if (pool.length) return { open: true, menus: pool, options: optionsIn(pool) };
        if (Date.now() >= end) return { open: false, menus: [], options: [] };
        await sleep(50);
      }
    }

    // Klik di area netral (pointer + mouse) untuk menutup menu/popover yang
    // memakai listener pointerdown/mousedown di document, bukan sekadar click().
    function pointerEscape() {
      var target = document.body || document.documentElement;
      if (!target) return;
      var base = {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        button: 0,
        clientX: 2,
        clientY: 2
      };
      try {
        target.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, base, { pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 1 })));
      } catch (err) { /* abaikan */ }
      target.dispatchEvent(new MouseEvent('mousedown', Object.assign({}, base, { buttons: 1 })));
      try {
        target.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, base, { pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0 })));
      } catch (err) { /* abaikan */ }
      target.dispatchEvent(new MouseEvent('mouseup', Object.assign({}, base, { buttons: 0 })));
      target.dispatchEvent(new MouseEvent('click', Object.assign({}, base, { buttons: 0 })));
    }

    async function waitForMenusClosed(timeout) {
      var end = Date.now() + timeout;
      while (true) {
        ensureCurrent();
        if (!visibleMenus().length) return true;
        if (Date.now() >= end) return false;
        await sleep(60);
      }
    }

    // Menutup menu/popover yang masih terbuka. Menu yang tertinggal (mis. dari
    // lookup Nama Merchant) membuat klik pertama ke Case Origin hanya menutup
    // menu itu, bukan membuka pilihan Case Origin.
    async function dismissMenus() {
      ensureCurrent();
      if (!visibleMenus().length) return true;
      var active = document.activeElement;
      if (active && active !== document.body && typeof active.dispatchEvent === 'function') {
        pressKey(active, 'Escape', 'Escape', 27);
        if (await waitForMenusClosed(240)) return true;
      }
      pointerEscape();
      return waitForMenusClosed(320);
    }

    async function closeDropdown(label, trigger) {
      if (!visibleMenus().length) return true;
      if (await dismissMenus()) return true;
      var fresh = findFaux(label) || trigger;
      if (fresh) {
        try { fresh.click(); } catch (err) { /* abaikan */ }
        if (await waitForMenusClosed(240)) return true;
      }
      pointerEscape();
      return waitForMenusClosed(320);
    }

    // Membuka dropdown dengan beberapa strategi berurutan. Tiap strategi hanya
    // menunggu sebentar; bila menu tidak juga terbuka, strategi berikutnya
    // dicoba (pointer sequence -> click -> keyboard). Pemanggil mengulang
    // percobaan bila semuanya belum berhasil.
    async function openDropdown(label, trigger, timeout) {
      ensureCurrent();
      if (visibleMenus().length) await dismissMenus();
      ensureCurrent();

      var current = findFaux(label) || trigger;
      var perTry = Math.max(400, Math.min(650, Math.round(timeout / 3)));

      // 1) Urutan klik nyata (pointerdown -> mousedown -> pointerup -> mouseup -> click).
      //    Komponen React/Garden bisa mengabaikan .click() sintetis.
      var before = visibleMenus();
      mousePress(current);
      var state = await waitForMenuState(before, perTry);
      if (state.open) return { trigger: current, state: state };

      // 2) Pointer sequence tanpa click(): untuk komponen yang membuka menu di
      //    mousedown lalu menutupnya lagi oleh click (double toggle).
      ensureCurrent();
      current = findFaux(label) || current;
      before = visibleMenus();
      pointerTap(current);
      state = await waitForMenuState(before, perTry);
      if (state.open) return { trigger: current, state: state };

      // 3) Fallback click() biasa.
      ensureCurrent();
      current = findFaux(label) || current;
      before = visibleMenus();
      try { current.click(); } catch (err) { /* abaikan */ }
      state = await waitForMenuState(before, perTry);
      if (state.open) return { trigger: current, state: state };

      // 4) Fallback keyboard: fokus lalu ArrowDown / Enter.
      ensureCurrent();
      current = findFaux(label) || current;
      before = visibleMenus();
      try { current.focus({ preventScroll: true }); } catch (err) { /* abaikan */ }
      pressKey(current, 'ArrowDown', 'ArrowDown', 40);
      state = await waitForMenuState(before, perTry);
      if (state.open) return { trigger: current, state: state };
      pressKey(current, 'Enter', 'Enter', 13);
      state = await waitForMenuState(before, perTry);
      return { trigger: current, state: state };
    }

    function findExactOption(options, desired) {
      return options.find(function (option) { return readText(option) === desired; }) || null;
    }

    // Menunggu opsi yang dicari muncul. Daftar yang awalnya kosong/placeholder
    // atau masih berubah (data async) ditunggu sampai batas waktu; menu yang
    // tertutup lebih awal dianggap gagal dan akan diulang oleh pemanggil.
    async function waitForDesiredOption(desired, timeout) {
      var end = Date.now() + timeout;
      var seen = [];
      while (true) {
        ensureCurrent();
        var menus = visibleMenus();
        if (!menus.length) return { found: null, options: seen, closed: true };
        var options = optionsIn(menus);
        if (options.length) seen = options;
        var match = findExactOption(options, desired);
        if (match) return { found: match, options: options, closed: false };
        if (Date.now() >= end) return { found: null, options: seen, closed: false };
        await sleep(60);
      }
    }

    async function waitForValue(label, trigger, desired, timeout) {
      var end = Date.now() + timeout;
      while (true) {
        ensureCurrent();
        if (readText(findFaux(label) || trigger) === desired) return true;
        if (Date.now() >= end) return false;
        await sleep(60);
      }
    }

    // Memilih opsi: cari ulang elemen opsi (bisa sudah di-render ulang), klik
    // dengan urutan pointer+mouse, lalu verifikasi nilai trigger berubah.
    async function chooseOption(label, desired, trigger) {
      ensureCurrent();
      var option = findExactOption(optionsIn(visibleMenus()), desired);
      if (option) {
        try { option.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (err) { /* abaikan */ }
        await sleep(25);
        ensureCurrent();
        option = findExactOption(optionsIn(visibleMenus()), desired) || option;
        mousePress(option);
      }
      if (await waitForValue(label, trigger, desired, 500)) return true;

      // Fallback click() polos: opsi mungkin sudah diganti node baru oleh React.
      ensureCurrent();
      if (visibleMenus().length) {
        option = findExactOption(optionsIn(visibleMenus()), desired);
        if (option) {
          try { option.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (err) { /* abaikan */ }
          try { option.click(); } catch (err) { /* abaikan */ }
          if (await waitForValue(label, trigger, desired, 500)) return true;
        }
      }
      // Nilai mungkin sudah berubah tetapi UI belum sempat dirender.
      return waitForValue(label, trigger, desired, 300);
    }

    function trimValue(value) {
      return String(value == null ? '' : value).trim();
    }

    async function fillText(key, label, wanted) {
      ensureCurrent();
      setRow(key, label, 'pending', 'Mengisi…');
      await sleep(40);
      ensureCurrent();

      var el = await waitForTextControl(label, FIELD_WAIT_MS);
      if (!el) {
        setRow(key, label, 'fail', 'Field tidak ditemukan di form.');
        return 'failed';
      }

      var current = trimValue(el.value);
      if (current) {
        if (current === wanted) {
          setRow(key, label, 'ok', 'Sudah sesuai.');
          return 'same';
        }
        setRow(key, label, 'warn', 'Sudah berisi nilai lain: "' + shorten(current, 48) + '" — tidak ditimpa.');
        return 'conflict';
      }

      if (el.disabled || el.readOnly) {
        setRow(key, label, 'fail', 'Field tidak dapat diedit.');
        return 'failed';
      }

      var after = '';
      for (var attempt = 1; attempt <= FIELD_ATTEMPTS; attempt += 1) {
        ensureCurrent();
        el = findTextControl(label) || el;
        try {
          el.focus({ preventScroll: true });
          var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          var descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
          if (descriptor && descriptor.set) descriptor.set.call(el, wanted);
          else el.value = wanted;
          el.dispatchEvent(new InputEvent('input', {
            bubbles: true,
            composed: true,
            inputType: 'insertText',
            data: wanted
          }));
          el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
          el.blur();
        } catch (err) {
          if (attempt === FIELD_ATTEMPTS) {
            setRow(key, label, 'fail', 'Gagal mengisi field.');
            return 'failed';
          }
          await sleep(120);
          continue;
        }

        // Tunggu nilai benar-benar tersimpan: framework bisa menulis ulang
        // nilai saat hidrasi / render ulang, jadi periksa lagi setelah jeda.
        await sleep(attempt === 1 ? 100 : 180);
        ensureCurrent();
        var afterEl = findTextControl(label);
        after = afterEl ? trimValue(afterEl.value) : trimValue(el.value);
        if (after === wanted) {
          setRow(key, label, 'ok', 'Diisi.');
          return 'ok';
        }
        // Nilai lain yang tidak kosong (mis. diformat ulang field) dianggap final.
        if (after) break;
      }
      if (!after) {
        setRow(key, label, 'fail', 'Nilai tidak tersimpan setelah diisi.');
      } else {
        setRow(key, label, 'fail', 'Nilai berubah menjadi "' + shorten(after, 48) + '" setelah diisi.');
      }
      return 'failed';
    }

    function mouseEventBase(el) {
      var rect = el.getBoundingClientRect();
      return {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        button: 0,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2
      };
    }

    function firePointer(el, type, base, buttons) {
      try {
        el.dispatchEvent(new PointerEvent(type, Object.assign({}, base, {
          pointerId: 1,
          pointerType: 'mouse',
          isPrimary: true,
          buttons: buttons
        })));
      } catch (err) { /* PointerEvent opsional di lingkungan lama */ }
    }

    // Urutan pointer + mouse tanpa click(): untuk komponen yang membuka menu
    // pada mousedown/pointerdown.
    function pointerTap(el) {
      var base = mouseEventBase(el);
      firePointer(el, 'pointerdown', base, 1);
      el.dispatchEvent(new MouseEvent('mousedown', Object.assign({}, base, { buttons: 1 })));
      firePointer(el, 'pointerup', base, 0);
      el.dispatchEvent(new MouseEvent('mouseup', Object.assign({}, base, { buttons: 0 })));
    }

    function mousePress(el) {
      var base = mouseEventBase(el);
      firePointer(el, 'pointerdown', base, 1);
      el.dispatchEvent(new MouseEvent('mousedown', Object.assign({}, base, { buttons: 1 })));
      firePointer(el, 'pointerup', base, 0);
      el.dispatchEvent(new MouseEvent('mouseup', Object.assign({}, base, { buttons: 0 })));
      el.dispatchEvent(new MouseEvent('click', base));
    }

    async function setFaux(key, label, desired, options) {
      var opts = options || {};
      var allowOverwrite = !!opts.allowOverwrite;
      var openTimeout = opts.openTimeout || 1800;

      ensureCurrent();
      setRow(key, label, 'pending', 'Memilih…');
      await sleep(35);
      ensureCurrent();

      var trigger = await waitForFaux(label, FIELD_WAIT_MS);
      if (!trigger) {
        setRow(key, label, 'fail', 'Field tidak ditemukan di form.');
        return 'failed';
      }
      if (isDisabled(trigger)) {
        setRow(key, label, 'fail', 'Field tidak dapat diedit.');
        return 'failed';
      }

      var before = readText(trigger);
      if (before === desired) {
        setRow(key, label, 'ok', 'Sudah sesuai.');
        return 'same';
      }
      if (before !== '-' && !allowOverwrite) {
        setRow(key, label, 'warn', 'Sudah berisi nilai lain: "' + shorten(before, 48) + '" — tidak ditimpa.');
        return 'conflict';
      }

      var problem = 'menu';
      for (var attempt = 1; attempt <= FIELD_ATTEMPTS; attempt += 1) {
        ensureCurrent();
        // Menu dari field sebelumnya (mis. lookup Nama Merchant) harus benar-benar
        // tertutup; kalau tidak, klik ke trigger ini hanya akan menutup menu itu.
        if (visibleMenus().length) await dismissMenus();
        ensureCurrent();

        trigger = (await waitForFaux(label, attempt === 1 ? FIELD_WAIT_MS : 1500)) || findFaux(label) || trigger;
        if (!trigger) {
          setRow(key, label, 'fail', 'Field tidak ditemukan di form.');
          return 'failed';
        }
        if (isDisabled(trigger)) {
          if (attempt < FIELD_ATTEMPTS) { await sleep(250); continue; }
          setRow(key, label, 'fail', 'Field tidak dapat diedit.');
          return 'failed';
        }

        var current = readText(trigger);
        if (current === desired) {
          // Bisa jadi nilai baru sempat diterapkan React setelah percobaan sebelumnya.
          setRow(key, label, 'ok', attempt === 1 ? 'Sudah sesuai.' : 'Dipilih.');
          return attempt === 1 ? 'same' : 'ok';
        }
        if (current && current !== '-' && !allowOverwrite) {
          setRow(key, label, 'warn', 'Sudah berisi nilai lain: "' + shorten(current, 48) + '" — tidak ditimpa.');
          return 'conflict';
        }

        var opened = await openDropdown(label, trigger, openTimeout);
        trigger = opened.trigger || findFaux(label) || trigger;
        if (!opened.state.open) {
          problem = 'menu';
          // Jeda singkat: beri kesempatan framework selesai render/hidrasi.
          await sleep(180);
          continue;
        }

        var result = await waitForDesiredOption(desired, OPTION_WAIT_MS);
        if (!result.found) {
          await closeDropdown(label, trigger);
          problem = result.closed ? 'menu' : 'missing';
          await sleep(120);
          continue;
        }

        ensureCurrent();
        trigger = findFaux(label) || trigger;
        if (await chooseOption(label, desired, trigger)) {
          setRow(key, label, 'ok', 'Dipilih.');
          await sleep(90);
          return 'ok';
        }

        // Nilai belum berubah: tutup menu bila masih terbuka, lalu ulangi.
        problem = 'value';
        trigger = findFaux(label) || trigger;
        if (visibleMenus().length) await closeDropdown(label, trigger);
        await sleep(150);
      }

      trigger = findFaux(label) || trigger;
      if (problem === 'value') {
        setRow(key, label, 'fail', 'Nilai tidak berubah (masih "' + shorten(readText(trigger) || '-', 48) + '").');
      } else if (problem === 'missing') {
        setRow(key, label, 'fail', 'Opsi "' + shorten(desired, 52) + '" tidak ditemukan di daftar Zendesk.');
      } else {
        setRow(key, label, 'fail', 'Menu pilihan tidak terbuka.');
      }
      return 'failed';
    }

    /* ---------- Nama Merchant (lookup dengan pencarian) ---------- */

    function lookupLabelMatches(scope, config) {
      var wanted = normalizeLabel(config.label);
      var labels = scope.querySelectorAll('label, [data-garden-id="dropdowns.combobox.label"]');
      for (var i = 0; i < labels.length; i += 1) {
        if (normalizeLabel(labels[i].textContent) === wanted) return true;
      }
      return normalizeLabel(scope.getAttribute && scope.getAttribute('aria-label')) === wanted;
    }

    function findLookupControl(config) {
      var scopes = [];
      function addScope(el) {
        if (el && scopes.indexOf(el) === -1) scopes.push(el);
      }
      var roots = [];
      if (config.fieldSelector) {
        try {
          roots = Array.prototype.slice.call(document.querySelectorAll(config.fieldSelector));
        } catch (err) {
          roots = [];
        }
      }
      roots.forEach(function (root) {
        var field = null;
        if (root.matches && root.matches('[data-garden-id="dropdowns.combobox.field"]')) field = root;
        if (!field && root.closest) field = root.closest('[data-garden-id="dropdowns.combobox.field"]');
        if (field) {
          addScope(field);
          return;
        }
        // Selector diarahkan ke ancestor: cari field Garden di dalamnya.
        var nested = root.querySelectorAll ? root.querySelectorAll('[data-garden-id="dropdowns.combobox.field"]') : [];
        for (var i = 0; i < nested.length; i += 1) addScope(nested[i]);
        if (!nested.length) addScope(root);
      });
      // Cadangan: semua field combobox Garden, tetap harus berlabel sesuai config.
      var fields = document.querySelectorAll('[data-garden-id="dropdowns.combobox.field"]');
      for (var j = 0; j < fields.length; j += 1) addScope(fields[j]);

      for (var k = 0; k < scopes.length; k += 1) {
        var scope = scopes[k];
        if (!isVisible(scope)) continue;
        if (!lookupLabelMatches(scope, config)) continue;
        var trigger = scope.querySelector(config.triggerSelector) || scope.querySelector('[data-garden-id="dropdowns.combobox.trigger"]');
        var input = scope.querySelector(config.inputSelector) || scope.querySelector('input[role="combobox"]');
        if (!trigger && !input) continue;
        return { field: scope, trigger: trigger, input: input };
      }
      return null;
    }

    function findMerchantControl() {
      return findLookupControl(MERCHANT);
    }

    function findRequesterControl() {
      return findLookupControl(REQUESTER);
    }

    function lookupDisplay(control) {
      if (!control) return '';
      var text = readText(control.trigger);
      if (!text) {
        var valueEl = control.field.querySelector('[data-garden-id="dropdowns.combobox.value"]');
        if (valueEl) text = readText(valueEl);
      }
      return text;
    }

    function merchantDisplay(control) {
      return lookupDisplay(control);
    }

    function controlLines(el) {
      if (!el) return [];
      var raw = String(el.innerText || el.textContent || '');
      return raw.split(/\r?\n/).map(clean).filter(Boolean);
    }

    function requesterPlaceholder(control) {
      var fromInput = control && control.input ? clean(control.input.getAttribute('placeholder')) : '';
      return fromInput || 'search name or contact info';
    }

    function requesterDisplay(control) {
      if (!control) return '';
      var text = lookupDisplay(control);
      if (!text || text === OUTBOUND_LOCK) return '';
      if (text.toLowerCase() === requesterPlaceholder(control).toLowerCase()) return '';
      return text;
    }

    function requesterPrimary(control) {
      if (!control) return '';
      var lines = controlLines(control.trigger);
      var first = lines.length ? lines[0] : '';
      if (!first) return '';
      if (first.toLowerCase() === requesterPlaceholder(control).toLowerCase()) return '';
      return first;
    }

    function requesterMatches(control, wanted) {
      if (!control) return false;
      var display = requesterDisplay(control);
      if (!display) return false;
      if (display === wanted) return true;
      var primary = requesterPrimary(control);
      return !!primary && primary === wanted;
    }

    function matchMerchantOption(options, wanted) {
      var exact = options.find(function (option) { return readText(option) === wanted; });
      if (exact) return exact;
      var lower = wanted.toLowerCase();
      return options.find(function (option) { return readText(option).toLowerCase() === lower; }) || null;
    }

    async function waitForMerchantOption(wanted, timeout) {
      var end = Date.now() + timeout;
      var settleMs = Number(MERCHANT.settleMs) > 0 ? Number(MERCHANT.settleMs) : 450;
      var seen = [];
      var lastSignature = '';
      var stableSince = 0;
      while (true) {
        ensureCurrent();
        var options = optionsIn(visibleMenus());
        var match = matchMerchantOption(options, wanted);
        if (match) return { match: match, options: options };
        if (options.length) {
          var signature = options.map(readText).join('\u0001');
          if (signature !== lastSignature) {
            lastSignature = signature;
            stableSince = Date.now();
          } else if (stableSince && Date.now() - stableSince >= settleMs) {
            // Hasil sudah muncul dan tidak berubah; dianggap final meski tidak cocok.
            return { match: null, options: options };
          }
          seen = options;
        }
        if (Date.now() >= end) return { match: null, options: options.length ? options : seen };
        await sleep(80);
      }
    }

    async function waitForMerchantValue(wanted, matchedText, timeout) {
      var end = Date.now() + timeout;
      while (true) {
        ensureCurrent();
        var current = merchantDisplay(findMerchantControl());
        if (current === wanted || (matchedText && current === matchedText)) return true;
        if (Date.now() >= end) return false;
        await sleep(70);
      }
    }

    function optionPrimaryText(option) {
      var lines = controlLines(option);
      return lines.length ? lines[0] : readText(option);
    }

    function requesterOptionKind(option) {
      var testId = String((option && option.getAttribute && option.getAttribute('data-test-id')) || '');
      var text = readText(option);
      if (/-loading$/i.test(testId) || /^loading\b/i.test(text)) return 'ignore';
      if (/-add$/i.test(testId) || /^add user$/i.test(text)) return 'add';
      return 'user';
    }

    function requesterUserOptions(options) {
      return options.filter(function (option) { return requesterOptionKind(option) === 'user'; });
    }

    function hasRequesterLoadingOption(options) {
      return options.some(function (option) { return requesterOptionKind(option) === 'ignore'; });
    }

    function matchRequesterOption(options, wanted) {
      // Hanya nama user yang persis sama; opsi "Add user" tidak pernah dipilih.
      var users = requesterUserOptions(options);
      var fullExact = users.find(function (option) { return readText(option) === wanted; });
      if (fullExact) return fullExact;
      return users.find(function (option) { return optionPrimaryText(option) === wanted; }) || null;
    }

    async function waitForRequesterOption(wanted, timeout) {
      var end = Date.now() + timeout;
      var settleMs = Number(REQUESTER.settleMs) > 0 ? Number(REQUESTER.settleMs) : 450;
      var seen = [];
      var lastSignature = '';
      var stableSince = 0;
      while (true) {
        ensureCurrent();
        var rawOptions = optionsIn(visibleMenus());
        var loading = hasRequesterLoadingOption(rawOptions);
        var users = requesterUserOptions(rawOptions);
        var match = matchRequesterOption(rawOptions, wanted);
        if (match) return { match: match, options: users };
        if (users.length) seen = users;
        if (!loading && rawOptions.length) {
          var signature = users.map(readText).join('\u0001');
          if (!users.length) {
            // Hanya ada opsi "Add user" (atau opsi non-user lain).
            if (!stableSince) stableSince = Date.now();
          } else if (signature !== lastSignature) {
            lastSignature = signature;
            stableSince = Date.now();
          }
          if (stableSince && Date.now() - stableSince >= settleMs) {
            return { match: null, options: users };
          }
        } else {
          stableSince = 0;
        }
        if (Date.now() >= end) return { match: null, options: users.length ? users : seen };
        await sleep(80);
      }
    }

    async function waitForRequesterValue(wanted, matchedText, timeout) {
      var end = Date.now() + timeout;
      while (true) {
        ensureCurrent();
        var control = findRequesterControl();
        if (requesterMatches(control, wanted)) return true;
        var display = lookupDisplay(control);
        if (matchedText && display && display === matchedText) return true;
        if (Date.now() >= end) return false;
        await sleep(70);
      }
    }

    function pressKey(el, key, code, keyCode) {
      try {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: key, code: code || key, keyCode: keyCode || 0, which: keyCode || 0, bubbles: true, cancelable: true }));
        el.dispatchEvent(new KeyboardEvent('keyup', { key: key, code: code || key, keyCode: keyCode || 0, which: keyCode || 0, bubbles: true, cancelable: true }));
      } catch (err) { /* abaikan */ }
    }

    function setControlValue(el, value) {
      var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      var descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      if (descriptor && descriptor.set) descriptor.set.call(el, value);
      else el.value = value;
    }

    function typeLookupQuery(input, wanted) {
      try { input.focus({ preventScroll: true }); } catch (err) { /* abaikan */ }
      // Kosongkan dulu, lalu isi nilainya, agar komponen pencarian menganggapnya perubahan baru.
      setControlValue(input, '');
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'deleteContentBackward', data: null }));
      setControlValue(input, wanted);
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: wanted }));
      input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    }

    async function closeLookupMenu(control, config) {
      if (!visibleMenus().length) return;
      var current = findLookupControl(config) || control;
      var input = current && current.input;
      if (input) {
        try { input.focus({ preventScroll: true }); } catch (err) { /* abaikan */ }
        pressKey(input, 'Escape', 'Escape', 27);
        await sleep(160);
      }
      if (!visibleMenus().length) return;
      current = findLookupControl(config) || control;
      if (current && current.trigger) {
        try { current.trigger.click(); } catch (err) { /* abaikan */ }
        await sleep(160);
      }
      if (!visibleMenus().length) return;
      if (current && current.input) {
        try { current.input.blur(); } catch (err) { /* abaikan */ }
        await sleep(120);
      }
      if (visibleMenus().length) {
        document.body.click();
        await sleep(120);
      }
    }

    function closeMerchantMenu(control) {
      return closeLookupMenu(control, MERCHANT);
    }

    async function fillMerchant(key, label, wanted) {
      ensureCurrent();
      setRow(key, label, 'pending', 'Mencari di lookup…');
      await sleep(35);
      ensureCurrent();

      var control = await waitForLookupControl(MERCHANT, FIELD_WAIT_MS);
      if (!control) {
        setRow(key, label, 'fail', 'Field tidak ditemukan di form.');
        return 'failed';
      }
      var before = merchantDisplay(control);
      if (before === wanted) {
        setRow(key, label, 'ok', 'Sudah sesuai.');
        return 'same';
      }
      if (before && before !== '-') {
        setRow(key, label, 'warn', 'Sudah berisi nilai lain: "' + shorten(before, 48) + '" — tidak ditimpa.');
        return 'conflict';
      }
      if (!control.input) {
        setRow(key, label, 'fail', 'Input pencarian Nama Merchant tidak ditemukan.');
        return 'failed';
      }

      var timeout = Number(MERCHANT.searchTimeoutMs) > 0 ? Number(MERCHANT.searchTimeoutMs) : 1600;
      var match = null;
      var seen = [];

      // Percobaan 1: fokus + ketik langsung ke input lookup.
      typeLookupQuery(control.input, wanted);
      var first = await waitForMerchantOption(wanted, timeout);
      match = first.match;
      if (first.options.length) seen = first.options;

      // Percobaan 2: buka lewat trigger (klik / pointer), lalu ketik ulang.
      if (!match) {
        ensureCurrent();
        await closeMerchantMenu(control);
        control = findMerchantControl() || control;
        if (control.trigger) {
          var beforeMenus = visibleMenus();
          try { control.trigger.click(); } catch (err) { /* abaikan */ }
          await sleep(140);
          var opened = visibleMenus().some(function (menu) { return beforeMenus.indexOf(menu) === -1; });
          if (!opened) {
            mousePress(control.trigger);
            await sleep(140);
          }
        }
        control = findMerchantControl() || control;
        if (control.input) {
          typeLookupQuery(control.input, wanted);
          var second = await waitForMerchantOption(wanted, timeout);
          match = second.match;
          if (second.options.length) seen = second.options;
        }
      }

      // Percobaan 3: ketik lalu picu ArrowDown untuk membuka daftar hasil.
      if (!match) {
        ensureCurrent();
        await closeMerchantMenu(control);
        control = findMerchantControl() || control;
        if (control.input) {
          typeLookupQuery(control.input, wanted);
          pressKey(control.input, 'ArrowDown', 'ArrowDown', 40);
          var third = await waitForMerchantOption(wanted, timeout);
          match = third.match;
          if (third.options.length) seen = third.options;
        }
      }

      if (match) {
        var matchedText = readText(match);
        try { match.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (err) { /* abaikan */ }
        try { match.click(); } catch (err) { /* abaikan */ }
        var selected = await waitForMerchantValue(wanted, matchedText, 900);
        if (!selected) {
          ensureCurrent();
          var still = optionsIn(visibleMenus()).find(function (option) { return readText(option) === matchedText; });
          if (still) {
            mousePress(still);
            selected = await waitForMerchantValue(wanted, matchedText, 800);
          }
        }
        if (selected) {
          var shown = merchantDisplay(findMerchantControl() || control);
          setRow(key, label, 'ok', shown && shown !== wanted ? 'Dipilih: "' + shorten(shown, 48) + '".' : 'Dipilih.');
          return 'ok';
        }
        await closeMerchantMenu(findMerchantControl() || control);
        var after = merchantDisplay(findMerchantControl() || control);
        setRow(key, label, 'fail', 'Nilai tidak berubah setelah dipilih (masih "' + shorten(after || '-', 48) + '").');
        return 'failed';
      }

      await closeMerchantMenu(findMerchantControl() || control);
      if (seen.length) {
        var listed = seen.slice(0, 3).map(function (option) { return '"' + shorten(readText(option), 32) + '"'; }).join(', ');
        var more = seen.length > 3 ? ', dll.' : '';
        setRow(key, label, 'fail', 'Nama Merchant "' + shorten(wanted, 48) + '" tidak ditemukan. Hasil yang terlihat: ' + listed + more + '.');
      } else {
        setRow(key, label, 'fail', 'Nama Merchant "' + shorten(wanted, 48) + '" tidak ditemukan di hasil pencarian Zendesk.');
      }
      return 'failed';
    }

    async function fillRequester(key, label, wanted) {
      ensureCurrent();
      setRow(key, label, 'pending', 'Mencari user di lookup…');
      await sleep(35);
      ensureCurrent();

      var control = await waitForLookupControl(REQUESTER, FIELD_WAIT_MS);
      if (!control) {
        setRow(key, label, 'fail', 'Field tidak ditemukan di form.');
        return 'failed';
      }
      if (requesterMatches(control, wanted)) {
        setRow(key, label, 'ok', 'Sudah sesuai.');
        return 'same';
      }
      var before = requesterDisplay(control);
      if (before) {
        setRow(key, label, 'warn', 'Sudah berisi nilai lain: "' + shorten(before, 48) + '" — tidak ditimpa.');
        return 'conflict';
      }
      if (!control.input) {
        setRow(key, label, 'fail', 'Input pencarian Requester tidak ditemukan.');
        return 'failed';
      }

      var timeout = Number(REQUESTER.searchTimeoutMs) > 0 ? Number(REQUESTER.searchTimeoutMs) : 1800;
      var match = null;
      var seen = [];

      // Percobaan 1: fokus + ketik langsung ke input lookup.
      typeLookupQuery(control.input, wanted);
      var first = await waitForRequesterOption(wanted, timeout);
      match = first.match;
      if (first.options.length) seen = first.options;

      // Percobaan 2: buka lewat trigger, lalu ketik ulang.
      if (!match) {
        ensureCurrent();
        await closeLookupMenu(control, REQUESTER);
        control = findRequesterControl() || control;
        if (control.trigger) {
          var beforeMenus = visibleMenus();
          try { control.trigger.click(); } catch (err) { /* abaikan */ }
          await sleep(140);
          var opened = visibleMenus().some(function (menu) { return beforeMenus.indexOf(menu) === -1; });
          if (!opened) {
            mousePress(control.trigger);
            await sleep(140);
          }
        }
        control = findRequesterControl() || control;
        if (control.input) {
          typeLookupQuery(control.input, wanted);
          var second = await waitForRequesterOption(wanted, timeout);
          match = second.match;
          if (second.options.length) seen = second.options;
        }
      }

      // Percobaan 3: ketik lalu picu ArrowDown untuk membuka daftar hasil.
      if (!match) {
        ensureCurrent();
        await closeLookupMenu(control, REQUESTER);
        control = findRequesterControl() || control;
        if (control.input) {
          typeLookupQuery(control.input, wanted);
          pressKey(control.input, 'ArrowDown', 'ArrowDown', 40);
          var third = await waitForRequesterOption(wanted, timeout);
          match = third.match;
          if (third.options.length) seen = third.options;
        }
      }

      if (match) {
        var matchedText = readText(match);
        var matchedPrimary = optionPrimaryText(match);
        try { match.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (err) { /* abaikan */ }
        try { match.click(); } catch (err) { /* abaikan */ }
        var selected = await waitForRequesterValue(wanted, matchedText, 900);
        if (!selected) {
          ensureCurrent();
          var still = optionsIn(visibleMenus()).find(function (option) {
            return readText(option) === matchedText || optionPrimaryText(option) === matchedPrimary;
          });
          if (still) {
            mousePress(still);
            selected = await waitForRequesterValue(wanted, matchedText, 800);
          }
        }
        if (selected) {
          var shown = requesterDisplay(findRequesterControl() || control);
          setRow(key, label, 'ok', shown && shown !== wanted ? 'Dipilih: "' + shorten(shown, 48) + '".' : 'Dipilih.');
          return 'ok';
        }
        await closeLookupMenu(findRequesterControl() || control, REQUESTER);
        var after = requesterDisplay(findRequesterControl() || control);
        setRow(key, label, 'fail', 'Nilai tidak berubah setelah dipilih (masih "' + shorten(after || '-', 48) + '").');
        return 'failed';
      }

      await closeLookupMenu(findRequesterControl() || control, REQUESTER);
      if (seen.length) {
        var listed = seen.slice(0, 3).map(function (option) { return '"' + shorten(optionPrimaryText(option), 32) + '"'; }).join(', ');
        var more = seen.length > 3 ? ', dll.' : '';
        setRow(key, label, 'fail', 'Requester "' + shorten(wanted, 48) + '" tidak ditemukan. Hasil yang terlihat: ' + listed + more + '.');
      } else {
        setRow(key, label, 'fail', 'Requester "' + shorten(wanted, 48) + '" tidak ditemukan di hasil pencarian Zendesk.');
      }
      return 'failed';
    }

    /* ---------- Subject & Internal Note (dari Detail Cases) ---------- */

    var SUBJECT_SELECTOR = 'input[data-test-id="omni-header-subject"]';
    var CHANNEL_SWITCHER_SELECTOR = 'button[data-test-id="omnichannel-channel-switcher-button"]';
    var LEGACY_NOTE_TAB_SELECTOR = '[data-test-id="internal-note-tab"]';
    var COMPOSER_EDITOR_SELECTOR = 'div[data-test-id="omnicomposer-rich-text-ckeditor"][contenteditable="true"]';
    var INTERNAL_NOTE_RE = /internal\s*note/i;

    function findVisible(selector) {
      var nodes = document.querySelectorAll(selector);
      for (var i = 0; i < nodes.length; i += 1) {
        if (isVisible(nodes[i])) return nodes[i];
      }
      return null;
    }

    async function waitForVisible(selector, timeout) {
      var end = Date.now() + timeout;
      while (true) {
        ensureCurrent();
        var el = findVisible(selector);
        if (el) return el;
        if (Date.now() >= end) return null;
        await sleep(80);
      }
    }

    function escapeHtml(text) {
      return String(text == null ? '' : text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function isInternalNoteMode() {
      var switcher = findVisible(CHANNEL_SWITCHER_SELECTOR);
      if (switcher) {
        var swLabel = clean(switcher.getAttribute('aria-label') || switcher.textContent);
        if (INTERNAL_NOTE_RE.test(swLabel)) return true;
      }
      var editor = findVisible(COMPOSER_EDITOR_SELECTOR);
      if (editor && INTERNAL_NOTE_RE.test(clean(editor.getAttribute('aria-label')))) {
        return true;
      }
      return false;
    }

    async function waitForInternalNoteMode(timeout) {
      var end = Date.now() + timeout;
      while (true) {
        ensureCurrent();
        if (isInternalNoteMode()) return true;
        if (Date.now() >= end) return false;
        await sleep(80);
      }
    }

    function findInternalNoteOption() {
      var itemSelector = '[role="menuitem"], [role="menuitemradio"], [role="option"], [data-garden-id="dropdowns.item"], [data-test-id*="internal-note"], [data-test-id*="internal_note"]';
      var menuSelector = '[role="menu"], [role="listbox"], [data-garden-id="dropdowns.menu"], [data-garden-id="dropdowns.combobox.menu"], [data-test-id*="channel-switcher-menu"]';
      var switcher = findVisible(CHANNEL_SWITCHER_SELECTOR);
      var exact = null;
      var partial = null;

      function consider(item) {
        if (!item || !isVisible(item)) return;
        if (switcher && (item === switcher || switcher.contains(item))) return;
        var hostEl = document.getElementById(HOST_ID);
        if (hostEl && hostEl.contains(item)) return;
        var label = clean(item.getAttribute('aria-label') || item.innerText || item.textContent);
        if (!label) return;
        if (/^internal\s*note$/i.test(label) && !exact) {
          exact = item;
        } else if (INTERNAL_NOTE_RE.test(label) && label.length <= 60 && !partial) {
          partial = item;
        }
      }

      // 1) Cari di dalam menu/listbox/popover yang terbuka (termasuk role="menu").
      var menus = document.querySelectorAll(menuSelector);
      for (var i = 0; i < menus.length; i += 1) {
        if (!isVisible(menus[i])) continue;
        var items = menus[i].querySelectorAll(itemSelector + ', button, li');
        for (var j = 0; j < items.length; j += 1) consider(items[j]);
        if (exact) return exact;
      }
      if (partial) return partial;

      // 2) Cadangan: cari langsung item menu yang baru muncul di dokumen.
      var docItems = document.querySelectorAll(itemSelector);
      for (var k = 0; k < docItems.length; k += 1) consider(docItems[k]);
      return exact || partial;
    }

    async function waitForInternalNoteOption(timeout) {
      var end = Date.now() + timeout;
      while (true) {
        ensureCurrent();
        if (isInternalNoteMode()) return null;
        var opt = findInternalNoteOption();
        if (opt) return opt;
        if (Date.now() >= end) return null;
        await sleep(60);
      }
    }

    async function switchToInternalNote() {
      ensureCurrent();
      if (isInternalNoteMode()) return true;

      var switcher = await waitForVisible(CHANNEL_SWITCHER_SELECTOR, 2500);
      if (switcher) {
        var strategies = ['click', 'mousePress', 'pointerTap', 'keyboard'];
        for (var i = 0; i < strategies.length; i += 1) {
          ensureCurrent();
          if (isInternalNoteMode()) return true;
          var strategy = strategies[i];
          switcher = findVisible(CHANNEL_SWITCHER_SELECTOR) || switcher;

          // Coba dulu apakah opsi "Internal note" sudah terlihat.
          var opt = findInternalNoteOption();
          if (!opt) {
            if (visibleMenus().length) await dismissMenus();
            ensureCurrent();
            switcher = findVisible(CHANNEL_SWITCHER_SELECTOR) || switcher;
            if (strategy === 'click') {
              try { switcher.click(); } catch (err) { /* abaikan */ }
            } else if (strategy === 'mousePress') {
              mousePress(switcher);
            } else if (strategy === 'pointerTap') {
              pointerTap(switcher);
            } else {
              try { switcher.focus({ preventScroll: true }); } catch (err) { /* abaikan */ }
              pressKey(switcher, 'Enter', 'Enter', 13);
            }
            opt = await waitForInternalNoteOption(1400);
            if (isInternalNoteMode()) return true;
          }

          if (!opt) continue;

          try { opt.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (err) { /* abaikan */ }
          try { opt.click(); } catch (err) { /* abaikan */ }
          if (await waitForInternalNoteMode(1500)) return true;

          ensureCurrent();
          opt = findInternalNoteOption();
          if (opt) {
            mousePress(opt);
            if (await waitForInternalNoteMode(1500)) return true;
          }
        }
        if (visibleMenus().length) await dismissMenus();
        return false;
      }

      var legacyTab = findVisible(LEGACY_NOTE_TAB_SELECTOR);
      if (legacyTab) {
        if (legacyTab.getAttribute('aria-selected') !== 'true') {
          mousePress(legacyTab);
          if (await waitForInternalNoteMode(1500)) return true;
          try { legacyTab.click(); } catch (err) { /* abaikan */ }
          return waitForInternalNoteMode(1500);
        }
        return true;
      }

      return false;
    }

    async function fillSubject(key, label, wanted) {
      ensureCurrent();
      setRow(key, label, 'pending', 'Mengisi…');
      await sleep(30);
      ensureCurrent();

      var el = await waitForVisible(SUBJECT_SELECTOR, FIELD_WAIT_MS);
      if (!el) {
        setRow(key, label, 'fail', 'Kolom Subject tidak ditemukan di form.');
        return 'failed';
      }

      var current = trimValue(el.value);
      if (current) {
        if (current === wanted) {
          setRow(key, label, 'ok', 'Sudah sesuai.');
          return 'same';
        }
        setRow(key, label, 'warn', 'Sudah berisi nilai lain: "' + shorten(current, 48) + '" — tidak ditimpa.');
        return 'conflict';
      }

      if (el.disabled || el.readOnly) {
        setRow(key, label, 'fail', 'Field tidak dapat diedit.');
        return 'failed';
      }

      var after = '';
      for (var attempt = 1; attempt <= FIELD_ATTEMPTS; attempt += 1) {
        ensureCurrent();
        el = findVisible(SUBJECT_SELECTOR) || el;
        try {
          el.focus({ preventScroll: true });
          setControlValue(el, wanted);
          el.dispatchEvent(new InputEvent('input', {
            bubbles: true,
            composed: true,
            inputType: 'insertText',
            data: wanted
          }));
          el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
          el.blur();
        } catch (err) {
          if (attempt === FIELD_ATTEMPTS) {
            setRow(key, label, 'fail', 'Gagal mengisi Subject.');
            return 'failed';
          }
          await sleep(120);
          continue;
        }

        await sleep(attempt === 1 ? 100 : 180);
        ensureCurrent();
        var afterEl = findVisible(SUBJECT_SELECTOR);
        after = afterEl ? trimValue(afterEl.value) : trimValue(el.value);
        if (after === wanted) {
          setRow(key, label, 'ok', 'Diisi.');
          return 'ok';
        }
        if (after) break;
      }

      if (!after) {
        setRow(key, label, 'fail', 'Nilai tidak tersimpan setelah diisi.');
      } else {
        setRow(key, label, 'fail', 'Nilai berubah menjadi "' + shorten(after, 48) + '" setelah diisi.');
      }
      return 'failed';
    }

    async function fillInternalNote(key, label, wanted) {
      ensureCurrent();
      setRow(key, label, 'pending', 'Berpindah ke Internal note…');
      await sleep(30);
      ensureCurrent();

      var switched = await switchToInternalNote();
      if (!switched) {
        setRow(key, label, 'fail', 'Tidak dapat berpindah ke mode Internal note (dibatalkan agar tidak menulis ke Public reply).');
        return 'failed';
      }

      setRow(key, label, 'pending', 'Mengisi…');
      var editor = await waitForVisible(COMPOSER_EDITOR_SELECTOR, FIELD_WAIT_MS);
      if (!editor) {
        setRow(key, label, 'fail', 'Editor Internal Note tidak ditemukan di form.');
        return 'failed';
      }

      var existing = clean(editor.innerText || editor.textContent);
      if (existing) {
        if (existing === clean(wanted)) {
          setRow(key, label, 'ok', 'Sudah sesuai.');
          return 'same';
        }
        setRow(key, label, 'warn', 'Sudah berisi teks lain: "' + shorten(existing, 48) + '" — tidak ditimpa.');
        return 'conflict';
      }

      var expected = clean(wanted);
      // 1) Gunakan API CKEditor 5 langsung bila tersedia (paling stabil di Zendesk).
      var ck = editor.ckeditorInstance;
      if (ck && typeof ck.setData === 'function') {
        try {
          ck.setData('<p>' + escapeHtml(wanted) + '</p>');
          await sleep(180);
          ensureCurrent();
          editor = findVisible(COMPOSER_EDITOR_SELECTOR) || editor;
          if (clean(editor.innerText || editor.textContent) === expected) {
            setRow(key, label, 'ok', 'Diisi.');
            return 'ok';
          }
        } catch (err) { /* coba fallback execCommand */ }
      }

      // 2) Fallback: ketik lewat execCommand.
      try {
        editor = findVisible(COMPOSER_EDITOR_SELECTOR) || editor;
        editor.focus({ preventScroll: true });
        document.execCommand('selectAll', false, null);
        document.execCommand('delete', false, null);
        document.execCommand('insertText', false, wanted);
        editor.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          composed: true,
          inputType: 'insertText',
          data: wanted
        }));
        await sleep(180);
        ensureCurrent();
        editor = findVisible(COMPOSER_EDITOR_SELECTOR) || editor;
        var after = clean(editor.innerText || editor.textContent);
        if (after === expected) {
          setRow(key, label, 'ok', 'Diisi.');
          return 'ok';
        }
        setRow(key, label, 'fail', after
          ? 'Isi Internal Note tidak sesuai ("' + shorten(after, 48) + '").'
          : 'Teks tidak tersimpan di editor Internal Note.');
        return 'failed';
      } catch (err) {
        setRow(key, label, 'fail', 'Gagal mengisi Internal Note: ' + (err && err.message ? err.message : err));
        return 'failed';
      }
    }

    async function waitForAutoFields() {
      var end = Date.now() + 4200;
      while (true) {
        ensureCurrent();
        var values = AUTO_FIELDS.map(function (label) {
          var el = findFaux(label);
          return el ? readText(el) : null;
        });
        var allSet = values.every(function (value) { return !!value && value !== '-'; });
        if (allSet || Date.now() >= end) return values;
        await sleep(250);
      }
    }

    function stopWith(message) {
      setBadge('Dihentikan', 'danger');
      setMessage(message);
    }

    async function main() {
      setBadge('Berjalan…', 'running');
      setRow('payload', 'Payload', 'pending', 'Membaca clipboard…');
      await sleep(30);
      ensureCurrent();

      var raw = '';
      var clipboardFailed = false;
      try {
        if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
          throw new Error('Clipboard API tidak tersedia');
        }
        raw = await navigator.clipboard.readText();
      } catch (err) {
        clipboardFailed = true;
      }
      ensureCurrent();

      if (clipboardFailed) {
        setRow('payload', 'Payload', 'pending', 'Menunggu tempel manual…');
        await sleep(20);
        ensureCurrent();
        var pasted = window.prompt(
          'Clipboard tidak dapat dibaca. Tempel payload JSON dari aplikasi Ticket Prep di sini:',
          ''
        );
        ensureCurrent();
        if (pasted === null) {
          setRow('payload', 'Payload', 'fail', 'Dibatalkan — payload tidak tersedia.');
          stopWith('Pengisian dibatalkan karena payload tidak tersedia.');
          return;
        }
        raw = pasted;
      }

      var parsed = parsePayload(raw);
      if (parsed.error) {
        setRow('payload', 'Payload', 'fail', parsed.error);
        stopWith('Payload ditolak. Salin ulang payload dari aplikasi Ticket Prep, lalu jalankan bookmarklet lagi.');
        return;
      }
      var fields = parsed.fields;
      var legacyPayload = fields.schemaVersion === LEGACY_SCHEMA_VERSION;
      var legacyV3Payload = fields.schemaVersion === LEGACY_SCHEMA_V3;
      var payloadNote = 'Valid · schemaVersion ' + SCHEMA_VERSION + '.';
      if (legacyPayload) {
        payloadNote = 'Valid · schemaVersion 2 (lama) — Nama Merchant dan Requester dilewati.';
      } else if (legacyV3Payload) {
        payloadNote = 'Valid · schemaVersion 3 (lama) — Requester diturunkan dari Nama Merchant.';
      }
      setRow('payload', 'Payload', 'ok', payloadNote);
      await sleep(60);
      ensureCurrent();

      setRow('form', 'Form', 'pending', 'Memeriksa…');
      await sleep(30);
      ensureCurrent();
      var formTrigger = await waitForGardenTrigger('Form', FIELD_WAIT_MS);
      if (!formTrigger) {
        setRow('form', 'Form', 'fail', 'Dropdown Form tidak ditemukan.');
        stopWith('Form Zendesk tidak ditemukan. Pastikan halaman New Ticket sudah terbuka penuh, lalu jalankan bookmarklet lagi.');
        return;
      }
      var formName = readText(formTrigger);
      // Saat halaman baru selesai dimuat, teks Form bisa masih kosong sejenak.
      if (!formName) {
        var formEnd = Date.now() + 1500;
        while (!formName && Date.now() < formEnd) {
          ensureCurrent();
          await sleep(80);
          formName = readText(findGardenTrigger('Form') || formTrigger);
        }
      }
      if (formName !== FORM_NAME) {
        setRow('form', 'Form', 'fail', 'Terbaca: "' + shorten(formName || '(kosong)', 58) + '".');
        stopWith('Form yang terbuka bukan ' + FORM_NAME + '. Bookmarklet dihentikan agar tidak mengisi form yang salah; pilih form tersebut lalu jalankan lagi.');
        return;
      }
      setRow('form', 'Form', 'ok', FORM_NAME + '.');

      if (fields.privyId) {
        await fillText('privyId', 'PrivyID', fields.privyId);
      } else {
        setRow('privyId', 'PrivyID', 'skip', 'Tidak diisi (opsional).');
      }
      if (fields.nik) {
        await fillText('nik', 'NIK/Passport', fields.nik);
      } else {
        setRow('nik', 'NIK/Passport', 'skip', 'Tidak diisi (opsional).');
      }
      if (fields.phone) {
        await fillText('phone', 'Nomor HP', fields.phone);
      } else {
        setRow('phone', 'Nomor HP', 'skip', 'Tidak diisi (opsional).');
      }
      if (fields.email) {
        await fillText('email', 'Email', fields.email);
      } else {
        setRow('email', 'Email', 'skip', 'Tidak diisi (opsional).');
      }

      if (fields.merchant) {
        await fillMerchant('merchant', 'Nama Merchant', fields.merchant);
      } else {
        setRow('merchant', 'Nama Merchant', 'skip', 'Tidak diisi (payload versi lama).');
      }

      if (fields.requester) {
        await fillRequester('requester', 'Requester', fields.requester);
      } else {
        setRow('requester', 'Requester', 'skip', 'Tidak diisi (payload versi lama).');
      }

      await setFaux('caseOrigin', 'Case Origin', fields.caseOrigin, { openTimeout: 1800 });
      await setFaux('outbound', 'Outbound Ticket', OUTBOUND_LOCK, { allowOverwrite: true, openTimeout: 1800 });
      var detailState = await setFaux('detailCases', 'Detail Cases', fields.detailCases, { openTimeout: 2600 });

      if (detailState === 'ok' || detailState === 'same') {
        await fillSubject('subject', 'Subject', fields.detailCases);
        await fillInternalNote('internal-note', 'Internal Note', fields.detailCases);
        AUTO_FIELDS.forEach(function (label) {
          setRow('auto:' + label, label, 'pending', 'Menunggu Zendesk…');
        });
        await sleep(250);
        var autoValues = await waitForAutoFields();
        ensureCurrent();
        AUTO_FIELDS.forEach(function (label, index) {
          var value = autoValues[index];
          if (value === null) {
            setRow('auto:' + label, label, 'fail', 'Field tidak ditemukan di form.');
          } else if (!value || value === '-') {
            setRow('auto:' + label, label, 'warn', 'Masih "-" — tidak diisi otomatis oleh Zendesk.');
          } else {
            setRow('auto:' + label, label, 'ok', value + '.');
          }
        });
      } else {
        setRow('subject', 'Subject', 'skip', 'Dilewati karena Detail Cases tidak dipilih oleh bookmarklet.');
        setRow('internal-note', 'Internal Note', 'skip', 'Dilewati karena Detail Cases tidak dipilih oleh bookmarklet.');
        AUTO_FIELDS.forEach(function (label) {
          setRow('auto:' + label, label, 'skip', 'Tidak diperiksa karena Detail Cases tidak dipilih oleh bookmarklet.');
        });
      }

      var allRows = Array.from(rows.values());
      var hasFail = allRows.some(function (row) { return row.state === 'fail'; });
      var hasWarn = allRows.some(function (row) { return row.state === 'warn'; });
      if (hasFail) {
        setBadge('Perlu diperiksa', 'danger');
        setMessage('Ada langkah yang gagal atau field tidak ditemukan. Periksa baris bertanda merah sebelum melanjutkan.');
      } else if (hasWarn) {
        setBadge('Selesai dengan catatan', 'warn');
      } else {
        setBadge('Selesai', 'ok');
      }
    }

    try {
      await main();
    } catch (err) {
      if (err === ABORT) return;
      console.error('[Ticket Prep]', err);
      if (isCurrent()) {
        stopWith('Terjadi kesalahan tak terduga saat mengisi tiket. Periksa form sebelum melanjutkan.');
      }
    }
  };


/* eslint-disable */
/* Register invoice: raise a provider's invoice into AIMS and follow it to payment.

   The same file runs in every TrustLab application (TAMS, TAMS IT, MiRoute,
   QTQMS, TrustComply, Trust People, TruSpace). It keeps nothing itself: the
   providers, purchase orders and the list all come from AIMS through the
   application's own server.

     RegisterInvoice.mount(element, {
       base:    '/register-invoice/api',    // masters, pos, list, submit, file
       app:     'TAMS',                     // shown in the text
       headers: function () { return {'X-CSRF-TOKEN': '...'}; },
       canSubmit: true,                     // false: the list only
       canDelete: false,                    // true for administrators; the server checks it again
       accent:  '#0f766e'
     })  ->  { destroy: function () {} }
*/
(function (root) {
  'use strict';

  /* ------------------------------------------------------------- helpers */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function r2(n) { return Math.round((+n || 0) * 100) / 100; }
  function inr(n) { return '\u20b9' + r2(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }); }
  function iso(d) { return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function day(s) { var d = new Date(String(s).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? null : d; }
  function today() { return iso(new Date()); }
  function addMonths(s, n) {
    var d = day(s); if (!d) return '';
    var dd = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n);
    d.setDate(Math.min(dd, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return iso(d);
  }
  function plusDays(s, n) { var d = day(s); if (!d) return ''; d.setDate(d.getDate() + (+n || 0)); return iso(d); }
  function fmtD(s) {
    var d = s && day(s);
    return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '\u2014';
  }
  function fmtT(s) {
    var d = s ? new Date(s) : null;
    return d && !isNaN(d) ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  }
  function size(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function newId() {
    if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID();
    var s = ''; for (var i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16); return s;
  }
  function uniq(list) { return list.filter(function (x, i) { return x && list.indexOf(x) === i; }); }

  var ICON = {
    invoice: '<path d="M6 3h9l4 4v14l-2.5-1.6L14 21l-2-1.6L10 21l-2.5-1.6L5 21V4a1 1 0 0 1 1-1z"/><path d="M9 9h6M9 13h6"/>',
    building: '<path d="M4 21V5l8-3v19M12 9l8 3v9M2 21h20M8 8v.01M8 12v.01M8 16v.01M16 15v.01M16 18v.01"/>',
    cart: '<path d="M3 4h2l2.4 11h10.2L20 7H6"/><circle cx="9" cy="19.5" r="1.3"/><circle cx="16.5" cy="19.5" r="1.3"/>',
    tool: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5L3.5 17.2a2 2 0 1 0 3.3 3.3l5.7-5.7a4 4 0 0 0 5-5.3l-2.7 2.7-2.5-.5-.5-2.5z"/>',
    clip: '<path d="M20 11.5 12 19.5a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.8 17a1.7 1.7 0 0 1-2.4-2.4l7.6-7.6"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-3"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6v.01M4 12v.01M4 18v.01"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.8 12.2a1.4 1.4 0 0 0 1.4 1.3h6.6a1.4 1.4 0 0 0 1.4-1.3L17.5 7M10.2 11v5.5M13.8 11v5.5"/>',
    alert: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.3-4L3 9.5M3 4v5.5h5.5M4 13a8 8 0 0 0 14.3 4l2.7-2.5M21 20v-5.5h-5.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    send: '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>',
    wallet: '<path d="M4 7h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12v3M16 13.5h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    percent: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0l-3.5 3.5a4 4 0 0 0 5.7 5.7l1.5-1.5"/>',
    shield: '<path d="M12 3 4.5 6v5.5c0 4.5 3 8 7.5 9.5 4.5-1.5 7.5-5 7.5-9.5V6z"/><path d="m9 12 2.2 2.2L15 10.5"/>'
  };
  function icon(n, cls) {
    return '<svg width="18" height="18" class="ri-i ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" '
      + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[n] + '</svg>';
  }

  var STEPS = [
    { k: 1, t: 'In AIMS', i: 'invoice' }, { k: 2, t: 'SRN raised', i: 'clock' }, { k: 3, t: 'Approved', i: 'shield' },
    { k: 4, t: 'LedgerTrace', i: 'send' }, { k: 5, t: 'Paid', i: 'wallet' }];
  var PAGE = 100;

  /* =============================================================== mount */
  function mount(el, cfg) {
    cfg = cfg || {};
    var base = String(cfg.base || '').replace(/\/$/, ''), app = cfg.app || 'this application';
    var dead = false, M = null, masterError = '', ROWS = [], TOTAL = 0, listState = 'load', listError = '';
    var filter = '', query = '', searchTimer = null, listSeq = 0;
    var F = null, FILES = [], PROOFS = [], INV = [], CUR = 0, READS = new Map(), reading = Promise.resolve(), POS = [], posState = '', posSeq = 0, busy = false, opener = null;

    el.innerHTML = '<div class="rinv"><div class="ri-view"></div><div class="ri-layer"></div>'
      + '<div class="ri-toasts" role="status" aria-live="polite"></div></div>';
    var box = el.firstChild, view = box.querySelector('.ri-view'), layer = box.querySelector('.ri-layer'),
      toasts = box.querySelector('.ri-toasts');
    if (cfg.accent) box.style.setProperty('--ri-accent', cfg.accent);
    function q(s) { return view.querySelector(s); }
    function f(name) { return view.querySelector('[data-f="' + name + '"]'); }

    /* the host page may be dark: follow whatever is painted behind the module */
    function theme() {
      for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
        var c = (getComputedStyle(n).backgroundColor.match(/[\d.]+/g) || []).map(Number);
        if (c.length >= 3 && (c.length < 4 || c[3] > 0.5)) {
          box.classList.toggle('ri-dark', (c[0] * 299 + c[1] * 587 + c[2] * 114) / 1000 < 110); return;
        }
      }
      box.classList.remove('ri-dark');
    }
    theme();
    var watch = new MutationObserver(function () { setTimeout(theme, 60); setTimeout(theme, 450); });
    [document.documentElement, document.body].forEach(function (n) {
      watch.observe(n, { attributes: true, attributeFilter: ['class', 'data-theme', 'data-bs-theme', 'data-mode', 'style'] }); });

    /* ------------------------------------------------------------ server */
    function words(status, body) {
      if (body && body.error) return body.error;
      if (body && body.message && status === 422) return body.message;
      if (status === 401 || status === 419) return 'Your session has ended. Sign in again, then retry';
      if (status === 403) return 'Your account does not have access to this';
      if (status === 413) return 'The files are larger than this server accepts. Attach smaller files';
      return status ? 'The server answered with an error (HTTP ' + status + ')' : 'The server could not be reached. Check your connection';
    }
    function headers() { return Object.assign({ Accept: 'application/json' }, (cfg.headers && cfg.headers()) || {}); }
    /* the host may need to renew the sign-in first */
    function ready() { return Promise.resolve(cfg.ready && cfg.ready()).catch(function () {}); }
    function get(path, params) {
      var qs = Object.keys(params || {}).filter(function (k) { return params[k] !== '' && params[k] != null; })
        .map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
      return ready().then(function () { return fetch(base + '/' + path + (qs ? '?' + qs : ''), { headers: headers(), credentials: 'same-origin' }); })
        .catch(function () { throw new Error(words(0)); })
        .then(function (r) {
          return r.json().catch(function () { return null; }).then(function (b) {
            if (!r.ok || !b || b.ok === false) throw new Error(words(r.ok && !b ? 500 : r.status, b));
            return b;
          });
        });
    }

    function toast(text, tone) {
      if (dead) return;
      var t = document.createElement('div');
      t.className = 'ri-toast ' + (tone || 'info');
      t.innerHTML = icon(tone === 'fail' ? 'alert' : tone === 'pass' ? 'check' : 'info') + '<span>' + esc(text) + '</span>';
      toasts.appendChild(t);
      setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 260); }, 5200);
    }

    /* ------------------------------------------------------------ layers */
    function openLayer(html, cls) {
      opener = opener || document.activeElement;
      layer.innerHTML = '<div class="ri-shade ' + cls + '">' + html + '</div>';
      layer.firstChild.addEventListener('mousedown', function (e) { if (e.target === this) closeLayer(); });
      var first = layer.querySelector('[data-first]') || layer.querySelector('button');
      if (first) first.focus();
    }
    function closeLayer() {
      var url = layer.getAttribute('data-url'); if (url) { URL.revokeObjectURL(url); layer.removeAttribute('data-url'); }
      layer.innerHTML = '';
      if (opener && opener.focus && document.contains(opener)) opener.focus();
      opener = null;
    }
    function onKey(e) {
      if (e.key === 'Escape' && !layer.firstChild) { var pk = view.querySelector('.ri-pick-b[aria-expanded="true"]'); if (pk) { e.stopPropagation(); openPick(null); pk.focus(); } return; }
      if (!layer.firstChild) return;
      if (e.key === 'Escape') { e.stopPropagation(); closeLayer(); return; }
      if (e.key !== 'Tab') return;
      var can = layer.querySelectorAll('button:not([disabled]),a[href],iframe'); if (!can.length) return;
      var a = can[0], z = can[can.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
    document.addEventListener('keydown', onKey, true);
    function alertBox(title, body, tone) {
      openLayer('<div class="ri-dialog ' + (tone || 'fail') + '" role="alertdialog" aria-modal="true" aria-label="' + esc(title) + '">'
        + '<div class="ri-dialog-i">' + icon('alert') + '</div><h3>' + esc(title) + '</h3><div class="ri-dialog-b">' + body + '</div>'
        + '<button type="button" class="ri-btn primary" data-act="close" data-first>OK</button></div>', 'center');
    }

    /* ============================================================== list */
    function loadList(more) {
      var seq = ++listSeq;
      if (!more) { listState = 'load'; drawRows(); }
      return get('list', { offset: more ? ROWS.length : 0, limit: PAGE, q: query }).then(function (b) {
        if (dead || seq !== listSeq) return;
        ROWS = more ? ROWS.concat(b.rows || []) : (b.rows || []);
        TOTAL = b.total || ROWS.length; listState = 'ok'; drawRows();
      }).catch(function (err) {
        if (dead || seq !== listSeq) return;
        if (more) { toast(err.message, 'fail'); drawRows(); return; }
        listState = 'fail'; listError = err.message; drawRows();
      });
    }
    function chip(r) {
      return '<span class="ri-chip ' + esc(r.tone || 'neutral') + '"><i></i>' + esc(r.stage || r.status) + '</span>';
    }
    function track(r) {
      var bad = r.step === 0;
      return '<span class="ri-track' + (bad ? ' bad' : '') + '" title="' + (bad ? 'Rejected' : 'Step ' + r.step + ' of 5') + '">'
        + STEPS.map(function (s) { return '<b class="' + (bad ? '' : r.step > s.k || r.step === 5 ? 'on' : r.step === s.k ? 'on now' : '') + '"></b>'; }).join('') + '</span>';
    }
    function showList() {
      if (F && F.sent.length) M = null;                       /* the services have moved on */
      F = null;
      view.innerHTML = '<header class="ri-head"><div class="ri-logo">' + icon('invoice') + '<span>' + icon('send') + '</span></div>'
        + '<div class="ri-head-t"><h1>Register invoice</h1><p>Invoices registered in ' + esc(app)
        + ' go to AIMS, where procurement approves them and sends them for payment.</p></div>'
        + '<div class="ri-head-a"><button type="button" class="ri-btn" data-act="reload" title="Get the latest status">' + icon('refresh') + '<span>Refresh</span></button>'
        + (cfg.canSubmit === false ? '' : '<button type="button" class="ri-btn primary" data-act="new">' + icon('plus') + '<span>New invoice</span></button>') + '</div>'
        + '<div class="ri-tabs" role="group" aria-label="Filter by stage"></div></header>'
        + '<div class="ri-bar"><h2 class="ri-now-h"></h2>'
        + '<label class="ri-search">' + icon('search') + '<input type="search" data-act="search" aria-label="Search invoices" placeholder="Invoice, provider, PO or SO number" value="' + esc(query) + '"></label></div>'
        + '<div class="ri-list"></div>';
      drawRows();
    }
    function drawRows() {
      var list = q('.ri-list'), tabs = q('.ri-tabs'); if (!list) return;
      var count = {}; ROWS.forEach(function (r) { count[r.step] = (count[r.step] || 0) + 1; });
      var stages = [['', 'All', ROWS.length, 'list']].concat(STEPS.map(function (s) { return [s.k, s.t, count[s.k] || 0, s.i, 'step']; }), [[0, 'Rejected', count[0] || 0, 'x', 'no']]);
      q('.ri-now-h').textContent = filter === '' ? 'All invoices' : stages.filter(function (t) { return String(t[0]) === String(filter); })[0][1];
      tabs.innerHTML = stages.map(function (t) {
          return '<button type="button" data-tab="' + t[0] + '" class="' + (t[4] || '') + (t[2] ? ' has' : '') + (String(filter) === String(t[0]) ? ' on' : '') + '" aria-pressed="' + (String(filter) === String(t[0])) + '">'
            + '<span class="ri-dot">' + icon(t[3]) + '<em>' + t[2] + '</em></span><span>' + esc(t[1]) + '</span></button>'; }).join('');
      if (listState === 'load') {
        list.innerHTML = '<div class="ri-card ri-skel" aria-label="Loading">' + new Array(7).join('<div><i></i><i></i><i></i><i></i></div>') + '</div>'; return;
      }
      if (listState === 'fail') {
        list.innerHTML = '<div class="ri-card ri-empty fail">' + icon('alert') + '<h3>The list could not be loaded</h3><p>' + esc(listError)
          + '.</p><button type="button" class="ri-btn" data-act="reload">' + icon('refresh') + '<span>Try again</span></button></div>'; return;
      }
      var rows = ROWS.filter(function (r) { return filter === '' || String(r.step) === String(filter); });
      if (!rows.length) {
        var none = !ROWS.length && !query;
        list.innerHTML = '<div class="ri-card ri-empty">' + icon('invoice') + '<h3>' + (none ? 'No invoices registered yet' : 'Nothing matches') + '</h3><p>'
          + (none ? 'Register the first one and follow it here until it is paid.' : 'Try another stage or search.') + '</p>'
          + (none && cfg.canSubmit !== false ? '<button type="button" class="ri-btn primary" data-act="new">' + icon('plus') + '<span>New invoice</span></button>' : '') + '</div>'; return;
      }
      list.innerHTML = '<div class="ri-card ri-wrap"><table class="ri-table"><thead><tr><th>Invoice</th><th>Provider</th><th>Purchase order</th>'
        + '<th class="n">Amount</th><th>For</th><th>Created</th><th>AIMS number</th><th>Status</th><th><span class="ri-sr">Open</span></th></tr></thead><tbody>'
        + rows.map(function (r, i) {
          var clip = (r.docs || [])[0];
          return '<tr style="--d:' + Math.min(i, 14) * 28 + 'ms" data-row="' + esc(r.no) + '">'
            + '<td data-l="Invoice"><span class="ri-inv"><strong>' + esc(r.invNo || '\u2014') + '</strong>' + (clip ? '<button type="button" class="ri-clip" data-file="' + esc(clip.key) + '" data-name="' + esc(clip.name)
              + '" title="Open ' + esc(clip.name) + '" aria-label="Open ' + esc(clip.name) + '">' + icon('clip') + (r.docs.length > 1 ? r.docs.length : '') + '</button>' : '')
              + '</span><small>' + fmtD(r.invDate) + '</small>' + (r.selfPaid ? '<span class="ri-self" title="Paid from their own money">' + icon('wallet') + 'Paid by ' + esc(r.paidBy) + '</span>' : '') + '</td>'
            + '<td data-l="Provider"><strong>' + esc(r.provider) + '</strong><small>' + esc([r.head, r.itemName].filter(Boolean).join(' \u00b7 ')) + '</small></td>'
            + '<td data-l="Purchase order">' + (r.po ? '<span class="ri-mono">' + r.po.split(', ').map(esc).join('<br>') + '</span>' : '<span class="ri-dim">\u2014</span>') + '</td>'
            + '<td data-l="Amount" class="n"><strong>' + inr(r.net) + '</strong><small>' + (r.tax ? 'incl. ' + inr(r.tax) + ' GST' : 'no GST') + '</small></td>'
            + '<td data-l="For">' + esc(r.scope === 'Branch' ? r.branch || '\u2014' : 'Company-wide') + '<small>' + esc(r.dept || '') + '</small></td>'
            + '<td data-l="Created">' + fmtD(r.createdAt) + ' <span class="ri-dim">' + fmtT(r.createdAt) + '</span><small>' + esc(r.by) + '</small></td>'
            + '<td data-l="AIMS number"><span class="ri-mono">' + esc(r.no) + '</span><small class="ri-mono">' + esc(r.srn ? r.srn.no : '') + '</small></td>'
            + '<td data-l="Status">' + chip(r) + track(r) + (r.reason ? '<small class="ri-why">' + esc(r.reason) + '</small>' : '') + '</td>'
            + '<td class="ri-open"><div class="ri-acts"><button type="button" class="ri-icon" data-open="' + esc(r.no) + '" title="Details" aria-label="Details of invoice ' + esc(r.invNo) + '">' + icon('eye') + '</button>'
              + (cfg.canDelete ? '<button type="button" class="ri-icon del" data-del="' + esc(r.no) + '" title="Delete" aria-label="Delete invoice ' + esc(r.invNo) + '">' + icon('trash') + '</button>' : '') + '</div></td></tr>';
        }).join('') + '</tbody></table></div>'
        + '<div class="ri-foot"><span>' + rows.length + ' shown' + (TOTAL > ROWS.length ? ', ' + ROWS.length + ' of ' + TOTAL + ' loaded' : '') + '</span>'
        + (TOTAL > ROWS.length ? '<button type="button" class="ri-btn" data-act="more">Load more</button>' : '') + '</div>';
    }

    /* ----------------------------------------------------------- details */
    function openRow(no) {
      var r = ROWS.filter(function (x) { return x.no === no; })[0]; if (!r) return;
      var lt = r.lt || {}, srn = r.srn || {}, bad = r.step === 0;
      var at = [
        ['Registered in ' + app, fmtD(r.createdAt) + ' ' + fmtT(r.createdAt) + ' \u00b7 ' + r.by + ' \u00b7 ' + r.no],
        ['SRN raised', srn.no ? srn.no : 'Procurement raises it from the AIMS service order list'],
        ['Approved by procurement', r.step >= 3 ? 'Booked in AIMS' : 'One approval in AIMS'],
        ['In LedgerTrace', lt.invoice ? lt.invoice + (lt.stage_name || lt.payment_status ? ' \u00b7 ' + (lt.stage_name || lt.payment_status) : '') : 'Sent by procurement after approval'],
        ['Paid', lt.paid ? [fmtD(lt.paid_date), lt.utr || lt.txn_id ? 'UTR ' + (lt.utr || lt.txn_id) : ''].filter(Boolean).join(' \u00b7 ') : 'Paid from LedgerTrace']];
      var rows = [['Already paid by', r.selfPaid ? r.paidBy + ' (own money, to be paid back)' : ''], ['Invoice date', fmtD(r.invDate)], ['Payment due', fmtD(r.dueDate)], ['Billing period', r.period], ['Purchase order', (r.pos || []).length > 1 ? r.pos.map(function (p) { return p.no + ' (' + inr(p.amount) + ')'; }).join(', ') : r.po],
        ['Expense head', r.head], ['Item', r.itemName], ['Service in AIMS', (r.lines || []).length > 1 ? r.lines.map(function (l) { return l.name + ' ' + l.svc + ' (' + inr(l.net) + ')'; }).join(', ') : r.service], ['Department', r.dept],
        ['For', r.scope === 'Branch' ? r.branch : 'Company-wide'], ['Delivery / service location', r.deliveryLoc], ['GSTIN', r.gstin],
        ['GL account', r.glCode], ['SAC code', r.sac], ['Note', r.note]].filter(function (x) { return x[1] && x[1] !== '\u2014'; });
      openLayer('<aside class="ri-drawer" role="dialog" aria-modal="true" aria-label="Invoice ' + esc(r.invNo) + '"><header><div><small>' + esc(r.provider) + '</small><h2>' + esc(r.invNo || r.no) + '</h2></div>'
        + '<button type="button" class="ri-icon" data-act="close" data-first aria-label="Close">' + icon('x') + '</button></header><div class="ri-drawer-b">'
        + '<div class="ri-total"><div><small>Invoice total</small><b>' + inr(r.net) + '</b></div><div><small>GST</small>' + inr(r.tax) + '</div><div><small>TDS</small>' + inr(r.tds) + '</div><div><small>Payable</small>' + inr(r.payable) + '</div></div>'
        + '<div class="ri-now">' + chip(r) + (r.reason ? '<p>' + esc(r.reason) + '</p>' : '') + (r.ltError ? '<p>' + esc(r.ltError) + '</p>' : '') + '</div>'
        + '<ol class="ri-time">' + STEPS.map(function (s, i) {
          var st = bad ? (i === 0 ? 'done' : 'off') : r.step > s.k || r.step === 5 ? 'done' : r.step === s.k ? 'done last' : 'off';
          return '<li class="' + st + '" style="--d:' + i * 70 + 'ms"><span>' + icon(st === 'off' ? s.i : 'check') + '</span><div><b>' + esc(at[i][0]) + '</b><small>' + esc(at[i][1]) + '</small></div></li>';
        }).join('') + (bad ? '<li class="fail"><span>' + icon('x') + '</span><div><b>Rejected</b><small>' + esc(r.reason || (lt.rejected && lt.rejected.reason) || 'No reason given') + '</small></div></li>' : '') + '</ol>'
        + '<h4>Files</h4><div class="ri-docs">' + ((r.docs || []).map(function (d) {
          return '<button type="button" data-file="' + esc(d.key) + '" data-name="' + esc(d.name) + '">' + icon('clip') + '<span>' + esc(d.name) + '</span><small>' + (d.label === 'Payment proof' ? 'Payment proof \u00b7 ' : '') + esc(d.size) + '</small></button>'; }).join('') || '<p class="ri-dim">No files</p>') + '</div>'
        + '<h4>Details</h4><dl>' + rows.map(function (x) { return '<div><dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('') + '</dl></div>'
        + (cfg.canDelete ? '<footer><button type="button" class="ri-btn danger" data-del="' + esc(r.no) + '">' + icon('trash') + '<span>Delete invoice</span></button></footer>' : '') + '</aside>', 'side');
    }

    /* ------------------------------------------------- delete (administrators) */
    function askDelete(no) {
      var r = ROWS.filter(function (x) { return x.no === no; })[0]; if (!r || busy) return;
      var name = '<b>' + esc(r.invNo || r.no) + '</b> of ' + esc(r.provider);
      if (r.step >= 4) {
        alertBox('This invoice cannot be deleted', '<p>' + name + (r.step === 5 ? ' has been paid in LedgerTrace.' : ' is in LedgerTrace. Accounts must reject it there first; then it can be deleted here.') + '</p>'); return;
      }
      openLayer('<div class="ri-dialog fail" role="alertdialog" aria-modal="true" aria-label="Delete this invoice?"><div class="ri-dialog-i">' + icon('trash') + '</div><h3>Delete this invoice?</h3>'
        + '<div class="ri-dialog-b"><p>' + name + ', ' + inr(r.net) + '. It leaves this list and AIMS stops processing <span class="ri-nb">' + esc(r.no) + '</span>' + (r.srn && r.step >= 2 ? ' and <span class="ri-nb">' + esc(r.srn.no) + '</span>' : '') + '.'
        + (r.po && r.step ? ((r.pos || []).length > 1 ? r.pos : [{ no: r.po, amount: r.net }]).map(function (p) { return ' ' + inr(p.amount) + ' goes back to <span class="ri-nb">' + esc(p.no) + '</span>.'; }).join('') : '') + ' This cannot be undone.</p><p class="ri-dialog-e" role="alert" hidden></p></div>'
        + '<div class="ri-dialog-a"><button type="button" class="ri-btn" data-act="close" data-first>Keep it</button><button type="button" class="ri-btn danger solid" data-drop="' + esc(r.no) + '">' + icon('trash') + '<span>Delete</span></button></div></div>', 'center');
    }
    function drop(no, btn) {
      if (busy) return;
      busy = true; btn.disabled = true; btn.querySelector('span').textContent = 'Deleting\u2026';
      var line = layer.querySelector('.ri-dialog-e'); line.hidden = true;
      ready().then(function () {
        return fetch(base + '/delete', { method: 'POST', credentials: 'same-origin', headers: Object.assign(headers(), { 'Content-Type': 'application/json' }), body: JSON.stringify({ no: no }) });
      }).catch(function () { throw new Error(words(0)); }).then(function (res) {
        return res.json().catch(function () { return null; }).then(function (b) {
          if (!res.ok || !b || b.ok === false) throw new Error(words(res.ok && !b ? 500 : res.status, b)); });
      }).then(function () {
        busy = false; if (dead) return;
        if (document.contains(btn)) closeLayer();
        var row = [].filter.call(view.querySelectorAll('[data-row]'), function (x) { return x.getAttribute('data-row') === no; })[0];
        if (row) row.classList.add('gone');
        toast('Invoice deleted', 'pass');
        setTimeout(function () {
          if (dead) return;
          ROWS = ROWS.filter(function (x) { return x.no !== no; }); TOTAL = Math.max(ROWS.length, TOTAL - 1); drawRows();
        }, row ? 280 : 0);
      }).catch(function (err) {
        busy = false; if (dead) return;
        if (!document.contains(btn)) { toast(err.message, 'fail'); return; }
        btn.disabled = false; btn.querySelector('span').textContent = 'Delete';
        line.textContent = err.message.replace(/\.?$/, '.'); line.hidden = false;
      });
    }
    function openFile(key, name) {
      var wasOpen = !!layer.firstChild;
      if (!wasOpen) opener = document.activeElement;
      openLayer('<div class="ri-viewer" role="dialog" aria-modal="true" aria-label="' + esc(name) + '"><header><b>' + esc(name) + '</b><span></span>'
        + '<button type="button" class="ri-icon" data-act="close" data-first aria-label="Close">' + icon('x') + '</button></header><div class="ri-viewer-b"><span class="ri-spin"></span></div></div>', 'center');
      var body = layer.querySelector('.ri-viewer-b'), slot = layer.querySelector('header span');
      ready().then(function () { return fetch(base + '/file?key=' + encodeURIComponent(key), { headers: Object.assign(headers(), { Accept: '*/*' }), credentials: 'same-origin' }); })
        .then(function (r) {
          if (!r.ok) return r.json().catch(function () { return null; }).then(function (b) { throw new Error(words(r.status, b)); });
          return r.blob();
        }).then(function (blob) {
          if (dead || !document.contains(body)) return;
          var url = URL.createObjectURL(blob); layer.setAttribute('data-url', url);
          body.innerHTML = /^image\//.test(blob.type) ? '<img alt="' + esc(name) + '">' : '<iframe title="' + esc(name) + '"></iframe>';
          body.firstChild.src = url;
          slot.innerHTML = '<a class="ri-btn" download="' + esc(name) + '" href="' + url + '">Download</a>';
        }).catch(function (err) {
          if (document.contains(body)) body.innerHTML = '<div class="ri-empty fail">' + icon('alert') + '<h3>The file could not be opened</h3><p>' + esc(err.message || words(0)) + '.</p></div>';
        });
    }

    /* ============================================================== form */
    function blankForm() {
      return { id: '', sent: [], made: '', mode: '', svc: null, svcs: [], fresh: false, self: false, line: {}, provider: '', pos: [], share: {}, touched: {}, v: {
        invNo: '', invDate: '', dueDate: '', note: '', periodFrom: today(), periodTo: '', qty: '1', amount: '', tax: '',
        type: 'Bill', head: '', itemName: '', dept: '', scope: 'Branch', branch: '', deliveryLoc: '', payMode: 'Arrears', payDays: '0',
        cycle: 'Monthly', cycleN: '1', stdQty: '1', stdRate: '', stdTaxPct: '0', escPct: '', escNext: '', escEvery: '12',
        glCode: '', sac: '', gstin: '', tdsRate: '0', tdsSection: '', taxType: 'No GST' } };
    }
    /* ---- the invoices being entered. They share the provider, the services, the purchase orders and the terms; each has
       its own of these. F.v, F.touched, F.line, F.share, FILES and PROOFS are always those of invoice CUR. */
    var OWN = ['invNo', 'invDate', 'dueDate', 'note', 'periodFrom', 'periodTo', 'qty', 'amount', 'tax', 'stdQty', 'stdRate', 'stdTaxPct'], MOST = 20;
    function blankInv(like) {
      var b = blankForm().v, x = { id: newId(), v: {}, touched: {}, line: {}, share: {}, files: [], proofs: [], read: null, rate: '' };
      OWN.forEach(function (k) { x.v[k] = b[k]; });
      if (like) {
        ['periodFrom', 'periodTo', 'stdTaxPct'].forEach(function (k) { x.v[k] = like.v[k]; });
        if (like.touched.periodTo) x.touched.periodTo = true;
        F.svcs.forEach(function (s) { x.line[s.no] = { amount: '', tax: '' }; });
      }
      return x;
    }
    function hold() {
      var x = INV[CUR]; if (!x) return;
      OWN.forEach(function (k) { x.v[k] = F.v[k]; });
      x.touched = F.touched; x.line = F.line; x.share = F.share; x.files = FILES; x.proofs = PROOFS;
    }
    function load(i) {
      var x = INV[CUR = i]; F.id = x.id;
      OWN.forEach(function (k) { F.v[k] = x.v[k]; });
      F.touched = x.touched; F.line = x.line; F.share = x.share; FILES = x.files; PROOFS = x.proofs;
    }
    /* run fn as if invoice i were the one on the screen */
    function at(i, fn) {
      var was = CUR; if (i === was) return fn();
      hold(); load(i); try { return fn(); } finally { hold(); load(was); }
    }
    function each(fn) { return INV.map(function (x, i) { return at(i, function () { return fn(x, i); }); }); }
    function label(i) { var n = at(i, function () { return F.v.invNo.trim(); }); return 'Invoice ' + (i + 1) + (n ? ' (' + n + ')' : ''); }
    /* let the field being typed in finish while its own invoice is still the one on the screen */
    function settle() { var a = document.activeElement; if (a && view.contains(a)) a.blur(); }
    function goTo(i, focus) {
      if (busy || !INV[i]) return;
      settle();
      hold(); load(i); drawRest(); recalc();
      if (focus) { var t = q('.ri-invs [data-inv="' + i + '"]'); if (t) { t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }
    }
    function room() { if (INV.length < MOST) return true; toast('At most ' + MOST + ' invoices at a time. Register these first', 'fail'); return false; }
    function addInv() {
      if (!room()) return;
      settle(); hold(); INV.push(blankInv(INV[CUR])); goTo(INV.length - 1);
      var i = q('[data-field="files"]'); i.scrollIntoView({ block: 'center', behavior: 'smooth' }); i.querySelector('input').focus({ preventScroll: true });
    }
    function dropInv(i) {
      if (busy || INV.length < 2) return;
      settle(); hold(); INV.splice(i, 1); load(CUR > i || CUR >= INV.length ? CUR - 1 : CUR); drawRest(); recalc();
    }
    /* several bills at once: an invoice for each file */
    function addBills(list) {
      var first = -1;
      settle(); hold();
      [].forEach.call(list || [], function (x) {
        if (why(x)) return toast(why(x), 'fail');
        var i = -1; INV.forEach(function (y, k) { if (i < 0 && !y.files.length && !y.v.invNo.trim()) i = k; });
        if (i < 0) { if (!room()) return; INV.push(blankInv(INV[CUR])); i = INV.length - 1; }
        INV[i].files.push(x); warnTwice(x); readBill(INV[i], x); if (first < 0) first = i;
      });
      if (first >= 0) { load(CUR); goTo(first, true); }
    }
    function opts(list, cur, blank) {
      return (blank ? '<option value="">' + esc(blank) + '</option>' : '') + (list || []).map(function (o) {
        var v = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : o;
        return '<option value="' + esc(v) + '"' + (String(v) === String(cur) ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('');
    }
    /* one field: {n: name, l: label, t: type, o: options, b: blank option, req, w: width, h: hint, p: placeholder, max, mode} */
    function field(o) {
      var id = 'ri-' + o.n, v = F.v[o.n] == null ? '' : F.v[o.n];
      var c = o.o ? '<select id="' + id + '" data-f="' + o.n + '">' + opts(o.o, v, o.b) + '</select>'
        : '<input id="' + id + '" data-f="' + o.n + '" type="' + (o.t || 'text') + '" value="' + esc(v) + '"' + (o.p ? ' placeholder="' + esc(o.p) + '"' : '')
          + (o.max ? ' maxlength="' + o.max + '"' : '') + (o.mode ? ' inputmode="' + o.mode + '"' : '') + (o.top ? ' max="' + o.top + '"' : '') + ' autocomplete="off">';
      return '<div class="ri-field' + (o.w ? ' w' + o.w : '') + (o.c ? ' ' + o.c : '') + '" data-field="' + o.n + '"><label for="' + id + '">' + esc(o.l) + (o.req ? ' <em aria-hidden="true">*</em>' : '') + '</label>'
        + (o.pre ? '<div class="ri-pre"><span>' + o.pre + '</span>' + c + '</div>' : c) + (o.h ? '<small>' + esc(o.h) + '</small>' : '') + '</div>';
    }
    /* the parts of the form: [key, label, icon, the fields it holds] */
    var PARTS = [['who', 'Provider', 'building', ['provider', 'svc']], ['po', 'Purchase order', 'cart', ['po']],
      ['inv', 'Invoice', 'invoice', ['head', 'branch', 'invNo', 'invDate', 'stdRate', 'amount', 'lines', 'periodFrom']], ['file', 'Invoice file', 'clip', ['files', 'proofs']]];
    function drawSteps(list) {
      var box3 = q('.steps'); if (!box3) return;
      var ok = list.filter(function (x) { return x[2]; }).length, pct = Math.round(ok / list.length * 100), now = true;
      if (!box3.firstChild) box3.innerHTML = PARTS.map(function (p) { return '<button type="button" class="step" data-go="' + p[0] + '"><span class="ri-dot">' + icon(p[2]) + icon('check', 'ok') + '</span><span>' + p[1] + '</span></button>'; }).join('');
      PARTS.forEach(function (p, i) {
        var mine = list.filter(function (x) { return p[3].indexOf(x[0]) >= 0; });
        var done = !!F.mode && mine.length > 0 && mine.every(function (x) { return x[2]; }), b = box3.children[i];
        if (p[0] === 'po') done = F.pos.length > 0 && !(F.mode && poProblem());
        b.classList.toggle('done', done); b.classList.toggle('on', !done && now); if (!done) now = false;
        b.disabled = !view.querySelector('[data-sec="' + p[0] + '"]'); b.setAttribute('aria-label', p[1] + (done ? ', complete' : ', to fill in'));
      });
      list.length && [].forEach.call(view.querySelectorAll('[data-sec]'), function (s) {
        var k = s.getAttribute('data-sec'), keys = k === 'pay' ? ['proofs'] : k === 'what' ? ['head', 'branch'].concat(F.mode === 'many' ? ['stdRate'] : []) : (PARTS.filter(function (p) { return p[0] === k; })[0] || [0, 0, 0, []])[3].filter(function (n) { return n !== 'head' && n !== 'branch' && n !== 'proofs' && !(n === 'stdRate' && F.mode === 'many'); });
        var mine = list.filter(function (x) { return keys.indexOf(x[0]) >= 0; });
        s.classList.toggle('done', mine.length > 0 && mine.every(function (x) { return x[2]; }));
      });
      q('.ri-pct b').textContent = pct + '%'; q('.ri-fill').style.width = pct + '%';
    }
    function section(i, title, sub, body, cls, key) {
      return '<section class="ri-card ri-sec ' + (cls || '') + '"' + (key ? ' data-sec="' + key + '"' : '') + '><header><span class="ri-badge">' + icon(i) + '</span><div><h2>' + title + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') + '</div><span class="ri-state">' + icon('check') + '</span></header><div class="ri-sec-b">' + body + '</div></section>';
    }
    function showForm() {
      if (F && F.sent.length) M = null;
      F = blankForm(); INV = [blankInv()]; READS = new Map(); load(0); POS = []; posState = ''; busy = false;
      view.innerHTML = '<header class="ri-head form"><button type="button" class="ri-icon" data-act="list" aria-label="Back to the list">' + icon('back') + '</button>'
        + '<div class="ri-head-t"><h1>New invoice</h1><p>Fields marked <em>*</em> are required.</p></div><div class="ri-pct"><b>0%</b><small>ready</small></div><div class="ri-tabs steps"></div><i class="ri-fill"></i></header><div class="ri-body"></div>';
      window.scrollTo && el.scrollIntoView({ block: 'start' });
      if (M) return drawForm();
      q('.ri-body').innerHTML = '<div class="ri-card ri-empty"><span class="ri-spin"></span><h3>Getting providers from AIMS</h3></div>';
      get('masters').then(function (b) { M = b; if (!dead && F) drawForm(); }).catch(function (err) {
        if (dead || !F) return;
        q('.ri-body').innerHTML = '<div class="ri-card ri-empty fail">' + icon('alert') + '<h3>Providers could not be loaded from AIMS</h3><p>' + esc(err.message)
          + '.</p><button type="button" class="ri-btn" data-act="new">' + icon('refresh') + '<span>Try again</span></button></div>';
      });
    }
    function drawForm() {
      var lim = M.limits || {};
      q('.ri-body').innerHTML = '<form class="ri-form" novalidate><div class="ri-main">'
        + section('building', 'Provider', 'Active, approved vendors in AIMS',
          '<div class="ri-grid"><div class="ri-field w2" data-field="provider"><label for="ri-provider">Provider <em aria-hidden="true">*</em></label>'
          + '<div class="ri-combo"><input id="ri-provider" data-f="provider" type="text" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="ri-provider-list" autocomplete="off" placeholder="Type a name or GSTIN">'
          + icon('down') + '<ul id="ri-provider-list" role="listbox" hidden></ul></div></div>'
          + '<div class="ri-field w2" data-field="svc"><label for="ri-svc">Service <em aria-hidden="true">*</em></label><div data-slot="svcpick">' + picker('svc', [], [], 'Choose a provider first', true) + '</div></div></div>'
          + '<div class="ri-slot" data-slot="svc"></div>', 'top', 'who')
        + '<div data-slot="powrap" hidden>' + section('cart', 'Purchase order', 'This provider\u2019s orders with a balance left', '<div data-slot="po"></div>', '', 'po') + '</div>'
        + '<div data-slot="rest" hidden></div></div>'
        + '<aside class="ri-side"><div class="ri-card ri-sum"><h2>Summary</h2><dl></dl><div class="ri-need"></div>'
        + '<button type="submit" class="ri-btn primary big" disabled>' + icon('send') + '<span>Register invoice</span><i class="ri-prog"></i></button>'
        + '<p class="ri-fine">It goes to the AIMS service order list. Files are kept in the ' + esc(app) + ' folder.</p></div></aside></form>';
      F.lim = { files: lim.files || 5, bytes: lim.bytes || 5242880, types: lim.types || ['pdf', 'jpg', 'jpeg', 'png'] };
      combo(); recalc(); f('provider').focus({ preventScroll: true });
    }

    /* a drop-down of tick boxes: [[value, text, small text]]. One or many can be chosen. */
    function picker(n, list, on, hint, off) {
      return '<div class="ri-pick" data-pick="' + n + '"><button type="button" class="ri-pick-b" id="ri-' + n + '" aria-haspopup="true" aria-expanded="false"' + (off ? ' disabled' : '') + '><span></span>' + icon('down') + '</button>'
        + '<div class="ri-pick-l" role="group" aria-label="' + (n === 'svc' ? 'Services' : 'Purchase orders') + '" data-hint="' + esc(hint) + '" hidden>' + list.map(function (o) {
          return '<label><input type="checkbox" data-tick="' + n + '" value="' + esc(o[0]) + '"' + (on.indexOf(o[0]) >= 0 ? ' checked' : '') + '><span><b>' + esc(o[1]) + '</b>' + (o[2] ? '<small>' + esc(o[2]) + '</small>' : '') + '</span></label>'; }).join('')
        + '<div class="ri-pick-f"><small>Tick one or more</small><button type="button" class="ri-btn" data-act="picked">Done</button></div></div></div>';
    }
    function drawPick(n) {
      var w = view.querySelector('[data-pick="' + n + '"]'); if (!w) return;
      var names = [].map.call(w.querySelectorAll('input:checked'), function (i) { return i.parentNode.querySelector('b').textContent; });
      var l = w.querySelector('.ri-pick-b span'); l.textContent = names.length > 1 ? names.length + ' chosen: ' + names.join(', ') : names[0] || w.querySelector('.ri-pick-l').getAttribute('data-hint');
      l.parentNode.classList.toggle('none', !names.length); l.parentNode.title = names.join(', ');
    }
    function openPick(w) {                                     /* null closes whichever is open */
      [].forEach.call(view.querySelectorAll('[data-pick]'), function (x) {
        var on = x === w, sec = x.closest('.ri-sec'); x.querySelector('.ri-pick-l').hidden = !on;
        x.querySelector('.ri-pick-b').setAttribute('aria-expanded', on); if (sec) sec.classList.toggle('picking', on); });
      if (w) { var i = w.querySelector('input:checked') || w.querySelector('input'); if (i) i.focus({ preventScroll: true }); }
    }
    function ticked(n) { return [].map.call(view.querySelectorAll('[data-tick="' + n + '"]:checked'), function (i) { return i.value; }); }

    /* the provider box: type to filter, arrows and Enter to choose */
    function combo() {
      var input = f('provider'), list = q('#ri-provider-list'), hits = [], at = -1;
      function draw() {
        var t = input.value.trim().toLowerCase();
        if (F.provider && input.value === F.provider) t = '';
        hits = (M.providers || []).filter(function (p) { return !t || (p.name + ' ' + (p.gstin || '')).toLowerCase().indexOf(t) >= 0; });
        list.innerHTML = hits.map(function (p, i) {
          return '<li role="option" id="ri-p' + i + '" data-i="' + i + '" class="' + (i === at ? 'on' : '') + '" aria-selected="' + (i === at) + '"><span>' + esc(p.name) + '</span><small>' + esc(p.gstin || 'No GSTIN') + '</small></li>'; }).join('')
          || '<li class="none">No vendor in AIMS matches. It must be active and approved there.</li>';
      }
      function mark() { [].forEach.call(list.children, function (li, i) { li.classList.toggle('on', i === at); li.setAttribute('aria-selected', i === at); }); }
      function open() { at = -1; draw(); list.scrollTop = 0; list.hidden = false; input.setAttribute('aria-expanded', 'true'); }
      function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
      function pick(p) { input.value = p.name; close(); if (p.name !== F.provider) setProvider(p); }
      input.addEventListener('focus', open);
      input.addEventListener('click', function () { if (list.hidden) open(); });
      input.addEventListener('input', open);
      input.addEventListener('blur', function () { setTimeout(function () {
        close();
        if (!F || input.value === F.provider) return;
        var same = (M.providers || []).filter(function (p) { return p.name.toLowerCase() === input.value.trim().toLowerCase(); })[0];
        if (same) pick(same); else input.value = F.provider;
      }, 140); });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); if (list.hidden) open(); if (!hits.length) return;
          at = e.key === 'ArrowDown' ? (at + 1) % hits.length : (at < 1 ? hits.length : at) - 1; mark();
          input.setAttribute('aria-activedescendant', 'ri-p' + at);
          var li = list.children[at]; if (li && li.scrollIntoView) li.scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') { e.preventDefault(); if (!list.hidden && hits.length) pick(hits[at < 0 ? 0 : at]); }
        else if (e.key === 'Escape') close();
      });
      list.addEventListener('mousedown', function (e) {
        var li = e.target.closest('[data-i]'); if (li) { e.preventDefault(); pick(hits[+li.getAttribute('data-i')]); } });
    }
    function setProvider(p) {
      F.provider = p.name; F.gst = p; F.v.gstin = p.gstin || ''; F.pos = []; F.svcs = []; F.svc = null; F.fresh = false; F.made = ''; F.mode = '';
      INV.forEach(function (x) { x.line = {}; x.share = {}; }); F.line = INV[CUR].line; F.share = INV[CUR].share; bad('provider', false);
      var mine = (M.services || []).filter(function (s) { return s.provider === p.name; });
      q('[data-slot="svcpick"]').innerHTML = picker('svc', mine.map(function (s) { return [s.no, s.itemName || s.head, [s.scope === 'Branch' ? s.branch : 'Company-wide', s.cycleLabel, s.no].join(' \u00b7 ')]; })
        .concat([[NEWSVC, 'Something else: a new service', 'AIMS adds it to its catalogue']]), mine.length ? [] : [NEWSVC], 'Choose the services this invoice is for');
      q('[data-slot="powrap"]').hidden = false;
      loadPos(); setService();
    }
    function loadPos() {
      var seq = ++posSeq; POS = []; posState = 'load'; drawPo();
      get('pos', { provider: F.provider }).then(function (b) {
        if (dead || !F || seq !== posSeq) return;
        POS = b.pos || []; posState = 'ok';
        /* an order that has gone must be chosen again; a provider with none starts on "No purchase order" */
        F.pos = F.pos.filter(function (n) { return n === NOPO || POS.some(function (p) { return p.no === n; }); });
        if (!POS.length) F.pos = [NOPO];
        drawPo(); recalc();
      }).catch(function (err) { if (dead || !F || seq !== posSeq) return; posState = 'fail:' + err.message; drawPo(); recalc(); });
    }
    var NOPO = '__none';                                      /* chosen on purpose: the invoice has no order */
    var NEWSVC = '__new';
    /* the orders chosen, in the order they were ticked */
    function pos() { return F.pos.map(function (n) { return POS.filter(function (p) { return p.no === n; })[0]; }).filter(Boolean); }
    /* what each order takes of each invoice: what was typed, and the rest in the order they were ticked. The invoices draw on
       the orders one after the other; `room` is what the ones before leave on it. [[{p, amount, room}] of each invoice] */
    function alloc() {
      var list = pos(), left = {}; list.forEach(function (p) { left[p.no] = p.balance; });
      return each(function () {
        var net = money().net, rest = r2(net - list.reduce(function (t, p) { return t + (F.share[p.no] == null ? 0 : r2(F.share[p.no])); }, 0));
        return list.map(function (p) {
          var had = left[p.no], a = list.length < 2 ? net : F.share[p.no] != null ? r2(F.share[p.no]) : Math.max(0, Math.min(had, rest));
          if (list.length > 1 && F.share[p.no] == null) rest = r2(rest - a);
          left[p.no] = r2(had - a); return { p: p, amount: a, room: had };
        });
      });
    }
    function shares() { return alloc()[CUR]; }
    /* why the orders cannot take these invoices, or '' */
    function poProblem() {
      var all = alloc(), list = pos(), many = list.length > 1, nets = each(function () { return money().net; }), i, k, s, x, sum, n, left;
      if (F.self) for (i = 0; i < list.length; i++) if (list[i].mode === 'Advanced') return list[i].no + ' is an advance order, which the company pays. Turn off Already paid (Self) or choose another order.';
      if (!list.length) return '';
      if (many && nets.some(Number)) for (i = 0; i < list.length; i++) if (list[i].mode === 'Advanced') return list[i].no + ' is an advance order. An invoice against an advance can have no other purchase order.';
      for (k = 0; k < all.length; k++) {
        s = all[k]; if (!nets[k]) continue;
        n = INV.length > 1 ? label(k) : 'This invoice'; sum = r2(s.reduce(function (t, y) { return t + y.amount; }, 0));
        for (i = 0; i < s.length; i++) {
          x = s[i]; left = Math.max(0, x.room);
          if (x.amount > 0 && x.amount > x.room + 0.5) return (many ? 'The share of ' + (INV.length > 1 ? n : 'this invoice') + ' is ' : n + ' is ') + inr(x.amount) + ' but ' + (left ? 'only ' + inr(left) + ' is left on ' : 'nothing is left on ') + x.p.no + (k ? ' after the invoices before it' : '') + '. Lower the amount or choose ' + (many ? 'one more' : 'another') + ' order.';
        }
        if (many && nets[k] - sum > 0.5) return inr(nets[k] - sum) + ' of ' + (INV.length > 1 ? n : 'this invoice') + ' is not on any order. Tick one more order or change the shares.';
        if (many && sum - nets[k] > 0.5) return 'The orders add up to ' + inr(sum - nets[k]) + ' more than ' + (INV.length > 1 ? n : 'the invoice') + '. Change the shares.';
      }
      if (many && nets.every(Number)) for (i = 0; i < list.length; i++) if (all.every(function (y) { return y[i].amount <= 0; })) return 'Nothing is on ' + list[i].no + '. ' + (INV.length > 1 ? 'Enter a share of an invoice' : 'Enter its share of this invoice') + ', or untick it.';
      return '';
    }
    function drawPo() {
      var s = q('[data-slot="po"]'); if (!s) return;
      if (posState === 'load') { s.innerHTML = '<div class="ri-line"><span class="ri-spin"></span>Looking for this provider\u2019s purchase orders</div>'; return; }
      var fail = posState.indexOf('fail') === 0, note = '';
      if (fail) note = '<div class="ri-note fail">' + icon('alert') + '<div>Purchase orders could not be loaded. ' + esc(posState.slice(5)) + '. <button type="button" class="ri-a" data-act="pos">Try again</button></div></div>';
      else if (!POS.length) note = '<div class="ri-line">' + icon('info') + 'This provider has no purchase order with a balance left.</div>';
      s.innerHTML = '<div class="ri-field" data-field="po"><label for="ri-po">Purchase order <em aria-hidden="true">*</em></label>'
        + picker('po', [[NOPO, 'No purchase order', '']].concat(POS.map(function (p) { return [p.no, p.no, inr(p.balance) + ' left of ' + inr(p.value) + (p.date ? ' \u00b7 ' + fmtD(p.date) : '') + (p.mode === 'Advanced' ? ' \u00b7 advance' : '')]; })), F.pos, 'Choose the purchase orders') + '</div>' + note + '<div data-slot="meter"></div>';
      drawPick('po'); drawMeter();
    }
    function drawMeter() {
      var s = q('[data-slot="meter"]'); if (!s) return;
      var all = pos(), p = all[0]; if (!p) { s.innerHTML = ''; s.removeAttribute('data-for'); return; }
      if (all.length > 1) return drawShares(s, all);
      var key = p.no + '|' + p.used + '|' + INV.length;
      if (s.getAttribute('data-for') !== key || !s.firstChild) {
        s.setAttribute('data-for', key);
        s.innerHTML = '<div class="ri-meter"><div class="ri-meter-n"><div><small>Order value</small><b>' + inr(p.value) + '</b></div><div><small>Already invoiced</small><b>' + inr(p.used) + '</b></div>'
          + '<div><small>' + (INV.length > 1 ? 'These ' + INV.length + ' invoices' : 'This invoice') + '</small><b data-m="this"></b></div><div><small>Left after</small><b data-m="left"></b></div></div>'
          + '<div class="ri-meter-b" role="img" data-m="bar"><i class="used"></i><i class="this"></i></div>'
          + (p.items && p.items.length ? '<p>' + esc(p.items.join(', ')) + (p.lines > p.items.length ? ' and ' + (p.lines - p.items.length) + ' more' : '') + '</p>' : '')
          + '<div class="ri-over" role="alert"></div></div>';
        void s.offsetWidth;                                  /* so the bar grows from zero */
      }
      var net = totals().net, left = r2(p.balance - net), over = net > p.balance + 0.5, m = s.firstChild;
      m.classList.toggle('over', over);
      s.querySelector('[data-m="this"]').textContent = inr(net);
      s.querySelector('[data-m="left"]').textContent = over ? '\u2212' + inr(-left) : inr(Math.max(0, left));
      var u = Math.min(100, p.used / p.value * 100);
      s.querySelector('.used').style.width = u + '%';
      s.querySelector('.this').style.width = Math.min(100 - u, net / p.value * 100) + '%';
      s.querySelector('[data-m="bar"]').setAttribute('aria-label', inr(p.used + net) + ' of ' + inr(p.value) + ' used');
      warn(s);
    }
    function warn(s) {
      var a = s.querySelector('.ri-over'), text = poProblem();
      if (a.textContent !== text) a.innerHTML = text ? icon('alert') + '<span>' + esc(text) + '</span>' : '';
    }
    /* several orders: how much of the invoice each one takes */
    function drawShares(s, all) {
      var key = all.map(function (p) { return p.no; }).join('|') + '|' + CUR + '/' + INV.length;
      if (s.getAttribute('data-for') !== key || !s.firstChild) {
        s.setAttribute('data-for', key);
        s.innerHTML = '<div class="ri-meter"><table class="ri-split"><thead><tr><th>Purchase order</th><th class="n">Left on it</th><th class="n">' + (INV.length > 1 ? 'Invoice ' + (CUR + 1) : 'This invoice') + '</th><th class="n">Left after</th></tr></thead><tbody>'
          + all.map(function (p, i) { return '<tr><td data-l="Purchase order"><b class="ri-mono">' + esc(p.no) + '</b>' + (p.items && p.items.length ? '<small>' + esc(p.items.slice(0, 3).join(', ')) + '</small>' : '') + '</td><td data-l="Left on it" class="n" data-room="' + i + '"></td>'
            + '<td data-l="This invoice" class="n"><div class="ri-pre"><span>\u20b9</span><input data-share="' + esc(p.no) + '" inputmode="decimal" autocomplete="off" aria-label="Amount of this invoice on ' + esc(p.no) + '"></div></td><td data-l="Left after" class="n"><b data-after="' + i + '"></b></td></tr>'; }).join('')
          + '</tbody></table><p>Filled in the order you ticked them. Change a share if the bill says otherwise.</p><div class="ri-over" role="alert"></div></div>';
      }
      shares().forEach(function (x, i) {
        var box4 = s.querySelectorAll('[data-share]')[i], after = s.querySelector('[data-after="' + i + '"]'), over = x.amount > 0 && x.amount > x.room + 0.5;
        s.querySelector('[data-room="' + i + '"]').textContent = inr(Math.max(0, x.room));
        if (document.activeElement !== box4) box4.value = x.amount || '';
        after.textContent = (over ? '\u2212' : '') + inr(Math.abs(x.room - x.amount)); after.className = over ? 'no' : '';
      });
      s.firstChild.classList.toggle('over', !!poProblem()); warn(s);
    }

    function setService() {
      var old = F.mode, was = F.svc, rest = q('[data-slot="rest"]'), v = ticked('svc');
      if (was && old === 'svc') each(function () { F.line[was.no] = { amount: F.v.amount, tax: F.v.tax }; });
      F.fresh = v.indexOf(NEWSVC) >= 0;
      /* kept in the order they were ticked: the first gives the period and the terms */
      F.svcs = F.svcs.filter(function (s) { return v.indexOf(s.no) >= 0; });
      (M.services || []).forEach(function (s) { if (v.indexOf(s.no) >= 0 && F.svcs.indexOf(s) < 0) F.svcs.push(s); });
      if (!F.fresh) F.made = '';
      each(function (x, i) { F.svcs.forEach(function (s) { F.line[s.no] = F.line[s.no] || (i ? { amount: '', tax: '' } : { amount: String(s.amount || ''), tax: String(s.tax || 0) }); }); });
      F.svc = F.svcs[0] || null;
      F.mode = F.svcs.length + (F.fresh ? 1 : 0) > 1 ? 'many' : F.svc ? 'svc' : F.fresh ? 'new' : ''; bad('svc', false); drawPick('svc');
      if (was !== F.svc) each(function () { ['periodTo', 'dueDate'].forEach(function (k) { delete F.touched[k]; }); });
      if (F.svc) {
        var s = F.svc;
        each(function () { Object.assign(F.v, was === s ? {} : { periodFrom: s.periodFrom || today(), periodTo: s.periodTo || '', dueDate: s.dueDate || '', qty: String(s.stdQty || 1) }, F.line[s.no]); });
        q('[data-slot="svc"]').innerHTML = F.mode === 'many' ? '<div class="ri-note">' + icon('info') + '<div>One invoice for ' + (F.svcs.length + (F.fresh ? 1 : 0)) + ' services: AIMS keeps it as one order with a line for each. Enter each amount below.</div></div>'
          + F.svcs.filter(function (x) { return x.rise; }).map(function (x) { return '<div class="ri-note">' + icon('trend') + '<div>' + esc(x.itemName || x.head) + ': the agreed rise of ' + esc(x.rise.pct) + '% falls due by this period, ' + inr(x.rise.from) + ' becomes ' + inr(x.rise.to) + '.</div></div>'; }).join('')
          : '<div class="ri-facts">' + icon('link') + [['Head', s.head], ['For', (s.scope === 'Branch' ? s.branch : 'Company-wide') + (s.dept ? ' \u00b7 ' + s.dept : '')], ['Location', s.deliveryLoc], ['Cycle', s.cycleLabel],
          ['Terms', s.payMode + (s.payDays ? ' + ' + s.payDays + ' days' : '')], ['TDS', s.tdsRate ? s.tdsRate + '%' + (s.tdsSection ? ' \u00b7 ' + s.tdsSection : '') : 'Nil'], ['GL', s.glCode], ['SAC', s.sac], ['Last order', s.lastSO]]
          .filter(function (x) { return x[1]; }).map(function (x) { return '<span><small>' + x[0] + '</small>' + esc(x[1]) + '</span>'; }).join('') + '</div>'
          + (s.rise ? '<div class="ri-note">' + icon('trend') + '<div>The agreed rise of ' + esc(s.rise.pct) + '% falls due by this period: ' + inr(s.rise.from) + ' becomes ' + inr(s.rise.to) + '.</div></div>' : '');
      } else {
        q('[data-slot="svc"]').innerHTML = F.mode === 'new' ? '<div class="ri-note">' + icon('info') + '<div>AIMS will add this service to its catalogue, ready to choose next time.</div></div>' : '';
      }
      rest.hidden = !F.mode;
      if (!F.mode) { rest.innerHTML = ''; recalc(); return; }
      if (old !== F.mode && !F.svc) each(function () { F.v.periodTo = ''; });
      each(fromBill);
      drawRest(); recalc();
    }
    function branches() { return uniq(M.branches || []); }
    function places() {
      var b = F.v.branch, st = M.stores || [];
      var own = st.filter(function (s) { return b && s.branch === b; }), central = st.filter(function (s) { return s.type === 'CENTRAL' && own.indexOf(s) < 0; });
      return own.concat(central, st.filter(function (s) { return own.indexOf(s) < 0 && central.indexOf(s) < 0; }))
        .map(function (s) { return [s.name, s.name + (s.branch ? ' \u00b7 ' + s.branch : '')]; });
    }
    function lineTable() {
      return '<div class="ri-field" data-field="lines"><table class="ri-split"><thead><tr><th>Service</th><th class="n">Amount before GST</th><th class="n">GST</th><th class="n">Total</th></tr></thead><tbody>'
        + F.svcs.map(function (s, i) {
          var n = esc(s.itemName || s.head), l = F.line[s.no], inp = function (k, t) { return '<div class="ri-pre"><span>\u20b9</span><input data-line="' + esc(s.no) + '" data-k="' + k + '" inputmode="decimal" autocomplete="off" value="' + esc(l[k]) + '" aria-label="' + t + ' of ' + n + '"></div>'; };
          return '<tr><td data-l="Service"><b>' + n + '</b><small>' + esc((s.scope === 'Branch' ? s.branch : 'Company-wide') + ' \u00b7 ' + s.no) + '</small></td><td data-l="Amount before GST" class="n">' + inp('amount', 'Amount') + '</td><td data-l="GST" class="n">' + inp('tax', 'GST') + '</td><td data-l="Total" class="n"><b data-net="' + i + '"></b></td></tr>'; }).join('')
        + (F.fresh ? '<tr><td data-l="Service"><b>The new service</b><small>From its quantity and price above</small></td><td data-l="Amount before GST" class="n" data-new="amount"></td><td data-l="GST" class="n" data-new="tax"></td><td data-l="Total" class="n"><b data-new="net"></b></td></tr>' : '')
        + '</tbody></table><div class="ri-over" role="alert" data-tds></div></div>';
    }
    function drawLines() {
      if (F.mode !== 'many') return;
      F.svcs.forEach(function (s, i) { var c = q('[data-net="' + i + '"]'), l = F.line[s.no]; if (c) c.textContent = inr(r2(l.amount) + r2(l.tax)); });
      if (F.fresh) { var n = newMoney(); [['amount', n.amount], ['tax', n.tax], ['net', n.amount + n.tax]].forEach(function (x) { var c = q('[data-new="' + x[0] + '"]'); if (c) c.textContent = inr(x[1]); }); }
      var t = q('[data-tds]'), text = tdsProblem(); if (t && t.textContent !== text) t.innerHTML = text ? icon('alert') + '<span>' + esc(text) + '</span>' : '';
    }
    /* one bill is booked with one TDS rate, in AIMS and in LedgerTrace */
    function tdsProblem() {
      if (F.mode !== 'many') return '';
      var kinds = uniq(F.svcs.map(function (s) { return tdsWord(s.tdsRate, s.tdsSection); }).concat(F.fresh ? [tdsWord(F.v.tdsRate, F.v.tdsSection)] : []));
      return kinds.length > 1 ? 'These services have different TDS (' + kinds.join(' and ') + '). One invoice is booked with one TDS rate, so ' + (F.fresh ? 'set the same TDS on the new service or ' : '') + 'untick one.' : '';
    }
    function tdsWord(rate, sec) { return +rate ? +rate + '%' + (sec ? ' ' + sec : '') : 'no TDS'; }
    function drawRest() {
      var O = M.options || {}, isNew = F.fresh, many = F.mode === 'many', h = '', multi = INV.length > 1, open = !!q('.ri-more[open]');
      var price = field({ n: 'stdQty', l: 'Quantity', req: 1, mode: 'decimal' }) + field({ n: 'stdRate', l: 'Unit price', req: 1, mode: 'decimal', pre: '\u20b9' }) + field({ n: 'stdTaxPct', l: 'GST %', mode: 'decimal' })
        + (CUR || F.made ? '' : field({ n: 'cycle', l: 'Billing cycle', o: O.cycles || ['Monthly'] }) + field({ n: 'cycleN', l: 'Months in a cycle', mode: 'numeric', c: 'cyc' }));
      if (isNew && F.made) h += '<div class="ri-note made">' + icon('check') + '<div>AIMS has added the new service as ' + esc(F.made) + '. The invoices left go on it.</div></div>';
      else if (isNew) h += section('tool', many ? 'The new service' : 'What it is for', 'The expense and the branch it belongs to', '<div class="ri-grid">'
        + field({ n: 'head', l: 'Expense head', req: 1, o: (M.heads || []).map(function (x) { return x.name; }), b: 'Choose' })
        + field({ n: 'itemName', l: 'Item name', p: 'What this one is', max: 60 })
        + field({ n: 'type', l: 'Type', o: O.serviceTypes || ['Bill'] })
        + field({ n: 'dept', l: 'Department', o: M.depts, b: 'Choose' })
        + field({ n: 'scope', l: 'Scope', o: [['Branch', 'One branch'], ['Company', 'Company-wide']] })
        + field({ n: 'branch', l: 'Branch', req: 1, o: branches(), b: 'Choose' })
        + field({ n: 'deliveryLoc', l: 'Delivery / service location', w: 2, o: places(), b: 'Choose' }) + '</div>', '', 'what');
      h += section('invoice', multi ? 'Invoice ' + (CUR + 1) + ' of ' + INV.length : 'Invoice', 'As printed on the provider\u2019s bill', '<div class="ri-invs" role="group" aria-label="Invoices"></div>'
        + '<div class="ri-field" data-field="files" data-sec="file"><span class="ri-lab">Invoice file' + (multi ? ' of invoice ' + (CUR + 1) : '') + ' <em aria-hidden="true">*</em></span><label class="ri-drop">' + icon('upload') + '<b>Drop the invoice here</b><span>'
        + (M.readsBills ? 'The number, date, amount and GST are read from it' : 'or choose files') + '</span><small>PDF, JPG or PNG. Up to ' + F.lim.files + ' files for this invoice, ' + Math.floor(F.lim.bytes / 1048576) + ' MB each</small>'
        + '<input type="file" multiple accept=".' + F.lim.types.join(',.') + '" aria-label="Invoice files"></label><ul class="ri-files"></ul></div><div data-slot="read"></div><div class="ri-grid ri-own">'
        + field({ n: 'invNo', l: 'Invoice number', req: 1, max: 60, p: 'As printed on the bill' })
        + field({ n: 'invDate', l: 'Invoice date', req: 1, t: 'date', top: today() })
        + (many ? (isNew ? price : '') : isNew ? price
          : field({ n: 'amount', l: 'Amount before GST', req: 1, mode: 'decimal', pre: '\u20b9' }) + field({ n: 'tax', l: 'GST amount', mode: 'decimal', pre: '\u20b9' }) + field({ n: 'qty', l: 'Quantity', mode: 'decimal' }))
        + field({ n: 'periodFrom', l: 'Period from', req: 1, t: 'date' }) + field({ n: 'periodTo', l: 'Period to', t: 'date' })
        + field({ n: 'dueDate', l: 'Payment due', t: 'date', h: 'From the terms. Change it if the bill says otherwise.' })
        + field({ n: 'note', l: 'Note', w: 2, max: 300 }) + '</div>' + (many ? lineTable() : ''), '', 'inv');
      if (isNew && !F.made) h += '<details class="ri-card ri-more"' + (open ? ' open' : '') + '><summary><span class="ri-badge">' + icon('percent') + '</span><div><h2>Terms, tax and escalation</h2><p>Filled from the expense head. Open to change.</p></div>' + icon('down', 'turn') + '</summary><div class="ri-sec-b"><div class="ri-grid">'
        + field({ n: 'payMode', l: 'Paid', o: O.payModes || ['Arrears'], h: 'Advance: due from the period start. Arrears: from its end.' }) + field({ n: 'payDays', l: 'Credit days', mode: 'numeric' })
        + field({ n: 'glCode', l: 'GL account' }) + field({ n: 'sac', l: 'SAC code' })
        + field({ n: 'gstin', l: 'Provider GSTIN', max: 15 }) + field({ n: 'taxType', l: 'Tax treatment', o: O.taxTypes || ['No GST'] })
        + field({ n: 'tdsRate', l: 'TDS %', mode: 'decimal' }) + field({ n: 'tdsSection', l: 'TDS section', o: O.tdsSections, b: 'None set' })
        + field({ n: 'escPct', l: 'Agreed increase %', mode: 'decimal' }) + field({ n: 'escNext', l: 'First increase on', t: 'date' }) + field({ n: 'escEvery', l: 'Repeats every', o: O.escEvery || [['12', '12 months']] })
        + '</div></div></details>';
      /* offered only when this AIMS knows it: an older one would have the provider paid again */
      if (M.selfPaid) h += section('wallet', 'Payment', 'Has the provider been paid already?', '<label class="ri-switch"><input type="checkbox" role="switch" data-self' + (F.self ? ' checked' : '') + '><i aria-hidden="true"></i>'
        + '<span><b>Already paid (Self)</b><small>You paid the provider from your own money' + (multi ? ', for all ' + INV.length + ' invoices' : '') + '</small></span></label><div data-slot="self"></div>', '', 'pay');
      q('[data-slot="rest"]').innerHTML = h;
      dropZone(q('[data-field="files"] .ri-drop'), FILES);
      drawFiles(); drawSelf(); sync();
    }
    /* the invoices: one to choose, and the buttons to add more */
    function drawInvs() {
      var s = q('.ri-invs'); if (!s) return;
      var on = document.activeElement && s.contains(document.activeElement) ? document.activeElement.getAttribute('data-inv') : null, n = INV.length, cur = CUR;
      var h = (n > 1 ? each(function (x, i) {
          var wait = x.files.some(function (y) { return (READS.get(y) || {}).s === 'wait'; }), dim = !wait && x.read && !x.read.readable, ok = needs().every(function (y) { return y[2]; }), no = F.v.invNo.trim();
          return '<div class="ri-inv-t' + (i === cur ? ' on' : '') + (ok ? ' ok' : dim ? ' dim' : '') + '"><button type="button" data-inv="' + i + '" aria-pressed="' + (i === cur) + '"><i>' + (wait ? '<span class="ri-spin"></span>' : ok ? icon('check') : dim ? icon('alert') : i + 1) + '</i><span><b>' + esc(no || 'Invoice ' + (i + 1)) + '</b><small>' + (wait ? 'Reading' : money().net ? inr(money().net) : 'To fill in') + '</small></span></button>'
            + '<button type="button" class="ri-icon" data-dropinv="' + i + '" aria-label="Remove invoice ' + (i + 1) + '" title="Remove">' + icon('x') + '</button></div>';
        }).join('') : '')
        + '<button type="button" class="ri-btn add" data-act="addinv">' + icon('plus') + '<span>Add new invoice</span></button>'
        + '<label class="ri-btn add" title="One invoice for each file">' + icon('upload') + '<span>Add several files, one invoice each</span><input type="file" multiple data-bills accept=".' + F.lim.types.join(',.') + '"></label>';
      if (s.innerHTML === h) return;
      s.innerHTML = h;
      if (on != null) { var b = s.querySelector('[data-inv="' + on + '"]'); if (b) b.focus({ preventScroll: true }); }
    }
    /* paid by the person registering it: the proof, and what they are owed */
    function drawSelf() {
      var s = q('[data-slot="self"]'); if (!s) return;
      if (!F.self) { s.innerHTML = ''; return; }
      s.innerHTML = '<div class="ri-note">' + icon('info') + '<div data-slot="owed"></div></div>'
        + '<div class="ri-field ri-proof" data-field="proofs"><span class="ri-lab">Paid invoice or payment proof' + (INV.length > 1 ? ' for invoice ' + (CUR + 1) : '') + ' <em aria-hidden="true">*</em></span><label class="ri-drop">' + icon('upload') + '<b>Drop the payment proof here</b><span>Receipt, UPI or bank screenshot, or the invoice marked paid</span>'
        + '<input type="file" multiple accept=".' + F.lim.types.join(',.') + '" aria-label="Payment proof files"></label></div><ul class="ri-files proofs"></ul>'
        + (INV.length > 1 ? '<button type="button" class="ri-a all" data-act="proofall" hidden>Use this proof for all ' + INV.length + ' invoices</button>' : '');
      dropZone(s.querySelector('.ri-drop'), PROOFS); drawFiles(); drawOwed();
    }
    function drawOwed() {
      var o = q('[data-slot="owed"]'), m = totals(); if (!o) return;
      o.textContent = 'The provider will not be paid again. ' + (m.net ? 'After approval ' + inr(m.payable) + ' is owed to you' + (m.tds ? ' (the total less ' + inr(m.tds) + ' TDS)' : '') : 'After approval the amount is owed to you') + ', under Employee Expenses Reimbursement.';
    }
    function dropZone(drop, into) {
      var over = 0;
      drop.addEventListener('dragenter', function (e) { e.preventDefault(); over++; drop.classList.add('over'); });
      drop.addEventListener('dragover', function (e) { e.preventDefault(); });
      drop.addEventListener('dragleave', function () { if (--over <= 0) { over = 0; drop.classList.remove('over'); } });
      drop.addEventListener('drop', function (e) { e.preventDefault(); over = 0; drop.classList.remove('over'); addFiles(e.dataTransfer.files, into); });
      drop.querySelector('input').addEventListener('change', function () { addFiles(this.files, into); this.value = ''; });
    }
    /* what one field shows or allows because of another */
    function sync() {
      if (!F.fresh || F.made) return;
      q('[data-field="branch"]').hidden = F.v.scope !== 'Branch';
      if (q('.cyc')) q('.cyc').hidden = F.v.cycle !== 'Custom';
    }
    function months() {
      if (F.svc) return F.svc.months || 1;
      return { Quarterly: 3, 'Half-Yearly': 6, Yearly: 12, Custom: Math.max(1, Math.floor(+F.v.cycleN || 1)) }[F.v.cycle] || 1;
    }
    function newMoney() { var v = F.v, a = r2((+v.stdQty || 0) * (+v.stdRate || 0)); return { amount: a, tax: r2(a * (+v.stdTaxPct || 0) / 100) }; }
    function money() {
      var v = F.v, a, t;
      if (F.mode === 'svc') { a = r2(v.amount); t = r2(v.tax); }
      else if (F.mode) {
        var n = F.fresh ? newMoney() : { amount: 0, tax: 0 };
        a = r2(F.svcs.reduce(function (x, s) { return x + r2(F.line[s.no].amount); }, n.amount)); t = r2(F.svcs.reduce(function (x, s) { return x + r2(F.line[s.no].tax); }, n.tax));
      }
      else { a = 0; t = 0; }
      var tds = Math.round(a * (+(F.svc ? F.svc.tdsRate : v.tdsRate) || 0) / 100);
      return { amount: a, tax: t, net: r2(a + t), tds: tds, payable: r2(a + t - tds) };
    }
    /* all the invoices together */
    function totals() {
      var t = { amount: 0, tax: 0, net: 0, tds: 0, payable: 0 };
      each(money).forEach(function (m) { Object.keys(t).forEach(function (k) { t[k] = r2(t[k] + m[k]); }); }); return t;
    }
    function put(n, val) { F.v[n] = val; var i = f(n); if (i && document.activeElement !== i) i.value = val; }
    function recalc() {
      if (F.mode) {
        each(function () {
          if (!F.touched.periodTo && F.v.periodFrom) F.v.periodTo = plusDays(addMonths(F.v.periodFrom, months()), -1);
          var mode = F.svc ? F.svc.payMode : F.v.payMode, days = F.svc ? F.svc.payDays : F.v.payDays, from = mode === 'Advance' ? F.v.periodFrom : F.v.periodTo;
          if (!F.touched.dueDate && from) F.v.dueDate = plusDays(from, days);
        });
        put('periodTo', F.v.periodTo); put('dueDate', F.v.dueDate);
      }
      var m = totals(), multi = INV.length > 1, dl = q('.ri-sum dl'); if (!dl) return;
      dl.innerHTML = (multi ? each(function (x, i) { return [esc(F.v.invNo.trim() || 'Invoice ' + (i + 1)), inr(money().net), 'one']; }) : [])
        .concat([['Amount', inr(m.amount)], ['GST', inr(m.tax)], [multi ? 'Total of ' + INV.length : 'Invoice total', inr(m.net), 'tot'], ['TDS', m.tds ? '\u2212' + inr(m.tds) : inr(0)], ['Payable', inr(m.payable)]], multi ? [] : [['Due', F.mode ? fmtD(F.v.dueDate) : '\u2014']])
        .map(function (x) { return '<div class="' + (x[2] || '') + '"><dt>' + x[0] + '</dt><dd>' + x[1] + '</dd></div>'; }).join('');
      if (F.last !== m.net) { if (F.last != null) dl.querySelector('.tot dd').className = 'tick'; F.last = m.net; }
      drawLines(); drawMeter(); drawOwed(); drawInvs(); drawNeed();
    }
    function over() { return !!poProblem() || !!tdsProblem() || !!twice(); }
    /* the same bill entered twice: AIMS knows a bill by its provider, number and date */
    function twice() {
      var seen = {}, all = each(function () { return F.v.invNo.trim() && F.v.invDate ? F.v.invNo.trim().toLowerCase() + '|' + F.v.invDate : ''; });
      for (var i = 0; i < all.length; i++) { if (all[i] && seen[all[i]]) return 'Invoice ' + seen[all[i]] + ' and invoice ' + (i + 1) + ' have the same number and date. Remove one of them or correct it.'; seen[all[i]] = i + 1; }
      return '';
    }
    /* needs() of every invoice: [field, label, done, the first invoice that lacks it] */
    function needsAll() {
      var list = needs(), at0 = {};
      each(function (x, i) { needs().forEach(function (y) { if (!y[2] && at0[y[0]] == null) at0[y[0]] = i; }); });
      return list.map(function (y) { return [y[0], y[1], at0[y[0]] == null, at0[y[0]]]; });
    }
    /* [field, label, done]: what must be there before it can go */
    function needs() {
      var v = F.v, n = [['provider', 'Provider', F.provider], ['svc', 'Service', F.mode], ['po', 'Purchase order', F.pos.length]];
      if (F.fresh && !F.made) { n.push(['head', 'Expense head', v.head]); if (v.scope === 'Branch') n.push(['branch', 'Branch', v.branch]); }
      n.push(['invNo', 'Invoice number', v.invNo.trim()], ['invDate', 'Invoice date', v.invDate && v.invDate <= today()],
        F.mode === 'many' ? ['lines', 'Amounts', F.svcs.every(function (s) { return +F.line[s.no].amount > 0 && +(F.line[s.no].tax || 0) >= 0; })] : [F.fresh ? 'stdRate' : 'amount', 'Amount', money().amount > 0], ['periodFrom', 'Period', v.periodFrom], ['files', 'Invoice file', FILES.length]);
      if (F.self) n.push(['proofs', 'Payment proof', PROOFS.length]);
      if (F.mode === 'many' && F.fresh) n.push(['stdRate', 'New service price', newMoney().amount > 0]);
      return n;
    }
    function drawNeed() {
      var list = needsAll(), left = list.filter(function (x) { return !x[2]; }).length, b = q('.ri-sum .big');
      drawSteps(list);
      var box2 = q('.ri-need');
      box2.innerHTML = list.map(function (x) { return '<span class="' + (x[2] ? 'on' : '') + '">' + icon(x[2] ? 'check' : 'info') + esc(x[1]) + '</span>'; }).join('');
      b.disabled = busy || !F.mode; if (!busy) b.querySelector('span').textContent = sendWord();
      b.classList.toggle('wait', left > 0 || over());
    }
    function bad(n, on) { var w = view.querySelector('[data-field="' + n + '"]'); if (w) { w.classList.toggle('bad', !!on); var i = w.querySelector('.ri-pick-b,input,select'); if (i) i.setAttribute('aria-invalid', on ? 'true' : 'false'); } }

    /* ------------------------------------------------------------- files */
    /* why this file cannot be attached, or '' */
    function why(x) {
      var ext = (x.name.split('.').pop() || '').toLowerCase();
      return F.lim.types.indexOf(ext) < 0 ? x.name + ' is not a PDF, JPG or PNG' : x.size > F.lim.bytes ? x.name + ' is over ' + Math.floor(F.lim.bytes / 1048576) + ' MB' : !x.size ? x.name + ' is empty' : '';
    }
    function same(a, b) { return a.name === b.name && a.size === b.size; }
    function warnTwice(x) {
      var on = []; INV.forEach(function (y, i) { if (y.files.some(function (z) { return same(z, x); })) on.push(i + 1); });
      if (on.length > 1) toast(x.name + ' is on invoices ' + on.join(' and '), 'fail');
    }
    function addFiles(list, into) {
      var inv = INV[CUR]; hold();
      Array.prototype.forEach.call(list || [], function (x) {
        if (why(x)) return toast(why(x), 'fail');
        if (FILES.length + (F.self ? PROOFS.length : 0) >= F.lim.files) return toast('At most ' + F.lim.files + ' files for an invoice' + (F.self ? ', the payment proof included' : ''), 'fail');
        if (into.some(function (y) { return same(y, x); })) return;
        into.push(x);
        if (into === FILES) { warnTwice(x); readBill(inv, x); }
      });
      drawFiles(); bad(into === PROOFS ? 'proofs' : 'files', false); drawInvs(); drawNeed();
    }
    /* ---- reading the bill. AIMS reads it; the person checks. What they typed themselves is never written over. */
    function readBill(inv, file) {
      if (!M.readsBills) return;
      var mine = READS, now = { s: 'wait' }; mine.set(file, now);
      reading = reading.then(function () {
        if (dead || mine !== READS || inv.files.indexOf(file) < 0) return;
        return ready().then(function () {
          var fd = new FormData(); fd.append('file', file, file.name);
          return fetch(base + '/read', { method: 'POST', credentials: 'same-origin', headers: headers(), body: fd });
        }).then(function (r) { return r.json().catch(function () { return null; }).then(function (b) { if (!r.ok || !b || !b.ok) throw 0; return b; }); })
          .catch(function () { return null; }).then(function (b) {
            now.s = b ? b.readable ? 'ok' : 'dim' : 'off';
            var i = INV.indexOf(inv); if (dead || mine !== READS || i < 0 || inv.files.indexOf(file) < 0) return;
            /* the first file that can be read is the bill; the others are what came with it */
            if (!inv.read || !inv.read.readable) {
              inv.read = b || { readable: false, off: true }; inv.rate = b && b.fx && b.fx.rate ? String(b.fx.rate) : '';
              at(i, fromBill);
            }
            if (i === CUR) { show(); drawFiles(); }
            recalc();
          });
      });
    }
    /* the values of the bill into the fields of the invoice on the screen */
    function fromBill() {
      var x = INV[CUR], R = x.read; if (!R || !R.readable) return;
      var b = R.fields, k = b.currency && b.currency !== 'INR' ? +x.rate || 0 : 1;
      function set(n, val) { if (!F.touched['my:' + n] && val != null && val !== '') { F.v[n] = String(val); return true; } }
      set('invNo', b.invNo); if (b.invDate && b.invDate <= today()) set('invDate', b.invDate);
      if (b.dueDate && set('dueDate', b.dueDate)) F.touched.dueDate = true;
      if (!k || b.amount == null || F.mode === 'many') return;
      if (F.fresh) { if (!F.touched['my:stdQty'] && set('stdRate', r2(b.amount * k))) { F.v.stdQty = '1'; set('stdTaxPct', b.gstPct); } }
      else if (F.mode) { if (set('amount', r2(b.amount * k)) && b.tax != null) set('tax', r2(b.tax * k)); }
    }
    /* F.v into the fields on the screen */
    function show() { OWN.forEach(function (n) { var i = f(n); if (i && i.value !== F.v[n]) i.value = F.v[n]; if (F.v[n]) bad(n, false); }); }
    function cash(n, cur) { return cur === 'INR' ? inr(n) : cur + ' ' + r2(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    function drawRead() {
      var s = q('[data-slot="read"]'), x = INV[CUR], R = x.read, h = ''; if (!s) return;
      if (s.contains(document.activeElement)) { if (q('[data-slot="fx"]')) q('[data-slot="fx"]').textContent = worth(); return; }
      if (x.files.some(function (y) { return (READS.get(y) || {}).s === 'wait'; }) && !(R && R.readable)) h = '<div class="ri-note"><span class="ri-spin"></span><div>Reading the bill\u2026 You can go on filling in the form.</div></div>';
      else if (R && !x.files.length) h = '';
      else if (R && R.off) h = '<div class="ri-note warn">' + icon('info') + '<div>The bill could not be read just now. Fill in the details yourself.</div></div>';
      else if (R && !R.readable) h = '<div class="ri-note warn">' + icon('alert') + '<div><b>This attachment could not be read.</b> ' + esc(R.reason) + '. Attach a clearer copy, or check it and fill in the details yourself.</div></div>';
      else if (R) {
        var b = R.fields, cur = b.currency || 'INR', has = [b.invNo && 'number ' + b.invNo, b.invDate && 'date ' + fmtD(b.invDate), b.amount != null && 'amount ' + cash(b.amount, cur), b.tax != null && (b.tax ? 'GST ' + cash(b.tax, cur) : 'no GST'), b.total != null && 'total ' + cash(b.total, cur)].filter(Boolean);
        var say = [], own = ((F.gst || {}).gstin || '').toUpperCase();
        if (R.missing.length) say.push('Not found on it: ' + R.missing.join(', ') + '.');
        else if (!R.sure) say.push('The amounts on it are not certain, so check them.');
        if (b.invDate > today()) say.push('The date on it is in the future.');
        if (F.mode === 'many' && b.amount != null) say.push('Enter the amount of each service below.');
        if (own && R.gstins.length && !R.scanned && R.gstins.indexOf(own) < 0) say.push('The GSTIN of ' + F.provider + ' is not on this bill. Check that it is theirs.');
        h = '<div class="ri-note' + (say.length ? ' warn' : '') + '">' + icon(say.length ? 'alert' : 'check') + '<div><b>Read from the bill:</b> ' + esc(has.join(', ')) + '. ' + (say.length ? esc(say.join(' ')) : 'Check it before you register.')
          + (cur !== 'INR' && b.amount != null ? '<div class="ri-fx"><label for="ri-rate">\u20b9 for one ' + esc(cur) + '</label><input id="ri-rate" data-rate inputmode="decimal" autocomplete="off" value="' + esc(x.rate) + '"><b data-slot="fx">' + esc(worth()) + '</b><small>'
            + (R.fx && R.fx.rate ? 'The bank reference rate of ' + fmtD(R.fx.date) + '. If your card or bank charged another rate, enter that.' : 'The rate could not be looked up. Enter the one your bank used.') + '</small></div>' : '') + '</div></div>';
      }
      if (s.innerHTML !== h) s.innerHTML = h;
    }
    function worth() { var x = INV[CUR], b = x.read.fields, n = b.total != null ? b.total : b.amount; return +x.rate ? cash(n, b.currency) + ' = ' + inr(n * x.rate) : ''; }
    function drawFiles() {
      fileList(q('.ri-files:not(.proofs)'), FILES, 'Invoice', 'data-unfile'); fileList(q('.ri-files.proofs'), PROOFS, 'Payment proof', 'data-unproof'); drawRead();
      var all = q('[data-act="proofall"]'); if (all) all.hidden = !PROOFS.length;
    }
    function fileList(ul, list, first, attr) {
      if (ul) ul.innerHTML = list.map(function (x, i) {
        return '<li><span class="ri-ext">' + esc((x.name.split('.').pop() || '').toUpperCase()) + '</span><div><b>' + esc(x.name) + '</b><small>' + (i && list === FILES ? 'Attachment' : first) + ' \u00b7 ' + size(x.size) + (list === FILES ? { wait: ' \u00b7 reading\u2026', ok: ' \u00b7 read', dim: ' \u00b7 <em>could not be read</em>' }[(READS.get(x) || {}).s] || '' : '') + '</small></div>'
          + '<button type="button" class="ri-icon" ' + attr + '="' + i + '" aria-label="Remove ' + esc(x.name) + '">' + icon('x') + '</button></li>'; }).join('');
    }

    /* ------------------------------------------------------------ submit */
    function payload() {
      var v = F.v, s = shares(), common = { provider: F.provider, po: s.map(function (x) { return x.p.no; }).join(', '), invNo: v.invNo.trim(), invDate: v.invDate, periodFrom: v.periodFrom, periodTo: v.periodTo,
        dueDate: F.touched.dueDate ? v.dueDate : '', note: [v.note.trim(), abroad()].filter(Boolean).join('. ') };
      s = s.filter(function (x) { return x.amount > 0; }); common.po = s.map(function (x) { return x.p.no; }).join(', ');
      if (F.sent.some(function (x) { return x.from === v.periodFrom; })) common.sameCycle = true;
      if (s.length > 1) common.pos = s.map(function (x) { return { no: x.p.no, amount: x.amount }; });
      if (F.mode === 'many') Object.assign(common, { svcs: F.svcs.map(function (x) { return { no: x.no, amount: r2(F.line[x.no].amount), tax: r2(F.line[x.no].tax), qty: x.stdQty || 1 }; }).concat(F.made ? [{ no: F.made, amount: newMoney().amount, tax: newMoney().tax, qty: v.stdQty }] : []), newSvc: F.fresh && !F.made,
        svc: F.svcs.map(function (x) { return x.no; }).join(', ') });
      if (F.mode === 'many' && (!F.fresh || F.made)) return common;
      if (F.made) return Object.assign(common, { svc: F.made, head: v.head, itemName: v.itemName.toUpperCase(), branch: v.scope === 'Branch' ? v.branch : '', qty: v.stdQty, amount: newMoney().amount, tax: newMoney().tax });
      if (F.mode === 'svc') return Object.assign(common, { svc: F.svc.no, head: F.svc.head, itemName: F.svc.itemName, branch: F.svc.scope === 'Branch' ? F.svc.branch : '', qty: v.qty, amount: v.amount, tax: v.tax || '0' });
      return Object.assign(common, { type: v.type, head: v.head, itemName: v.itemName.toUpperCase(), dept: v.dept, scope: v.scope, branch: v.scope === 'Branch' ? v.branch : '', deliveryLoc: v.deliveryLoc,
        payMode: v.payMode, payDays: v.payDays, cycle: v.cycle, cycleN: String(v.cycle === 'Custom' ? months() : 1), cycleUnit: 'months', stdQty: v.stdQty, stdRate: v.stdRate, stdTaxPct: v.stdTaxPct,
        escPct: v.escPct, escNext: v.escNext, escEvery: v.escEvery, glCode: v.glCode, sac: v.sac, gstin: v.gstin.toUpperCase(), tdsRate: v.tdsRate, tdsSection: v.tdsSection, taxType: v.taxType });
    }
    /* a bill in another currency: what it said, kept with the invoice */
    function abroad() {
      var x = INV[CUR], b = x.read && x.read.readable ? x.read.fields : {};
      return b.currency && b.currency !== 'INR' && b.total != null && +x.rate ? 'Bill of ' + cash(b.total, b.currency) + ' at \u20b9' + x.rate : '';
    }
    function sendWord() { return INV.length > 1 ? 'Register ' + INV.length + ' invoices' : 'Register invoice'; }
    function submit() {
      if (busy) return;
      if (INV.some(function (x) { return x.files.some(function (y) { return (READS.get(y) || {}).s === 'wait'; }); })) { toast('A bill is still being read. Wait a moment', 'info'); return; }
      var miss = needsAll().filter(function (x) { return !x[2]; });
      if (miss.length && miss[0][3] !== CUR && !needs().some(function (x) { return !x[2]; })) goTo(miss[0][3]);
      needs().forEach(function (x) { bad(x[0], !x[2]); });
      if (miss.length) {
        var here = needs().filter(function (x) { return !x[2]; }); if (here.length) miss = here;
        var w = view.querySelector('[data-field="' + miss[0][0] + '"]');
        if (w) { w.scrollIntoView({ block: 'center', behavior: 'smooth' }); var i = w.querySelector('.ri-pick-b,input,select'); if (i) i.focus({ preventScroll: true }); }
        toast('Still needed' + (INV.length > 1 ? ' on invoice ' + (CUR + 1) : '') + ': ' + miss.map(function (x) { return x[0] === 'invDate' && F.v.invDate ? 'an invoice date that is not in the future' : x[1].toLowerCase(); }).join(', '), 'fail'); return;
      }
      if (over()) {
        alertBox(twice() ? 'The same invoice twice' : poProblem() ? (pos().length > 1 ? 'Check the purchase orders' : 'More than the purchase order has left') : 'These services cannot share an invoice', '<p>' + esc(twice() || poProblem() || tdsProblem()) + '</p>');
        return;
      }
      F.count = F.sent.length + INV.length; send();
    }
    /* one invoice after the other, always the first of those left. One that is registered leaves the form. */
    function send() {
      hold(); load(0);
      var fd = new FormData(); fd.append('id', F.id); fd.append('data', JSON.stringify(Object.assign(payload(), F.self ? { selfPaid: true, proofs: PROOFS.length } : {})));
      /* the proofs go last: AIMS is told how many of the files they are */
      FILES.concat(F.self ? PROOFS : []).forEach(function (x) { fd.append('files[]', x, x.name); });
      busy = true; var b = q('.ri-sum .big'), bar = b.querySelector('.ri-prog'), label = b.querySelector('span'), form = q('.ri-form');
      var nth = F.count > 1 ? ' ' + (F.sent.length + 1) + ' of ' + F.count : '', rec = { no: '', num: F.v.invNo.trim(), net: money().net, from: F.v.periodFrom, used: shares() };
      form.classList.add('busy'); b.classList.add('busy'); b.disabled = true; label.textContent = 'Uploading' + nth;
      var x = new XMLHttpRequest(), sent = F;
      x.upload.onprogress = function (e) { if (e.lengthComputable) { bar.style.width = Math.round(e.loaded / e.total * 90) + '%'; if (e.loaded === e.total) label.textContent = 'Saving' + nth + ' in AIMS'; } };
      x.onloadend = function () {
        if (dead || F !== sent) return;
        var r = null; try { r = JSON.parse(x.responseText); } catch (err) { r = null; }
        bar.style.width = '0';
        if (x.status >= 200 && x.status < 300 && r && r.ok) {
          rec.no = r.no; F.sent.push(rec);
          if (F.fresh && !F.made) F.made = String(r.service || '').split(', ').pop();
          rec.used.forEach(function (y) { y.p.balance = r2(y.p.balance - y.amount); y.p.used = r2(y.p.used + y.amount); y.left = y.p.balance; });
          if (INV.length < 2) { busy = false; return done(); }
          INV.shift(); load(0); return send();
        }
        busy = false; form.classList.remove('busy'); b.classList.remove('busy'); drawRest(); recalc();
        /* no clear answer: it may be in AIMS already. The same id is never booked twice. */
        var unsure = !r || !x.status || r.unsure;
        var ahead = F.sent.length ? '<p><b>' + F.sent.length + ' of ' + F.count + ' are registered</b> (' + F.sent.map(function (y) { return esc(y.num); }).join(', ') + '). ' + esc(rec.num) + ' is not' + (INV.length > 1 ? ', nor are the ones after it' : '') + '.</p>' : '';
        alertBox(unsure ? 'No answer from the server' : F.sent.length ? 'Some invoices are not registered' : INV.length > 1 ? 'The invoices were not registered' : 'The invoice was not registered',
          ahead + '<p>' + esc(words(x.status, r)) + '.</p><p>' + (unsure ? 'It may still have been saved. Press the button again: it cannot be entered twice.' : 'Nothing you entered is lost.') + '</p>', unsure ? 'warn' : 'fail');
        if (!unsure && pos().length) loadPos();
      };
      ready().then(function () {
        if (dead || F !== sent) return;
        x.open('POST', base + '/submit');
        var h = headers(); Object.keys(h).forEach(function (k) { x.setRequestHeader(k, h[k]); });
        x.send(fd);
      });
    }
    function done() {
      var name = F.provider, all = F.sent, one = all.length === 1, left = {};
      all.forEach(function (x) { x.used.forEach(function (y) { left[y.p.no] = y.left; }); });
      M = null;                                               /* the service has moved to its next cycle */
      F = null; INV = []; FILES = []; PROOFS = []; filter = ''; query = '';
      view.innerHTML = '<div class="ri-card ri-done"><svg width="80" height="80" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="36"/><path d="M24 41l11 11 21-23"/></svg>'
        + '<h2>' + (one ? 'Invoice registered' : all.length + ' invoices registered') + '</h2><p>' + esc(name) + ' \u00b7 ' + (one ? esc(all[0].num) + ' \u00b7 ' : '') + inr(all.reduce(function (t, x) { return t + x.net; }, 0)) + '</p>'
        + (one ? '<div class="ri-ticket"><small>AIMS service order</small><b class="ri-mono">' + esc(all[0].no) + '</b></div>'
          : '<table class="ri-split ri-sent"><thead><tr><th>Invoice</th><th>AIMS service order</th><th class="n">Amount</th></tr></thead><tbody>' + all.map(function (x) { return '<tr><td data-l="Invoice"><b>' + esc(x.num) + '</b></td><td data-l="AIMS service order" class="ri-mono">' + esc(x.no) + '</td><td data-l="Amount" class="n">' + inr(x.net) + '</td></tr>'; }).join('') + '</tbody></table>')
        + Object.keys(left).map(function (n) { return '<p class="ri-dim">' + esc(n) + ': ' + (left[n] <= 0.5 ? 'fully invoiced' : inr(left[n]) + ' left') + '</p>'; }).join('')
        + '<div class="ri-done-a"><button type="button" class="ri-btn" data-act="new">' + icon('plus') + '<span>Register another</span></button><button type="button" class="ri-btn primary" data-act="list" data-first>See its status</button></div></div>';
      q('[data-first]').focus(); el.scrollIntoView({ block: 'start' });
    }

    /* ------------------------------------------------------------ events */
    function onClick(e) {
      var inPick = e.target.closest('[data-pick]'); if (!inPick) openPick(null);
      var t = e.target.closest('button,[data-row]'); if (!t || !box.contains(t)) return;
      if (t.hasAttribute('data-file')) return openFile(t.getAttribute('data-file'), t.getAttribute('data-name'));
      if (t.hasAttribute('data-del')) return askDelete(t.getAttribute('data-del'));
      if (t.hasAttribute('data-drop')) return drop(t.getAttribute('data-drop'), t);
      if (t.hasAttribute('data-open')) return openRow(t.getAttribute('data-open'));
      if (t.hasAttribute('data-row')) return openRow(t.getAttribute('data-row'));
      if (t.hasAttribute('data-tab')) { filter = t.getAttribute('data-tab'); return drawRows(); }
      if (t.hasAttribute('data-go')) {
        var part = q('[data-sec="' + t.getAttribute('data-go') + '"]'), first = part && part.querySelector('.ri-pick-b:not([disabled]),input,select');
        if (part) { part.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (first) first.focus({ preventScroll: true }); }
        return;
      }
      if (t.hasAttribute('data-inv')) return goTo(+t.getAttribute('data-inv'), true);
      if (t.hasAttribute('data-dropinv')) return dropInv(+t.getAttribute('data-dropinv'));
      if (t.hasAttribute('data-unfile')) {
        FILES.splice(+t.getAttribute('data-unfile'), 1);
        if (!FILES.length) INV[CUR].read = null;
        drawFiles(); drawInvs(); return drawNeed();
      }
      if (t.hasAttribute('data-unproof')) { PROOFS.splice(+t.getAttribute('data-unproof'), 1); drawFiles(); return drawNeed(); }
      if (t.classList.contains('ri-pick-b')) return openPick(t.getAttribute('aria-expanded') === 'true' ? null : inPick);
      var act = t.getAttribute('data-act');
      if (act === 'picked') { openPick(null); inPick.querySelector('.ri-pick-b').focus(); }
      else if (act === 'close') closeLayer();
      else if (act === 'new') showForm();
      else if (act === 'reload') loadList();
      else if (act === 'more') { t.disabled = true; loadList(true); }
      else if (act === 'pos') loadPos();
      else if (act === 'addinv') addInv();
      else if (act === 'proofall') {
        var full = 0; hold();
        INV.forEach(function (x, i) { if (i !== CUR) PROOFS.forEach(function (y) { if (x.proofs.some(function (z) { return same(z, y); })) return; if (x.files.length + x.proofs.length < F.lim.files) x.proofs.push(y); else full++; }); });
        toast(full ? 'Some invoices already have ' + F.lim.files + ' files' : 'The proof is on all ' + INV.length + ' invoices', full ? 'fail' : 'pass'); recalc();
      }
      else if (act === 'list') {
        if (busy) return;
        showList(); loadList();
      }
    }
    function onInput(e) {
      var t = e.target;
      if (t.getAttribute('data-act') === 'search') {
        clearTimeout(searchTimer); searchTimer = setTimeout(function () { query = t.value.trim(); loadList(); }, 350); return; }
      if (!F || !t.getAttribute) return;
      if (t.hasAttribute('data-self')) {
        if (e.type !== 'change') return;
        F.self = t.checked;
        INV.forEach(function (x) { if (F.self && x.files.length + x.proofs.length > F.lim.files) x.proofs.length = 0; });
        drawSelf(); recalc(); return;
      }
      if (t.hasAttribute('data-bills')) { if (e.type === 'change' && t.files.length) { var got = [].slice.call(t.files); t.value = ''; addBills(got); } return; }
      if (t.hasAttribute('data-rate')) {
        INV[CUR].rate = t.value.trim(); ['amount', 'tax', 'stdRate'].forEach(function (k) { delete F.touched['my:' + k]; }); fromBill(); show(); drawRead(); recalc(); return;
      }
      if (t.hasAttribute('data-tick')) {
        if (e.type !== 'change') return;
        if (t.getAttribute('data-tick') === 'svc') return setService();
        /* "No purchase order" and an order exclude each other */
        if (t.checked) [].forEach.call(view.querySelectorAll('[data-tick="po"]'), function (i) { if ((i.value === NOPO) !== (t.value === NOPO)) i.checked = false; });
        var now = ticked('po'); F.pos = F.pos.filter(function (x) { return now.indexOf(x) >= 0; });
        now.forEach(function (x) { if (F.pos.indexOf(x) < 0) F.pos.push(x); });
        INV.forEach(function (x) { x.share = {}; }); F.share = INV[CUR].share; bad('po', false); drawPick('po'); recalc(); return;
      }
      if (t.hasAttribute('data-share')) {
        if (t.value.trim() === '') delete F.share[t.getAttribute('data-share')]; else if (e.type === 'input') F.share[t.getAttribute('data-share')] = t.value;
        recalc(); return;
      }
      if (t.hasAttribute('data-line')) { F.line[t.getAttribute('data-line')][t.getAttribute('data-k')] = t.value; bad('lines', false); recalc(); return; }
      var n = t.getAttribute('data-f'); if (!n || n === 'provider') return;
      if (e.type === 'change' && F.v[n] === t.value) return;
      F.v[n] = t.value; bad(n, false); if (OWN.indexOf(n) >= 0) F.touched['my:' + n] = t.value !== '';
      if (n === 'periodTo' || n === 'dueDate') F.touched[n] = !!t.value;
      if (n === 'head') {
        var h = (M.heads || []).filter(function (x) { return x.name === t.value; })[0] || {};
        put('type', h.kind || 'Bill'); if (h.dept && (M.depts || []).indexOf(h.dept) >= 0) put('dept', h.dept);
        put('payMode', h.payMode || 'Arrears'); put('payDays', String(h.payDays || 0)); put('glCode', h.gl || ''); put('sac', h.sac || '');
        put('tdsRate', String(+h.tds || 0)); put('tdsSection', h.tdsSection || '');
      }
      if (n === 'stdTaxPct' && !CUR) { var tt = 'GST ' + (+t.value || 0) + '%', all = (M.options || {}).taxTypes || []; put('taxType', +t.value && all.indexOf(tt) >= 0 ? tt : +t.value ? F.v.taxType : 'No GST'); }
      if (n === 'branch') { var loc = f('deliveryLoc'); loc.innerHTML = opts(places(), F.v.deliveryLoc, 'Choose'); }
      sync(); recalc();
    }
    function onSubmit(e) { e.preventDefault(); submit(); }
    function outside(e) { if (F && !box.contains(e.target)) openPick(null); }
    document.addEventListener('mousedown', outside);
    box.addEventListener('click', onClick);
    box.addEventListener('input', onInput);
    box.addEventListener('change', onInput);
    box.addEventListener('submit', onSubmit);

    showList(); loadList();
    return { destroy: function () {
      dead = true; watch.disconnect(); clearTimeout(searchTimer);
      document.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', outside); closeLayer(); el.innerHTML = '';
    } };
  }

  root.RegisterInvoice = { mount: mount };
})(window);

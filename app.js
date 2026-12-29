{
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rs = n => 'Rs ' + Number(n || 0).toLocaleString('en-IN');
const pad = n => String(n).padStart(2, '0');
const dayKey = ts => { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const dayLabel = k => { const [y, m, d] = k.split('-'); return d + '-' + m + '-' + y; };
const clock = ts => { const d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };

// page = paper size; w = printable label width (mm); h = fixed sticker height, or null for a roll
const SIZES = {
  '50x75': { page: [50, 75], w: 46, h: 71 },
  '75x100': { page: [75, 100], w: 71, h: 96 },
  '58roll': { page: [58, null], w: 48, h: null },
  '80roll': { page: [80, null], w: 72, h: null },
};
const BULK_QTY = 5;

// ---------- storage ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { alert('Storage is full. Export History and lower the days kept.'); return false; } },
};
const DEFAULTS = { restaurant: 'ERODE GANAPATHY VILAS', size: '50x75', copies: '1', keepDays: 15, showPhone: true, sheetUrl: '', sheetSecret: '' };
let settings = Object.assign({}, DEFAULTS, store.get('egv_settings', {}));
let history = store.get('egv_history', []);
let orders = [];
let queue = store.get('egv_queue', []);
let syncing = false, syncErr = '';

// ---------- Google Sheet ----------
const sheetOn = () => !!(settings.sheetUrl && settings.sheetSecret);
async function callSheet(payload) {
  // text/plain avoids a CORS preflight, which Apps Script does not answer.
  const r = await fetch(settings.sheetUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(Object.assign({ secret: settings.sheetSecret }, payload)) });
  let j;
  try { j = await r.json(); } catch (e) { throw new Error('Not a valid web app URL, or access is not set to "Anyone"'); }
  if (!j.ok) throw new Error(j.error || 'Sheet error');
  return j;
}
function showSync() {
  const el = $('#sync');
  if (!sheetOn()) el.textContent = 'Sheet: not connected';
  else if (queue.length) el.textContent = `Sheet: ${queue.length} waiting${syncErr ? ' (no connection)' : ''}`;
  else el.textContent = 'Sheet: saved \u2713';
}
async function sync() {
  showSync();
  if (!sheetOn() || !queue.length || syncing || !navigator.onLine) return;
  syncing = true;
  try {
    const batch = queue.slice(0, 50);
    await callSheet({ action: 'add', orders: batch });
    const sent = new Set(batch.map(o => o.key + '|' + o.printedAt));
    queue = queue.filter(o => !sent.has(o.key + '|' + o.printedAt));
    store.set('egv_queue', queue); syncErr = '';
  } catch (e) { syncErr = e.message; }
  finally { syncing = false; showSync(); if (queue.length && !syncErr) setTimeout(sync, 200); }
}
function enqueue(recs) { if (!sheetOn()) return; queue.push(...recs); store.set('egv_queue', queue); sync(); }
// Ask the Sheet whether these orders were printed before (catches prints from another day or device).
async function checkSheet(list) {
  if (!sheetOn() || !list.length || !navigator.onLine) return;
  try {
    const j = await callSheet({ action: 'check', keys: list.map(o => o.key) });
    let hit = false;
    for (const o of list) if (j.printed[o.key] !== undefined) { o.sheetPrintedAt = j.printed[o.key] || 1; hit = true; }
    if (hit) render();
  } catch (e) { /* offline: local check still works */ }
}

function prune() {
  const cut = Date.now() - settings.keepDays * 864e5;
  history = history.filter(h => h.printedAt >= cut);
  store.set('egv_history', history);
}
const printedBefore = key => history.filter(h => h.key === key).sort((a, b) => b.printedAt - a.printedAt)[0];
const prevPrint = o => printedBefore(o.key) || (o.sheetPrintedAt ? { printedAt: o.sheetPrintedAt } : null);

// ---------- label ----------
function labelHTML(o, size) {
  const sz = SIZES[size] || SIZES['50x75'];
  const qty = o.items.reduce((a, i) => a + i.qty, 0);
  const bulk = o.items.some(i => i.qty >= BULK_QTY);
  const items = o.items.map(i => `<div class="l-item"><span>${esc(i.name)}</span><b>x ${esc(i.qty)}</b></div>`).join('');
  const pay = o.collect > 0
    ? `<div class="l-pay cod">COLLECT ${esc(rs(o.collect))}</div>`
    : `<div class="l-pay paid">PAID - DO NOT COLLECT</div>`;
  const cust = [o.name, settings.showPhone ? o.phone : ''].filter(Boolean).map(esc).join(' &middot; ');
  return `<div class="label" style="--w:${sz.w}">
    <div class="l-rest">${esc(settings.restaurant)}</div>
    <div class="l-src"><span>${esc(o.source)}</span><span>#${esc(o.orderId)}</span></div>
    <div class="l-seat"><div><small>COACH</small><b>${esc(o.coach || '?')}</b></div><div><small>SEAT</small><b>${esc(o.seat || '?')}</b></div></div>
    <div class="l-train">${esc(o.trainNo)} ${esc(o.trainName)}</div>
    <div class="l-when">${esc(o.date)}  ${o.time ? 'ETA ' + esc(o.time) : ''}</div>
    <div class="l-items">${bulk ? `<div class="l-bulk">BULK ORDER - ${qty} ITEMS</div>` : ''}${items}</div>
    ${pay}
    ${cust ? `<div class="l-cust">${cust}</div>` : ''}
    ${o.note ? `<div class="l-note">Note: ${esc(o.note)}</div>` : ''}
  </div>`;
}

// Shrink text so a label fits a fixed-height sticker.
function fitLabels(container, size) {
  const sz = SIZES[size];
  if (!sz.h) return;
  const maxPx = sz.h * 96 / 25.4;
  container.querySelectorAll('.label').forEach(el => {
    let fs = 1;
    el.style.setProperty('--fs', fs);
    while (el.scrollHeight > maxPx && fs > 0.55) { fs -= 0.05; el.style.setProperty('--fs', fs.toFixed(2)); }
  });
}

// ---------- reading ----------
function readInput(text) {
  const parsed = EGVParsers.parseOrders(text);
  const seen = new Set(); let dupInPaste = 0;
  const fresh = [];
  for (const o of parsed) {
    if (seen.has(o.key)) { dupInPaste++; continue; }
    seen.add(o.key); fresh.push(o);
  }
  // Keep orders already on screen, add the new ones.
  const have = new Set(orders.map(o => o.key));
  const added = fresh.filter(o => !have.has(o.key));
  orders.push(...added);
  checkSheet(added);
  const msg = [];
  if (!parsed.length && text.trim()) msg.push('Could not recognise this order format. Check that the whole message was copied.');
  if (dupInPaste) msg.push(`${dupInPaste} repeated order${dupInPaste > 1 ? 's were' : ' was'} removed from this paste.`);
  render(msg.join(' '));
}

// ---------- small UI helpers ----------
let toastT;
function toast(msg, ms = 3500) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}
function ask(title, msg, ok = 'Yes') {
  return new Promise(res => {
    const d = $('#ask');
    $('#ask-title').textContent = title; $('#ask-msg').textContent = msg; $('#ask-ok').textContent = ok;
    d.returnValue = '';
    d.addEventListener('close', () => res(d.returnValue === 'yes'), { once: true });
    d.showModal();
  });
}

function render(notice) {
  if (notice) toast(notice, 5000);
  $('#empty').hidden = orders.length > 0;
  const sum = $('#summary');
  sum.hidden = !orders.length;
  if (orders.length) {
    const cod = orders.filter(o => o.collect > 0);
    const dups = orders.filter(prevPrint).length;
    sum.innerHTML = `<div class="tile"><b>${orders.length}</b><span>parcels</span></div>
      <div class="tile cash"><b>${esc(rs(cod.reduce((a, o) => a + o.collect, 0)))}</b><span>cash to collect (${cod.length})</span></div>
      ${dups ? `<div class="tile warn"><b>${dups}</b><span>printed before</span></div>` : ''}
      <span class="grow"></span>
      <button class="ghost" data-act="clear-list">Clear list</button>
      <button class="primary big" data-act="print-all"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>Print all ${orders.length}</button>`;
  }
  // Group by train + time, earliest first.
  const sorted = [...orders].sort((a, b) => a.when - b.when || String(a.trainNo).localeCompare(b.trainNo));
  const groups = [];
  for (const o of sorted) {
    const day = dayKey(o.when);
    const g = groups.find(g => g.trainNo === o.trainNo && g.time === o.time && g.day === day);
    if (g) g.list.push(o); else groups.push({ trainNo: o.trainNo, trainName: o.trainName, time: o.time, date: o.date, day, list: [o] });
  }
  $('#groups').innerHTML = groups.map(g => {
    const col = g.list.reduce((a, o) => a + (o.collect || 0), 0);
    return `<div class="group" style="--n:${g.list.length}"><div class="ghead"><span class="train"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 21l-2 0 2-4M15 21h2l-2-4"/><circle cx="9" cy="14" r=".8"/><circle cx="15" cy="14" r=".8"/></svg>${esc(g.trainNo || 'Train ?')} ${esc(g.trainName)}</span>
      <span>${esc(g.date)} &middot; ETA ${esc(g.time || '--:--')}</span>
      <span>${g.list.length} parcel${g.list.length > 1 ? 's' : ''}${col ? ' &middot; collect ' + esc(rs(col)) : ''}</span></div>
      <div class="cards">${g.list.map(cardHTML).join('')}</div></div>`;
  }).join('');
}

function cardHTML(o) {
  const prev = prevPrint(o);
  const i = orders.indexOf(o);
  return `<div class="card${prev ? ' dup' : o.missing.length ? ' miss' : ''}">
    <div class="chead"><span class="chip">${esc(o.source)}</span>
      ${o.collect > 0 ? `<span class="chip cod">COD ${esc(rs(o.collect))}</span>` : '<span class="chip paid">Paid</span>'}
      ${prev ? `<span class="chip warn">Printed ${esc(dayLabel(dayKey(prev.printedAt)))} ${esc(clock(prev.printedAt))}</span>` : ''}
      ${o.missing.length ? `<span class="chip miss">Check ${esc(o.missing.join(', '))}</span>` : ''}</div>
    <div class="preview">${labelHTML(o, settings.size)}</div>
    <div class="row"><button class="primary small" data-act="print" data-i="${i}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>Print</button>
      <button class="small" data-act="edit" data-i="${i}">Edit</button>
      <button class="small ghost danger" data-act="remove" data-i="${i}">Remove</button></div>
  </div>`;
}

// ---------- printing ----------
async function printOrders(list, { reprint = false } = {}) {
  if (!list.length) return;
  if (!reprint) {
    const dups = list.filter(prevPrint);
    if (dups.length && !(await ask('Already printed', `${dups.length === 1 ? 'This order was' : dups.length + ' of these orders were'} printed before:\n${dups.map(o => '#' + o.orderId + '  ' + o.coach + '/' + o.seat).join('\n')}\n\nPrint again only if the old label was lost.`, 'Print again'))) return;
  }
  const sz = SIZES[settings.size];
  const copies = +settings.copies || 1;
  const area = $('#print-area');
  area.innerHTML = list.flatMap(o => Array(copies).fill(labelHTML(o, settings.size))).join('');
  area.style.display = 'block';
  fitLabels(area, settings.size);
  let pageH = sz.page[1];
  if (!pageH) { // roll paper: page as tall as the longest label
    const tallest = Math.max(...[...area.querySelectorAll('.label')].map(el => el.scrollHeight));
    pageH = Math.ceil(tallest * 25.4 / 96) + 6;
  }
  area.style.display = '';
  $('#page-style').textContent = `@page{size:${sz.page[0]}mm ${pageH}mm;margin:0}
    @media print{#print-area .label{margin:${(sz.page[0] - sz.w) / 2}mm;${sz.h ? `height:${sz.h}mm;` : ''}}}`;
  if (!reprint) {
    const now = Date.now(), recs = [];
    for (const o of list) {
      const { raw, missing, sheetPrintedAt, ...rec } = o;
      rec.printedAt = now; history.push(rec); recs.push(rec);
    }
    store.set('egv_history', history);
    enqueue(recs);
  }
  setTimeout(() => {
    window.print(); render(); renderHistory();
    toast(`${list.length} label${list.length > 1 ? 's' : ''} sent to printer${!reprint && sheetOn() ? ' · saving to Sheet' : ''}`);
  }, 50);
}

// ---------- history ----------
function renderHistory() {
  const days = [...new Set(history.map(h => dayKey(h.printedAt)))].sort().reverse();
  const today = dayKey(Date.now());
  if (!days.includes(today)) days.unshift(today);
  const sel = $('#h-day'); const cur = sel.value || today;
  sel.innerHTML = days.map(d => `<option value="${d}">${d === today ? 'Today' : esc(dayLabel(d))}</option>`).join('') + '<option value="all">All days</option>';
  sel.value = days.includes(cur) || cur === 'all' ? cur : today;
  const q = $('#h-search').value.trim().toLowerCase();
  const rows = history
    .filter(h => sel.value === 'all' || dayKey(h.printedAt) === sel.value)
    .filter(h => !q || [h.orderId, h.phone, h.name, h.trainNo, h.trainName, h.coach + h.seat, h.coach + '-' + h.seat, h.source].join(' ').toLowerCase().includes(q))
    .sort((a, b) => b.printedAt - a.printedAt);
  // Stats: one tile per app plus totals (each order counted once even if reprinted).
  const uniq = [...new Map(rows.map(h => [h.key, h])).values()];
  const by = {};
  for (const h of uniq) by[h.source] = (by[h.source] || 0) + 1;
  const col = uniq.reduce((a, h) => a + (h.collect || 0), 0);
  const paid = uniq.filter(h => !(h.collect > 0)).reduce((a, h) => a + (h.total || 0), 0);
  $('#h-stats').innerHTML = `<div class="stat"><b>${uniq.length}</b><span>orders</span></div>`
    + Object.entries(by).map(([k, v]) => `<div class="stat"><b>${v}</b><span>${esc(k)}</span></div>`).join('')
    + `<div class="stat"><b>${esc(rs(col))}</b><span>cash to collect</span></div><div class="stat"><b>${esc(rs(paid))}</b><span>paid online</span></div>`;
  $('#h-rows').innerHTML = rows.map(h => {
    const i = history.indexOf(h);
    return `<tr><td>${esc(dayLabel(dayKey(h.printedAt)))} ${esc(clock(h.printedAt))}</td><td>${esc(h.source)}</td><td>${esc(h.orderId)}</td>
      <td>${esc(h.trainNo)} ${esc(h.trainName)}<br><span class="muted">${esc(h.date)} ${esc(h.time)}</span></td><td>${esc(h.coach)}/${esc(h.seat)}</td>
      <td>${h.items.map(it => esc(it.qty + ' x ' + it.name)).join('<br>')}</td><td class="num">${esc(rs(h.total))}</td>
      <td>${h.collect > 0 ? 'COD ' + esc(rs(h.collect)) : 'Paid'}</td><td>${esc(h.name)}<br>${esc(h.phone)}</td>
      <td><button class="small" data-act="reprint" data-i="${i}">Reprint</button></td></tr>`;
  }).join('');
  $('#h-empty').hidden = rows.length > 0;
  // Label cells for the narrow (stacked) layout.
  const heads = [...document.querySelectorAll('.htable th')].map(th => th.textContent);
  document.querySelectorAll('#h-rows tr').forEach(tr => [...tr.cells].forEach((td, k) => td.dataset.l = heads[k] || ''));
}

function exportCSV() {
  const cols = ['Printed at', 'App', 'Order no', 'Delivery date', 'ETA', 'Train no', 'Train name', 'Station', 'Coach', 'Seat', 'Items', 'Order total', 'Payment', 'Amount to collect', 'Customer', 'Phone', 'Note'];
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lines = [cols.map(q).join(',')].concat([...history].sort((a, b) => a.printedAt - b.printedAt).map(h => [
    dayLabel(dayKey(h.printedAt)) + ' ' + clock(h.printedAt), h.source, h.orderId, h.date, h.time, h.trainNo, h.trainName, h.station, h.coach, h.seat,
    h.items.map(i => i.qty + ' x ' + i.name).join('; '), h.total, h.collect > 0 ? 'COD' : 'Paid', h.collect, h.name, h.phone, h.note,
  ].map(q).join(',')));
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'EGV-orders-' + dayKey(Date.now()) + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- edit ----------
let editing = null;
function openEdit(i) {
  editing = orders[i];
  const f = $('#edit-form');
  for (const k of ['orderId', 'source', 'coach', 'seat', 'trainNo', 'trainName', 'date', 'time', 'total', 'collect', 'name', 'phone', 'note']) f.elements[k].value = editing[k] ?? '';
  f.elements.items.value = editing.items.map(i => i.qty + ' x ' + i.name).join('\n');
  $('#edit').showModal();
}
$('#edit').addEventListener('close', () => {
  if ($('#edit').returnValue !== 'save' || !editing) return;
  const f = $('#edit-form'), o = editing;
  for (const k of ['orderId', 'source', 'coach', 'seat', 'trainNo', 'trainName', 'date', 'time', 'name', 'phone', 'note']) o[k] = f.elements[k].value.trim();
  o.total = parseInt(f.elements.total.value, 10) || 0;
  o.collect = parseInt(f.elements.collect.value, 10) || 0;
  o.payment = o.collect > 0 ? 'COD' : 'PAID';
  o.items = f.elements.items.value.split('\n').map(l => l.match(/^\s*(\d+)\s*x\s*(.+)$/i) || l.match(/^\s*(.+?)\s+x\s*(\d+)\s*$/i))
    .filter(Boolean).map(m => /^\d+$/.test(m[1]) ? { qty: +m[1], name: m[2].trim() } : { qty: +m[2], name: m[1].trim() });
  o.missing = ['orderId', 'coach', 'seat', 'trainNo'].filter(k => !o[k]);
  if (!o.items.length) o.missing.push('items');
  o.key = o.source + ':' + o.orderId;
  o.dateFixed = true; // dates typed in Edit are always dd-mm-yyyy
  o.when = EGVParsers.sortKey(o);
  if (o.date) o.date = EGVParsers.fmtDate(o.when);
  editing = null; render();
});

// ---------- settings ----------
function loadSettingsForm() {
  const f = $('#settings');
  for (const k of ['restaurant', 'size', 'copies', 'keepDays', 'sheetUrl', 'sheetSecret']) f.elements[k].value = settings[k] || '';
  f.elements.showPhone.checked = !!settings.showPhone;
  $('#brand-name').textContent = settings.restaurant;
}
$('#settings').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  settings = { restaurant: f.elements.restaurant.value.trim() || DEFAULTS.restaurant, size: f.elements.size.value, copies: f.elements.copies.value,
    keepDays: Math.max(10, Math.min(90, parseInt(f.elements.keepDays.value, 10) || 15)), showPhone: f.elements.showPhone.checked,
    sheetUrl: f.elements.sheetUrl.value.trim(), sheetSecret: f.elements.sheetSecret.value.trim() };
  store.set('egv_settings', settings); prune(); loadSettingsForm(); render(); renderHistory(); sync();
  toast('Settings saved');
});

// ---------- demo data (invented customers) ----------
const DEMO = `NEW ORDER !!
-----
ORDER NO: 90000001
PAYMODE: COD
-----
DELIVERY: 24-12-2026, ETA: 19:23
STATION: JOLARPETTAI (JTJ)
TRAIN: 12685, MAS MAQ SF EXP
COACH: B3, SEAT: 22
-----
ITEM DETAILS
************
Idly Vada Combo X 1
Poori Sabji X 2
************
DELIVERY CHARGE: Rs 0
NET TOTAL: Rs 440
-----
CUSTOMER DETAILS
-----
NAME: Demo Customer One
MOB: 9000000001
-----
THANKYOU :) TEAM YATRIBHOJAN
*Order From YatriRestro*
*Order Id : #1000000002*
-----------------------------
Outlet Name- ERODE GANAPATHY VILAS
Station Code/Name - JOLARPETTAI JN-JTJ
-----------------------------
*Delivery Details*
🤵 Demo Customer Two |  📞 9000000002 |  🚊 20630-SABARI SF EXP |  💺 S4-25 | ⏰ 24-Dec 19:53
-----------------------------
*Order Items*
Mini Meals - 1 | Chapati 3 pcs - 1 | 
-----------------------------
*Amount-365 - CASH_ON_DELIVERY*
-----------------------------
Thank You.
New Order Notification

Order Details:
- IRCTC Order ID: *2500000003*
- Name: *Demo Customer Three*
- Phone: 9000000003
- Payment Type: *PRE_PAID*
- Train: *20630/SABARI SF EXP*
- Station: *JOLARPETTAI JN*
- Arrival Time: *19:53*
- Arrival Date: *24-12-2026*
- Coach & Seat: *A1*/*44*

Menu Items:
*6 x MINI TIFFIN (Veg), 1 x ONION UTTAPAM WITH SAMBAR AND COCONUT CHUTNEY (Veg),*

Order Total: ₹*1477*
Amount to Collect: ₹*0*

Customer Note: *Less spicy please*

This is an automated notification.`;

// ---------- events ----------
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const i = +b.dataset.i;
  if (b.dataset.tab) {
    document.querySelectorAll('.tabs button').forEach(t => t.setAttribute('aria-selected', t === b));
    document.querySelectorAll('.tab').forEach(s => s.hidden = s.id !== 'tab-' + b.dataset.tab);
    if (b.dataset.tab === 'history') renderHistory();
    return;
  }
  switch (b.dataset.act || b.id) {
    case 'btn-read': readInput($('#input').value); $('#input').value = ''; break;
    case 'btn-clear': $('#input').value = ''; break;
    case 'btn-paste':
      {
        const manual = () => { $('#manual').open = true; $('#input').focus(); toast('Long-press in the box and choose Paste, then tap Read orders.'); };
        if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText()
          .then(t => { if (!t.trim()) return toast('Nothing copied yet. Copy an order in WhatsApp first.'); readInput(t); }).catch(manual);
        else manual();
      }
      break;
    case 'btn-demo': readInput(DEMO); break;
    case 'print-all': printOrders([...orders].sort((a, b) => a.when - b.when)); break;
    case 'clear-list': ask('Clear the list?', 'This removes the orders from this screen. Printed orders stay in History.', 'Clear').then(y => { if (y) { orders = []; render(); } }); break;
    case 'print': printOrders([orders[i]]); break;
    case 'edit': openEdit(i); break;
    case 'remove': orders.splice(i, 1); render(); break;
    case 'reprint': printOrders([history[i]], { reprint: true }); break;
    case 'btn-export': exportCSV(); break;
    case 'btn-sheet-test': {
      const f = $('#settings'), msg = $('#sheet-msg');
      const saved = { u: settings.sheetUrl, s: settings.sheetSecret };
      settings.sheetUrl = f.elements.sheetUrl.value.trim(); settings.sheetSecret = f.elements.sheetSecret.value.trim();
      msg.textContent = 'Checking…';
      callSheet({ action: 'ping' }).then(j => { msg.textContent = 'Connected to "' + j.sheet + '". Tap Save settings to keep it.'; })
        .catch(e => { msg.textContent = 'Not connected: ' + e.message; })
        .finally(() => { settings.sheetUrl = saved.u; settings.sheetSecret = saved.s; });
      break;
    }
    case 'btn-sheet-upload':
      if (!sheetOn()) { $('#sheet-msg').textContent = 'Save the web app URL and secret key first.'; break; }
      enqueue(history.map(h => Object.assign({}, h)));
      $('#sheet-msg').textContent = history.length + ' orders queued. Orders already in the Sheet are skipped.';
      break;
    case 'btn-test': {
      const o = EGVParsers.parseOrders(DEMO)[2];
      o.orderId = 'TEST'; printOrders([o], { reprint: true }); break;
    }
  }
});
$('#h-search').addEventListener('input', renderHistory);
$('#h-day').addEventListener('change', renderHistory);

// ---------- start ----------
prune(); loadSettingsForm(); render(); renderHistory();
const params = new URLSearchParams(location.search);
const shared = [params.get('title'), params.get('text'), params.get('url')].filter(Boolean).join('\n');
if (shared) { readInput(shared); window.history.replaceState(null, '', location.pathname); }
sync(); setInterval(sync, 60000); window.addEventListener('online', sync);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

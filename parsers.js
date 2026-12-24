// Order parsers for Erode Ganapathy Vilas.
// Each parser turns one order message into the same standard order object.
(function (root) {
  'use strict';

  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

  // Start markers of each app's message. Used to split a pasted batch.
  const MARKERS = [
    { source: 'YatriBhojan', re: /NEW ORDER\s*!!/gi },
    { source: 'YatriRestro', re: /Order\s+from\s+Yatri\s*Restro/gi },
    { source: 'Rajbhog Khana', re: /New Order Notification/gi },
  ];

  const clean = s => (s || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
  const grab = (text, re) => { const m = text.match(re); return m ? clean(m[1]) : ''; };
  const num = s => { const n = parseInt(String(s || '').replace(/[^\d]/g, ''), 10); return isNaN(n) ? null : n; };
  const stripEmoji = s => (s || '').replace(/[^\x20-\x7E\u0B80-\u0BFF]/g, ' ').replace(/\s+/g, ' ').trim();

  function splitMessages(text) {
    const hits = [];
    for (const m of MARKERS) {
      m.re.lastIndex = 0;
      let h;
      while ((h = m.re.exec(text))) hits.push({ i: h.index, source: m.source });
    }
    hits.sort((a, b) => a.i - b.i);
    // YatriRestro header sits after a leading "*" — start the slice at the line start.
    return hits.map((h, k) => {
      const start = text.lastIndexOf('\n', h.i) + 1;
      const end = k + 1 < hits.length ? text.lastIndexOf('\n', hits[k + 1].i) + 1 : text.length;
      return { source: h.source, text: text.slice(start, end > start ? end : text.length) };
    });
  }

  // ---------- YatriBhojan ----------
  function parseYatriBhojan(t) {
    const items = [];
    const block = t.split(/ITEM DETAILS/i)[1] || '';
    for (const line of block.split(/DELIVERY CHARGE|NET TOTAL/i)[0].split('\n')) {
      const m = line.replace(/\*/g, '').match(/^\s*(.+?)\s+X\s+(\d+)\s*$/i);
      if (m) items.push({ name: clean(m[1]), qty: +m[2] });
    }
    const pay = grab(t, /PAYMODE\s*:\s*([A-Za-z_ ]+)/i).toUpperCase();
    const total = num(grab(t, /NET TOTAL\s*:\s*Rs\.?\s*([\d,]+)/i));
    const cod = /COD|CASH/.test(pay);
    return {
      orderId: grab(t, /ORDER NO\s*:\s*(\S+)/i),
      payment: cod ? 'COD' : 'PAID',
      total, collect: cod ? total : 0,
      date: grab(t, /DELIVERY\s*:\s*([\d\-\/]+)/i),
      time: grab(t, /ETA\s*:\s*([\d:]+)/i),
      station: grab(t, /STATION\s*:\s*(.+)/i),
      trainNo: grab(t, /TRAIN\s*:\s*([^,\n]+)/i),
      trainName: grab(t, /TRAIN\s*:\s*[^,\n]+,\s*(.+)/i),
      coach: grab(t, /COACH\s*:\s*([^,\n]+)/i),
      seat: grab(t, /SEAT\s*:\s*(\S+)/i),
      name: grab(t, /NAME\s*:\s*(.+)/i),
      phone: grab(t, /MOB\s*:\s*([\d+ ]+)/i).replace(/\s/g, ''),
      note: '', items,
    };
  }

  // ---------- YatriRestro ----------
  function parseYatriRestro(t) {
    const lines = t.split('\n');
    const dl = lines.find(l => (l.match(/\|/g) || []).length >= 3) || '';
    const parts = dl.split('|').map(p => stripEmoji(p));
    let name = '', phone = '', trainNo = '', trainName = '', coach = '', seat = '', date = '', time = '';
    for (const p of parts) {
      if (!p) continue;
      if (/^\+?\d[\d ]{8,}$/.test(p)) phone = p.replace(/\s/g, '');
      else if (/^\d{4,5}\s*-/.test(p)) { const m = p.match(/^(\d{4,5})\s*-\s*(.+)$/); trainNo = m[1]; trainName = m[2]; }
      else if (/^\d{1,2}-[A-Za-z]{3}/.test(p)) { const m = p.match(/^(\S+)\s+([\d:]+)/); if (m) { date = m[1]; time = m[2]; } else date = p; }
      else if (/^[A-Za-z]{1,3}\d{0,2}\s*-\s*\d+$/.test(p)) { const m = p.match(/^(\S+?)\s*-\s*(\d+)$/); coach = m[1]; seat = m[2]; }
      else if (!name) name = p;
    }
    const items = [];
    const iStart = lines.findIndex(l => /Order Items/i.test(l));
    if (iStart >= 0) {
      for (let k = iStart + 1; k < lines.length && !/^\s*[-–]{3,}/.test(lines[k]) && !/Amount/i.test(lines[k]); k++) {
        for (const piece of lines[k].split('|')) {
          const m = piece.replace(/\*/g, '').match(/^\s*(.+?)\s*-\s*(\d+)\s*$/);
          if (m) items.push({ name: clean(m[1]), qty: +m[2] });
        }
      }
    }
    const am = t.replace(/\*/g, '').match(/Amount\s*-?\s*([\d,]+)\s*-\s*([A-Z_]+)/i);
    const total = am ? num(am[1]) : null;
    const cod = am ? /CASH|COD/i.test(am[2]) : false;
    return {
      orderId: grab(t, /Order Id\s*:\s*#?\s*(\d+)/i),
      payment: cod ? 'COD' : 'PAID', total, collect: cod ? total : 0,
      date, time,
      station: grab(t, /Station Code\/Name\s*-\s*(.+)/i),
      trainNo, trainName, coach, seat, name, phone, note: '', items,
    };
  }

  // ---------- Rajbhog Khana (IRCTC) ----------
  function parseRajbhog(t) {
    const lines = t.split('\n');
    const items = [];
    const iStart = lines.findIndex(l => /Menu Items/i.test(l));
    if (iStart >= 0) {
      let k = iStart + 1, buf = '';
      while (k < lines.length && !/Order Total/i.test(lines[k])) buf += ' ' + lines[k++];
      for (const piece of buf.replace(/\*/g, '').split(/,\s*(?=\d+\s*x\s)/i)) {
        const m = piece.match(/(\d+)\s*x\s*(.+?)\s*,?\s*$/i);
        if (m) items.push({ name: clean(m[2]), qty: +m[1] });
      }
    }
    const pay = grab(t, /Payment Type\s*:\s*(\S+)/i).toUpperCase();
    const total = num(grab(t, /Order Total\s*:\s*\S*?([\d,]+)/i));
    let collect = num(grab(t, /Amount to Collect\s*:\s*\S*?([\d,]+)/i));
    if (collect === null) collect = /CASH|COD/.test(pay) ? total : 0;
    const cs = t.replace(/\*/g, '').match(/Coach\s*&\s*Seat\s*:\s*([^\/\n]+)\/\s*(\S+)/i);
    let note = grab(t, /Customer Note\s*:\s*(.+)/i);
    if (/^provide good food\.?$/i.test(note)) note = '';
    return {
      orderId: grab(t, /IRCTC Order ID\s*:\s*\**\s*(\d+)/i),
      payment: collect > 0 ? 'COD' : 'PAID', total, collect,
      date: grab(t, /Arrival Date\s*:\s*(\S+)/i),
      time: grab(t, /Arrival Time\s*:\s*(\S+)/i),
      station: grab(t, /Station\s*:\s*(.+)/i),
      trainNo: grab(t, /Train\s*:\s*\**\s*(\d+)/i),
      trainName: grab(t, /Train\s*:\s*\**\s*\d+\s*\/\s*(.+)/i),
      coach: cs ? clean(cs[1]) : '', seat: cs ? clean(cs[2]) : '',
      name: grab(t, /Name\s*:\s*(.+)/i),
      phone: grab(t, /Phone\s*:\s*([\d+ ]+)/i).replace(/\s/g, ''),
      note, items,
    };
  }

  const PARSERS = { 'YatriBhojan': parseYatriBhojan, 'YatriRestro': parseYatriRestro, 'Rajbhog Khana': parseRajbhog };

  // Best-guess delivery time as a timestamp, for sorting only. The label prints the date as given.
  function sortKey(o, now) {
    now = now || new Date();
    const [hh, mm] = (o.time || '00:00').split(':').map(Number);
    const d = o.date || '';
    let cands = [];
    let m;
    if ((m = d.match(/^(\d{1,2})-([A-Za-z]{3})/))) {
      const mon = MONTHS[m[2].toLowerCase()];
      for (const y of [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1]) cands.push(new Date(y, mon - 1, +m[1], hh, mm));
    } else if ((m = d.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{2,4})$/))) {
      const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
      if (+m[2] <= 12) cands.push(new Date(y, +m[2] - 1, +m[1], hh, mm));
      if (+m[1] <= 12 && !o.dateFixed) cands.push(new Date(y, +m[1] - 1, +m[2], hh, mm));
    }
    if (!cands.length) return now.getTime();
    cands.sort((a, b) => Math.abs(a - now) - Math.abs(b - now));
    return cands[0].getTime();
  }

  const fmtDate = ts => { const d = new Date(ts), p = n => String(n).padStart(2, '0'); return p(d.getDate()) + '-' + p(d.getMonth() + 1) + '-' + d.getFullYear(); };

  const REQUIRED = ['orderId', 'coach', 'seat', 'trainNo'];

  function parseOrders(text) {
    const msgs = splitMessages(text || '');
    return msgs.map(({ source, text }) => {
      let o;
      try { o = PARSERS[source](text); } catch (e) { o = { items: [] }; }
      o.source = source;
      o.raw = text.trim();
      o.missing = REQUIRED.filter(k => !o[k]);
      if (!o.items || !o.items.length) o.missing.push('items');
      if (o.total === null || o.total === undefined) o.missing.push('total');
      o.key = source + ':' + (o.orderId || o.raw.slice(0, 40));
      o.when = sortKey(o);
      // One printed date format for every app: dd-mm-yyyy.
      o.rawDate = o.date;
      if (o.date) { o.date = fmtDate(o.when); o.dateFixed = true; }
      return o;
    });
  }

  const api = { parseOrders, splitMessages, sortKey, fmtDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EGVParsers = api;
})(this);

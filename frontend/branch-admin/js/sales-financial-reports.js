(function(){
  'use strict';

  /* ============================================================
     helpers
     ============================================================ */
  const $  = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
  const esc = v => String(v==null?'':v).replace(/[&<>"']/g, c => (
    {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]
  ));
  const peso = n => (window.angelizCurrencySymbol || '₱') + Number(n || 0).toLocaleString('en-PH', {maximumFractionDigits:0});

  function toast(msg, type){
    const wrap = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'warn' ? ' warn' : '');
    el.innerHTML = '<span class="toast-dot"></span><span>' + esc(msg) + '</span>';
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      setTimeout(() => el.remove(), 320);
    }, 3600);
  }

  /* ============================================================
     DATA MODEL
     ============================================================ */
  let baseDate = new Date();
  baseDate.setHours(12, 0, 0, 0);
  const iso = d => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const shift = (days) => {
    const d = new Date(baseDate);
    d.setDate(d.getDate() - days);
    return iso(d);
  };

  let SALES = [];

  /* ============================================================
     PERIOD LOGIC
     ============================================================ */
  const PERIODS = {
    today: { label: "today's verified branch sales", days: 1 },
    week:  { label: "this week’s verified branch sales (last 7 days)", days: 7 },
    month: { label: "this month’s verified branch sales (last 30 days)", days: 30 },
    year:  { label: "this year’s verified branch sales (last 365 days)", days: 365 }
  };
  let currentPeriod = 'week';

  function inPeriod(record, period){
    if(period === 'today') return record.date === iso(baseDate);
    const days = PERIODS[period].days;
    const cutoff = new Date(baseDate);
    cutoff.setDate(cutoff.getDate() - (days - 1));
    return record.date >= iso(cutoff);
  }

  function previousPeriodRecords(period){
    const days = PERIODS[period].days;
    const end = new Date(baseDate);
    end.setDate(end.getDate() - days);
    const start = new Date(end);
    start.setDate(start.getDate() - (days - 1));
    return SALES.filter(r => r.date >= iso(start) && r.date <= iso(end));
  }

  /* ============================================================
     AGGREGATION
     ============================================================ */
  function aggregate(records){
    const byProduct = {};
    let totalSales = 0;
    let totalOrders = 0;
    const byPayment = {};

    records.forEach(r => {
      totalSales += r.sales;
      totalOrders += r.qty;

      if(!byProduct[r.product]){
        byProduct[r.product] = { product: r.product, category: r.category, orders: 0, sales: 0 };
      }
      byProduct[r.product].orders += r.qty;
      byProduct[r.product].sales += r.sales;

      if(!byPayment[r.payment]) byPayment[r.payment] = { amount: 0, count: 0 };
      byPayment[r.payment].amount += r.sales;
      byPayment[r.payment].count += r.qty;
    });

    return { byProduct, totalSales, totalOrders, byPayment };
  }

  /* ============================================================
     RENDER — KPIs
     ============================================================ */
  function renderKPIs(records){
    const agg = aggregate(records);
    const currentTotal = agg.totalSales;

    const prev = aggregate(previousPeriodRecords(currentPeriod));
    const prevTotal = prev.totalSales;

    let trendText = '—';
    let trendClass = 'kpi-trend';
    if(prevTotal > 0){
      const diff = ((currentTotal - prevTotal) / prevTotal) * 100;
      const up = diff >= 0;
      trendClass += up ? '' : ' down';
      trendText = (up ? '▲' : '▼') + ' ' + Math.abs(diff).toFixed(1) + '%';
    }

    $('#kpiSales').textContent = peso(currentTotal);
    $('#kpiSalesTrend').className = trendClass;
    $('#kpiSalesTrend').textContent = trendText;

    let topProduct = '—', topUnits = 0;
    Object.values(agg.byProduct).forEach(p => {
      if(p.orders > topUnits){ topUnits = p.orders; topProduct = p.product; }
    });
    $('#kpiTopProduct').textContent = topProduct;
    $('#kpiTopProductVal').textContent = topUnits > 0 ? topUnits : '—';
  }

  /* ============================================================
     RENDER — MINI STRIP
     ============================================================ */
  function renderStrip(records){
    let pos = 0, web = 0, svc = 0;
    records.forEach(r => {
      if(r.type === 'POS') pos += r.sales;
      else if(r.type === 'Website') web += r.sales;
      else if(r.type === 'Service') svc += r.sales;
    });
    const days = PERIODS[currentPeriod].days;
    const avgDay = records.length ? Math.round(records.reduce((s,r) => s + r.sales, 0) / days) : 0;

    $('#stripPos').textContent = peso(pos);
    $('#stripWeb').textContent = peso(web);
    $('#stripSvc').textContent = peso(svc);
    $('#stripAvgDay').textContent = peso(avgDay);
  }

  /* ============================================================
     CHART (canvas-based line chart)
     ============================================================ */
  let chartData = { labels: [], pos: [], web: [], other: [] };
  let chartAnim = 0;

  function buildChartData(period){
    if(period === 'today'){
      const labels = ['POS', 'Website', 'Services'];
      let p = 0, w = 0, o = 0;
      const todayISO = iso(baseDate);
      SALES.filter(r => r.date === todayISO).forEach(r => {
        if(r.type === 'POS') p += r.sales;
        else if(r.type === 'Website') w += r.sales;
        else o += r.sales;
      });
      return { labels, isBar: true, bars: [p, w, o], pos: [p], web: [w], other: [o] };
    }

    const days = PERIODS[period].days;
    const labels = [];
    const pos = [], web = [], other = [];

    const step = days <= 7 ? 1 : (days <= 30 ? 5 : 30);
    const offsets = [];
    for(let i = days - 1; i >= 0; i -= step){
      offsets.push(i);
    }
    if(offsets[offsets.length - 1] !== 0) offsets.push(0);

    offsets.forEach((endOffset, idx) => {
      const startOffset = idx === 0 ? days - 1 : offsets[idx - 1] - 1;
      const startDate = new Date(baseDate);
      startDate.setDate(startDate.getDate() - Math.max(startOffset, endOffset));
      const endDate = new Date(baseDate);
      endDate.setDate(endDate.getDate() - endOffset);

      labels.push(endDate.toLocaleDateString('en-US', { month:'short', day:'numeric' }));

      const startISO = iso(startDate);
      const endISO = iso(endDate);

      let p = 0, w = 0, o = 0;
      SALES.forEach(r => {
        if(r.date >= startISO && r.date <= endISO){
          if(r.type === 'POS') p += r.sales;
          else if(r.type === 'Website') w += r.sales;
          else o += r.sales;
        }
      });
      pos.push(p); web.push(w); other.push(o);
    });
    return { labels, isBar: false, pos, web, other };
  }

  function drawChart(animate){
    const canvas = $('#salesChart');
    if(!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();
    const W = rect.width, H = rect.height;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.scale(dpr, dpr);

    const data = chartData;
    if(!data.labels.length) return;

    const padL = 52, padR = 18, padT = 18, padB = 34;
    const cw = W - padL - padR;
    const ch = H - padT - padB;

    const allVals = [...data.pos, ...data.web, ...data.other];
    const maxVal = Math.max(...allVals, 1);
    const niceMax = Math.ceil(maxVal / 1000) * 1000 || 1000;

    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(245,213,222,0.65)';
    ctx.lineWidth = 1;
    ctx.font = '10px Inter, sans-serif';
    ctx.fillStyle = '#8A7780';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    const gridLines = 4;
    for(let i = 0; i <= gridLines; i++){
      const y = padT + (ch / gridLines) * i;
      const val = niceMax - (niceMax / gridLines) * i;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(W - padR, y);
      ctx.stroke();
      ctx.fillText(peso(val), padL - 8, y);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const n = data.labels.length;
    const stepX = n > 1 ? cw / (n - 1) : cw;

    const progress = animate ? chartAnim : 1;

    if (data.isBar && Array.isArray(data.bars)) {
      const barColors = ['#C56F91', '#0e9e8b', '#32d4be'];
      const slotW = cw / data.bars.length;
      const barW = Math.min(64, slotW * 0.45);
      data.bars.forEach((v, i) => {
        const cx = padL + slotW * i + slotW / 2;
        const barH = (v / niceMax) * ch * progress;
        const y = padT + ch - barH;
        ctx.fillStyle = barColors[i] || '#0e9e8b';
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(cx - barW / 2, y, barW, Math.max(barH, 2), [6, 6, 0, 0]) : ctx.rect(cx - barW / 2, y, barW, Math.max(barH, 2));
        ctx.fill();
        ctx.fillStyle = '#3A2830';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(peso(v), cx, Math.max(padT + 10, y - 4));
        ctx.fillStyle = '#8A7780';
        ctx.textBaseline = 'top';
        ctx.fillText(data.labels[i], cx, H - padB + 8);
      });
      return;
    }

    data.labels.forEach((lbl, i) => {
      const x = padL + stepX * i;
      if(n <= 14 || i % Math.ceil(n / 7) === 0){
        ctx.fillStyle = '#8A7780';
        ctx.fillText(lbl, x, H - padB + 8);
      }
    });

    function drawSeries(arr, color, fillColor){
      const pts = arr.map((v, i) => {
        const x = padL + stepX * i;
        const y = padT + ch - (v / niceMax) * ch * progress;
        return { x, y };
      });
      if(!pts.length) return;

      ctx.beginPath();
      ctx.moveTo(pts[0].x, padT + ch);
      pts.forEach(p => ctx.lineTo(p.x, p.y));
      ctx.lineTo(pts[pts.length - 1].x, padT + ch);
      ctx.closePath();
      ctx.fillStyle = fillColor;
      ctx.fill();

      ctx.beginPath();
      pts.forEach((p, i) => {
        if(i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.stroke();

      pts.forEach(p => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      });
    }

    drawSeries(data.other, '#32d4be', 'rgba(50, 212, 190, 0.12)');
    drawSeries(data.web, '#0e9e8b', 'rgba(14, 158, 139, 0.12)');
    drawSeries(data.pos, '#C56F91', 'rgba(197, 111, 145, 0.12)');
  }

  function animateChart(){
    chartAnim = 0;
    const start = performance.now();
    const dur = 650;
    function tick(now){
      const t = Math.min((now - start) / dur, 1);
      chartAnim = t;
      drawChart(true);
      if(t < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* ============================================================
     RENDER — PRODUCT TABLE (5 SAMPLE ITEMS)
     ============================================================ */
  function renderProductTable(records){
    const agg = aggregate(records);
    let items = Object.values(agg.byProduct);

    // Sort by top sellers (units)
    items.sort((a,b) => b.orders - a.orders);
    items = items.slice(0, 5);

    const total = agg.totalSales || 1;
    const tbody = $('#productBody');
    tbody.innerHTML = items.map(p => {
      const barW = Math.min((p.sales / total) * 100, 100);
      return '<tr>' +
        '<td>' + esc(p.product) + '</td>' +
        '<td><span class="status-badge badge-pink" style="font-size:10px;">' + esc(p.category) + '</span></td>' +
        '<td class="num">' + p.orders + '</td>' +
        '<td class="num">' + peso(p.sales) + '</td>' +
        '<td><div class="row-bar"><span style="width:' + barW + '%"></span></div></td>' +
      '</tr>';
    }).join('');

    $('#tableCount').textContent = items.length + ' item' + (items.length === 1 ? '' : 's');
    $('#productEmpty').style.display = items.length ? 'none' : 'block';
    $('#productTable').style.display = items.length ? '' : 'none';
  }

  /* ============================================================
     MASTER REFRESH
     ============================================================ */
  function refresh(){
    const records = SALES.filter(r => inPeriod(r, currentPeriod));
    renderKPIs(records);
    renderStrip(records);
    chartData = buildChartData(currentPeriod);
    animateChart();
    renderProductTable(records);
  }

  /* ============================================================
     PERIOD PILLS (inside graph)
     ============================================================ */
  $('#periodPills').addEventListener('click', e => {
    const pill = e.target.closest('.chart-period-pill');
    if(!pill) return;
    $$('.chart-period-pill').forEach(p => p.classList.remove('active'));
    pill.classList.add('active');
    currentPeriod = pill.dataset.period;
    refresh();
  });

  /* ============================================================
     RESIZE
     ============================================================ */
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => drawChart(false), 120);
  });

  /* ============================================================
     EXPORT CSV
     ============================================================ */
  $('#exportBtn').addEventListener('click', () => {
    const records = SALES.filter(r => inPeriod(r, currentPeriod));
    const agg = aggregate(records);
    const rows = [['Product / Service','Category','Units Sold','Total Sales (PHP)']];
    Object.values(agg.byProduct)
      .sort((a,b) => b.orders - a.orders)
      .forEach(p => {
        rows.push([p.product, p.category, p.orders, p.sales]);
      });

    const escCsvCell = v => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const csv = rows.map(r => r.map(escCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type:'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'angeliz-sales-' + currentPeriod + '-' + iso(baseDate) + '.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast('CSV exported for ' + currentPeriod + ' sales.');
  });

  async function loadBranchSalesFromDb(){
    baseDate = new Date();
    baseDate.setHours(12, 0, 0, 0);
    if (!window.branchAdminApi?.getOrdersAndBookings) {
      refresh();
      return;
    }
    try {
      const data = await window.branchAdminApi.getOrdersAndBookings();
      const orders = (Array.isArray(data.orders) ? data.orders : []).filter(o => {
        const st = String(o.status || '').toLowerCase();
        const prodSt = String(o.productionStatus || '').toLowerCase();
        const paySt = String(o.paymentStatus || '').toLowerCase();
        if (st === 'cancelled' || prodSt === 'cancelled' || paySt === 'refunded' || paySt === 'failed') return false;
        return st === 'completed' || prodSt === 'completed' || paySt === 'paid' || paySt === 'completed';
      });
      const bookings = (Array.isArray(data.bookings) ? data.bookings : []).filter(b => {
        const st = String(b.status || '').toLowerCase();
        const bSt = String(b.bookingStatus || '').toLowerCase();
        const paySt = String(b.paymentStatus || '').toLowerCase();
        if (st === 'cancelled' || bSt === 'cancelled' || paySt === 'refunded' || paySt === 'failed') return false;
        return st === 'completed' || bSt === 'completed' || paySt === 'paid' || paySt === 'completed';
      });
      const toLocalDateStr = raw => {
        if (!raw) return iso(baseDate);
        const s = String(raw).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
        const parsed = new Date(s);
        return Number.isNaN(parsed.getTime()) ? s.slice(0, 10) : iso(parsed);
      };
      const rows = [];
      orders.forEach(o => {
        const dt = toLocalDateStr(o.createdAt || o.orderDate);
        const type = String(o.channel || '').toLowerCase() === 'pos' ? 'POS' : 'Website';
        const payment = o.paymentMethod || 'Cash';
        const items = Array.isArray(o.items) && o.items.length ? o.items : null;
        if (items) {
          items.forEach(it => {
            rows.push({
              id: o.orderNumber || `ORD-${o.id}`,
              date: dt,
              product: it.product?.name || (it.customCakeRequest ? `Custom Cake (${it.customCakeRequest.occasion || 'Bespoke'})` : 'Menu Item'),
              category: it.customCakeRequest ? 'Custom Cakes' : (it.product?.category || 'Catalog'),
              qty: Number(it.quantity || 1),
              sales: Number(it.subtotal || it.pricePerUnit || 0),
              payment,
              type
            });
          });
        } else {
          rows.push({
            id: o.orderNumber || `ORD-${o.id}`,
            date: dt,
            product: o.orderType || 'Branch Order',
            category: o.orderType || 'Order',
            qty: 1,
            sales: Number(o.totalAmount || 0),
            payment,
            type
          });
        }
      });
      bookings.forEach(b => {
        const dt = toLocalDateStr(b.createdAt || b.eventDate);
        rows.push({
          id: b.bookingNumber || `PKG-${b.id}`,
          date: dt,
          product: b.packageTitle || b.eventType || 'Event Package',
          category: 'Packages',
          qty: 1,
          sales: Number(b.confirmedPrice ?? b.total ?? 0),
          payment: b.paymentMethod || 'Paid',
          type: 'Service'
        });
      });
      SALES = rows;
      refresh();
    } catch (err) {
      SALES = [];
      refresh();
      toast('Could not load branch sales: ' + (err.message || 'Connection failed'), 'warn');
    }
  }

  document.getElementById('submitReportBtn')?.addEventListener('click', () => {
    if (typeof window.branchAdminNavigate === 'function') {
      window.branchAdminNavigate('daily-branch-report').then(() => {
        document.getElementById('successCake')?.focus();
      });
    } else {
      window.location.hash = '#daily-branch-report';
    }
  });

  window.refreshSalesFinancialReports = loadBranchSalesFromDb;
  loadBranchSalesFromDb();

})();

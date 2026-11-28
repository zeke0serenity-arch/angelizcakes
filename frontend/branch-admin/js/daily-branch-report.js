(() => {
  'use strict';

  const REPORT_STORAGE_KEY = 'angeliz_branch_daily_reports_v1';
  const DELIVERY_STORAGE_KEY = 'angeliz_branch_deliveries_v1';
  const TRANSACTION_STORAGE_KEY = 'angeliz_pos_transactions';
  const managerName = () => window.branchAdminApi?.state?.profile?.name || document.querySelector('.ac-name')?.textContent.trim() || 'Branch Manager';
  const branchName = () => window.branchAdminApi?.state?.branchName || 'Assigned Branch';
  const form = document.getElementById('dailyReportForm');
  const reportDate = document.getElementById('reportDate');
  const dateLabel = document.getElementById('headerDate');
  const numberFields = ['successCake', 'successGrazing', 'successBuffet', 'successBundles', 'successPackages'];
  let latestAutoSummary = { posTransactions: 0, posSales: 0, deliveries: [] };

  function localDate(date = new Date()) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  }

  function readArray(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(value) ? value : [];
    } catch (error) {
      console.error(`Could not read ${key}.`, error);
      return [];
    }
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 320);
    }, 2800);
  }

  function transactionsForDate(date) {
    return readArray(TRANSACTION_STORAGE_KEY).filter(transaction => {
      if (!transaction || typeof transaction.timestamp !== 'string') return false;
      const timestamp = new Date(transaction.timestamp);
      return !Number.isNaN(timestamp.getTime()) && localDate(timestamp) === date;
    });
  }

  async function renderAutoFields() {
    const box = document.getElementById('deliveryLogBox');
    let posTxnCount = 0;
    let posSales = 0;
    let deliveries = [];
    if (window.branchAdminApi?.getBranchReportSummary) {
      try {
        const rawSummary = await window.branchAdminApi.getBranchReportSummary(reportDate.value);
        const summary = rawSummary?.summary || rawSummary || {};
        posTxnCount = Number(rawSummary?.posTransactions ?? summary.posTransactions ?? summary.totalTransactions ?? 0);
        posSales = Number(rawSummary?.posSales ?? summary.posSales ?? summary.totalSales ?? 0);
        deliveries = Array.isArray(rawSummary?.deliveries)
          ? rawSummary.deliveries
          : (Array.isArray(summary.deliveries) ? summary.deliveries : []);
      } catch (err) {
        document.getElementById('posTxnCount').textContent = '—';
        document.getElementById('posSalesTotal').textContent = '—';
        if (box) {
          box.innerHTML = `<div class="auto-label" role="alert" style="color:#a61d24;">Could not load daily summary from database: ${String(err.message || 'Connection failed').replace(/[<>&]/g, '')}</div>`;
        }
        return;
      }
    }
    latestAutoSummary = { posTransactions: posTxnCount, posSales, deliveries };
    document.getElementById('posTxnCount').textContent = String(posTxnCount);
    document.getElementById('posSalesTotal').textContent = formatMoney(posSales);
    document.getElementById('headerBranch').textContent = branchName();
    document.getElementById('headerManager').textContent = managerName();

    box.replaceChildren();
    if (!deliveries.length) {
      const empty = document.createElement('div');
      empty.className = 'auto-label';
      empty.textContent = 'No delivery receipts were recorded in the database for this date.';
      box.appendChild(empty);
      return;
    }

    let totalUnits = 0;
    deliveries.forEach(delivery => {
      const row = document.createElement('div');
      row.className = 'auto-row';
      const itemLabel = document.createElement('span');
      itemLabel.className = 'auto-label';
      itemLabel.textContent = delivery.productName || delivery.name || delivery.reference || 'Received Item';
      const qty = document.createElement('span');
      qty.className = 'auto-value';
      const units = Number(delivery.quantity ?? delivery.qty ?? 0);
      totalUnits += units;
      qty.textContent = `${units} pcs`;
      row.append(itemLabel, qty);
      box.appendChild(row);
    });
    const totalRow = document.createElement('div');
    totalRow.className = 'auto-total';
    const totalLabel = document.createElement('span');
    totalLabel.textContent = 'Total items received:';
    const totalValue = document.createElement('span');
    totalValue.textContent = `${totalUnits} pcs`;
    totalRow.append(totalLabel, totalValue);
    box.appendChild(totalRow);
  }

  function formatMoney(value) {
    const sym = window.angelizCurrencySymbol || '₱';
    return `${sym}${(Number(value) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function updateReportDate() {
    const parsed = new Date(`${reportDate.value}T00:00:00`);
    dateLabel.textContent = Number.isNaN(parsed.getTime())
      ? reportDate.value
      : parsed.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
    renderAutoFields();
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (!form.reportValidity()) return;
    if (!document.getElementById('confirmCheck').checked) {
      showToast('Confirm that today’s orders and cash have been verified.', 'error');
      return;
    }

    const successfulOrders = Object.fromEntries(numberFields.map(id => [id, Number(document.getElementById(id).value) || 0]));
    const totalSalesVal = Number(document.getElementById('totalSales').value) || 0;
    const actualCashVal = Number(document.getElementById('actualCash').value) || 0;
    const cashVarianceVal = Number((actualCashVal - totalSalesVal).toFixed(2));
    const report = {
      reportDate: reportDate.value,
      reportData: {
        orders: successfulOrders,
        sales: {
          totalSales: totalSalesVal,
          posTransactions: latestAutoSummary.posTransactions,
          posSales: latestAutoSummary.posSales
        },
        cashChecking: {
          actualCash: actualCashVal,
          cashVariance: cashVarianceVal,
          verified: true
        },
        deliveryLog: latestAutoSummary.deliveries || [],
        notes: document.getElementById('closingNotes').value.trim()
      }
    };

    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    const persistReport = window.branchAdminApi?.submitDailyReport
      ? window.branchAdminApi.submitDailyReport(report)
      : Promise.reject(new Error('Branch Admin API is unavailable.'));

    persistReport.then(() => {
      showToast('Daily report submitted to database for Owner Admin review.', 'success');
      form.reset();
      numberFields.forEach(id => { document.getElementById(id).value = '0'; });
      document.getElementById('totalSales').value = '0.00';
      document.getElementById('actualCash').value = '0.00';
      reportDate.value = localDate();
      updateReportDate();
      updateCashVariance();
    }).catch(error => {
      console.error('Could not submit the branch report.', error);
      showToast(error.message || 'Report could not be saved to database. Please try again.', 'error');
    }).finally(() => {
      if (submitBtn) submitBtn.disabled = false;
    });
  }

  document.getElementById('headerBranch').textContent = branchName();
  document.getElementById('headerManager').textContent = managerName();
  reportDate.value = localDate();
  updateReportDate();
  reportDate.addEventListener('change', updateReportDate);
  document.getElementById('totalSales').addEventListener('input', updateCashVariance);
  document.getElementById('actualCash').addEventListener('input', updateCashVariance);
  form.addEventListener('submit', handleSubmit);
  document.getElementById('cancelBtn').addEventListener('click', () => {
    if (!window.confirm('Discard this report?')) return;
    form.reset();
    numberFields.forEach(id => { document.getElementById(id).value = '0'; });
    document.getElementById('totalSales').value = '0.00';
    document.getElementById('actualCash').value = '0.00';
    reportDate.value = localDate();
    updateReportDate();
    updateCashVariance();
  });
  window.addEventListener('storage', event => {
    if ([TRANSACTION_STORAGE_KEY, DELIVERY_STORAGE_KEY].includes(event.key)) renderAutoFields();
  });
  document.addEventListener('ac:quickaction', event => {
    if (event.detail?.action === 'submit-report') document.getElementById('successCake').focus();
  });

  function updateCashVariance() {
    const sales = Number(document.getElementById('totalSales').value) || 0;
    const cash = Number(document.getElementById('actualCash').value) || 0;
    document.getElementById('cashVariance').textContent = formatMoney(cash - sales);
  }

  window.refreshDailyBranchReport = renderAutoFields;
})();

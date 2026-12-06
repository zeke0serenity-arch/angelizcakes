(function () {
  'use strict';

  const accountSearch = document.getElementById('accountSearch');
  const accountRows = document.getElementById('registeredAccountRows');
  const emptyRow = document.getElementById('accountSearchEmpty');
  const currentDate = new Date();
  let rows = [];

  function formatDate(dateVal) {
    const date = dateVal ? new Date(dateVal) : null;
    if (!date || Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
  }

  function isRegisteredThisMonth(dateVal) {
    const date = dateVal ? new Date(dateVal) : null;
    if (!date || Number.isNaN(date.getTime())) return false;
    return date.getFullYear() === currentDate.getFullYear()
      && date.getMonth() === currentDate.getMonth();
  }

  function makeCell(text, className) {
    const cell = document.createElement('td');
    cell.textContent = text;
    if (className) cell.className = className;
    return cell;
  }

  function renderCustomers(customers) {
    accountRows.querySelectorAll('tr[data-account-row]').forEach(tr => tr.remove());
    rows = customers.map(customer => {
      const row = document.createElement('tr');
      row.dataset.accountRow = '';
      row.append(
        makeCell(customer.name || 'Unnamed Customer', 'strong'),
        makeCell(customer.email || '—'),
        makeCell(formatDate(customer.createdAt)),
        makeCell(customer.phone || 'Not provided'),
        makeCell(customer.address || 'Not provided')
      );
      accountRows.insertBefore(row, emptyRow);
      return row;
    });

    document.getElementById('kpiTotal').textContent = String(customers.length);
    document.getElementById('kpiNew').textContent = String(
      customers.filter(customer => isRegisteredThisMonth(customer.createdAt)).length
    );
    emptyRow.innerHTML = '<td colspan="5" class="muted">No customer accounts found.</td>';
    emptyRow.hidden = rows.length > 0;
  }

  async function loadCustomersFromDb() {
    if (!window.branchAdminApi?.getCustomers) return;
    try {
      const data = await window.branchAdminApi.getCustomers();
      const list = Array.isArray(data.items) ? data.items : [];
      renderCustomers(list);
    } catch (error) {
      console.error('Could not load branch customers from database:', error);
      accountRows.querySelectorAll('tr[data-account-row]').forEach(tr => tr.remove());
      emptyRow.hidden = false;
      emptyRow.innerHTML = `<td colspan="5" role="alert" style="color:#a61d24;">Error loading customers: ${String(error.message || 'Connection failed').replace(/[<>&]/g, '')}</td>`;
    }
  }

  accountSearch.addEventListener('input', () => {
    const query = accountSearch.value.trim().toLowerCase();
    let visibleRows = 0;

    rows.forEach(row => {
      const searchableText = Array.from(row.cells)
        .map(cell => cell.textContent.toLowerCase())
        .join(' ');
      const matches = searchableText.includes(query);
      row.hidden = !matches;
      if (matches) visibleRows += 1;
    });

    emptyRow.hidden = visibleRows > 0;
  });

  window.refreshBranchCustomers = loadCustomersFromDb;
  loadCustomersFromDb();
})();

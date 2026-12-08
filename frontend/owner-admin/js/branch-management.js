
function openModal(id){
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('show');
  document.body.style.overflow = 'hidden';
}
function closeModal(id){
  const el = document.getElementById(id);
  if (el) el.classList.remove('show');
  if (!document.querySelector('.modal-overlay.show')) {
    document.body.style.overflow = '';
  }
}
document.querySelectorAll('.modal-overlay').forEach(ov => {
  ov.addEventListener('click', e => {
    if (e.target === ov) closeModal(ov.id);
  });
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const open = [...document.querySelectorAll('.modal-overlay.show')];
  if (open.length) closeModal(open[open.length - 1].id);
});

const branchList = document.getElementById('branchList');
const branchCount = document.getElementById('branchCount');
const branchStatusSummary = document.getElementById('branchStatusSummary');
const branchEmptyState = document.getElementById('branchEmptyState');
let branchSequence = 0;
let editingBranchId = null;
let nextBranchCodeNumber = Math.max(
  0,
  ...[...branchList.querySelectorAll('.branch-card')].map(card => {
    const match = /^BR-(\d+)$/.exec(card.dataset.branchCode || '');
    return match ? Number(match[1]) : 0;
  })
) + 1;

function nextBranchCode(){
  return `BR-${String(nextBranchCodeNumber).padStart(3, '0')}`;
}

function updateBranchListLayout(){
  const count = branchList.querySelectorAll('.branch-card').length;
  branchList.dataset.branchCount = String(count);
  branchList.classList.toggle('is-scrollable', count > 3);
  branchCount.textContent = String(count);
  const openCount = [...branchList.querySelectorAll('.branch-status')]
    .filter(status => status.textContent.replace(/^●\s*/, '') === 'Open').length;
  branchStatusSummary.textContent = count > 0 && openCount === count
    ? 'All branches open today'
    : openCount === 0
      ? 'No branches open today'
      : `${openCount} ${openCount === 1 ? 'branch' : 'branches'} open today`;
  branchEmptyState.hidden = count !== 0;
}

function branchStatusClass(status){
  if(status === 'Open') return 'badge-teal';
  if(status === 'Closed') return 'badge-gray';
  return 'badge-amber';
}

function appendBranchAction(actions, action, label, name){
  const button = document.createElement('button');
  button.className = 'btn btn-outline btn-sm';
  button.type = 'button';
  button.dataset.branchAction = action;
  button.setAttribute('aria-label', `${label} ${name}`);
  button.textContent = label;
  actions.appendChild(button);
}

function appendBranchStat(container, label, value){
  const item = document.createElement('div');
  const itemLabel = document.createElement('div');
  itemLabel.className = 'kpi-label';
  itemLabel.textContent = label;
  const itemValue = document.createElement('div');
  itemValue.className = 'strong';
  itemValue.style.fontSize = '16px';
  itemValue.textContent = value;
  item.append(itemLabel, itemValue);
  container.appendChild(item);
}

function createBranchCard(branch){
  const card = document.createElement('article');
  card.className = 'card branch-card';
  card.dataset.branchId = branch.id;
  card.dataset.branchCode = branch.code || '';
  card.dataset.branchPhone = branch.phone || '';
  card.dataset.branchEmail = branch.email || '';
  card.dataset.branchHours = branch.hours || '';
  card.dataset.branchDate = branch.date || '';
  card.dataset.branchDescription = branch.description || '';
  card.dataset.branchImageUrl = branch.imageUrl || '';
  card.dataset.branchMapUrl = branch.mapUrl || '';
  card.dataset.branchLatitude = branch.latitude != null ? String(branch.latitude) : '';
  card.dataset.branchLongitude = branch.longitude != null ? String(branch.longitude) : '';
  card.dataset.canControlProductionStatus = branch.canControlProductionStatus ? 'true' : 'false';

  const header = document.createElement('div');
  header.className = 'branch-card-header';
  const details = document.createElement('div');
  details.className = 'branch-main-details';
  const name = document.createElement('div');
  name.className = 'strong branch-name';
  name.textContent = branch.name;
  const code = document.createElement('div');
  code.className = 'branch-code';
  code.textContent = branch.code;
  const address = document.createElement('div');
  address.className = 'muted branch-address';
  address.textContent = branch.address;
  const extra = document.createElement('div');
  extra.className = 'branch-extra';
  extra.textContent = [branch.phone, branch.hours].filter(Boolean).join(' · ');
  extra.hidden = !extra.textContent;
  details.append(name, code, address, extra);

  const actions = document.createElement('div');
  actions.className = 'branch-card-actions';
  const status = document.createElement('span');
  status.className = `badge ${branchStatusClass(branch.status)} branch-status`;
  status.textContent = `● ${branch.status}`;
  actions.appendChild(status);
  appendBranchAction(actions, 'edit', 'Edit', branch.name);
  appendBranchAction(actions, 'remove', 'Remove', branch.name);
  header.append(details, actions);

  const divider = document.createElement('div');
  divider.className = 'divider';
  const stats = document.createElement('div');
  stats.className = 'branch-card-stats';
  appendBranchStat(stats, 'Sales', branch.sales || '₱0');
  appendBranchStat(stats, 'Orders', branch.orders || '0');
  appendBranchStat(stats, 'Manager', branch.manager || '—');

  const canControl = Boolean(branch.canControlProductionStatus);
  const toggleRow = document.createElement('div');
  toggleRow.className = 'branch-prod-toggle-row';
  const toggleLabel = document.createElement('div');
  toggleLabel.className = 'branch-prod-toggle-label';
  const toggleTitle = document.createElement('span');
  toggleTitle.className = 'branch-prod-toggle-title';
  toggleTitle.textContent = 'Production Status Control';
  const toggleDesc = document.createElement('span');
  toggleDesc.className = 'branch-prod-toggle-desc';
  toggleDesc.textContent = canControl ? 'Can update cake & package status' : 'View-only (no status control)';
  toggleLabel.append(toggleTitle, toggleDesc);

  const toggleControl = document.createElement('div');
  toggleControl.className = 'branch-prod-toggle-control';
  const toggleBadge = document.createElement('span');
  toggleBadge.className = `badge ${canControl ? 'badge-teal' : 'badge-gray'}`;
  toggleBadge.dataset.branchProdBadge = '';
  toggleBadge.textContent = canControl ? 'Yes' : 'No';
  const switchLabel = document.createElement('label');
  switchLabel.className = 'branch-switch';
  switchLabel.title = 'Toggle whether this branch can manipulate production status';
  const switchInput = document.createElement('input');
  switchInput.type = 'checkbox';
  switchInput.checked = canControl;
  switchInput.dataset.branchProdToggle = String(branch.id);
  switchInput.setAttribute('aria-label', `Allow ${branch.name} to control production status`);
  const slider = document.createElement('span');
  slider.className = 'branch-switch-slider';
  switchLabel.append(switchInput, slider);
  toggleControl.append(toggleBadge, switchLabel);
  toggleRow.append(toggleLabel, toggleControl);

  card.append(header, divider, stats, toggleRow);
  return card;
}

function findBranchCard(id){
  return [...branchList.querySelectorAll('.branch-card')].find(card => card.dataset.branchId === id);
}

let pendingCreateBranchImage = '';
let pendingEditBranchImage = '';

async function previewBranchPhoto(event, previewId, mode) {
  const file = event.target?.files?.[0];
  const preview = document.getElementById(previewId);
  if (!file) return;
  const optimizer = window.angelizImageOptimizer;
  try {
    const dataUrl = optimizer
      ? await optimizer.optimizeToDataUrl(file, { maxDimension: 1200, maxBytes: 700 * 1024, quality: 0.82 })
      : await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = ev => resolve(String(ev.target?.result || ''));
          reader.onerror = () => reject(new Error('Could not read selected image.'));
          reader.readAsDataURL(file);
        });
    if (mode === 'create') pendingCreateBranchImage = dataUrl;
    else pendingEditBranchImage = dataUrl;
    if (preview) {
      preview.innerHTML = `<img src="${dataUrl.replace(/"/g, '&quot;')}" alt="Branch preview" style="max-height:90px;border-radius:8px;object-fit:cover;">`;
    }
  } catch (err) {
    alert(err?.message || 'Could not process branch photo.');
    event.target.value = '';
  }
}

function openBranchEdit(id){
  const card = findBranchCard(id);
  if(!card) throw new RangeError(`Unknown branch ID: ${id}`);
  editingBranchId = id;
  pendingEditBranchImage = card.dataset.branchImageUrl || '';
  document.getElementById('editBranchTitle').textContent = `Edit ${card.querySelector('.branch-name').textContent}`;
  document.getElementById('editBranchName').value = card.querySelector('.branch-name').textContent;
  document.getElementById('editBranchCode').value = card.dataset.branchCode || '';
  document.getElementById('editBranchAddress').value = card.querySelector('.branch-address').textContent;
  document.getElementById('editBranchDescription').value = card.dataset.branchDescription || '';
  document.getElementById('editBranchPhone').value = card.dataset.branchPhone || '';
  document.getElementById('editBranchEmail').value = card.dataset.branchEmail || '';
  document.getElementById('editBranchHours').value = card.dataset.branchHours || '';
  document.getElementById('editBranchDate').value = card.dataset.branchDate || '';
  document.getElementById('editBranchMapUrl').value = card.dataset.branchMapUrl || '';
  const editLatEl = document.getElementById('editBranchLatitude');
  const editLngEl = document.getElementById('editBranchLongitude');
  if (editLatEl) editLatEl.value = card.dataset.branchLatitude || '';
  if (editLngEl) editLngEl.value = card.dataset.branchLongitude || '';
  const photoInput = document.getElementById('editBranchPhoto');
  if (photoInput) photoInput.value = '';
  const photoPrev = document.getElementById('editBranchPhotoPreview');
  if (photoPrev) {
    photoPrev.innerHTML = pendingEditBranchImage
      ? `<img src="${pendingEditBranchImage.replace(/"/g, '&quot;')}" alt="Branch preview" style="max-height:90px;border-radius:8px;object-fit:cover;">`
      : 'No photo selected';
  }
  document.getElementById('editBranchStatus').value =
    card.querySelector('.branch-status').textContent.replace(/^●\s*/, '');
  const editProdCheckbox = document.getElementById('editBranchCanControlProd');
  if (editProdCheckbox) {
    editProdCheckbox.checked = card.dataset.canControlProductionStatus === 'true';
  }
  openModal('editBranchModal');
}

let isSavingBranchEdits = false;
async function saveBranchEdits(){
  if (isSavingBranchEdits) return;
  const card = findBranchCard(editingBranchId);
  if(!card) return;

  const name = document.getElementById('editBranchName').value.trim();
  const address = document.getElementById('editBranchAddress').value.trim();
  const emailEl = document.getElementById('editBranchEmail');
  if(!name || !address){
    alert('Please enter a branch name and full address.');
    return;
  }
  if(emailEl.value.trim() && !emailEl.checkValidity()){
    alert('Please enter a valid branch email address.');
    return;
  }

  const status = document.getElementById('editBranchStatus').value;
  isSavingBranchEdits = true;
  try {
    await window.ownerAdminApi.updateBranch(editingBranchId, {
      name,
      location: address,
      description: document.getElementById('editBranchDescription')?.value?.trim() || null,
      operatingHours: document.getElementById('editBranchHours')?.value?.trim() || null,
      mapUrl: document.getElementById('editBranchMapUrl')?.value?.trim() || null,
      latitude: document.getElementById('editBranchLatitude')?.value?.trim() !== '' ? Number(document.getElementById('editBranchLatitude').value) : null,
      longitude: document.getElementById('editBranchLongitude')?.value?.trim() !== '' ? Number(document.getElementById('editBranchLongitude').value) : null,
      imageUrl: pendingEditBranchImage || null,
      phone: document.getElementById('editBranchPhone').value.trim() || null,
      email: emailEl.value.trim() || null,
      isActive: status !== 'Closed',
      canControlProductionStatus: Boolean(document.getElementById('editBranchCanControlProd')?.checked)
    });
    closeModal('editBranchModal');
    editingBranchId = null;
    await loadBranchesFromDb();
  } catch (err) {
    alert(err.message || 'Could not update branch.');
  } finally {
    isSavingBranchEdits = false;
  }
}

async function removeBranch(card){
  const name = card.querySelector('.branch-name').textContent;
  const branchId = card.dataset.branchId;
  if(!confirm(`Remove ${name}?`)) return;
  try {
    await window.ownerAdminApi.deleteBranch(branchId);
    if(editingBranchId === branchId){
      closeModal('editBranchModal');
      editingBranchId = null;
    }
    await loadBranchesFromDb();
  } catch (err) {
    alert(err.message || 'Could not remove branch.');
  }
}

branchList.addEventListener('click', event => {
  if(!(event.target instanceof Element)) return;
  const button = event.target.closest('[data-branch-action]');
  const card = button?.closest('.branch-card');
  if(!button || !card) return;
  if(button.dataset.branchAction === 'edit') openBranchEdit(card.dataset.branchId);
  if(button.dataset.branchAction === 'remove') removeBranch(card);
});

branchList.addEventListener('change', async event => {
  if (!(event.target instanceof HTMLInputElement)) return;
  const branchId = event.target.dataset.branchProdToggle;
  if (!branchId) return;
  const input = event.target;
  const nextValue = Boolean(input.checked);
  const card = input.closest('.branch-card');
  input.disabled = true;
  try {
    await window.ownerAdminApi.updateBranch(branchId, {
      canControlProductionStatus: nextValue
    });
    if (card) {
      card.dataset.canControlProductionStatus = nextValue ? 'true' : 'false';
      const badge = card.querySelector('[data-branch-prod-badge]');
      if (badge) {
        badge.className = `badge ${nextValue ? 'badge-teal' : 'badge-gray'}`;
        badge.textContent = nextValue ? 'Yes' : 'No';
      }
      const desc = card.querySelector('.branch-prod-toggle-desc');
      if (desc) {
        desc.textContent = nextValue ? 'Can update cake & package status' : 'View-only (no status control)';
      }
    }
  } catch (err) {
    input.checked = !nextValue;
    alert(err.message || 'Could not update branch production status permission.');
  } finally {
    input.disabled = false;
  }
});

function openBranchModal(){
  ['branchName','branchAddress','branchDescription','branchPhone','branchEmail','branchHours','branchDate','branchMapUrl','branchLatitude','branchLongitude'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  pendingCreateBranchImage = '';
  const photoInput = document.getElementById('branchPhoto');
  if (photoInput) photoInput.value = '';
  const photoPrev = document.getElementById('branchPhotoPreview');
  if (photoPrev) photoPrev.textContent = 'No photo selected';
  document.getElementById('branchCode').value = nextBranchCode();
  document.getElementById('branchStatus').value='Open';
  const createProdCheckbox = document.getElementById('branchCanControlProd');
  if (createProdCheckbox) createProdCheckbox.checked = false;
  openModal('branchModal');
}

let isSavingBranch = false;
async function saveBranch(){
  if (isSavingBranch) return;
  const name=document.getElementById('branchName').value.trim();
  const addr=document.getElementById('branchAddress').value.trim();
  const description=document.getElementById('branchDescription')?.value?.trim() || '';
  const phone=document.getElementById('branchPhone').value.trim();
  const email=document.getElementById('branchEmail').value.trim();
  const hours=document.getElementById('branchHours')?.value?.trim() || '';
  const mapUrl=document.getElementById('branchMapUrl')?.value?.trim() || '';
  const status=document.getElementById('branchStatus').value;

  if(!name||!addr){
    alert('Please fill in branch name and address.');return;
  }
  isSavingBranch = true;
  try {
    await window.ownerAdminApi.createBranch({
      name,
      location: addr,
      description: description || undefined,
      operatingHours: hours || undefined,
      mapUrl: mapUrl || undefined,
      latitude: document.getElementById('branchLatitude')?.value?.trim() !== '' ? Number(document.getElementById('branchLatitude').value) : undefined,
      longitude: document.getElementById('branchLongitude')?.value?.trim() !== '' ? Number(document.getElementById('branchLongitude').value) : undefined,
      imageUrl: pendingCreateBranchImage || undefined,
      phone: phone || undefined,
      email: email || undefined,
      isActive: status !== 'Closed',
      canControlProductionStatus: Boolean(document.getElementById('branchCanControlProd')?.checked)
    });
    closeModal('branchModal');
    await loadBranchesFromDb();
    alert('Branch saved!');
  } catch (err) {
    alert(err.message || 'Could not save branch.');
  } finally {
    isSavingBranch = false;
  }
}

async function loadBranchesFromDb() {
  if (!window.ownerAdminApi?.getBranches) return;
  try {
    const res = await window.ownerAdminApi.getBranches();
    const items = Array.isArray(res.items) ? res.items : [];
    branchList.querySelectorAll('.branch-card').forEach(c => c.remove());
    let combinedSales = 0;
    const branchSelect = document.getElementById('adminBranch');
    if (branchSelect) branchSelect.replaceChildren();
    items.forEach((b, idx) => {
      combinedSales += Number(b.totalSales || b.sales || 0);
      const card = createBranchCard({
        id: String(b.id),
        name: b.name || `Branch #${b.id}`,
        code: `BR-${String(b.id).padStart(3, '0')}`,
        address: b.location || b.address || '',
        description: b.description || '',
        imageUrl: b.imageUrl || '',
        mapUrl: b.mapUrl || '',
        latitude: b.latitude != null ? b.latitude : null,
        longitude: b.longitude != null ? b.longitude : null,
        phone: b.phone || '',
        email: b.email || '',
        hours: b.operatingHours || '',
        date: b.createdAt ? String(b.createdAt).slice(0, 10) : '',
        status: b.isActive === false ? 'Closed' : 'Open',
        canControlProductionStatus: Boolean(b.canControlProductionStatus)
      });
      const statVals = card.querySelectorAll('.branch-card-stats .strong');
      if (statVals[0]) statVals[0].textContent = `₱${Number(b.totalSales || b.sales || 0).toLocaleString('en-PH')}`;
      if (statVals[1]) statVals[1].textContent = String(b.orderCount ?? 0);
      if (statVals[2]) statVals[2].textContent = b.managerName || 'Unassigned';
      branchList.insertBefore(card, branchEmptyState);
      if (branchSelect) {
        const opt = document.createElement('option');
        opt.value = b.name || `Branch #${b.id}`;
        opt.textContent = b.name || `Branch #${b.id}`;
        branchSelect.append(opt);
      }
      if (idx + 1 >= nextBranchCodeNumber) nextBranchCodeNumber = idx + 2;
    });
    const combinedEl = document.getElementById('combinedSalesKpi');
    if (combinedEl) combinedEl.textContent = `₱${combinedSales.toLocaleString('en-PH')}`;
    updateBranchListLayout();
  } catch (err) {
    branchEmptyState.hidden = false;
    branchEmptyState.textContent = `Error loading branches: ${err.message || 'Connection failed'}`;
    branchEmptyState.style.color = '#a61d24';
  }
}

let editingAdminEmail = null;

function openAdminModal(){
  editingAdminEmail = null;
  ['adminFName','adminLName','adminEmail','adminPhone','adminPassword','adminConfirmPassword'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('adminRole').value='Branch Manager';
  document.getElementById('adminStatus').value='Active';
  openModal('adminModal');
}

function editAdmin(adminOrName, branch, email){
  const admin = (adminOrName && typeof adminOrName === 'object')
    ? adminOrName
    : { name: adminOrName, branchName: branch, email };
  editingAdminEmail = admin.email || null;
  const parts = String(admin.name || '').trim().split(/\s+/);
  document.getElementById('adminFName').value = parts[0] || '';
  document.getElementById('adminLName').value = parts.slice(1).join(' ') || '';
  document.getElementById('adminEmail').value = admin.email || '';
  document.getElementById('adminPhone').value = admin.phone || '';
  document.getElementById('adminRole').value = admin.role || 'Branch Manager';
  document.getElementById('adminStatus').value = admin.status || 'Active';
  document.getElementById('adminPassword').value = '';
  document.getElementById('adminConfirmPassword').value = '';
  const branchSelect = document.getElementById('adminBranch');
  if (branchSelect) {
    const target = String(admin.branchName || '').trim().toLowerCase();
    const targetId = admin.branchId != null ? String(admin.branchId) : '';
    const matchOpt = [...branchSelect.options].find(opt =>
      (targetId && opt.value === targetId) ||
      opt.value.toLowerCase() === target ||
      opt.textContent.trim().toLowerCase() === target
    );
    if (matchOpt) branchSelect.value = matchOpt.value;
  }
  openModal('adminModal');
}

function renderAdminManagerRow(admin) {
  const fullName = String(admin.name || admin.email || 'Branch Admin').trim();
  const parts = fullName.split(/\s+/);
  const initials = ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase() || 'BA';
  const branch = admin.branchName || 'Assigned Branch';
  const role = admin.role || 'Branch Manager';
  const status = admin.status || 'Active';
  const badgeClass = status === 'Active' ? 'badge-teal' : 'badge-gray';
  const row = document.createElement('tr');
  row.innerHTML = `
    <td class="flex items-center gap-8"><div class="avatar">${initials}</div><span class="strong"></span></td>
    <td></td>
    <td></td>
    <td><span class="badge ${badgeClass}"></span></td>
    <td><button class="btn btn-outline btn-sm" type="button">Edit</button></td>
  `;
  row.querySelector('.strong').textContent = fullName;
  row.children[1].textContent = branch;
  row.children[2].textContent = role;
  row.querySelector('.badge').textContent = status;
  row.querySelector('button').addEventListener('click', () => editAdmin(admin));
  return row;
}

async function loadBranchAdmins() {
  const tbody = document.getElementById('managerRows');
  if (!tbody) return;
  try {
    const res = await fetch('/api/v1/admin/branch-admins', { credentials: 'include' });
    if (!res.ok) throw new Error('Could not load branch admin accounts.');
    const payload = await res.json();
    const items = Array.isArray(payload.items) ? payload.items : [];
    const mgrKpi = document.getElementById('branchManagersKpi');
    if (mgrKpi) mgrKpi.textContent = String(items.length);
    if (!items.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="muted">No branch admin accounts found.</td></tr>';
      return;
    }
    tbody.replaceChildren(...items.map(renderAdminManagerRow));
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" role="alert" style="color:#a61d24;">Error loading branch admins: ${String(err.message || 'Connection failed').replace(/[<>&]/g, '')}</td></tr>`;
  }
}

async function saveAdmin(){
  const fname=document.getElementById('adminFName').value.trim();
  const lname=document.getElementById('adminLName').value.trim();
  const email=document.getElementById('adminEmail').value.trim();
  const phone=document.getElementById('adminPhone').value.trim();
  const pass=document.getElementById('adminPassword').value;
  const confirmPass=document.getElementById('adminConfirmPassword').value;

  const isEditing = Boolean(editingAdminEmail);
  if(!fname||!lname||!email||!phone||(!isEditing && !pass)){
    alert('Please fill in all required fields.'); return;
  }
  if(pass && pass.length < 12){
    alert('Temporary password must be at least 12 characters.'); return;
  }
  if(pass && pass !== confirmPass){
    alert('Passwords do not match.'); return;
  }

  const role = document.getElementById('adminRole').value;
  const branch = document.getElementById('adminBranch').value;
  const status = document.getElementById('adminStatus').value;

  let savedItem = {
    name: `${fname} ${lname}`,
    email,
    phone,
    role,
    branchName: branch,
    status
  };

  const adminRequestBody = {
    firstName: fname,
    lastName: lname,
    email,
    ...(editingAdminEmail ? { previousEmail: editingAdminEmail } : {}),
    phone,
    role,
    branchName: branch,
    status,
    password: pass
  };

  try {
    const payload = window.ownerAdminApi?.createBranchAdmin
      ? await window.ownerAdminApi.createBranchAdmin(adminRequestBody)
      : await (async () => {
          const csrfRes = await fetch('/api/v1/auth/csrf', { credentials: 'include' });
          const csrfData = csrfRes.ok ? await csrfRes.json() : {};
          const res = await fetch('/api/v1/admin/branch-admins', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              ...(csrfData.csrfToken ? { 'X-CSRF-Token': csrfData.csrfToken } : {})
            },
            body: JSON.stringify(adminRequestBody)
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Could not save branch admin account.');
          return data;
        })();
    if (payload.item) savedItem = payload.item;
  } catch (err) {
    alert(err.message || 'Could not save branch admin account.');
    return;
  }

  await loadBranchAdmins();
  closeModal('adminModal');
  alert('Branch admin account saved!');
}

let dbBranchReportsCache = [];
let currentReportId = null;

function readBranchReports() {
  return dbBranchReportsCache;
}

async function loadBranchReportsFromDb() {
  const tbody = document.getElementById('branchReportRows');
  if (!window.ownerAdminApi?.getBranchReports) return;
  try {
    const res = await window.ownerAdminApi.getBranchReports();
    const items = Array.isArray(res.items) ? res.items : [];
    dbBranchReportsCache = items.map(item => {
      const rd = (item.reportData && typeof item.reportData === 'object') ? item.reportData : {};
      const legacyOrders = rd.successfulOrders && typeof rd.successfulOrders === 'object' ? rd.successfulOrders : {};
      const branchOrders = rd.orders && typeof rd.orders === 'object' ? rd.orders : {};
      const mergedOrders = {
        customCakes: legacyOrders.customCakes ?? branchOrders.successCake ?? 0,
        grazingTables: legacyOrders.grazingTables ?? branchOrders.successGrazing ?? 0,
        pastryBuffets: legacyOrders.pastryBuffets ?? branchOrders.successBuffet ?? 0,
        foodBundles: legacyOrders.foodBundles ?? branchOrders.successBundles ?? 0,
        partyPackages: legacyOrders.partyPackages ?? branchOrders.successPackages ?? 0
      };
      const rawSales = rd.sales && typeof rd.sales === 'object' ? rd.sales : {};
      const rawCash = rd.cashChecking && typeof rd.cashChecking === 'object' ? rd.cashChecking : {};
      const mergedSales = {
        ...rawSales,
        totalSales: rawSales.totalSales ?? 0,
        actualCash: rawSales.actualCash ?? rawCash.actualCash ?? 0,
        cashVariance: rawSales.cashVariance ?? rawCash.cashVariance ?? 0,
        posTransactions: rawSales.posTransactions ?? 0,
        posSales: rawSales.posSales ?? 0
      };
      return {
        id: String(item.id),
        branchName: rd.branchName || item.branch?.name || `Branch #${item.branchId}`,
        branchManager: rd.branchManager || item.managerName || 'Branch Manager',
        reportDate: item.reportDate ? String(item.reportDate).slice(0, 10) : (rd.reportDate || ''),
        submittedAt: item.submittedAt || rd.submittedAt || '',
        status: rd.status || 'Submitted',
        successfulOrders: mergedOrders,
        sales: mergedSales,
        deliveryLog: Array.isArray(rd.deliveryLog) ? rd.deliveryLog : [],
        notes: rd.notes || '',
        rawReportData: rd
      };
    });
    renderBranchReports();
  } catch (err) {
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="8" role="alert" style="color:#a61d24;">Error loading daily branch reports: ${String(err.message || 'Connection failed').replace(/[<>&]/g, '')}</td></tr>`;
    }
  }
}

let dbStockRequestsCache = [];

async function loadStockRequestsFromDb() {
  const tbody = document.getElementById('stockRequestRows');
  if (!tbody) return;
  try {
    const res = await fetch('/api/v1/admin/stock-requests', { credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not load stock requests.');
    const items = Array.isArray(data?.items) ? data.items : [];
    dbStockRequestsCache = items.map(n => ({
      id: String(n.id),
      createdAt: n.createdAt ? String(n.createdAt).slice(0, 10) : '',
      sourceBranchName: n.sourceBranchName || 'Branch',
      targetBranchName: n.targetBranchName || 'Owner / Main',
      productName: n.productName || n.title || 'Product',
      qty: Number(n.qty || 0),
      neededBy: n.preferredDate || '—',
      reason: n.ownerNote ? `${n.reason || 'Restock'} (Owner: ${n.ownerNote})` : (n.reason || n.message || ''),
      status: n.status || 'Pending',
      rawDetails: n.details || {}
    }));
    renderStockRequests();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="9" role="alert" style="color:#a61d24;">Error loading stock requests: ${String(err.message || 'Connection failed').replace(/[<>&]/g, '')}</td></tr>`;
  }
}

async function updateStockRequestStatus(reqId, nextStatus) {
  const item = dbStockRequestsCache.find(r => r.id === String(reqId));
  if (!item || !window.ownerAdminApi?.mutateJson) return;
  const noteInput = window.prompt(
    nextStatus === 'Approved'
      ? `Optional delivery/dispatch note for ${item.sourceBranchName}:`
      : `Optional reason for rejecting ${item.sourceBranchName}'s request:`,
    ''
  );
  if (noteInput === null) return;
  try {
    await window.ownerAdminApi.mutateJson(
      'PATCH',
      `/api/v1/admin/stock-requests/${encodeURIComponent(item.id)}/decision`,
      { status: nextStatus, ownerNote: String(noteInput || '').trim() }
    );
    await loadStockRequestsFromDb();
  } catch (err) {
    alert(err.message || 'Could not update stock request status.');
  }
}

function renderStockRequests() {
  const tbody = document.getElementById('stockRequestRows');
  if (!tbody) return;
  const branchSelect = document.getElementById('stockRequestBranchFilter');
  if (branchSelect) {
    const prev = branchSelect.value;
    const branchNames = [...new Set([
      ...(typeof branches !== 'undefined' && Array.isArray(branches) ? branches.map(b => b.name).filter(Boolean) : []),
      ...dbStockRequestsCache.map(r => r.sourceBranchName).filter(Boolean)
    ])].sort();
    branchSelect.replaceChildren();
    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = 'All Branches';
    branchSelect.append(allOpt);
    branchNames.forEach(name => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      branchSelect.append(opt);
    });
    if (branchNames.includes(prev)) branchSelect.value = prev;
    if (!branchSelect.dataset.bound) {
      branchSelect.dataset.bound = '1';
      branchSelect.addEventListener('change', renderStockRequests);
    }
  }
  const selectedBranch = branchSelect ? branchSelect.value : '';
  const list = selectedBranch
    ? dbStockRequestsCache.filter(r => r.sourceBranchName === selectedBranch)
    : dbStockRequestsCache;

  tbody.replaceChildren();
  if (!list.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 9;
    td.className = 'muted';
    td.textContent = selectedBranch ? `No stock requests from ${selectedBranch}.` : 'No branch stock requests have been submitted yet.';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  list.forEach(req => {
    const tr = document.createElement('tr');
    [
      req.createdAt || '—',
      req.sourceBranchName,
      req.targetBranchName,
      req.productName,
      req.qty ? `${req.qty} units` : '—',
      req.neededBy,
      req.reason
    ].forEach(val => {
      const td = document.createElement('td');
      td.textContent = val;
      tr.appendChild(td);
    });

    const statusTd = document.createElement('td');
    const badge = document.createElement('span');
    const stLower = String(req.status || 'Pending').toLowerCase();
    badge.className = `badge ${stLower === 'approved' ? 'badge-teal' : stLower === 'rejected' ? 'badge-red' : (stLower === 'received' || stLower === 'reviewed') ? 'badge-blue' : 'badge-amber'}`;
    badge.textContent = req.status || 'Pending';
    statusTd.appendChild(badge);
    tr.appendChild(statusTd);

    const actionTd = document.createElement('td');
    if (stLower === 'pending') {
      const approveBtn = document.createElement('button');
      approveBtn.type = 'button';
      approveBtn.className = 'btn btn-teal btn-sm';
      approveBtn.textContent = 'Approve';
      approveBtn.style.marginRight = '6px';
      approveBtn.addEventListener('click', () => updateStockRequestStatus(req.id, 'Approved'));

      const rejectBtn = document.createElement('button');
      rejectBtn.type = 'button';
      rejectBtn.className = 'btn btn-outline btn-sm';
      rejectBtn.textContent = 'Reject';
      rejectBtn.addEventListener('click', () => updateStockRequestStatus(req.id, 'Rejected'));

      actionTd.append(approveBtn, rejectBtn);
    } else {
      const doneSpan = document.createElement('span');
      doneSpan.className = 'muted';
      doneSpan.textContent = req.status;
      actionTd.appendChild(doneSpan);
    }
    tr.appendChild(actionTd);
    tbody.appendChild(tr);
  });
}

window.refreshOwnerBranchManagement = function () {
  loadBranchesFromDb();
  loadBranchAdmins();
  loadBranchReportsFromDb();
  loadStockRequestsFromDb();
};

window.refreshOwnerBranchManagement();

function reportMoney(value) {
  return `₱${(Number(value) || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function reportCell(value) {
  const cell = document.createElement('td');
  cell.textContent = value;
  return cell;
}

function reportOrderSummary(report) {
  const labels = [
    ['Custom cakes', report.successfulOrders?.customCakes],
    ['Grazing tables', report.successfulOrders?.grazingTables],
    ['Pastry buffets', report.successfulOrders?.pastryBuffets],
    ['Food bundles', report.successfulOrders?.foodBundles],
    ['Party packages', report.successfulOrders?.partyPackages]
  ].filter(([, quantity]) => Number(quantity) > 0);
  return labels.length ? labels.map(([label, quantity]) => `${quantity} ${label}`).join(' / ') : 'No completed orders reported';
}

function renderBranchReports() {
  const tbody = document.getElementById('branchReportRows');
  if (!tbody) return;
  const allReports = readBranchReports().sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
  const branchSelect = document.getElementById('branchReportBranchFilter');
  if (branchSelect) {
    const prev = branchSelect.value;
    const branchNames = [...new Set([
      ...(typeof branches !== 'undefined' && Array.isArray(branches) ? branches.map(b => b.name).filter(Boolean) : []),
      ...allReports.map(r => r.branchName).filter(Boolean)
    ])].sort();
    branchSelect.replaceChildren();
    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = 'All Branches';
    branchSelect.append(allOpt);
    branchNames.forEach(name => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      branchSelect.append(opt);
    });
    if (branchNames.includes(prev)) branchSelect.value = prev;
    if (!branchSelect.dataset.bound) {
      branchSelect.dataset.bound = '1';
      branchSelect.addEventListener('change', renderBranchReports);
    }
  }
  const selectedBranch = branchSelect ? branchSelect.value : '';
  const reports = selectedBranch
    ? allReports.filter(r => String(r.branchName || '') === selectedBranch)
    : allReports;
  tbody.replaceChildren();
  if (!reports.length) {
    const row = document.createElement('tr');
    const cell = reportCell(selectedBranch ? `No daily reports submitted for ${selectedBranch}.` : 'No branch reports have been submitted yet.');
    cell.colSpan = 8;
    cell.className = 'muted';
    row.appendChild(cell);
    tbody.appendChild(row);
    return;
  }

  reports.forEach(report => {
    const row = document.createElement('tr');
    const deliveryCount = Array.isArray(report.deliveryLog)
      ? report.deliveryLog.reduce((sum, delivery) => {
          if (!delivery || typeof delivery !== 'object') return sum;
          if (Array.isArray(delivery.items)) return sum + (delivery.items.length ? 1 : 0);
          return sum + (delivery.productName || delivery.name || delivery.batchCode ? 1 : 0);
        }, 0)
      : 0;
    row.append(
      reportCell(report.reportDate),
      reportCell(report.branchName),
      reportCell(reportMoney(report.sales?.totalSales)),
      reportCell(`${Number(report.sales?.posTransactions) || 0} POS transactions`),
      reportCell(`${deliveryCount} deliveries`),
      reportCell(reportOrderSummary(report))
    );
    const statusCell = document.createElement('td');
    const statusBadge = document.createElement('span');
    statusBadge.className = `badge ${report.status === 'Reviewed' ? 'badge-teal' : 'badge-amber'}`;
    statusBadge.textContent = report.status || 'Submitted';
    statusCell.appendChild(statusBadge);
    row.appendChild(statusCell);
    const actionCell = document.createElement('td');
    const view = document.createElement('button');
    view.type = 'button';
    view.className = 'btn btn-outline btn-sm';
    view.textContent = 'View';
    view.addEventListener('click', () => openReportView(report.id));
    actionCell.appendChild(view);
    row.appendChild(actionCell);
    tbody.appendChild(row);
  });
}

function appendReportMetric(container, label, value) {
  const row = document.createElement('div');
  row.className = 'metric-row';
  const labelElement = document.createElement('span');
  labelElement.className = 'metric-label';
  labelElement.textContent = label;
  const valueElement = document.createElement('span');
  valueElement.className = 'metric-value';
  valueElement.textContent = value;
  row.append(labelElement, valueElement);
  container.appendChild(row);
}

function appendReportBlock(container, title) {
  const block = document.createElement('section');
  block.className = 'report-block';
  const heading = document.createElement('div');
  heading.className = 'report-block-title';
  heading.textContent = title;
  block.appendChild(heading);
  container.appendChild(block);
  return block;
}

function openReportView(reportId) {
  const report = readBranchReports().find(item => item.id === reportId);
  if (!report) return;
  currentReportId = report.id;
  const date = report.reportDate;
  document.getElementById('reportViewTitle').textContent = `Branch Report: ${report.branchName} (${date})`;
  const content = document.getElementById('reportViewContent');
  content.replaceChildren();

  const metadata = document.createElement('div');
  metadata.className = 'flex justify-between items-center';
  metadata.style.cssText = 'margin-bottom:16px;padding-bottom:16px;border-bottom:1px solid var(--sakura-100);flex-wrap:wrap;gap:12px;';
  [['Branch', report.branchName], ['Business date', date], ['Submitted by', report.branchManager || 'Branch Manager'], ['Status', report.status || 'Submitted']].forEach(([label, value]) => {
    const item = document.createElement('div');
    const key = document.createElement('div');
    key.className = 'kpi-label';
    key.textContent = label;
    const text = document.createElement('div');
    text.className = 'strong';
    text.textContent = value;
    item.append(key, text);
    metadata.appendChild(item);
  });
  content.appendChild(metadata);

  const operations = appendReportBlock(content, 'Successful Orders');
  const orders = report.successfulOrders || {};
  [['Custom cakes', orders.customCakes], ['Grazing tables', orders.grazingTables], ['Pastry buffets', orders.pastryBuffets], ['Food bundles', orders.foodBundles], ['Party packages', orders.partyPackages]].forEach(([label, quantity]) => appendReportMetric(operations, label, String(Number(quantity) || 0)));

  const sales = report.sales || {};
  const finance = appendReportBlock(content, 'Sales & Cash Reconciliation');
  appendReportMetric(finance, 'Total sales reported', reportMoney(sales.totalSales));
  appendReportMetric(finance, 'Actual cash counted', reportMoney(sales.actualCash));
  appendReportMetric(finance, 'Cash variance (cash − sales)', reportMoney(sales.cashVariance));
  appendReportMetric(finance, 'POS transactions', String(Number(sales.posTransactions) || 0));
  appendReportMetric(finance, 'POS sales total', reportMoney(sales.posSales));

  const deliveryBlock = appendReportBlock(content, 'Deliveries Received');
  const deliveries = Array.isArray(report.deliveryLog) ? report.deliveryLog : [];
  if (!deliveries.length) appendReportMetric(deliveryBlock, 'Delivery log', 'No deliveries recorded for this date.');
  deliveries.forEach(delivery => {
    if (!delivery || typeof delivery !== 'object') return;
    if (Array.isArray(delivery.items)) {
      const title = `${delivery.reference || 'Delivery'} · ${delivery.source || 'Supplier not specified'}`;
      appendReportMetric(deliveryBlock, title, delivery.deliveryDate || date);
      delivery.items.forEach(item => {
        appendReportMetric(deliveryBlock, item.name || 'Item', `${Number(item.qty) || 0} pcs${item.expiry ? ` · expires ${item.expiry}` : ''}`);
      });
    } else {
      const itemLabel = delivery.productName || delivery.name || 'Delivered Batch';
      const batchPart = delivery.batchCode ? `Batch ${delivery.batchCode}` : '';
      const qtyPart = `${Number(delivery.quantity ?? delivery.qty ?? 0)} pcs`;
      const expPart = delivery.expiresAt ? `exp ${String(delivery.expiresAt).slice(0, 10)}` : (delivery.expiry ? `exp ${delivery.expiry}` : '');
      appendReportMetric(deliveryBlock, itemLabel, [qtyPart, batchPart, expPart].filter(Boolean).join(' · '));
    }
  });

  const notes = appendReportBlock(content, 'Notes & Remarks');
  appendReportMetric(notes, 'Branch notes', report.notes || 'No notes provided.');
  const submitted = report.submittedAt ? new Date(report.submittedAt) : null;
  appendReportMetric(notes, 'Submitted at', submitted && !Number.isNaN(submitted.getTime()) ? submitted.toLocaleString('en-PH') : 'Not available');
  const reviewButton = document.getElementById('markReportReviewedBtn');
  reviewButton.textContent = report.status === 'Reviewed' ? 'Reviewed' : 'Mark as Reviewed';
  reviewButton.disabled = report.status === 'Reviewed';
  openModal('reportViewModal');
}

async function markCurrentReportReviewed() {
  const reports = readBranchReports();
  const report = reports.find(item => item.id === currentReportId);
  if (!report) return;
  const baseData = (report.rawReportData && typeof report.rawReportData === 'object') ? report.rawReportData : {};
  const updated = { ...baseData, status: 'Reviewed', reviewedAt: new Date().toISOString() };
  try {
    await window.ownerAdminApi.updateBranchReport(report.id, { reportData: updated });
    await loadBranchReportsFromDb();
    openReportView(report.id);
  } catch (error) {
    console.error('Could not update report review status.', error);
    alert(error.message || 'The review status could not be saved.');
  }
}

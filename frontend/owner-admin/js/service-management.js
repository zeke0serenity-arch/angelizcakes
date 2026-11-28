
/* ---------- helpers ---------- */
function openModal(id){
  document.querySelectorAll('.modal-overlay.show').forEach(el => el.classList.remove('show'));
  const el = document.getElementById(id);
  if (el) el.classList.add('show');
  document.body.style.overflow = 'hidden';
}
function closeModal(id){
  const el = document.getElementById(id);
  if (el) el.classList.remove('show');
  if (!document.querySelector('.modal-overlay.show')) document.body.style.overflow = '';
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  document.querySelectorAll('.modal-overlay.show').forEach(el => el.classList.remove('show'));
  document.body.style.overflow = '';
});
document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', e => {
    if (e.target === overlay) closeModal(overlay.id);
  });
});

/* ---------- Customization Steps (data-driven) ---------- */
const PRICED_STEP_IDS = new Set([3, 4, 5, 6]);
function stepHasPricing(step) {
  return Boolean(step && (step.hasPrice === true || PRICED_STEP_IDS.has(Number(step.id))));
}

let steps = [
  { id: 1, name: 'Occasion', field: 'occasion', hasPrice: false, options: [] },
  { id: 2, name: 'Theme & Color', field: 'theme', hasPrice: false, options: [] },
  { id: 3, name: 'Layers per tier', field: 'layers', hasPrice: true, options: [] },
  { id: 4, name: 'Tiers & Sizes', field: 'tiers', hasPrice: true, options: [] },
  { id: 5, name: 'Flavor', field: 'flavor', hasPrice: true, options: [] },
  { id: 6, name: 'Frosting', field: 'frosting', hasPrice: true, options: [] }
];

const PER_INCH_HEIGHT_LABEL = 'Size: Per Inch Height';
const PER_INCH_WIDTH_LABEL = 'Size: Per Inch Width';

const escapeStepText = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

function renderSteps() {
  const container = document.getElementById('stepRows');
  container.className = 'steps-grid';
  container.innerHTML = steps.map((s, i) => `
    <div class="step-chip">
      <div class="step-chip-top">
        <span class="tag">Step ${i+1}</span>
        <button class="btn btn-outline btn-sm" onclick="openManageStepsModal(${s.id})">Edit</button>
      </div>
      <div class="strong" style="font-size:13px;margin:6px 0 2px;">${escapeStepText(s.name)}</div>
    </div>
  `).join('');
}

let draftOptions = [];

function openManageStepsModal(stepId) {
  const select = document.getElementById('stepSelect');
  select.innerHTML = steps.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
  if (stepId) select.value = stepId;
  loadStepOptions();
  openModal('manageStepsModal');
}

function loadStepOptions() {
  const id = Number(document.getElementById('stepSelect').value);
  const step = steps.find(s => s.id === id);
  const priced = stepHasPricing(step);
  const isTierStep = id === 4;
  const inchBox = document.getElementById('tierInchPricingBox');
  const hInput = document.getElementById('tierPricePerInchHeight');
  const wInput = document.getElementById('tierPricePerInchWidth');
  if (inchBox) inchBox.hidden = !isTierStep;

  const allOpts = step ? step.options : [];
  if (isTierStep && hInput && wInput) {
    const hOpt = allOpts.find(o => String(o.label || '').toLowerCase() === PER_INCH_HEIGHT_LABEL.toLowerCase());
    const wOpt = allOpts.find(o => String(o.label || '').toLowerCase() === PER_INCH_WIDTH_LABEL.toLowerCase());
    hInput.value = hOpt && hOpt.price != null ? String(hOpt.price) : '';
    wInput.value = wOpt && wOpt.price != null ? String(wOpt.price) : '';
  }

  draftOptions = allOpts
    .filter(o => !isTierStep || ![PER_INCH_HEIGHT_LABEL.toLowerCase(), PER_INCH_WIDTH_LABEL.toLowerCase()].includes(String(o.label || '').toLowerCase()))
    .map(option => (priced ? { ...option } : { label: option.label }));
  document.getElementById('newOptionInput').value = '';
  const priceInput = document.getElementById('newOptionPrice');
  priceInput.value = '';
  priceInput.hidden = !priced;
  renderOptionsList();
}

function renderOptionsList() {
  const id = Number(document.getElementById('stepSelect').value);
  const step = steps.find(s => s.id === id);
  const priced = stepHasPricing(step);
  const box = document.getElementById('optionList');
  if (!draftOptions.length) {
    box.innerHTML = '<span class="muted" style="font-size:12px;text-align:center;">No options yet.</span>';
    return;
  }
  box.innerHTML = draftOptions.map((option, i) =>
    `<div class="option-item">
      <span>${escapeStepText(option.label)}</span>
      ${priced ? `<input type="number" min="0" step="0.01" value="${option.price ?? ''}" placeholder="Set price" aria-label="Price in PHP for ${escapeStepText(option.label)}" onchange="updateOptionPrice(${i}, this.value)">` : ''}
      <button type="button" onclick="removeOption(${i})" title="Delete option"><i class="fa-solid fa-trash"></i></button>
    </div>`
  ).join('');
}

function updateOptionPrice(i, value) {
  const option = draftOptions[i];
  if (!option) return;
  const amount = value.trim();
  if (!amount) {
    option.price = null;
    return;
  }
  const price = Number(amount);
  if (!Number.isFinite(price) || price < 0) {
    alert('Enter a non-negative sample price.');
    renderOptionsList();
    return;
  }
  option.price = price;
}

function removeOption(i) {
  draftOptions.splice(i, 1);
  renderOptionsList();
}

function addOption() {
  const id = Number(document.getElementById('stepSelect').value);
  const step = steps.find(s => s.id === id);
  const priced = stepHasPricing(step);
  const input = document.getElementById('newOptionInput');
  const priceInput = document.getElementById('newOptionPrice');
  const val = input.value.trim();
  if (!val) return;
  if (draftOptions.some(option => option.label.toLowerCase() === val.toLowerCase())) {
    alert('Option already exists.');
    return;
  }
  if (priced) {
    const priceText = priceInput.value.trim();
    const price = priceText ? Number(priceText) : null;
    if (price !== null && (!Number.isFinite(price) || price < 0)) {
      alert('Enter a non-negative sample price.');
      return;
    }
    draftOptions.push({ label: val, price });
  } else {
    draftOptions.push({ label: val });
  }
  input.value = '';
  priceInput.value = '';
  renderOptionsList();
}

let isSavingStepOptions = false;
async function saveStepOptions() {
  if (isSavingStepOptions) return;
  const id = Number(document.getElementById('stepSelect').value);
  const step = steps.find(s => s.id === id);
  if (!step) return;
  const priced = stepHasPricing(step);
  const nextOptions = draftOptions.map(option => (priced ? { ...option } : { label: option.label }));
  if (id === 4) {
    const hVal = document.getElementById('tierPricePerInchHeight')?.value?.trim();
    const wVal = document.getElementById('tierPricePerInchWidth')?.value?.trim();
    if (hVal !== '' && hVal != null) {
      const hPrice = Number(hVal);
      if (!Number.isFinite(hPrice) || hPrice < 0) {
        alert('Enter a valid non-negative Price per Inch for Height.');
        return;
      }
      nextOptions.push({ label: PER_INCH_HEIGHT_LABEL, price: hPrice });
    }
    if (wVal !== '' && wVal != null) {
      const wPrice = Number(wVal);
      if (!Number.isFinite(wPrice) || wPrice < 0) {
        alert('Enter a valid non-negative Price per Inch for Width.');
        return;
      }
      nextOptions.push({ label: PER_INCH_WIDTH_LABEL, price: wPrice });
    }
  }
  isSavingStepOptions = true;
  try {
    if (window.ownerAdminApi?.getCustomizationOptions) {
      const existingRes = await window.ownerAdminApi.getCustomizationOptions();
      const targetField = String(step.field || '').toLowerCase();
      const existingForStep = (existingRes.items || []).filter(o =>
        String(o.field || '').toLowerCase() === targetField
      );
      const prevMetaByLabel = new Map(
        existingForStep.map(o => [String(o.displayName || o.value || '').trim().toLowerCase(), o])
      );
      for (const oldOpt of existingForStep) {
        await window.ownerAdminApi.deleteCustomizationOption(oldOpt.id);
      }
      for (let i = 0; i < nextOptions.length; i++) {
        const opt = nextOptions[i];
        const prev = prevMetaByLabel.get(String(opt.label || '').trim().toLowerCase());
        const countMatch = /(\d+)/.exec(String(opt.label || ''));
        const optCount = (step.id === 3 || step.id === 4) && countMatch ? Number(countMatch[1]) : undefined;
        await window.ownerAdminApi.createCustomizationOption({
          id: `opt-${step.id}-${i + 1}-${Date.now().toString(36)}`,
          step: Number(step.id),
          field: step.field,
          value: opt.label,
          displayName: opt.label,
          price: priced ? Number(opt.price || 0) : 0,
          ...(optCount !== undefined ? { count: optCount } : {}),
          ...(prev?.color ? { color: prev.color } : {}),
          ...(prev?.topper ? { topper: prev.topper } : {}),
          ...(prev?.swatch ? { swatch: prev.swatch } : {}),
          sortOrder: i + 1,
          isActive: true
        });
      }
    }
    step.options = nextOptions;
    renderSteps();
    closeModal('manageStepsModal');
  } catch (err) {
    alert(err.message || 'Could not save customization options to database.');
  } finally {
    isSavingStepOptions = false;
  }
}

async function loadCustomizationOptionsFromDb() {
  if (!window.ownerAdminApi?.getCustomizationOptions) {
    renderSteps();
    return;
  }
  try {
    const res = await window.ownerAdminApi.getCustomizationOptions();
    const items = Array.isArray(res.items) ? res.items : [];
    steps.forEach(step => {
      const matches = items
        .filter(o => Number(o.step) === Number(step.id) || String(o.field || '').toLowerCase() === String(step.field || '').toLowerCase())
        .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));
      const priced = stepHasPricing(step);
      step.options = matches.map(m => {
        const label = m.displayName || m.value || m.name || '';
        const priceVal = Number(m.price ?? m.priceModifier ?? 0);
        return priced ? { label, price: priceVal } : { label };
      });
    });
    renderSteps();
  } catch (err) {
    const container = document.getElementById('stepRows');
    if (container) {
      container.innerHTML = `<p role="alert" style="color:#a61d24;">Error loading customization steps from database: ${escapeStepText(err.message || 'Connection failed')}</p>`;
    }
  }
}

/* ---------- Cake presets (data-driven from PostgreSQL) ---------- */
const placeholderImg = 'https://placehold.co/80x80/FCE4EA/B85A7A?text=Cake';

const DETAIL_KEYS = ['canvas','layers','flavor','frosting','theme','personalize'];
const DETAIL_INPUTS = {
  canvas:'d-canvas', layers:'d-layers',
  flavor:'d-flavor', frosting:'d-frosting', theme:'d-theme', personalize:'d-personalize'
};

let cakes = [];
let editingCakeId = null;
let pendingImageData = null;

function renderCakeTable() {
  const tbody = document.getElementById('cakeSelectionRows');
  if (!tbody) return;
  if (!cakes.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="muted">No custom cake presets found in database.</td></tr>';
    document.getElementById('kpiCakes').textContent = '0';
    return;
  }
  tbody.innerHTML = cakes.map(c => {
    const badge = c.status === 'Active' ? 'badge-teal' : 'badge-gray';
    return `<tr>
      <td><img class="table-img" src="${escapeStepText(c.image || placeholderImg)}" alt="${escapeStepText(c.name)}"></td>
      <td class="strong">${escapeStepText(c.name)}</td>
      <td>₱${Number(c.price).toLocaleString()}</td>
      <td><span class="badge ${badge}">${escapeStepText(c.status)}</span></td>
      <td>
        <div class="actions">
          <button class="btn btn-outline btn-sm" onclick="editCake(${Number(c.id)})">Edit</button>
          <button class="btn btn-danger btn-sm" onclick="deleteCake(${Number(c.id)})">Delete</button>
        </div>
      </td>
    </tr>`;
  }).join('');
  document.getElementById('kpiCakes').textContent = String(cakes.length);
}

async function deleteCake(id) {
  if (!confirm('Are you sure you want to delete this cake preset selection from the database?')) return;
  try {
    await window.ownerAdminApi.deleteProduct(id);
    cakes = cakes.filter(c => c.id !== id);
    renderCakeTable();
  } catch (err) {
    alert(err.message || 'Could not delete cake preset from database.');
  }
}

function previewCakeImage(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(ev) {
    pendingImageData = ev.target.result;
    document.getElementById('cakeImgPreview').innerHTML = `<img src="${pendingImageData}" alt="Preview">`;
  };
  reader.readAsDataURL(file);
}

function fillDetails(details) {
  DETAIL_KEYS.forEach(k => {
    document.getElementById(DETAIL_INPUTS[k]).value = details && details[k] ? details[k] : '';
  });
}

function readDetails() {
  const out = {};
  DETAIL_KEYS.forEach(k => { out[k] = document.getElementById(DETAIL_INPUTS[k]).value.trim(); });
  return out;
}

function openCakeModal() {
  document.getElementById('cakeModalTitle').textContent = 'Add Custom Cake Preset Selection';
  editingCakeId = null;
  pendingImageData = null;
  document.getElementById('cakeImgPreview').innerHTML = 'No image selected';
  document.getElementById('cakeImage').value = '';
  document.getElementById('cakeName').value = '';
  document.getElementById('cakePrice').value = '';
  document.getElementById('cakeClassification').value = 'Wedding';
  fillDetails({ canvas: '', layers: '', flavor: '', frosting: '', theme: '', personalize: '' });
  document.getElementById('cakeIngredientsAllergens').value = '';
  document.getElementById('cakeStatus').value = 'Active';
  openModal('cakeModal');
}

function editCake(id) {
  const cake = cakes.find(c => c.id === id);
  if (!cake) return;
  editingCakeId = id;
  pendingImageData = null;
  document.getElementById('cakeModalTitle').textContent = 'Edit Custom Cake Preset Selection';
  document.getElementById('cakeImgPreview').innerHTML = cake.image ? `<img src="${escapeStepText(cake.image)}" alt="Preview">` : 'No image selected';
  document.getElementById('cakeImage').value = '';
  document.getElementById('cakeName').value = cake.name;
  document.getElementById('cakePrice').value = cake.price;
  document.getElementById('cakeClassification').value = cake.category || cake.classification || 'Birthday';
  fillDetails(cake.details);
  document.getElementById('cakeIngredientsAllergens').value = cake.ingredientsAllergens || [cake.ingredients, cake.allergens ? `Allergens: ${cake.allergens}` : ''].filter(Boolean).join(' · ');
  document.getElementById('cakeStatus').value = cake.status;
  openModal('cakeModal');
}

async function saveCake() {
  const name = document.getElementById('cakeName').value.trim();
  const price = document.getElementById('cakePrice').value;
  const category = document.getElementById('cakeClassification').value;
  const details = readDetails();
  const ingredientsAllergens = document.getElementById('cakeIngredientsAllergens').value.trim();
  const status = document.getElementById('cakeStatus').value;

  if (!name || !price || !ingredientsAllergens) {
    alert('Please fill in Cake Name, Price, and Ingredients & Allergens.');
    return;
  }

  const existingCake = editingCakeId ? cakes.find(c => c.id === editingCakeId) : null;
  const image = pendingImageData || (existingCake ? existingCake.image : placeholderImg);
  const sku = existingCake?.sku || `PRESET-${String(name).replace(/[^a-zA-Z0-9]+/g, '-').toUpperCase().slice(0, 18)}-${Date.now().toString(36).toUpperCase().slice(-4)}`;
  const body = {
    sku,
    name,
    description: `${category} · ${details.canvas || ''} · ${details.theme || ''}`.trim(),
    basePrice: Number(price),
    category,
    subCategory: category,
    imageUrl: image,
    isActive: status === 'Active',
    showPOS: false,
    showOnline: status === 'Active',
    allowCustomization: true,
    classification: { category, ...details },
    ingredients: [ingredientsAllergens],
    allergens: ingredientsAllergens
  };

  try {
    if (editingCakeId) {
      await window.ownerAdminApi.updateProduct(editingCakeId, body);
    } else {
      await window.ownerAdminApi.createProduct(body);
    }
    closeModal('cakeModal');
    if (typeof window.refreshOwnerServiceManagement === 'function') {
      await window.refreshOwnerServiceManagement();
    }
  } catch (err) {
    alert(err.message || 'Could not save custom cake preset to database.');
  }
}

/* ---------- Offerings Data & Logic ---------- */
let offerings = {
  grazing: [],
  pastry: [],
  party: [],
  bundle: []
};

const offeringTitles = {
  grazing: 'Grazing Table',
  pastry: 'Pastry Buffet',
  party: 'Party Package',
  bundle: 'Food Bundle'
};

function renderOfferings() {
  const curSym = window.angelizCurrencySymbol || '₱';
  let totalPackages = 0;
  ['grazing', 'pastry', 'party', 'bundle'].forEach(type => {
    totalPackages += offerings[type].length;
    const tbody = document.getElementById(`${type}Rows`);
    if (!tbody) return;
    if (!offerings[type].length) {
      tbody.innerHTML = '<tr><td colspan="4" class="muted">No packages configured in this category yet.</td></tr>';
      return;
    }
    tbody.innerHTML = offerings[type].map(pkg => `
      <tr>
        <td class="strong">${escapeStepText(pkg.name)}</td>
        <td>${escapeStepText(pkg.pax || 'Custom')}</td>
        <td>${curSym}${Number(pkg.price || 0).toLocaleString()}</td>
        <td>
          <div class="actions">
            <button class="btn btn-outline btn-sm" onclick="openPackageModal('${type}', '${escapeStepText(String(pkg.id)).replace(/'/g, "\\'")}')">Edit</button>
            <button class="btn btn-danger btn-sm" onclick="deleteOffering('${type}', '${escapeStepText(String(pkg.id)).replace(/'/g, "\\'")}')">Delete</button>
          </div>
        </td>
      </tr>
    `).join('');
  });
  const kpiPackages = document.getElementById('kpiPackages');
  if (kpiPackages) kpiPackages.textContent = String(totalPackages);
}

async function fetchAdminCsrfToken() {
  const res = await fetch('/api/v1/auth/csrf', { credentials: 'include' });
  if (!res.ok) throw new Error('Unable to obtain CSRF token');
  const data = await res.json();
  return data.csrfToken || data.csrf_token || '';
}

async function loadPackagesFromBackend() {
  try {
    const res = await fetch('/api/v1/admin/packages', { credentials: 'include' });
    if (!res.ok) return;
    const payload = await res.json();
    const items = Array.isArray(payload.items) ? payload.items : [];
    const grouped = { grazing: [], pastry: [], party: [], bundle: [] };
    items.forEach(item => {
      const cat = grouped[item.category] ? item.category : 'bundle';
      const firstPrice = Array.isArray(item.priceOptions) && item.priceOptions[0]?.value != null
        ? Number(item.priceOptions[0].value)
        : 0;
      grouped[cat].push({
        id: item.id,
        name: item.title,
        pax: item.pax || item.priceOptions?.[0]?.label || 'Custom',
        price: item.price != null ? Number(item.price) : firstPrice,
        desc: item.description || '',
        image: item.imageUrl && !item.imageUrl.startsWith('data:') && !item.imageUrl.startsWith('http') && !item.imageUrl.startsWith('/')
          ? `../assets/${item.imageUrl}`
          : item.imageUrl || '',
        rawImageUrl: item.imageUrl || 'catering.jpg',
        bookingOnly: Boolean(item.bookingOnly),
        inclusions: Array.isArray(item.includes)
          ? item.includes.map(inc => ({ qty: inc.quantity || inc.qty || '', name: inc.name || '' }))
          : []
      });
    });
    offerings = grouped;
    renderOfferings();
  } catch (err) {
    ['grazing', 'pastry', 'party', 'bundle'].forEach(type => {
      const tbody = document.getElementById(`${type}Rows`);
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="4" role="alert" style="color:#a61d24;">Error loading packages from database: ${escapeStepText(err.message || 'Connection failed')}</td></tr>`;
      }
    });
  }
}

async function deleteOffering(type, id) {
  if (!confirm('Are you sure you want to delete this package?')) return;
  const targetId = String(id);
  try {
    if (window.ownerAdminApi?.deletePackage) {
      await window.ownerAdminApi.deletePackage(targetId);
    } else {
      const csrf = await fetchAdminCsrfToken();
      const res = await fetch(`/api/v1/admin/catering-packages/${encodeURIComponent(targetId)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'X-CSRF-Token': csrf }
      });
      if (!res.ok) throw new Error('Could not delete package from database.');
    }
    offerings[type] = offerings[type].filter(p => String(p.id) !== targetId);
    renderOfferings();
  } catch (err) {
    alert(err.message || 'Could not delete package from database.');
  }
}

/* ---------- Package Modal Logic ---------- */
let currentInclusions = [];

function renderInclusions() {
  const list = document.getElementById('inclusionsList');
  if (!currentInclusions.length) {
    list.innerHTML = '<span class="muted" style="font-size:12px;text-align:center;">No inclusions added yet.</span>';
    return;
  }
  list.innerHTML = currentInclusions.map((inc, i) => `
    <div class="inclusion-item">
      <span><span class="qty">${inc.qty ? escapeStepText(inc.qty) : ''}</span>${escapeStepText(inc.name)}</span>
      <button type="button" class="btn btn-danger btn-sm" style="padding:2px 6px;" onclick="removeInclusion(${i})"><i class="fa-solid fa-trash"></i></button>
    </div>
  `).join('');
}

function addInclusion() {
  const qty = document.getElementById('incQty').value.trim();
  const name = document.getElementById('incName').value.trim();
  if (!name) { alert('Please enter an item name.'); return; }
  currentInclusions.push({ qty, name });
  document.getElementById('incQty').value = '';
  document.getElementById('incName').value = '';
  document.getElementById('incName').focus();
  renderInclusions();
}

function removeInclusion(index) {
  currentInclusions.splice(index, 1);
  renderInclusions();
}

function updatePackageType(type) {
  document.getElementById('packageType').value = type;
  const isEditing = Boolean(document.getElementById('editingPkgId').value);
  document.getElementById('packageModalTitle').textContent = type
    ? `${isEditing ? 'Edit' : 'Add'} ${offeringTitles[type]}`
    : isEditing ? 'Edit Package' : 'Add Package';
  document.getElementById('pkgPaxLabel').textContent = 'Number of Pax *';
}

let pendingPackageImage = null;

function previewPackageImage(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(loadEvent) {
    pendingPackageImage = loadEvent.target.result;
    document.getElementById('packageImgPreview').innerHTML = `<img src="${pendingPackageImage}" alt="Package preview">`;
  };
  reader.readAsDataURL(file);
}

function openPackageModal(type = '', id = null) {
  document.getElementById('packageType').value = type;
  document.getElementById('editingPkgId').value = id || '';
  document.getElementById('packageType').disabled = Boolean(id);
  document.getElementById('packageModalTitle').textContent = id
    ? `Edit ${offeringTitles[type]}`
    : type ? `Add ${offeringTitles[type]}` : 'Add Package';
  document.getElementById('pkgPaxLabel').textContent = 'Number of Pax *';

  // Reset form
  ['pkgName', 'pkgPax', 'pkgPrice', 'pkgDesc'].forEach(f => document.getElementById(f).value = '');
  pendingPackageImage = null;
  document.getElementById('packageImage').value = '';
  document.getElementById('packageImgPreview').innerHTML = 'No image selected';
  currentInclusions = [];
  document.getElementById('incQty').value = '';
  document.getElementById('incName').value = '';

  if (id) {
    // Edit mode
    const pkg = offerings[type].find(p => String(p.id) === String(id));
    if (pkg) {
      document.getElementById('pkgName').value = pkg.name;
      document.getElementById('pkgPax').value = pkg.pax;
      document.getElementById('pkgPrice').value = pkg.price;
      document.getElementById('pkgDesc').value = pkg.desc || '';
      if (pkg.image) {
        pendingPackageImage = pkg.rawImageUrl || pkg.image;
        document.getElementById('packageImgPreview').innerHTML = `<img src="${escapeStepText(pkg.image)}" alt="Package preview">`;
      }
      currentInclusions = pkg.inclusions ? JSON.parse(JSON.stringify(pkg.inclusions)) : [];
    }
  }
  
  renderInclusions();
  openModal('packageModal');
}

async function savePackage() {
  const type = document.getElementById('packageType').value;
  const id = document.getElementById('editingPkgId').value;
  const name = document.getElementById('pkgName').value.trim();
  const pax = document.getElementById('pkgPax').value.trim();
  const price = document.getElementById('pkgPrice').value;
  const desc = document.getElementById('pkgDesc').value.trim();

  if (!type) {
    alert('Please select a package category.');
    document.getElementById('packageType').focus();
    return;
  }
  if (!name || !pax || !price) {
    alert('Please fill in Package Name, Pax, and Price.');
    return;
  }
  if (!pendingPackageImage) {
    alert('Please upload a package photo.');
    return;
  }

  const pkgId = id || `${type}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || Date.now()}`;
  const dbPayload = {
    category: type,
    categoryLabel: offeringTitles[type] || type,
    title: name,
    description: desc || name,
    imageUrl: pendingPackageImage,
    pax,
    price: Number(price),
    bookingOnly: type === 'grazing' || type === 'pastry',
    allowQuantityChanges: true,
    includes: currentInclusions.map(inc => ({ quantity: inc.qty || '1', name: inc.name })),
    priceOptions: [{ label: pax, value: Number(price) }],
    isActive: true
  };

  if (id) {
    const pkg = offerings[type].find(p => String(p.id) === String(id));
    if (pkg) {
      Object.assign(pkg, { name, pax, price: Number(price), desc, inclusions: currentInclusions, image: pendingPackageImage });
    }
  } else {
    offerings[type].push({ id: pkgId, name, pax, price: Number(price), desc, inclusions: currentInclusions, image: pendingPackageImage });
  }

  try {
    const csrf = await fetchAdminCsrfToken();
    const url = id
      ? `/api/v1/admin/catering-packages/${encodeURIComponent(id)}`
      : '/api/v1/admin/catering-packages';
    const res = await fetch(url, {
      method: id ? 'PATCH' : 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrf
      },
      body: JSON.stringify(id ? dbPayload : { id: pkgId, ...dbPayload })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(data.error || `Could not save package to database (HTTP ${res.status}).`);
      return;
    }
    await loadPackagesFromBackend();
  } catch (err) {
    alert(err.message || 'Could not save package to database. Check your connection and try again.');
    return;
  }

  renderOfferings();
  closeModal('packageModal');
}

/* ---------- Promotions ---------- */
let promotions = [];

function formatPromoDate(value) {
  if (!value || typeof value !== 'string' || !value.includes('-')) return '—';
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return '—';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    .format(new Date(year, month - 1, day));
}

function renderPromotions() {
  const tbody = document.getElementById('promoRows');
  if (!tbody) return;
  if (!promotions.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="muted">No promotions configured in the database yet.</td></tr>';
    document.getElementById('kpiPromos').textContent = '0';
    return;
  }
  tbody.innerHTML = promotions.map(p => {
    const badgeClass = p.status === 'Active' ? 'badge-teal' : 'badge-gray';
    return `<tr>
      <td class="strong">${escapeStepText(p.name)}</td>
      <td>${escapeStepText(p.appliesTo)}</td>
      <td>${Number(p.discount)}%</td>
      <td>${formatPromoDate(p.startDate)} – ${formatPromoDate(p.endDate)}</td>
      <td><span class="badge ${badgeClass}">${escapeStepText(p.status)}</span></td>
      <td>
        <div class="actions">
          <button class="btn btn-outline btn-sm" onclick="openPromoModal(${Number(p.id)})">Edit</button>
          <button class="btn btn-danger btn-sm" onclick="deletePromotion(${Number(p.id)})">Delete</button>
        </div>
      </td>
    </tr>`;
  }).join('');
  document.getElementById('kpiPromos').textContent = promotions.filter(p => p.status === 'Active').length;
}

async function deletePromotion(id) {
  if (!confirm('Are you sure you want to delete this promotion?')) return;
  try {
    if (window.ownerAdminApi?.deletePromotion) {
      await window.ownerAdminApi.deletePromotion(id);
    }
    promotions = promotions.filter(p => Number(p.id) !== Number(id));
    renderPromotions();
  } catch (err) {
    alert(err.message || 'Could not delete promotion from database.');
  }
}

function toggleAllPromos(el) {
  const targets = document.querySelectorAll('.promo-target');
  targets.forEach(cb => {
    cb.checked = false;
    cb.disabled = el.checked;
  });
}

function openPromoModal(id = null) {
  document.getElementById('editingPromoId').value = id || '';
  document.getElementById('promoModalTitle').textContent = id ? 'Edit Promotion' : 'Add Promotion';
  
  // Reset fields
  document.getElementById('promoName').value = '';
  document.getElementById('promoDiscount').value = '';
  document.getElementById('promoStartDate').value = '';
  document.getElementById('promoEndDate').value = '';
  document.getElementById('promoStatus').value = 'Active';
  
  const allCheck = document.getElementById('promo-all');
  allCheck.checked = false;
  allCheck.disabled = false;
  
  const targets = document.querySelectorAll('.promo-target');
  targets.forEach(cb => { cb.checked = false; cb.disabled = false; });

  if (id) {
    const promo = promotions.find(p => p.id === id);
    if (promo) {
      document.getElementById('promoName').value = promo.name;
      document.getElementById('promoDiscount').value = promo.discount;
      document.getElementById('promoStartDate').value = promo.startDate;
      document.getElementById('promoEndDate').value = promo.endDate;
      document.getElementById('promoStatus').value = promo.status;

      if (promo.appliesTo === 'All Offerings') {
        allCheck.checked = true;
        toggleAllPromos(allCheck);
      } else {
        const selected = promo.appliesTo.split(', ').map(s => s.trim());
        targets.forEach(cb => {
          if (selected.includes(cb.value)) cb.checked = true;
        });
      }
    }
  }
  openModal('promoModal');
}

async function loadPromotionsFromBackend() {
  if (!window.ownerAdminApi?.getPromotions) return;
  try {
    const res = await window.ownerAdminApi.getPromotions();
    const items = Array.isArray(res.items) ? res.items : [];
    promotions = items.map(p => ({
      id: p.id,
      name: p.name || p.code || 'Promotion',
      appliesTo: p.description || 'All Offerings',
      discount: Number(p.discountValue ?? p.discount ?? 0),
      startDate: p.startDate ? String(p.startDate).slice(0, 10) : '',
      endDate: p.endDate ? String(p.endDate).slice(0, 10) : '',
      status: p.isActive === false ? 'Inactive' : 'Active'
    }));
    renderPromotions();
  } catch (err) {
    const tbody = document.getElementById('promoRows');
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="5" role="alert" style="color:#a61d24;">Error loading promotions from database: ${escapeStepText(err.message || 'Connection failed')}</td></tr>`;
    }
  }
}

async function savePromo() {
  const id = document.getElementById('editingPromoId').value;
  const name = document.getElementById('promoName').value.trim();
  const discountInput = document.getElementById('promoDiscount').value.trim();
  const discount = Number(discountInput);
  const startDate = document.getElementById('promoStartDate').value;
  const endDate = document.getElementById('promoEndDate').value;
  const status = document.getElementById('promoStatus').value;

  let appliesTo = [];
  const allCheck = document.getElementById('promo-all');

  if (allCheck.checked) {
    appliesTo = ['All Offerings'];
  } else {
    const targets = document.querySelectorAll('.promo-target:checked');
    appliesTo = Array.from(targets).map(cb => cb.value);
  }

  if (!name || discountInput === '' || !startDate || !endDate) {
    alert('Please fill in all required fields.');
    return;
  }
  if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
    alert('Discount must be a percentage between 0 and 100.');
    return;
  }
  if (startDate > endDate) {
    alert('Start date must be on or before the end date.');
    return;
  }
  if (appliesTo.length === 0) {
    alert('Please select at least one item under "Applies To".');
    return;
  }

  const appliesToString = appliesTo.join(', ');
  const baseCode = name.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase().slice(0, 18) || 'PROMO';
  const dbPayload = {
    code: id ? baseCode : `${baseCode}_${Date.now().toString(36).slice(-4).toUpperCase()}`,
    name,
    description: appliesToString,
    discountType: 'percentage',
    discountValue: discount,
    startDate: new Date(`${startDate}T00:00:00`).toISOString(),
    endDate: new Date(`${endDate}T23:59:59`).toISOString(),
    isActive: status === 'Active'
  };

  if (window.__savingOwnerPromo) return;
  window.__savingOwnerPromo = true;
  try {
    if (id) {
      await window.ownerAdminApi.updatePromotion(id, dbPayload);
    } else {
      await window.ownerAdminApi.createPromotion(dbPayload);
    }
    await loadPromotionsFromBackend();
    closeModal('promoModal');
  } catch (err) {
    alert(err.message || 'Could not save promotion to database.');
  } finally {
    window.__savingOwnerPromo = false;
  }
}

/* ---------- Init ---------- */
renderSteps();
renderCakeTable();
renderOfferings();
renderPromotions();

/* ---------- Product Catalog ---------- */
(() => {
  let products = [];

  function syncPosCatalog() {
    const kpiPos = document.getElementById('kpiPosProducts');
    if (kpiPos) kpiPos.textContent = String(products.filter(p => p.showPOS).length);
  }
  const rows = document.getElementById('productRows');
  const modal = document.getElementById('productModal');
  const formStatus = document.getElementById('productFormStatus');
  const imagePreview = document.getElementById('productImagePreview');
  const imageFile = document.getElementById('productImageFile');
  let productImage = '';
  let editingProductId = null;

  function fieldValue(id) {
    return document.getElementById(id).value.trim();
  }

  function formatPrice(value) {
    const sym = window.angelizCurrencySymbol || '₱';
    return `${sym}${Number(value).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function nextProductId() {
    const maxNum = products.reduce((max, p) => {
      const m = /^P-(\d+)/i.exec(String(p.id || ''));
      return m ? Math.max(max, Number(m[1])) : max;
    }, 15);
    return `P-${String(maxNum + 1).padStart(3, '0')}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
  }

  function setFormStatus(message, isError) {
    formStatus.textContent = message;
    formStatus.classList.toggle('is-error', Boolean(isError));
  }

  function renderImagePreview() {
    imagePreview.replaceChildren();
    if (productImage) {
      const image = document.createElement('img');
      image.src = productImage;
      image.alt = 'Product preview';
      imagePreview.appendChild(image);
      document.getElementById('removeProductImage').hidden = false;
    } else {
      imagePreview.textContent = 'No image selected';
      document.getElementById('removeProductImage').hidden = true;
    }
  }

  function resetProductForm() {
    document.getElementById('productForm').reset();
    document.getElementById('productId').value = nextProductId();
    productImage = '';
    editingProductId = null;
    imageFile.value = '';
    renderImagePreview();
    document.getElementById('productPosState').textContent = document.getElementById('productShowPOS').checked ? 'On' : 'Off';
    document.getElementById('productModalTitle').textContent = 'Add New Product';
    document.getElementById('publishProduct').textContent = 'Add to Catalog';
    setFormStatus('', false);
  }

  function showProductModal(productId) {
    resetProductForm();
    if (productId) {
      const product = products.find(item => item.id === productId);
      if (!product) {
        setFormStatus('The selected product is unavailable.', true);
        return;
      }

      editingProductId = product.id;
      document.getElementById('productId').value = product.id;
      document.getElementById('productName').value = product.name;
      document.getElementById('productPrice').value = product.price;
      document.getElementById('productDescription').value = product.description;
      document.getElementById('productShowPOS').checked = product.showPOS;
      document.getElementById('productPosState').textContent = product.showPOS ? 'On' : 'Off';
      productImage = product.image;
      renderImagePreview();
      document.getElementById('productModalTitle').textContent = 'Edit Product';
      document.getElementById('publishProduct').textContent = 'Save Changes';
    }

    openModal('productModal');
    modal.querySelector('.product-modal-body').scrollTop = 0;
    document.getElementById('closeProductDialog').focus();
  }

  function hideProductModal() {
    closeModal('productModal');
    resetProductForm();
  }

  function createCell(row, value, className) {
    const cell = document.createElement('td');
    if (className) cell.className = className;
    cell.textContent = value;
    row.appendChild(cell);
    return cell;
  }

  function renderProducts() {
    rows.replaceChildren();
    if (!products.length) {
      const emptyRow = document.createElement('tr');
      const emptyCell = createCell(emptyRow, 'No products added yet.', 'muted');
      emptyCell.colSpan = 5;
      rows.appendChild(emptyRow);
      return;
    }

    products.forEach(product => {
      const row = document.createElement('tr');
      const imageCell = document.createElement('td');
      imageCell.className = 'product-image-cell';
      if (product.image) {
        const image = document.createElement('img');
        image.className = 'product-table-image';
        image.src = product.image;
        image.alt = product.name;
        image.onerror = () => {
          imageCell.textContent = '—';
          image.remove();
        };
        imageCell.appendChild(image);
      } else {
        imageCell.textContent = '—';
      }
      row.appendChild(imageCell);

      createCell(row, product.name, 'strong');
      createCell(row, formatPrice(product.price));
      createCell(row, product.showPOS ? 'On' : 'Off');

      const actionCell = document.createElement('td');
      const editButton = document.createElement('button');
      editButton.className = 'btn btn-outline btn-sm';
      editButton.type = 'button';
      editButton.textContent = 'Edit';
      editButton.addEventListener('click', () => showProductModal(product.id));
      actionCell.appendChild(editButton);
      row.appendChild(actionCell);
      rows.appendChild(row);
    });
  }

  let isPublishingProduct = false;
  async function publishProduct() {
    if (isPublishingProduct) return;
    const name = fieldValue('productName');
    const rawPrice = document.getElementById('productPrice').value;
    const price = Number(rawPrice);

    if (!name) {
      setFormStatus('Product name is required.', true);
      return;
    }
    if (!rawPrice || !Number.isFinite(price) || price < 0) {
      setFormStatus('Enter a valid non-negative base price.', true);
      return;
    }

    const updatedProduct = {
      name,
      price,
      description: fieldValue('productDescription'),
      showPOS: document.getElementById('productShowPOS').checked,
      image: productImage
    };

    const existingItem = editingProductId ? products.find(p => p.id === editingProductId) : null;
    if (editingProductId && !existingItem) {
      setFormStatus('The selected product is no longer available.', true);
      return;
    }
    const productId = editingProductId || nextProductId();
    const publishBtn = document.getElementById('publishProduct');
    isPublishingProduct = true;
    if (publishBtn) publishBtn.disabled = true;
    try {
      const bodyPayload = {
        sku: productId,
        name: updatedProduct.name,
        description: updatedProduct.description,
        basePrice: updatedProduct.price,
        imageUrl: updatedProduct.image || null,
        isActive: true,
        showPOS: updatedProduct.showPOS,
        showOnline: false
      };
      if (existingItem?.dbId) {
        await window.ownerAdminApi.updateProduct(existingItem.dbId, bodyPayload);
      } else {
        await window.ownerAdminApi.createProduct(bodyPayload);
      }
      await loadCatalogProductsFromBackend();
      hideProductModal();
    } catch (err) {
      alert(err.message || 'Could not save product to database. Please check your connection.');
    } finally {
      isPublishingProduct = false;
      if (publishBtn) publishBtn.disabled = false;
    }
  }

  async function loadCatalogProductsFromBackend() {
    try {
      const res = await fetch('/api/v1/admin/products', { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      const items = Array.isArray(payload.items) ? payload.items : [];
      const presetItems = items.filter(p => p.allowCustomization);
      cakes = presetItems.map(p => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        price: Number(p.basePrice || 0),
        status: p.isActive === false ? 'Draft' : 'Active',
        image: p.imageUrl || (Array.isArray(p.imageUrls) && p.imageUrls[0] ? `/api/v1${p.imageUrls[0]}` : placeholderImg),
        category: p.subCategory || p.classification?.category || 'Birthday',
        details: p.classification || {},
        ingredientsAllergens: Array.isArray(p.ingredients) ? p.ingredients.join(', ') : (p.allergens || '')
      }));
      renderCakeTable();

      const catalogItems = items.filter(p => !p.allowCustomization);
      products = catalogItems.map(p => ({
        id: p.sku || String(p.id),
        dbId: p.id,
        name: p.name,
        price: Number(p.basePrice || 0),
        description: p.description || '',
        showPOS: Boolean(p.showPOS),
        image: p.imageUrl || (Array.isArray(p.imageUrls) && p.imageUrls[0] ? `/api/v1${p.imageUrls[0]}` : '')
      }));
      syncPosCatalog();
      renderProducts();
    } catch (err) {
      const tbody = document.getElementById('productRows');
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="5" role="alert" style="color:#a61d24;">Error loading products from database: ${escapeStepText(err.message || 'Connection failed')}</td></tr>`;
      }
    }
  }

  window.refreshOwnerServiceManagement = async function () {
    await Promise.all([
      loadPackagesFromBackend(),
      loadCatalogProductsFromBackend(),
      loadPromotionsFromBackend(),
      loadCustomizationOptionsFromDb()
    ]);
  };

  syncPosCatalog();
  renderProducts();
  resetProductForm();
  window.refreshOwnerServiceManagement();

  document.getElementById('openProductDialog').addEventListener('click', () => showProductModal());
  document.getElementById('openPackageDialog').addEventListener('click', () => openPackageModal());
  document.addEventListener('ac:quickaction', event => {
    if (event.detail.action === 'add-product') {
      showProductModal();
    } else if (event.detail.action === 'custom-cake-presets') {
      openCakeModal();
    } else if (event.detail.action === 'package') {
      openPackageModal();
    }
  });
  document.getElementById('closeProductDialog').addEventListener('click', hideProductModal);
  document.getElementById('cancelProduct').addEventListener('click', hideProductModal);
  document.getElementById('publishProduct').addEventListener('click', publishProduct);
  document.getElementById('productForm')?.addEventListener('submit', event => {
    event.preventDefault();
    publishProduct();
  });
  document.getElementById('chooseProductImage').addEventListener('click', () => imageFile.click());
  document.getElementById('removeProductImage').addEventListener('click', () => {
    productImage = '';
    imageFile.value = '';
    renderImagePreview();
  });
  document.getElementById('productShowPOS').addEventListener('change', event => {
    document.getElementById('productPosState').textContent = event.currentTarget.checked ? 'On' : 'Off';
  });
  imageFile.addEventListener('change', () => {
    const file = imageFile.files && imageFile.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) {
      setFormStatus('Choose an image file under 2 MB.', true);
      imageFile.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setFormStatus('The selected image could not be read.', true);
        return;
      }
      productImage = reader.result;
      renderImagePreview();
      setFormStatus('', false);
    };
    reader.onerror = () => setFormStatus('The selected image could not be read.', true);
    reader.readAsDataURL(file);
  });
})();

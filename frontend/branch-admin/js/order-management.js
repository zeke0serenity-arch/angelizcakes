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

  function fmtDate(v){
    if(!v) return '';
    const d = new Date(v + 'T00:00:00');
    if(isNaN(d.getTime())) return v;
    return d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
  }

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
    }, 3800);
  }

  /* ============================================================
     state
     ============================================================ */
  let inquirySeq = 1;
  let packageFragmentTemplate = null;
  const storefrontAssetPromises = new Map();
  let activeCakeFlow = null;
  let activePresetProduct = null;
  const sharedDatabase = window.AngelizSharedDatabase || null;
  window.angelizStorefrontProducts ||= sharedDatabase ? sharedDatabase.database.products : [];
  window.angelizStorefrontServices ||= sharedDatabase ? sharedDatabase.database.services : [];
  let nextOrderNumber = Math.max(0, ...[...document.querySelectorAll('#ordTable tbody tr')].map(row => {
    const match = /^ORD-(\d+)$/.exec(row.cells[0].textContent.trim());
    return match ? Number(match[1]) : 0;
  })) + 1;
  const bookingRows = $('#bookingRows');

  /* ============================================================
     overlays
     ============================================================ */
  function showOverlay(sel){ const el = $(sel); if(el) el.classList.add('show'); }
  function hideOverlay(sel){ const el = $(sel); if(el) el.classList.remove('show'); }

  document.addEventListener('click', e => {
    const closer = e.target.closest('[data-close]');
    if(closer){
      const ov = closer.closest('.modal-overlay');
      if(ov) ov.classList.remove('show');
    }
  });

  $$('.modal-overlay').forEach(ov => {
    ov.addEventListener('click', e => { if(e.target === ov) ov.classList.remove('show'); });
  });

  document.addEventListener('keydown', e => {
    if(e.key !== 'Escape') return;
    const open = $$('.modal-overlay.show');
    if(open.length) open[open.length - 1].classList.remove('show');
  });

  function renderWizard(){
    const body = $('#modalBody');
    body.innerHTML = renderPath();
    body.scrollTop = 0;
    $('#btnBack').hidden = true;
    $('#btnNext').hidden = true;
  }

  /* ---------- step: choose path ---------- */
  function renderPath(){
    return '' +
    '<div class="hint-box">Choose a storefront preset to continue through product details and checkout, or use the customer-facing 7-step wizard for a fully custom cake.</div>' +
    '<div class="path-grid">' +
      '<button type="button" class="path-card" data-path="preset">' +
        '<div class="path-ico"><svg class="ico" viewBox="0 0 24 24"><path d="M4 20h16M5 20v-6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6"/><path d="M12 12V9.5"/><circle cx="12" cy="7.5" r="1.6"/></svg></div>' +
        '<div class="path-name">Choose a preset cake</div>' +
        '<div class="path-desc">Choose from the customer storefront cake catalog, review the product, and continue to checkout.</div>' +
      '</button>' +
      '<button type="button" class="path-card" data-path="custom">' +
        '<div class="path-ico"><svg class="ico" viewBox="0 0 24 24"><path d="M12 2l2.9 6.2 6.6.9-4.8 4.6 1.2 6.6L12 17.1 6.1 20.3l1.2-6.6L2.5 9.1l6.6-.9z"/></svg></div>' +
        '<div class="path-name">Fully custom cake</div>' +
        '<div class="path-desc">Use the same occasion, design, cake details, and checkout wizard as storefront customers.</div>' +
      '</button>' +
    '</div>';
  }

  $('#modalBody')?.addEventListener('click', e => {
    const pathCard = e.target.closest('.path-card');
    if (!pathCard) return;
    if (pathCard.dataset.path === 'preset') openPresetCatalog();
    else if (pathCard.dataset.path === 'custom') openCustomCakeWizard();
  });

  function openCakeModal(){
    if (!$('#cakeModal')) return;
    activeCakeFlow = null;
    $('#cakeModal .modal')?.classList.remove('is-storefront-flow');
    setCakeModalHeader('New Cake Order', 'Choose a storefront preset or build a fully custom cake.');
    const foot = $('#cakeModal .modal-foot');
    if (foot) foot.hidden = false;
    renderWizard();
    showOverlay('#cakeModal');
  }

  $('#newOrderBtn')?.addEventListener('click', openCakeModal);
  document.addEventListener('ac:quickaction', event => {
    if(event.detail && event.detail.action === 'custom-cake') openCakeModal();
  });

  function setCakeModalHeader(title, subtitle) {
    $('#cakeModal .modal-title').textContent = title;
    $('#cakeModal .modal-sub').textContent = subtitle;
  }

  function loadStorefrontStylesheet(id, path) {
    if (storefrontAssetPromises.has(id)) return storefrontAssetPromises.get(id);
    const existing = document.getElementById(id);
    if (existing) return Promise.resolve(existing);

    const stylesheet = document.createElement('link');
    stylesheet.id = id;
    stylesheet.rel = 'stylesheet';
    stylesheet.href = path;
    const request = new Promise((resolve, reject) => {
      stylesheet.addEventListener('load', () => resolve(stylesheet), { once:true });
      stylesheet.addEventListener('error', () => reject(new Error(`Could not load ${path}.`)), { once:true });
      document.head.append(stylesheet);
    }).catch(error => {
      stylesheet.remove();
      storefrontAssetPromises.delete(id);
      throw error;
    });
    storefrontAssetPromises.set(id, request);
    return request;
  }

  function loadStorefrontScript(id, initializer, path, expectedType = 'function') {
    if (
      expectedType === 'function' && typeof window[initializer] === 'function'
      || expectedType === 'array' && Array.isArray(window[initializer])
    ) return Promise.resolve();
    if (storefrontAssetPromises.has(id)) return storefrontAssetPromises.get(id);

    const script = document.createElement('script');
    script.id = id;
    script.src = path;
    const request = new Promise((resolve, reject) => {
      script.addEventListener('load', () => resolve(), { once:true });
      script.addEventListener('error', () => reject(new Error(`Could not load ${path}.`)), { once:true });
      document.body.append(script);
    }).then(() => {
      if (
        expectedType === 'function' && typeof window[initializer] !== 'function'
        || expectedType === 'array' && !Array.isArray(window[initializer])
      ) {
        throw new Error(`${path} did not expose ${initializer}.`);
      }
    }).catch(error => {
      script.remove();
      storefrontAssetPromises.delete(id);
      throw error;
    });
    storefrontAssetPromises.set(id, request);
    return request;
  }

  async function loadStorefrontFragment(path, selector) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Could not load ${path}.`);
    const source = new DOMParser().parseFromString(await response.text(), 'text/html');
    const fragment = source.querySelector(selector);
    if (!fragment) throw new Error(`${path} is missing ${selector}.`);
    fragment.querySelectorAll('[src], [href]').forEach(element => {
      ['src', 'href'].forEach(attribute => {
        const value = element.getAttribute(attribute);
        if (value && value.startsWith('../assets/')) {
          element.setAttribute(attribute, value.replace('../assets/', '../assets/'));
        }
      });
    });
    return document.importNode(fragment, true);
  }

  function showCakePathChooser() {
    activeCakeFlow = null;
    activePresetProduct = null;
    $('#cakeModal .modal')?.classList.remove('is-storefront-flow');
    setCakeModalHeader('New Cake Order', 'Choose a storefront preset or build a fully custom cake.');
    $('#cakeModal .modal-foot').hidden = false;
    renderWizard();
  }

  const NON_CAKE_CATEGORIES = new Set(['Pastries', 'Desserts', 'Foods', 'Meals', 'Beverages', 'Catering']);

  async function loadStorefrontCakeCatalog() {
    let products = [];
    const sym = window.angelizCurrencySymbol || '₱';
    try {
      const res = await fetch('/api/v1/catalog', { credentials: 'include' });
      if (res.ok) {
        const payload = await res.json();
        const activeBranchId = window.branchAdminApi?.state?.branchId;
        const branches = Array.isArray(payload.branches) ? payload.branches : [];
        const currentBranch = branches.find(b => Number(b.id) === Number(activeBranchId)) || branches[0];
        if (currentBranch) {
          window.storefrontData = {
            ...(window.storefrontData || {}),
            promotions: Array.isArray(payload.promotions) ? payload.promotions : [],
            locations: [{ name: currentBranch.name, address: currentBranch.location || currentBranch.address || '' }],
            location: { name: currentBranch.name, address: currentBranch.location || currentBranch.address || '' }
          };
        }
        if (Array.isArray(payload.products) && payload.products.length) {
          products = payload.products.map(p => {
            const cls = p.classification && typeof p.classification === 'object' ? p.classification : null;
            const customList = cls
              ? Object.entries(cls)
                  .filter(([k, v]) => k !== 'category' && v && String(v).trim())
                  .map(([k, v]) => ({ label: k.charAt(0).toUpperCase() + k.slice(1), value: String(v).trim() }))
              : [];
            return {
              id: String(p.sku || p.id),
              sku: String(p.sku || p.id),
              name: p.name,
              category: p.subCategory || p.classification?.category || p.category?.name || (typeof p.category === 'string' ? p.category : '') || 'Birthday',
              price: p.basePrice != null ? `${sym}${Number(p.basePrice).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'To be confirmed',
              image: p.imageUrl || (Array.isArray(p.imageUrls) && p.imageUrls[0]) || 'signature-cake.jpg',
              description: p.description || '',
              available: p.isActive !== false,
              details: p.details || {
                description: p.description || '',
                summary: p.description || '',
                ingredients: Array.isArray(p.ingredients) ? p.ingredients.join(', ') : '',
                allergens: p.allergens || '',
                customization: customList,
                reviews: []
              }
            };
          });
        }
      }
    } catch (err) {
      console.error('Could not load catalog products from database:', err);
    }

    return products.filter(p => p && p.available !== false && !NON_CAKE_CATEGORIES.has(p.category));
  }

  async function openPresetCatalog() {
    activeCakeFlow = 'preset-catalog';
    $('#cakeModal .modal')?.classList.add('is-storefront-flow');
    $('#cakeModal .modal-foot').hidden = true;
    setCakeModalHeader('Choose a Storefront Cake', 'Select a preset cake to open its storefront details and checkout.');
    try {
      const cakes = await loadStorefrontCakeCatalog();
      if (cakes.length === 0) throw new Error('The storefront catalog has no cake presets.');

      const FIXED_CAKE_CATEGORIES = [
        'Wedding', 'Birthday', 'Debut', 'Anniversary',
        'Baptism', 'Monthly milestone', 'House Blessing', 'Gender Reveal Cakes'
      ];
      const categories = ['All', ...FIXED_CAKE_CATEGORIES];
      let activeCategory = 'All';

      const body = $('#modalBody');
      const catalog = document.createElement('section');
      catalog.className = 'branch-cake-catalog';
      const toolbar = document.createElement('div');
      toolbar.className = 'branch-cake-toolbar';
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'btn-ghost branch-cake-back';
      back.textContent = '← Back to order type';
      back.addEventListener('click', showCakePathChooser);

      const filterBar = document.createElement('div');
      filterBar.className = 'branch-cake-filters';
      const grid = document.createElement('div');
      grid.className = 'branch-cake-catalog-grid';

      function renderCakesGrid() {
        const filtered = activeCategory === 'All'
          ? cakes
          : cakes.filter(c => String(c.category || '').toLowerCase() === activeCategory.toLowerCase());
        grid.replaceChildren();
        if (!filtered.length) {
          const empty = document.createElement('p');
          empty.className = 'muted';
          empty.style.gridColumn = '1 / -1';
          empty.style.padding = '16px 0';
          empty.textContent = 'No preset cakes available in this category yet.';
          grid.append(empty);
          return;
        }
        filtered.forEach(product => {
          const choice = document.createElement('button');
          choice.type = 'button';
          choice.className = 'branch-cake-catalog-choice';
          const image = document.createElement('img');
          image.src = /^(data:|https?:|\/)/.test(String(product.image || ''))
            ? product.image
            : `../assets/${product.image}`;
          image.alt = '';
          const badge = document.createElement('span');
          badge.className = 'branch-cake-category-pill';
          badge.textContent = product.category || 'Cake';
          const name = document.createElement('strong');
          name.textContent = product.name;
          const price = document.createElement('span');
          price.className = 'branch-cake-price';
          price.textContent = product.price || 'To be confirmed';
          choice.append(image, badge, name, price);
          choice.addEventListener('click', () => openPresetProduct(product));
          grid.append(choice);
        });
      }

      categories.forEach(cat => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `branch-cake-filter-btn${cat === activeCategory ? ' is-active' : ''}`;
        btn.textContent = cat;
        btn.addEventListener('click', () => {
          activeCategory = cat;
          filterBar.querySelectorAll('.branch-cake-filter-btn').forEach(b => b.classList.toggle('is-active', b === btn));
          renderCakesGrid();
        });
        filterBar.append(btn);
      });

      toolbar.append(back, filterBar);
      catalog.append(toolbar, grid);
      renderCakesGrid();
      body.replaceChildren(catalog);
    } catch (error) {
      console.error(error);
      toast(error.message || 'Could not open the storefront cake catalog.', 'warn');
      showCakePathChooser();
    }
  }

  async function openPresetProduct(product) {
    activeCakeFlow = 'preset-detail';
    activePresetProduct = product;
    setCakeModalHeader(product.name, 'Storefront product details');
    try {
      const [fragment] = await Promise.all([
        loadStorefrontFragment('../store-front/html/product-detail.html', 'main#storefrontProductDetail'),
        loadStorefrontStylesheet('storefrontProductDetailStylesheet', '../store-front/css/product-detail.css'),
        loadStorefrontScript(
          'storefrontProductDetailScript',
          'initializeProductDetailFragment',
          '../store-front/js/product-detail.js'
        )
      ]);
      const back = fragment.querySelector('[data-storefront-back]');
      back.href = '#';
      back.addEventListener('click', event => {
        event.preventDefault();
        openPresetCatalog();
      });
      $('#modalBody').replaceChildren(fragment);
      const rawImg = String(product.image || '').trim();
      const imageUrl = /^(data:|https?:|\/)/i.test(rawImg)
        ? rawImg
        : new URL(`../assets/${rawImg || 'signature-cake.jpg'}`, window.location.href).href;
      await window.initializeProductDetailFragment(fragment, product, imageUrl, { favoritesEnabled:false });
    } catch (error) {
      console.error(error);
      toast(error.message || 'Could not open the storefront cake details.', 'warn');
      openPresetCatalog();
    }
  }

  document.addEventListener('storefront:show-checkout', event => {
    if (activeCakeFlow !== 'preset-detail') return;
    openPresetCheckout(event.detail);
  });

  async function openPresetCheckout(detail) {
    activeCakeFlow = 'preset-checkout';
    const product = detail?.product || activePresetProduct;
    const imageUrl = detail?.imageUrl;
    if (!product || !imageUrl) {
      toast('The selected storefront cake is missing checkout information.', 'warn');
      openPresetCatalog();
      return;
    }
    setCakeModalHeader('Checkout', 'Complete the storefront checkout details for this cake.');
    try {
      const [fragment] = await Promise.all([
        loadStorefrontFragment('../store-front/html/checkout.html', 'main#storefrontCheckout'),
        loadStorefrontStylesheet('storefrontCheckoutStylesheet', '../store-front/css/checkout.css'),
        loadStorefrontScript(
          'storefrontCheckoutScript',
          'initializeCheckoutFragment',
          '../store-front/js/checkout.js'
        )
      ]);
      const back = fragment.querySelector('[data-storefront-back]');
      back.href = '#';
      back.addEventListener('click', event => {
        event.preventDefault();
        openPresetProduct(product);
      });
      const returnHome = fragment.querySelector('.checkout-receipt-home');
      if (returnHome) {
        returnHome.href = '#';
        returnHome.addEventListener('click', event => {
          event.preventDefault();
          hideOverlay('#cakeModal');
        });
      }
      $('#modalBody').replaceChildren(fragment);
      window.initializeCheckoutFragment(fragment, product, imageUrl, {
        onPlaceOrder: async order => {
          const saved = await window.branchAdminApi.createWalkInCakeOrder({
            orderType: 'menu',
            sku: product.sku || product.id,
            quantity: Number(order.quantity || 1),
            customerName: order.customerName,
            customerEmail: order.customerEmail,
            customerPhone: order.customerPhone,
            deliveryDate: order.deliveryDate,
            deliveryTime: order.deliveryTime,
            fulfillment: order.fulfillment,
            isPickup: order.fulfillment === 'pickup',
            deliveryAddress: order.deliveryAddress,
            paymentMethod: order.paymentMethod,
            isForSomeoneElse: Boolean(order.forSomeoneElse),
            recipientName: order.recipientName,
            recipientContact: order.recipientContact,
            recipientAddress: order.recipientAddress,
            giftMessage: order.giftMessage,
            additionalInformation: order.additionalInformation,
            dedicationName: order.dedicationName,
            retouches: {
              ...(order.cakeAge ? { cakeAge: order.cakeAge } : {}),
              ...(order.dedicationName ? { dedicationName: order.dedicationName } : {}),
              ...(order.cakeCharacter ? { cakeCharacter: order.cakeCharacter } : {}),
              ...(order.itemSpecifications ? { itemSpecifications: order.itemSpecifications } : {})
            }
          });
          await loadBranchOrdersAndBookings();
          toast(`Preset cake order ${saved.orderNumber || ''} saved.`);
          return {
            orderNumber: saved.orderNumber || saved.item?.orderNumber,
            referenceNumber: saved.referenceNumber || saved.item?.referenceNumber
          };
        }
      });
    } catch (error) {
      console.error(error);
      toast(error.message || 'Could not open storefront checkout.', 'warn');
      openPresetProduct(product);
    }
  }

  async function openCustomCakeWizard() {
    activeCakeFlow = 'custom';
    $('#cakeModal .modal-foot').hidden = true;
    $('#cakeModal .modal')?.classList.add('is-storefront-flow');
    setCakeModalHeader('Fully Custom Cake', 'Complete the same 7-step customization wizard used by storefront customers.');
    try {
      const [fragment, catalogRes] = await Promise.all([
        loadStorefrontFragment('../store-front/html/customization.html', 'main#storefrontCustomizationWizard'),
        fetch('/api/v1/catalog', { credentials: 'include' }).then(r => (r.ok ? r.json() : {})).catch(() => ({})),
        loadStorefrontStylesheet('storefrontFontAwesome', 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css'),
        loadStorefrontStylesheet('storefrontCustomizationStylesheet', '../store-front/css/customization.css'),
        loadStorefrontScript(
          'storefrontCustomizationScript',
          'initializeCustomizationWizard',
          '../store-front/js/customization.js'
        )
      ]);
      const customizationOptions = Array.isArray(catalogRes?.customizationOptions) ? catalogRes.customizationOptions : [];
      const activeBranchId = window.branchAdminApi?.state?.branchId;
      const branches = Array.isArray(catalogRes?.branches) ? catalogRes.branches : [];
      const currentBranch = branches.find(b => Number(b.id) === Number(activeBranchId)) || branches[0];
      window.storefrontData = {
        ...(window.storefrontData || {}),
        promotions: Array.isArray(catalogRes?.promotions) ? catalogRes.promotions : [],
        customizationOptions,
        locations: currentBranch ? [{ name: currentBranch.name, address: currentBranch.location || currentBranch.address || '' }] : [],
        location: currentBranch ? { name: currentBranch.name, address: currentBranch.location || currentBranch.address || '' } : null
      };
      const back = fragment.querySelector('.customization-wizard-back');
      back.href = '#';
      back.addEventListener('click', event => {
        event.preventDefault();
        showCakePathChooser();
      });
      fragment.addEventListener('click', event => {
        const returnLink = event.target.closest('.customization-wizard-receipt-home');
        if (!returnLink) return;
        event.preventDefault();
        hideOverlay('#cakeModal');
      });
      $('#modalBody').replaceChildren(fragment);
      window.initializeCustomizationWizard(fragment, {
        customizationOptions,
        onPlaceOrder: async order => {
          const sels = Array.isArray(order.selections) ? order.selections : [];
          const pick = (key, exclude = '') => {
            const found = sels.find(s => {
              const lbl = String(s.key || s.label || '').toLowerCase();
              return lbl.includes(key) && (!exclude || !lbl.includes(exclude));
            });
            return found?.value || 'Standard';
          };
          const structureType = String(order.structureType || pick('structure') || 'Tier').trim();
          const isLayerMode = structureType.toLowerCase() === 'layer';
          const sizeSel = sels.find(s => Array.isArray(s.sizes) || s.letBakerDecideSizes !== undefined);
          const tierSizesSummary = Array.isArray(sizeSel?.sizes) && sizeSel.sizes.length
            ? (isLayerMode
                ? [
                    sizeSel.sizes[0]?.width ? `Shared W ${sizeSel.sizes[0].width}in` : '',
                    sizeSel.sizes.map(t => (t.height ? `Layer ${t.tier}: H ${t.height}in` : '')).filter(Boolean).join('; ')
                  ].filter(Boolean).join(' · ')
                : sizeSel.sizes.map(t => `Tier ${t.tier}: ${[t.height && `H ${t.height}in`, t.width && `W ${t.width}in`].filter(Boolean).join(' x ')}`).filter(s => !s.endsWith(': ')).join('; '))
            : '';
          const sizeText = sizeSel?.letBakerDecideSizes ? 'Baker decides sizes' : (tierSizesSummary || 'Standard');
          const outerSel = sels.find(s => String(s.key || s.label || '').toLowerCase().includes('outer'));
          const addOnsSel = sels.find(s => String(s.key || s.label || '').toLowerCase().includes('add_on') || String(s.label || '').toLowerCase().includes('add-on'));
          const addOnsList = Array.isArray(addOnsSel?.values)
            ? addOnsSel.values
            : (addOnsSel?.value ? String(addOnsSel.value).split(',').map(v => v.trim()).filter(Boolean) : []);
          const saved = await window.branchAdminApi.createWalkInCakeOrder({
            orderType: 'custom-cake',
            customerName: order.customerName,
            customerEmail: order.email,
            customerPhone: order.contactNumber,
            occasion: pick('occasion'),
            theme: pick('theme'),
            structureType,
            layers: isLayerMode ? (sizeSel?.value || pick('layer')) : undefined,
            tiers: isLayerMode ? undefined : (sizeSel?.value || pick('tier', 'layer')),
            size: sizeText,
            tierDimensions: sizeSel?.letBakerDecideSizes ? [] : (Array.isArray(sizeSel?.sizes) ? sizeSel.sizes : []),
            flavor: pick('flavor'),
            baseFrosting: pick('frosting'),
            outerFinish: String(outerSel?.value || '').trim() || undefined,
            addOns: addOnsList.length ? addOnsList : undefined,
            stepNotes: order.stepNotes || undefined,
            dedication: order.dedication,
            deliveryDate: order.dateNeeded,
            deliveryTime: order.timeNeeded,
            fulfillment: order.fulfillment,
            isPickup: order.fulfillment === 'pickup',
            deliveryAddress: order.deliveryAddress,
            isForSomeoneElse: Boolean(order.recipientName),
            recipientName: order.recipientName,
            recipientContact: order.recipientContact,
            recipientAddress: order.recipientAddress,
            giftMessage: order.giftMessage,
            paymentMethod: order.paymentMethod,
            notes: order.notes
          });
          await loadBranchOrdersAndBookings();
          const sym = window.angelizCurrencySymbol || '₱';
          toast(`Custom cake order ${saved.orderNumber || ''} saved.`);
          return {
            orderNumber: saved.orderNumber || saved.item?.orderNumber,
            referenceNumber: saved.referenceNumber || saved.item?.referenceNumber,
            orderTotal: saved.totalAmount != null ? `${sym}${Number(saved.totalAmount).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : order.orderTotal
          };
        }
      });
    } catch (error) {
      console.error(error);
      toast(error.message || 'Could not open the storefront customization wizard.', 'warn');
      showCakePathChooser();
    }
  }

  function addCakeOrderRow(type, order) {
    const orderNumber = 'ORD-' + String(nextOrderNumber++).padStart(4, '0');
    const customer = (order.customerName || 'Cake Customer').trim();
    const product = order.product;
    const selections = Array.isArray(order.selections)
      ? order.selections.map(selection => {
        const sizes = selection.sizes?.map((size, index) => {
          const measurements = [
            size.height && `height ${size.height} in`,
            size.width && `width ${size.width} in`
          ].filter(Boolean).join(', ');
          return measurements ? `Tier ${size.tier || index + 1}: ${measurements}` : '';
        }).filter(Boolean).join('; ');
        const sizeNote = selection.letBakerDecideSizes ? 'Baker to decide sizes' : sizes;
        return `${selection.label}: ${selection.value}${sizeNote ? ` (${sizeNote})` : ''}`;
      }).join('; ')
      : '';
    const item = product?.name || order.title || type;
    const retouches = [
      order.cakeAge && `Age: ${order.cakeAge}`,
      order.dedicationName && `Dedication: ${order.dedicationName}`,
      order.cakeCharacter && `Character: ${order.cakeCharacter}`,
      order.dedication
    ].filter(Boolean).join('; ');
    const specifications = [
      order.itemSpecifications,
      order.additionalInformation,
      order.notes,
      order.giftMessage && `Gift message: ${order.giftMessage}`,
      order.referenceImages?.length ? `Reference images: ${order.referenceImages.map(image => typeof image === 'string' ? image : image.name).filter(Boolean).join(', ')}` : ''
    ]
      .filter(Boolean)
      .join('; ');
    const itemDetails = [item, selections, retouches].filter(Boolean).join(' · ');
    const preferredDate = fmtDate(order.deliveryDate || order.dateNeeded || '');
    const sharedRecordId = `branch-ORD-${String(nextOrderNumber).padStart(4, '0')}`;
    const row = document.createElement('tr');
    row.dataset.recordId = sharedRecordId;
    row.dataset.type = 'Custom';
    row.dataset.status = 'Pending';
    row.dataset.item = itemDetails;
    row.dataset.date = preferredDate || 'To be confirmed';
    row.dataset.time = order.deliveryTime || order.timeNeeded || '';
    row.dataset.payment = order.paymentMethod || 'Pending';
    row.dataset.amount = order.orderTotal || product?.price || 'To be confirmed';
    row.dataset.contact = order.customerPhone || order.contactNumber || '';
    row.dataset.email = order.customerEmail || order.email || '';
    row.dataset.fulfillment = order.fulfillment || 'To be confirmed';
    row.dataset.address = order.deliveryAddress || order.recipientAddress || '';
    row.dataset.recipient = [
      order.recipientName,
      order.recipientContact,
      order.recipientAddress
    ].filter(Boolean).join(' · ');
    row.dataset.notes = specifications;
    row.dataset.referenceImages = JSON.stringify(order.referenceImages || []);
    row.dataset.search = `${orderNumber} ${customer} ${itemDetails} ${row.dataset.date} Custom Pending ${row.dataset.payment}`;

    const activeBranchLabel = window.branchAdminApi?.state?.branchName || 'Assigned Branch';
    [orderNumber, customer, activeBranchLabel, 'Custom', row.dataset.amount, row.dataset.payment].forEach((value, index) => {
      const cell = document.createElement('td');
      cell.textContent = value;
      if (index === 0) cell.className = 'order-id-cell';
      row.append(cell);
    });
    const statusCell = document.createElement('td');
    const statusBadge = document.createElement('span');
    statusBadge.className = 'status-badge badge-amber';
    statusBadge.textContent = 'Pending';
    statusCell.append(statusBadge);
    row.append(statusCell);
    const actionCell = document.createElement('td');
    const viewButton = document.createElement('button');
    viewButton.className = 'order-view-button';
    viewButton.type = 'button';
    viewButton.dataset.viewOrder = '';
    viewButton.setAttribute('aria-label', `View order ${orderNumber}`);
    viewButton.textContent = 'View';
    actionCell.append(viewButton);
    row.append(actionCell);
    if (window.branchAdminApi?.createOrderInquiry) {
      window.branchAdminApi.createOrderInquiry({
        id: `inq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        customerName: customer,
        email: order.customerEmail || order.email || 'branch-walkin@angelizcakes.site',
        phone: order.customerPhone || order.contactNumber || undefined,
        type: 'walk-in-cake',
        summary: `Walk-in Cake Order (${orderNumber}): ${item}`,
        notes: [itemDetails, specifications, `Preferred: ${preferredDate || 'TBD'} ${order.deliveryTime || ''}`].filter(Boolean).join(' | '),
        status: 'new'
      }).catch(err => {
        console.error('Could not persist cake order inquiry to database:', err);
        toast(err.message || 'Could not save cake order.', 'warn');
      });
    }
    $('#ordTable tbody').prepend(row);
    const cakeKpiEl = $('#kpiCakeOrders');
    if (cakeKpiEl) cakeKpiEl.textContent = String(Number(cakeKpiEl.textContent || 0) + 1);
    applyFilters();
    return orderNumber;
  }

  /* ============================================================
     package order wizard
     ============================================================ */
  async function loadPackageAssets() {
    await Promise.all([
      loadStorefrontScript(
        'storefrontServicePackageScript',
        'initializeServicePackageFragment',
        '../store-front/js/service-package.js'
      ),
      loadStorefrontStylesheet(
        'storefrontServicePackageStylesheet',
        '../store-front/css/service-package.css'
      )
    ]);
    await Promise.all([
      loadStorefrontStylesheet(
        'storefrontServicePackageFonts',
        'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Cinzel:wght@600;700;800&family=Great+Vibes&family=Playfair+Display:wght@500;600;700&display=swap'
      ),
      loadStorefrontStylesheet(
        'storefrontServicePackageIcons',
        'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.7.2/css/all.min.css'
      )
    ]).catch(error => {
      console.warn('Storefront font or icon assets could not be loaded.', error);
      toast('Package styling assets are unavailable; the order flow remains usable.', 'warn');
    });
  }

  const PACKAGE_CATEGORY_LABELS = {
    grazing: 'Grazing Tables · Booking Only',
    pastry: 'Pastry Buffets · Booking Only',
    party: 'Party Packages',
    bundle: 'Food Bundles'
  };

  function showPackageSelection() {
    $('#packageModalTitle').textContent = 'New Package Order';
    $('#packageModalSub').textContent = 'Choose an on-time paid package (Party Packages & Food Bundles) to continue.';
    const grid = $('#packageSelectionGrid');
    grid.innerHTML = window.angelizStorefrontServices.map(packageOffering => {
      const catLabel = PACKAGE_CATEGORY_LABELS[packageOffering.category] || 'Package';
      const priceLabel = packageOffering.bookingOnly
        ? 'Booking only · Price confirmed by bakery'
        : (packageOffering.price || 'Price to be confirmed');
      const imgSrc = /^(data:|https?:|\/)/.test(String(packageOffering.image || ''))
        ? packageOffering.image
        : `../assets/${packageOffering.image}`;
      return (
        '<button class="package-choice" type="button" data-select-package="' + esc(packageOffering.id) + '">' +
          '<span class="package-choice-image"><img src="' + esc(imgSrc) +
            '" alt="' + esc(packageOffering.title) + '"></span>' +
          '<span class="package-choice-badge">' + esc(catLabel) + '</span>' +
          '<span class="package-choice-name">' + esc(packageOffering.title) + '</span>' +
          '<span class="package-choice-description">' + esc(packageOffering.description) + '</span>' +
          '<span class="package-choice-footer"><span>' + esc(priceLabel) + '</span><span>Select →</span></span>' +
        '</button>'
      );
    }).join('');
  }

  async function openPackageModal() {
    try {
      const sym = window.angelizCurrencySymbol || '₱';
      window.angelizStorefrontProducts = Array.isArray(window.angelizStorefrontProducts) ? window.angelizStorefrontProducts : [];

      try {
        const catRes = await fetch('/api/v1/catalog', { credentials: 'include' });
        if (catRes.ok) {
          const catPayload = await catRes.json();
          const activeBranchId = window.branchAdminApi?.state?.branchId;
          const branches = Array.isArray(catPayload.branches) ? catPayload.branches : [];
          const currentBranch = branches.find(b => Number(b.id) === Number(activeBranchId)) || branches[0];
          if (currentBranch) {
            window.storefrontData = {
              ...(window.storefrontData || {}),
              promotions: Array.isArray(catPayload.promotions) ? catPayload.promotions : [],
              locations: [{ name: currentBranch.name, address: currentBranch.location || currentBranch.address || '' }],
              location: { name: currentBranch.name, address: currentBranch.location || currentBranch.address || '' }
            };
          }
          if (Array.isArray(catPayload.products) && catPayload.products.length) {
            window.angelizStorefrontProducts = catPayload.products.map(p => ({
              id: String(p.sku || p.id),
              dbId: p.id,
              name: p.name,
              price: p.basePrice != null ? `${sym}${Number(p.basePrice).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '',
              image: p.imageUrl || 'signature-cake.jpg'
            }));
          }
          const items = Array.isArray(catPayload.cateringPackages) ? catPayload.cateringPackages : [];
          // Keep booking-only packages (grazing/pastry) customer-only; Branch Admin only avails on-time paid packages
          const payablePackages = items.filter(item => {
            const cat = String(item.category || '').toLowerCase();
            return item.isActive !== false && !item.bookingOnly && cat !== 'grazing' && cat !== 'pastry';
          });
          window.angelizStorefrontServices = payablePackages.map(item => {
            const opts = Array.isArray(item.priceOptions) ? item.priceOptions : [];
            const rawPrice = item.price ?? opts[0]?.value ?? opts[0]?.price;
            return {
              id: item.id,
              dbId: item.id,
              category: item.category,
              title: item.title,
              description: item.description,
              image: item.imageUrl || 'catering.jpg',
              pax: item.pax || opts[0]?.label || '',
              defaultPriceOptionLabel: opts[0]?.label || item.pax || 'Standard',
              price: rawPrice != null ? `${sym}${Number(rawPrice).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'To be confirmed',
              bookingOnly: false,
              allowQuantityChanges: item.allowQuantityChanges !== false,
              itemIds: Array.isArray(item.itemIds) && item.itemIds.length ? item.itemIds : undefined,
              inclusions: Array.isArray(item.includes) ? item.includes : []
            };
          });
        }
      } catch (_apiErr) {
        window.angelizStorefrontServices = [];
      }
      if (!Array.isArray(window.angelizStorefrontServices) || window.angelizStorefrontServices.length === 0) {
        throw new TypeError('No packages (Party Packages / Food Bundles) are available yet.');
      }
      $('#packageSelection').hidden = false;
      $('#packageWizardMount').hidden = true;
      $('#packageOrderModal .package-order-modal').classList.add('is-package-selection');
      showPackageSelection();
      showOverlay('#packageOrderModal');
    } catch (error) {
      console.error(error);
      toast(error.message || 'Could not load storefront packages.', 'warn');
    }
  }

  async function openPackageWizard(packageOffering) {
    const mount = $('#packageWizardMount');
    $('#packageOrderModal .package-order-modal').classList.remove('is-package-selection');
    $('#packageModalTitle').textContent = packageOffering.title || 'Package Details';
    $('#packageModalSub').textContent = packageOffering.bookingOnly
      ? 'Booking request — same storefront flow, price confirmed by bakery.'
      : 'Complete the storefront package details and checkout.';
    try {
      if (!packageFragmentTemplate) {
        const response = await fetch('../store-front/html/service-package.html');
        if (!response.ok) throw new Error('Could not load the package wizard view.');
        const fragmentDocument = new DOMParser().parseFromString(await response.text(), 'text/html');
        packageFragmentTemplate = fragmentDocument.querySelector('main#storefrontServicePackage');
        if (!packageFragmentTemplate) throw new Error('The package wizard view is missing.');
      }

      await loadPackageAssets();
      mount.replaceChildren(document.importNode(packageFragmentTemplate, true));
      const root = mount.querySelector('#storefrontServicePackage');
      const back = root.querySelector('[data-storefront-back]');
      if (back) {
        back.href = '#';
        back.addEventListener('click', event => {
          event.preventDefault();
          $('#packageWizardMount').hidden = true;
          $('#packageSelection').hidden = false;
          $('#packageOrderModal .package-order-modal').classList.add('is-package-selection');
          showPackageSelection();
        });
      }
      const returnLink = root.querySelector('.service-package-home-link');
      if (returnLink) {
        returnLink.href = '#';
        returnLink.addEventListener('click', event => {
          event.preventDefault();
          $('#packageWizardMount').hidden = true;
          $('#packageSelection').hidden = false;
          $('#packageOrderModal .package-order-modal').classList.add('is-package-selection');
          showPackageSelection();
        });
      }

      const imageUrl = /^(data:|https?:|\/)/.test(String(packageOffering.image || ''))
        ? packageOffering.image
        : new URL(`../assets/${packageOffering.image}`, window.location.href).href;
      window.initializeServicePackageFragment(
        root,
        packageOffering,
        window.angelizStorefrontProducts || [],
        imageUrl,
        placement => addPackageOrderRow(placement)
      );
      showOverlay('#packageOrderModal');
    } catch (error) {
      console.error(error);
      $('#packageWizardMount').hidden = true;
      $('#packageSelection').hidden = false;
      $('#packageOrderModal .package-order-modal').classList.add('is-package-selection');
      showPackageSelection();
      toast(error.message || 'Could not open the package wizard.', 'warn');
    }
  }

  async function addPackageOrderRow(placement) {
    const order = placement.order;
    const packageOffering = placement.packageOffering;
    const forSomeoneElse = Boolean(order.forSomeoneElse ?? order.recipientName);
    const paxLabel = typeof placement.pax === 'string' && placement.pax
      ? placement.pax
      : placement.pax?.label || placement.selectedPax?.label || packageOffering.paxOptions?.[0]?.label || packageOffering.pax || 'Standard';
    const res = await window.branchAdminApi.createPackageBooking({
      clientName: (order.customerName || 'Package Customer').trim(),
      email: order.customerEmail || 'branch-walkin@angelizcakes.site',
      phone: order.customerPhone || undefined,
      eventDate: order.deliveryDate || new Date().toISOString().slice(0, 10),
      eventTime: order.deliveryTime || undefined,
      eventType: packageOffering.title || 'Event Package',
      venue: order.deliveryAddress || 'Branch Pickup',
      packageId: String(packageOffering.dbId || packageOffering.id || ''),
      priceOptionLabel: paxLabel,
      fulfillmentMethod: order.fulfillment || undefined,
      deliveryAddress: order.deliveryAddress || undefined,
      paymentMethod: order.paymentMethod || undefined,
      isForSomeoneElse: forSomeoneElse,
      recipientName: forSomeoneElse ? (order.recipientName || undefined) : undefined,
      recipientContact: forSomeoneElse ? (order.recipientContact || undefined) : undefined,
      recipientAddress: forSomeoneElse ? (order.recipientAddress || undefined) : undefined,
      giftMessage: forSomeoneElse ? (order.giftMessage || undefined) : undefined,
      additionalInformation: order.additionalInformation || undefined,
      inclusions: Array.isArray(placement.inclusions) ? placement.inclusions : undefined,
      unselectedInclusions: Array.isArray(placement.unselectedInclusions) ? placement.unselectedInclusions : undefined,
      notes: [order.additionalInformation, order.giftMessage].filter(Boolean).join('; ') || undefined
    });
    await loadBranchOrdersAndBookings();
    const booking = res.item || {};
    toast(`Package order ${booking.bookingNumber || ''} saved.`);
    return {
      orderNumber: booking.bookingNumber || `PKG-${booking.id || Date.now()}`,
      referenceNumber: booking.referenceNumber || booking.bookingNumber || `BK-${booking.id || Date.now()}`
    };
  }

  function _legacyUnusedPackageRow(placement) {
    const orderNumber = 'ORD-' + String(nextOrderNumber++).padStart(4, '0');
    const id = `branch-${orderNumber}`;
    const order = placement.order;
    const isBooking = Boolean(placement.bookingOnly || placement.packageOffering.bookingOnly);
    const packageOffering = placement.packageOffering;
    const activeBranchLabel = window.branchAdminApi?.state?.branchName || 'Assigned Branch';
    const itemNames = placement.items.map(item => {
      const product = window.angelizStorefrontProducts.find(candidate => candidate.id === item.productId);
      return product ? product.name : 'Package item';
    });
    const packageInclusions = placement.inclusions?.length
      ? placement.inclusions
      : packageOffering.inclusions;
    const includedItems = Array.isArray(packageInclusions)
      ? packageInclusions.map(item => String(item.name || item).trim()).filter(Boolean)
      : [];
    const packageDetails = itemNames.length ? itemNames : includedItems;
    const itemSummary = [packageOffering.title, ...packageDetails].filter(Boolean).join(' · ');
    const preferredDate = fmtDate(order.deliveryDate || '');
    const customer = (order.customerName || 'Package Customer').trim();
    const notes = [
      order.additionalInformation,
      order.giftMessage && `Gift message: ${order.giftMessage}`
    ].filter(Boolean).join('; ');
    const record = {
      id,
      orderNumber,
      referenceNumber: `${id}-${placement.placedAt.getTime()}`, 
      recordType: isBooking ? 'booking' : 'order',
      recordSource: 'branch-admin',
      bookingOnly: isBooking,
      branchName: 'Yashano Mall Branch',
      customerName: customer,
      customerEmail: order.customerEmail || '',
      customerPhone: order.customerPhone || '',
      type: 'Package',
      title: packageOffering.title,
      packageId: packageOffering.id,
      packageOffering: { ...packageOffering },
      items: placement.items,
      inclusions: placement.inclusions,
      unselectedInclusions: placement.unselectedInclusions,
      pax: placement.pax || packageOffering.pax || '',
      fulfillment: order.fulfillment || '',
      deliveryAddress: order.deliveryAddress || order.recipientAddress || '',
      recipientName: order.recipientName || '',
      recipientContact: order.recipientContact || '',
      recipientAddress: order.recipientAddress || '',
      deliveryDate: order.deliveryDate || '',
      deliveryTime: order.deliveryTime || '',
      requestedFor: [order.deliveryDate, order.deliveryTime].filter(Boolean).join(' '),
      paymentStatus: placement.paymentStatus || order.paymentStatus || (isBooking ? 'unpaid-booking' : 'pending-preview'),
      paymentMethod: order.paymentMethod || '',
      total: placement.total || packageOffering.price || 'Price to be confirmed',
      confirmedPrice: order.confirmedPrice || '',
      priceStatus: placement.priceStatus || '',
      productionStatus: isBooking ? 'Preparing' : 'Pending',
      bookingStatus: isBooking ? 'Preparing' : undefined,
      additionalInformation: order.additionalInformation || '',
      giftMessage: order.giftMessage || '',
      notes,
      createdAt: placement.placedAt.toISOString()
    };
    const row = document.createElement('tr');
    row.dataset.type = 'Package';
    row.dataset.status = isBooking ? 'Booking Requested' : 'Pending';
    row.dataset.booking = String(isBooking);
    row.dataset.recordId = id;
    row.dataset.customer = customer;
    row.dataset.item = itemSummary;
    row.dataset.date = preferredDate || 'To be confirmed';
    row.dataset.time = order.deliveryTime || '';
    row.dataset.payment = order.paymentMethod || 'Pending';
    row.dataset.amount = packageOffering.price || 'To be confirmed';
    row.dataset.contact = order.customerPhone || '';
    row.dataset.email = order.customerEmail || '';
    row.dataset.fulfillment = order.fulfillment || 'To be confirmed';
    row.dataset.address = order.deliveryAddress || order.recipientAddress || '';
    row.dataset.recipient = [
      order.recipientName,
      order.recipientContact,
      order.recipientAddress
    ].filter(Boolean).join(' · ');
    row.dataset.notes = notes;
    row.dataset.branch = 'Yashano Mall Branch';
    row.dataset.referenceNumber = `${id}-${placement.placedAt.getTime()}`;
    row.dataset.packageId = packageOffering.id;
    row.dataset.pax = placement.pax || packageOffering.pax || '';
    row.dataset.bookingStatus = isBooking ? 'Booking Requested' : '';
    row.dataset.paymentStatus = placement.paymentStatus || order.paymentStatus || (isBooking ? 'unpaid-booking' : 'pending-preview');
    row.dataset.search = `${orderNumber} ${customer} ${itemSummary} ${row.dataset.date} ${row.dataset.time} Package Pending ${row.dataset.payment}`;

    const values = [orderNumber, customer, 'Yashano Mall Branch', 'Package', row.dataset.amount, row.dataset.payment];
    values.forEach((value, index) => {
      const cell = document.createElement('td');
      cell.textContent = value;
      if (index === 0) cell.className = 'order-id-cell';
      row.append(cell);
    });
    const statusCell = document.createElement('td');
    const statusBadge = document.createElement('span');
    statusBadge.className = 'status-badge badge-amber';
    statusBadge.textContent = 'Pending';
    statusCell.append(statusBadge);
    row.append(statusCell);
    const actionCell = document.createElement('td');
    const viewButton = document.createElement('button');
    viewButton.className = 'order-view-button';
    viewButton.type = 'button';
    viewButton.dataset.viewOrder = '';
    viewButton.setAttribute('aria-label', `View order ${orderNumber}`);
    viewButton.textContent = 'View';
    actionCell.append(viewButton);
    row.append(actionCell);
    if (isBooking) {
      const bookingRow = document.createElement('tr');
      bookingRow.dataset.type = row.dataset.type;
      bookingRow.dataset.status = row.dataset.bookingStatus;
      bookingRow.dataset.item = row.dataset.item;
      bookingRow.dataset.date = row.dataset.date;
      bookingRow.dataset.time = row.dataset.time;
      bookingRow.dataset.payment = row.dataset.payment;
      bookingRow.dataset.amount = row.dataset.amount;
      bookingRow.dataset.contact = row.dataset.contact;
      bookingRow.dataset.email = row.dataset.email;
      bookingRow.dataset.fulfillment = row.dataset.fulfillment;
      bookingRow.dataset.address = row.dataset.address;
      bookingRow.dataset.recipient = row.dataset.recipient;
      bookingRow.dataset.notes = row.dataset.notes;
      bookingRow.dataset.search = row.dataset.search;
      bookingRow.dataset.booking = 'true';
      bookingRow.dataset.recordId = id;
      [orderNumber, customer, 'Yashano Mall Branch', packageOffering.title, [row.dataset.date, row.dataset.time].filter(Boolean).join(' '), row.dataset.amount, row.dataset.payment].forEach(value => {
        const cell = document.createElement('td');
        cell.textContent = value || '—';
        bookingRow.append(cell);
      });
      const bookingStatusCell = document.createElement('td');
      const bookingStatusBadge = document.createElement('span');
      bookingStatusBadge.className = 'status-badge badge-amber';
      bookingStatusBadge.textContent = 'Booking Requested';
      bookingStatusCell.append(bookingStatusBadge);
      bookingRow.append(bookingStatusCell);
      const bookingAction = document.createElement('td');
      const bookingView = document.createElement('button');
      bookingView.className = 'order-view-button';
      bookingView.type = 'button';
      bookingView.dataset.viewOrder = '';
      bookingView.textContent = 'View';
      bookingAction.append(bookingView);
      bookingRow.append(bookingAction);
      bookingRows.prepend(bookingRow);
      const pendingPkgEl = $('#kpiPendingPackageOrders');
      const totalPkgEl = $('#kpiPackageOrders');
      if (pendingPkgEl) pendingPkgEl.textContent = String(Number(pendingPkgEl.textContent || 0) + 1);
      if (totalPkgEl) totalPkgEl.textContent = String(Number(totalPkgEl.textContent || 0) + 1);
    } else {
      $('#ordTable tbody').prepend(row);
      const cakeKpiEl = $('#kpiCakeOrders');
      if (cakeKpiEl) cakeKpiEl.textContent = String(Number(cakeKpiEl.textContent || 0) + 1);
    }
    applyFilters();
    toast(`${id} created as ${orderNumber}.`);
    return {
      orderNumber,
      referenceNumber: `${id}-${placement.placedAt.getTime()}`
    };
  }

  $('#newPackageOrderBtn')?.addEventListener('click', openPackageModal);
  $('#closePackageOrderBtn')?.addEventListener('click', () => hideOverlay('#packageOrderModal'));
  $('#packageSelectionGrid')?.addEventListener('click', event => {
    const choice = event.target.closest('[data-select-package]');
    if (!choice) return;
    const packageOffering = window.angelizStorefrontServices.find(
      offering => offering.id === choice.dataset.selectPackage
    );
    if (!packageOffering) {
      toast('The selected storefront package is unavailable.', 'warn');
      return;
    }
    $('#packageSelection').hidden = true;
    $('#packageWizardMount').hidden = false;
    openPackageWizard(packageOffering);
  });

  /* ============================================================
     order table filters
     ============================================================ */
  const q = $('#ordSearch');
  const s = $('#ordStatus');
  const t = $('#ordType');

  function addOrderViewAction(row){
    if(row.querySelector('[data-view-order]')) return;
    const cell = document.createElement('td');
    const button = document.createElement('button');
    button.className = 'order-view-button';
    button.type = 'button';
    button.textContent = 'View';
    button.setAttribute('aria-label', `View order ${row.cells[0].textContent.trim()}`);
    button.dataset.viewOrder = '';
    cell.append(button);
    row.append(cell);
  }

  const PRODUCTION_STATUSES = [
    'Preparing',
    'Baking',
    'Decorating',
    'Ready',
    'Completed',
    'Cancelled'
  ];
  const BOOKING_STATUSES = [
    'Booking Requested',
    'Confirmed',
    'Preparing',
    'Baking',
    'Decorating',
    'Ready',
    'Completed',
    'Cancelled'
  ];

  const branchStatusUpdaterWrap = $('#branchStatusUpdaterWrap');
  const branchOrderStatusUpdater = $('#branchOrderStatusUpdater');
  const branchBookingStatusUpdater = $('#branchBookingStatusUpdater');
  const branchOrderStatusSelect = $('#branchOrderProductionStatus');
  const branchBookingStatusSelect = $('#branchBookingStatusSelect');
  const updateBranchOrderStatusBtn = $('#updateBranchOrderStatus');
  const updateBranchBookingStatusBtn = $('#updateBranchBookingStatus');
  const branchOrderStatusFeedback = $('#branchOrderStatusFeedback');
  const branchBookingStatusFeedback = $('#branchBookingStatusFeedback');
  const orderDetailsSections = $('#orderDetailsSections');

  if (branchOrderStatusSelect) {
    PRODUCTION_STATUSES.forEach(st => {
      const opt = document.createElement('option');
      opt.value = st;
      opt.textContent = st;
      branchOrderStatusSelect.append(opt);
    });
  }
  if (branchBookingStatusSelect) {
    BOOKING_STATUSES.forEach(st => {
      const opt = document.createElement('option');
      opt.value = st;
      opt.textContent = st;
      branchBookingStatusSelect.append(opt);
    });
  }

  let backendOrders = [];
  let backendBookings = [];
  let canControlProductionStatus = false;
  let activeBackendOrder = null;
  let activeBackendBooking = null;

  async function fetchBranchCsrfToken() {
    const res = await fetch('/api/v1/auth/csrf', { credentials: 'include' });
    if (!res.ok) throw new Error('Unable to fetch CSRF token.');
    const payload = await res.json();
    return payload.csrfToken || payload.csrf_token || '';
  }

  function formatDateValue(value) {
    if (!value) return 'Not provided';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return String(value);
    return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function createOrderDetailCard(title, fields) {
    const card = document.createElement('section');
    card.className = 'storefront-order-card';
    const heading = document.createElement('h3');
    heading.textContent = title;
    card.append(heading);
    const list = document.createElement('dl');
    list.className = 'storefront-order-fields';
    fields.forEach(field => {
      const row = document.createElement('div');
      const label = document.createElement('dt');
      const value = document.createElement('dd');
      label.textContent = field.label;
      value.textContent = field.value || 'Not provided';
      row.append(label, value);
      list.append(row);
    });
    card.append(list);
    return card;
  }

  function renderBranchOrderDetails(order) {
    activeBackendOrder = order;
    activeBackendBooking = null;
    const orderNum = order.orderNumber || `#ORD-${order.id}`;
    const customerName = order.customer?.name || 'Customer';
    const orderTypeLabel = order.orderType || order.channel || 'Website Order';
    $('#orderDetailsTitle').textContent = `Order ${orderNum}`;
    $('#orderDetailsSubtitle').textContent = `${customerName} · ${orderTypeLabel}`;

    if (branchStatusUpdaterWrap) {
      branchStatusUpdaterWrap.hidden = !canControlProductionStatus;
    }
    if (branchOrderStatusUpdater) branchOrderStatusUpdater.hidden = !canControlProductionStatus;
    if (branchBookingStatusUpdater) branchBookingStatusUpdater.hidden = true;
    if (branchOrderStatusSelect) {
      const matched = PRODUCTION_STATUSES.find(
        s => s.toLowerCase() === String(order.productionStatus || order.status || 'Preparing').toLowerCase()
      ) || 'Preparing';
      branchOrderStatusSelect.value = matched;
    }
    if (branchOrderStatusFeedback) branchOrderStatusFeedback.textContent = '';

    orderDetailsSections.replaceChildren();
    orderDetailsSections.append(createOrderDetailCard('Order Summary', [
      { label: 'Order #', value: orderNum },
      { label: 'Reference #', value: order.referenceNumber || 'Not provided' },
      { label: 'Branch', value: order.branch?.name || `Branch #${order.branchId}` },
      { label: 'Channel', value: order.channel || 'web' },
      { label: 'Order Type', value: orderTypeLabel },
      { label: 'Production Status', value: order.productionStatus || order.status || 'Preparing' },
      { label: 'Payment Method', value: order.paymentMethod || 'Not provided' },
      { label: 'Payment Status', value: order.paymentStatus || 'pending' }
    ]));

    orderDetailsSections.append(createOrderDetailCard('Customer Information', [
      { label: 'Full Name', value: customerName },
      { label: 'Email', value: order.customer?.email || 'Not provided' },
      { label: 'Phone', value: order.customer?.phone || 'Not provided' }
    ]));

    const items = Array.isArray(order.items) ? order.items : [];
    if (items.length) {
      const itemFields = items.map((item, idx) => {
        const name = item.product?.name || (item.customCakeRequest ? `Custom Cake (${item.customCakeRequest.occasion})` : `Item #${idx + 1}`);
        const customText = typeof item.customizations === 'string' && !item.customizations.trim().startsWith('{')
          ? ` · ${item.customizations}`
          : '';
        return {
          label: name,
          value: `${fmtMoney(item.subtotal)}${customText}`
        };
      });
      orderDetailsSections.append(createOrderDetailCard('Order Items', itemFields));

      const customItem = items.find(i => i.customCakeRequest)?.customCakeRequest;
      if (customItem) {
        const stepNotesText = customItem.stepNotes && typeof customItem.stepNotes === 'object'
          ? Object.entries(customItem.stepNotes).map(([k, v]) => `${k}: ${v}`).join(' | ')
          : '';
        orderDetailsSections.append(createOrderDetailCard('Custom Cake Details', [
          { label: 'Occasion', value: customItem.occasion },
          { label: 'Theme & Color', value: customItem.theme },
          { label: 'Structure', value: customItem.structureType || 'Tier' },
          ...(customItem.layers ? [{ label: 'Layers', value: customItem.layers }] : []),
          ...(customItem.tiers ? [{ label: 'Tiers', value: customItem.tiers }] : []),
          { label: 'Size / Dimensions', value: customItem.size },
          { label: 'Flavor', value: customItem.flavor },
          { label: 'Base Frosting', value: customItem.baseFrosting || customItem.frosting || 'Standard' },
          { label: 'Outer Finish', value: customItem.outerFinish || 'Standard' },
          { label: 'Add-ons', value: customItem.addOns || 'None' },
          { label: 'Total Base Pricing', value: fmtMoney(customItem.selectionBasePrice) },
          { label: 'Fulfillment Fee', value: fmtMoney(customItem.fulfillmentFee) },
          { label: 'Dedication', value: customItem.dedication || 'None' },
          ...(stepNotesText ? [{ label: 'Step Notes', value: stepNotesText }] : []),
          { label: 'Notes', value: customItem.notes || 'None' }
        ]));

        const refImgs = Array.isArray(customItem.referenceImages) ? customItem.referenceImages : [];
        if (refImgs.length) {
          const refCard = document.createElement('section');
          refCard.className = 'storefront-order-card storefront-order-custom-preview';
          const refHeading = document.createElement('h3');
          refHeading.textContent = 'Customer Reference Images';
          const refGallery = document.createElement('div');
          refGallery.className = 'storefront-order-reference-gallery';
          refImgs.forEach((img, idx) => {
            const src = img.imageUrl || (img.id ? `/api/v1/admin/custom-cake-reference-images/${img.id}/image` : '');
            if (!src) return;
            const imgEl = document.createElement('img');
            imgEl.src = src;
            imgEl.alt = img.fileName || `Reference image ${idx + 1}`;
            imgEl.loading = 'lazy';
            imgEl.addEventListener('error', () => imgEl.remove(), { once: true });
            refGallery.append(imgEl);
          });
          if (refGallery.childElementCount) {
            refCard.append(refHeading, refGallery);
            orderDetailsSections.append(refCard);
          }
        }
      }
    }

    if (order.retouches) {
      const retouchEntries = typeof order.retouches === 'object'
        ? Object.entries(order.retouches).map(([label, value]) => ({ label, value: String(value) }))
        : [{ label: 'Retouches', value: String(order.retouches) }];
      if (retouchEntries.length) orderDetailsSections.append(createOrderDetailCard('Cake Retouches', retouchEntries));
    }

    orderDetailsSections.append(createOrderDetailCard('Recipient & Fulfillment', [
      { label: 'Ordering for someone else?', value: order.isForSomeoneElse ? 'Yes' : 'No' },
      { label: 'Recipient Name', value: order.recipientName || 'Not provided' },
      { label: 'Recipient Phone', value: order.recipientPhone || 'Not provided' },
      { label: 'Recipient Address', value: order.recipientAddress || 'Not provided' },
      { label: 'Gift Message', value: order.giftMessage || 'Not provided' },
      { label: 'Fulfillment', value: order.isPickup ? 'Pickup' : 'Delivery' },
      { label: 'Delivery Address', value: [order.deliveryAddress, order.deliveryCity, order.deliveryPostalCode].filter(Boolean).join(', ') || 'Not provided' },
      { label: 'Requested Date', value: formatDateValue(order.deliveryDate) },
      { label: 'Requested Time', value: order.deliveryTime || 'Not provided' }
    ]));

    orderDetailsSections.append(createOrderDetailCard('Pricing & Notes', [
      { label: 'Subtotal', value: fmtMoney(order.subtotal) },
      { label: 'Discount', value: fmtMoney(order.discountAmount) },
      { label: 'Tax', value: fmtMoney(order.taxAmount) },
      { label: 'Total Amount', value: fmtMoney(order.totalAmount) },
      { label: 'Special Instructions', value: order.specialInstructions || 'None' },
      { label: 'Additional Information', value: order.additionalInformation || 'None' },
      { label: 'Created', value: formatDateValue(order.createdAt) }
    ]));
  }

  function renderBranchBookingDetails(booking) {
    activeBackendBooking = booking;
    activeBackendOrder = null;
    const bookingNum = booking.bookingNumber || booking.id;
    const pkgTitle = booking.packageTitle || booking.menu?.packageTitle || booking.eventType || 'Package / Event';
    $('#orderDetailsTitle').textContent = `Booking ${bookingNum}`;
    $('#orderDetailsSubtitle').textContent = `${booking.clientName || 'Customer'} · ${pkgTitle}`;

    if (branchStatusUpdaterWrap) {
      branchStatusUpdaterWrap.hidden = !canControlProductionStatus;
    }
    if (branchOrderStatusUpdater) branchOrderStatusUpdater.hidden = true;
    if (branchBookingStatusUpdater) branchBookingStatusUpdater.hidden = !canControlProductionStatus;
    if (branchBookingStatusSelect) {
      branchBookingStatusSelect.value = BOOKING_STATUSES.includes(booking.bookingStatus)
        ? booking.bookingStatus
        : 'Booking Requested';
    }
    if (branchBookingStatusFeedback) branchBookingStatusFeedback.textContent = '';

    orderDetailsSections.replaceChildren();
    orderDetailsSections.append(createOrderDetailCard('Complete Booking Details', [
      { label: 'Booking #', value: bookingNum },
      { label: 'Reference #', value: booking.referenceNumber || 'Not provided' },
      { label: 'Branch', value: booking.branch?.name || (booking.branchId ? `Branch #${booking.branchId}` : 'Unassigned') },
      { label: 'Customer', value: booking.clientName || booking.customer?.name || 'Not provided' },
      { label: 'Email', value: booking.email || booking.customer?.email || 'Not provided' },
      { label: 'Phone', value: booking.phone || booking.customer?.phone || 'Not provided' },
      { label: 'Package / Event', value: pkgTitle },
      { label: 'Package ID', value: booking.packageId || booking.menu?.packageId || 'Not provided' },
      { label: 'Event Type', value: booking.eventType || 'Not provided' },
      { label: 'Venue', value: booking.venue || 'Not provided' },
      { label: 'Pax', value: booking.guestCount != null ? String(booking.guestCount) : (booking.menu?.priceOption?.label || 'Not provided') },
      { label: 'Requested Date', value: formatDateValue(booking.eventDate) },
      { label: 'Requested Time', value: booking.eventTime || 'Not provided' },
      { label: 'Fulfillment', value: booking.fulfillmentMethod || 'Not provided' },
      { label: 'Delivery Address', value: booking.deliveryAddress || 'Not provided' },
      { label: 'Booking Status', value: booking.bookingStatus || booking.status || 'Booking Requested' },
      { label: 'Payment Status', value: booking.paymentStatus || 'unpaid' },
      { label: 'Payment Method', value: booking.paymentMethod || 'Not provided' },
      { label: 'Price Status', value: booking.priceStatus || 'Not provided' },
      { label: 'Confirmed Price', value: booking.confirmedPrice != null ? fmtMoney(booking.confirmedPrice) : 'To be confirmed' },
      { label: 'Total', value: fmtMoney(booking.total) },
      { label: 'Deposit', value: fmtMoney(booking.deposit) },
      { label: 'Recipient', value: [booking.recipientName, booking.recipientContact, booking.recipientAddress].filter(Boolean).join(' · ') || 'Self' },
      { label: 'Gift Message', value: booking.giftMessage || 'Not provided' },
      { label: 'Additional Information', value: booking.additionalInformation || 'Not provided' },
      { label: 'Notes', value: booking.notes || 'Not provided' },
      { label: 'Included Items', value: booking.inclusions ? JSON.stringify(booking.inclusions) : (booking.menu ? JSON.stringify(booking.menu) : 'Not provided') },
      { label: 'Unselected Items', value: booking.unselectedInclusions ? JSON.stringify(booking.unselectedInclusions) : 'None' },
      { label: 'Created', value: formatDateValue(booking.createdAt) }
    ]));
  }

  const openOrderDetails = event => {
    if (!(event.target instanceof Element)) return;
    const viewButton = event.target.closest('[data-view-order]');
    if (!viewButton) return;
    const row = viewButton.closest('tr');
    if (!row) return;

    const isBooking = row.dataset.booking === 'true';
    if (isBooking) {
      const booking = backendBookings.find(b => String(b.id) === String(row.dataset.backendBookingId));
      if (!booking) return;
      renderBranchBookingDetails(booking);
    } else {
      const order = backendOrders.find(o => String(o.id) === String(row.dataset.backendOrderId));
      if (!order) return;
      renderBranchOrderDetails(order);
    }
    showOverlay('#orderDetailsModal');
    $('#closeOrderDetailsBtn')?.focus();
  };
  $('#ordTable tbody')?.addEventListener('click', openOrderDetails);
  bookingRows?.addEventListener('click', openOrderDetails);
  $('#closeOrderDetailsBtn')?.addEventListener('click', () => hideOverlay('#orderDetailsModal'));

  if (updateBranchOrderStatusBtn) {
    updateBranchOrderStatusBtn.addEventListener('click', async () => {
      if (!activeBackendOrder || !canControlProductionStatus || updateBranchOrderStatusBtn.disabled) return;
      const nextStatus = branchOrderStatusSelect?.value;
      if (!nextStatus) return;
      updateBranchOrderStatusBtn.disabled = true;
      try {
        const csrfToken = await fetchBranchCsrfToken();
        const res = await fetch(`/api/v1/admin/orders/${encodeURIComponent(activeBackendOrder.id)}/status`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken
          },
          body: JSON.stringify({ productionStatus: nextStatus })
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload.error || 'Could not update production status.');
        const updated = payload.item || activeBackendOrder;
        await loadBranchOrdersAndBookings();
        if ($('#orderDetailsModal')?.classList.contains('show')) {
          renderBranchOrderDetails(updated);
          if (branchOrderStatusFeedback) {
            branchOrderStatusFeedback.textContent = `Updated to ${updated.productionStatus || nextStatus}.`;
          }
        }
        toast(`Order status updated to ${updated.productionStatus || nextStatus}.`);
      } catch (err) {
        if (branchOrderStatusFeedback) {
          branchOrderStatusFeedback.textContent = err.message || 'Could not update production status.';
        }
        toast(err.message || 'Could not update production status.', 'warn');
      } finally {
        updateBranchOrderStatusBtn.disabled = false;
      }
    });
  }

  if (updateBranchBookingStatusBtn) {
    updateBranchBookingStatusBtn.addEventListener('click', async () => {
      if (!activeBackendBooking || !canControlProductionStatus || updateBranchBookingStatusBtn.disabled) return;
      const nextStatus = branchBookingStatusSelect?.value;
      if (!nextStatus) return;
      updateBranchBookingStatusBtn.disabled = true;
      try {
        const csrfToken = await fetchBranchCsrfToken();
        const res = await fetch(`/api/v1/admin/bookings/${encodeURIComponent(activeBackendBooking.id)}/status`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken
          },
          body: JSON.stringify({ bookingStatus: nextStatus })
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload.error || 'Could not update booking status.');
        const updated = payload.item || activeBackendBooking;
        await loadBranchOrdersAndBookings();
        if ($('#orderDetailsModal')?.classList.contains('show')) {
          renderBranchBookingDetails(updated);
          if (branchBookingStatusFeedback) {
            branchBookingStatusFeedback.textContent = `Updated to ${updated.bookingStatus || nextStatus}.`;
          }
        }
        toast(`Booking status updated to ${updated.bookingStatus || nextStatus}.`);
      } catch (err) {
        if (branchBookingStatusFeedback) {
          branchBookingStatusFeedback.textContent = err.message || 'Could not update booking status.';
        }
        toast(err.message || 'Could not update booking status.', 'warn');
      } finally {
        updateBranchBookingStatusBtn.disabled = false;
      }
    });
  }

  function applyFilters(){
    const term = q.value.toLowerCase().trim();
    const st = s.value.toLowerCase().trim();
    const tp = t.value.toLowerCase().trim();
    let shown = 0;

    $$('#ordTable tbody tr, #bookingRows tr').forEach(tr => {
      if (tr.querySelector('.table-empty') || tr.querySelector('[role="alert"]')) return;
      const rowStatus = String(tr.dataset.status || '').toLowerCase();
      const rowType = String(tr.dataset.type || '').toLowerCase();
      const ok =
        (!term || (tr.dataset.search || tr.textContent).toLowerCase().indexOf(term) !== -1) &&
        (!st || rowStatus === st || rowStatus.includes(st)) &&
        (!tp || rowType === tp || rowType.includes(tp));
      tr.style.display = ok ? '' : 'none';
      if(ok) shown++;
    });

    $('#ordEmpty').style.display = shown ? 'none' : 'block';
  }

  q.addEventListener('input', applyFilters);
  s.addEventListener('change', applyFilters);
  t.addEventListener('change', applyFilters);

  /* ============================================================
     init — load branch orders & bookings from backend (read-only status)
     ============================================================ */
  function fmtMoney(v) {
    if (v === null || v === undefined || v === '') return 'To be confirmed';
    const n = Number(v);
    const sym = window.angelizCurrencySymbol || '₱';
    return Number.isFinite(n) ? `${sym}${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : String(v);
  }

  function statusBadgeClass(status) {
    const sLower = String(status || '').toLowerCase();
    if (sLower === 'completed' || sLower === 'confirmed' || sLower === 'ready') return 'badge-green';
    if (sLower === 'preparing' || sLower === 'baking' || sLower === 'decorating' || sLower === 'processing') return 'badge-blue';
    return 'badge-amber';
  }

  async function loadBranchOrdersAndBookings() {
    try {
      const payload = window.branchAdminApi?.getOrdersAndBookings
        ? await window.branchAdminApi.getOrdersAndBookings()
        : await fetch('/api/v1/admin/orders-and-bookings', { credentials: 'include' }).then(async r => {
            if (!r.ok) throw new Error('Could not load orders and bookings.');
            return r.json();
          });
      const allOrders = Array.isArray(payload.orders) ? payload.orders : [];
      const orders = allOrders.filter(o => String(o.channel || '').toLowerCase() !== 'pos' && String(o.orderType || '').toLowerCase() !== 'pos');
      const bookings = Array.isArray(payload.bookings) ? payload.bookings : [];
      backendOrders = orders;
      backendBookings = bookings;
      canControlProductionStatus = Boolean(
        payload.permissions?.canControlProductionStatus
        ?? payload.permissions?.canUpdateOrderStatus
      );
      const viewBtnLabel = canControlProductionStatus ? 'View / Update' : 'View';

      const orderTbody = $('#ordTable tbody');
      if (orderTbody) {
        if (!orders.length) {
          orderTbody.innerHTML = '<tr><td colspan="8" class="table-empty">No booked cake orders yet.</td></tr>';
        } else {
          orderTbody.replaceChildren(...orders.map(order => {
            const tr = document.createElement('tr');
            tr.dataset.backendOrderId = String(order.id);
            const orderNum = order.orderNumber || `#ORD-${order.id}`;
            const customerName = order.customer?.name || 'Customer';
            const branchName = order.branch?.name || `Branch #${order.branchId}`;
            const orderType = order.orderType || order.channel || 'Website';
            const amountText = fmtMoney(order.totalAmount);
            const paymentText = order.paymentStatus || 'pending';
            const prodStatus = order.productionStatus || order.status || 'Preparing';
            const itemSummary = (order.items || []).map(i => i.product?.name || (i.customCakeRequest ? `Custom Cake (${i.customCakeRequest.occasion})` : 'Item')).join(', ');
            tr.dataset.type = orderType;
            tr.dataset.status = prodStatus;
            tr.dataset.item = itemSummary || orderType;
            tr.dataset.date = fmtDate((order.deliveryDate || '').slice(0, 10)) || 'To be confirmed';
            tr.dataset.time = order.deliveryTime || '';
            tr.dataset.payment = order.paymentMethod || paymentText;
            tr.dataset.amount = amountText;
            tr.dataset.contact = order.customer?.phone || '';
            tr.dataset.email = order.customer?.email || '';
            tr.dataset.fulfillment = order.isPickup ? 'Pickup' : 'Delivery';
            tr.dataset.address = [order.deliveryAddress, order.deliveryCity, order.deliveryPostalCode].filter(Boolean).join(', ');
            tr.dataset.recipient = [order.recipientName, order.recipientPhone, order.recipientAddress].filter(Boolean).join(' · ');
            tr.dataset.notes = [order.specialInstructions, order.additionalInformation, order.giftMessage ? `Gift: ${order.giftMessage}` : ''].filter(Boolean).join('; ');
            tr.dataset.search = `${orderNum} ${customerName} ${branchName} ${itemSummary} ${orderType} ${prodStatus} ${paymentText}`.toLowerCase();

            [orderNum, customerName, branchName, orderType, amountText, paymentText].forEach((val, idx) => {
              const td = document.createElement('td');
              td.textContent = val;
              if (idx === 0) td.className = 'order-id-cell';
              tr.append(td);
            });
            const statusTd = document.createElement('td');
            const badge = document.createElement('span');
            badge.className = `status-badge ${statusBadgeClass(prodStatus)}`;
            badge.textContent = prodStatus;
            statusTd.append(badge);
            tr.append(statusTd);
            const actionTd = document.createElement('td');
            const btn = document.createElement('button');
            btn.className = 'order-view-button';
            btn.type = 'button';
            btn.dataset.viewOrder = '';
            btn.textContent = viewBtnLabel;
            actionTd.append(btn);
            tr.append(actionTd);
            return tr;
          }));
        }
      }

      if (bookingRows) {
        if (!bookings.length) {
          bookingRows.innerHTML = '<tr><td colspan="9" class="table-empty">No booked package orders yet.</td></tr>';
        } else {
          bookingRows.replaceChildren(...bookings.map(booking => {
            const tr = document.createElement('tr');
            tr.dataset.backendBookingId = String(booking.id);
            const bNum = booking.bookingNumber || booking.id;
            const cName = booking.clientName || booking.customer?.name || 'Customer';
            const bBranch = booking.branch?.name || (booking.branchId ? `Branch #${booking.branchId}` : 'Unassigned');
            const pkgTitle = booking.packageTitle || booking.menu?.packageTitle || booking.eventType || 'Package';
            const reqDate = fmtDate((booking.eventDate || '').slice(0, 10));
            const reqFor = [reqDate, booking.eventTime].filter(Boolean).join(' ') || 'To be confirmed';
            const amountText = fmtMoney(booking.confirmedPrice ?? booking.total);
            const paymentText = booking.paymentStatus || 'unpaid';
            const bStatus = booking.bookingStatus || booking.status || 'Booking Requested';

            tr.dataset.booking = 'true';
            tr.dataset.type = 'Package';
            tr.dataset.status = bStatus;
            tr.dataset.item = pkgTitle;
            tr.dataset.date = reqDate || 'To be confirmed';
            tr.dataset.time = booking.eventTime || '';
            tr.dataset.payment = booking.paymentMethod || paymentText;
            tr.dataset.amount = amountText;
            tr.dataset.contact = booking.phone || booking.customer?.phone || '';
            tr.dataset.email = booking.email || booking.customer?.email || '';
            tr.dataset.fulfillment = booking.fulfillmentMethod || 'To be confirmed';
            tr.dataset.address = booking.deliveryAddress || booking.venue || '';
            tr.dataset.recipient = [booking.recipientName, booking.recipientContact, booking.recipientAddress].filter(Boolean).join(' · ');
            tr.dataset.notes = [booking.notes, booking.additionalInformation, booking.giftMessage ? `Gift: ${booking.giftMessage}` : ''].filter(Boolean).join('; ');
            tr.dataset.search = `${bNum} ${cName} ${bBranch} ${pkgTitle} ${reqFor} ${bStatus} ${paymentText}`.toLowerCase();

            [bNum, cName, bBranch, pkgTitle, reqFor, amountText, paymentText].forEach((val, idx) => {
              const td = document.createElement('td');
              td.textContent = val || '—';
              if (idx === 0) td.className = 'order-id-cell';
              tr.append(td);
            });
            const statusTd = document.createElement('td');
            const badge = document.createElement('span');
            badge.className = `status-badge ${statusBadgeClass(bStatus)}`;
            badge.textContent = bStatus;
            statusTd.append(badge);
            tr.append(statusTd);
            const actionTd = document.createElement('td');
            const btn = document.createElement('button');
            btn.className = 'order-view-button';
            btn.type = 'button';
            btn.dataset.viewOrder = '';
            btn.textContent = viewBtnLabel;
            actionTd.append(btn);
            tr.append(actionTd);
            return tr;
          }));
        }
      }
      const cakeOrdersList = orders.filter(
        o => String(o.channel || '').toLowerCase() !== 'pos' && String(o.orderType || '').toLowerCase() !== 'pos'
      );
      const completedCakeCount = cakeOrdersList.filter(o => {
        const st = String(o.status || '').trim().toLowerCase();
        const prodSt = String(o.productionStatus || '').trim().toLowerCase();
        return st === 'completed' || prodSt === 'completed';
      }).length;
      const pendingPackageCount = bookings.filter(b => {
        const st = String(b.status || '').trim().toLowerCase();
        const bSt = String(b.bookingStatus || '').trim().toLowerCase();
        return !['completed', 'cancelled'].includes(st) && !['completed', 'cancelled'].includes(bSt);
      }).length;
      const elPendingPkg = $('#kpiPendingPackageOrders');
      const elCake = $('#kpiCakeOrders');
      const elCompletedCake = $('#kpiCompletedCakeOrders');
      const elPkg = $('#kpiPackageOrders');
      if (elPendingPkg) elPendingPkg.textContent = String(pendingPackageCount);
      if (elCake) elCake.textContent = String(cakeOrdersList.length);
      if (elCompletedCake) elCompletedCake.textContent = String(completedCakeCount);
      if (elPkg) elPkg.textContent = String(bookings.length);
      applyFilters();
    } catch (error) {
      console.error('Could not load branch orders and bookings from database:', error);
      const errText = String(error.message || 'Could not load records.').replace(/[<>&]/g, '');
      const ordBody = $('#ordTable tbody');
      if (ordBody) {
        ordBody.innerHTML = `<tr><td colspan="8" role="alert" style="color:#a61d24;text-align:center;padding:18px;">Error loading orders: ${errText}</td></tr>`;
      }
      const bookingBody = $('#bookingRows');
      if (bookingBody) {
        bookingBody.innerHTML = `<tr><td colspan="9" role="alert" style="color:#a61d24;text-align:center;padding:18px;">Error loading bookings: ${errText}</td></tr>`;
      }
      toast('Could not load orders and bookings.', 'warn');
    }
  }

  window.refreshBranchOrders = loadBranchOrdersAndBookings;
  loadBranchOrdersAndBookings();
})();

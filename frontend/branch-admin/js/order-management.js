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

  /* ============================================================
     order table filters
     ============================================================ */
  const q = $('#ordSearch');
  const s = $('#ordStatus');
  const payFilter = $('#ordPayment');

  const PRODUCTION_STATUSES = [
    'Pending',
    'Confirmed',
    'Preparing',
    'Ready',
    'Completed',
    'Cancelled'
  ];
  const BOOKING_STATUSES = [
    'Pending',
    'Confirmed',
    'Preparing',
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
        s => s.toLowerCase() === String(order.productionStatus || order.status || 'Pending').toLowerCase()
      ) || 'Pending';
      branchOrderStatusSelect.value = matched;
    }
    const oFulf = $('#branchOrderFulfillment');
    const oEta = $('#branchOrderEta');
    if (oFulf) oFulf.value = order.isPickup ? 'pickup' : 'delivery';
    if (oEta) oEta.value = (order.retouches && typeof order.retouches === 'object' ? order.retouches.estimatedArrivalTime : '') || '';
    if (branchOrderStatusFeedback) branchOrderStatusFeedback.textContent = '';

    const formatInclusionList = raw => {
      if (!raw) return [];
      if (Array.isArray(raw)) {
        return raw.map(entry => {
          if (typeof entry === 'string') return entry.trim();
          if (entry && typeof entry === 'object') {
            const label = String(entry.name || entry.title || entry.label || entry.item || '').trim();
            const qty = Number(entry.quantity ?? entry.qty ?? 0);
            if (!label) return '';
            return qty > 1 ? `${label} (×${qty})` : label;
          }
          return '';
        }).filter(Boolean);
      }
      if (typeof raw === 'object') {
        if (Array.isArray(raw.inclusions)) return formatInclusionList(raw.inclusions);
        if (Array.isArray(raw.items)) return formatInclusionList(raw.items);
        if (Array.isArray(raw.selectedItems)) return formatInclusionList(raw.selectedItems);
      }
      return [];
    };

    const combineUniqueNotes = (...values) => {
      const seen = new Set();
      return values.map(v => String(v || '').trim()).filter(t => {
        if (!t) return false;
        const k = t.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      }).join(' | ');
    };

    orderDetailsSections.replaceChildren();
    orderDetailsSections.append(createOrderDetailCard('Order Summary', [
      { label: 'Order #', value: orderNum },
      ...(order.referenceNumber && order.referenceNumber !== orderNum ? [{ label: 'Reference #', value: order.referenceNumber }] : []),
      { label: 'Branch', value: order.branch?.name || `Branch #${order.branchId}` },
      { label: 'Order Type', value: orderTypeLabel },
      { label: 'Status', value: order.productionStatus || order.status || 'Preparing' },
      { label: 'Payment Status', value: order.paymentStatus || 'pending' },
      ...(order.paymentMethod ? [{ label: 'Payment Method', value: order.paymentMethod }] : []),
      { label: 'Ordered On', value: formatDateValue(order.createdAt) }
    ]));

    const items = Array.isArray(order.items) ? order.items : [];
    const customItem = items.find(i => i.customCakeRequest)?.customCakeRequest || null;

    orderDetailsSections.append(createOrderDetailCard('Customer Information', [
      { label: 'Full Name', value: customItem?.contactName || customerName },
      { label: 'Email', value: customItem?.contactEmail || order.customer?.email || 'Not provided' },
      { label: 'Phone', value: customItem?.contactPhone || order.customer?.phone || 'Not provided' }
    ]));
    if (items.length) {
      const formatListField = val => {
        if (val == null) return '';
        if (Array.isArray(val)) return val.map(v => String(v || '').trim()).filter(Boolean).join(', ');
        if (typeof val === 'object') {
          return Object.entries(val)
            .filter(([, v]) => v != null && String(v).trim())
            .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
            .join(' · ');
        }
        return String(val).trim();
      };
      const formatCustomizations = raw => {
        if (!raw) return '';
        if (typeof raw === 'string') {
          const trimmed = raw.trim();
          if (!trimmed) return '';
          if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
            try {
              return formatListField(JSON.parse(trimmed));
            } catch (_) {
              return trimmed;
            }
          }
          return trimmed;
        }
        return formatListField(raw);
      };

      const itemFields = [];
      items.forEach((item, idx) => {
        const prod = item.product || null;
        const baseName = prod?.name || (item.customCakeRequest ? `Custom Cake (${item.customCakeRequest.occasion})` : `Item #${idx + 1}`);
        const qty = Number(item.quantity || 1);
        const unitPrice = Number(item.pricePerUnit ?? prod?.basePrice ?? item.subtotal ?? 0);
        const prefix = items.length > 1 ? `Item ${idx + 1} · ` : '';
        itemFields.push({
          label: `${prefix}Product`,
          value: baseName
        });
        itemFields.push({
          label: `${prefix}Quantity & Price`,
          value: `${qty} × ${fmtMoney(unitPrice)} = ${fmtMoney(item.subtotal)}`
        });
        if (prod?.sku) {
          itemFields.push({ label: `${prefix}SKU`, value: prod.sku });
        }
        const categoryParts = [prod?.category, prod?.subCategory, prod?.tag]
          .map(v => String(v || '').trim())
          .filter((v, i, arr) => v && arr.findIndex(x => x.toLowerCase() === v.toLowerCase()) === i);
        if (categoryParts.length) {
          itemFields.push({ label: `${prefix}Category`, value: categoryParts.join(' · ') });
        }
        const customText = formatCustomizations(item.customizations);
        if (customText) {
          itemFields.push({ label: `${prefix}Selected Option / Flavor`, value: customText });
        }
        if (prod?.description && String(prod.description).trim()) {
          itemFields.push({ label: `${prefix}Description / Specs`, value: String(prod.description).trim() });
        }
        const classificationText = formatListField(prod?.classification);
        if (classificationText) {
          itemFields.push({ label: `${prefix}Classification`, value: classificationText });
        }
        const flavorsText = formatListField(prod?.flavors);
        if (flavorsText) {
          itemFields.push({ label: `${prefix}Flavors`, value: flavorsText });
        }
        const ingredientsText = formatListField(prod?.ingredients);
        if (ingredientsText) {
          itemFields.push({ label: `${prefix}Ingredients`, value: ingredientsText });
        }
        if (prod?.allergens && String(prod.allergens).trim()) {
          itemFields.push({ label: `${prefix}Allergens`, value: String(prod.allergens).trim() });
        }
      });
      orderDetailsSections.append(createOrderDetailCard('Order Items', itemFields));

      if (customItem) {
        const rawStepNotes = (customItem.stepNotes && typeof customItem.stepNotes === 'object') ? customItem.stepNotes : {};
        const cakeShapeValue = String(rawStepNotes['Cake Shape'] || '').trim();
        const stepNotesText = Object.entries(rawStepNotes)
          .filter(([k, v]) => k !== 'Cake Shape' && String(v || '').trim())
          .map(([k, v]) => `${k}: ${v}`)
          .join(' | ');
        const addOnsText = Array.isArray(customItem.addOns)
          ? customItem.addOns.filter(Boolean).join(', ')
          : String(customItem.addOns || '').trim();
        const tierDimsText = Array.isArray(customItem.tierDimensions) && customItem.tierDimensions.length
          ? customItem.tierDimensions.map((td, i) => {
              const tNum = td?.tier || (i + 1);
              const tPrefix = `Tier ${tNum}${tNum === 1 ? ' (Bottom)' : ''}`;
              if (td?.label) return `${tPrefix}: ${td.label}`;
              const parts = [
                td?.length ? `L ${td.length}"` : '',
                td?.width ? `W ${td.width}"` : '',
                td?.height ? `H ${td.height}"` : ''
              ].filter(Boolean);
              return parts.length ? `${tPrefix}: ${parts.join(' × ')}` : '';
            }).filter(Boolean).join(' | ')
          : '';
        const sizeVal = customItem.size || 'Standard';
        const showLayers = Boolean(customItem.layers && customItem.layers !== sizeVal);
        const showTiers = Boolean(customItem.tiers && customItem.tiers !== sizeVal);
        orderDetailsSections.append(createOrderDetailCard('Custom Cake Details', [
          { label: 'Occasion', value: customItem.occasion || 'Not provided' },
          { label: 'Theme & Color', value: customItem.theme || 'Not provided' },
          { label: 'Structure', value: customItem.structureType || 'Tier' },
          ...(cakeShapeValue ? [{ label: 'Cake Shape', value: cakeShapeValue }] : []),
          ...(showLayers ? [{ label: 'Layers', value: customItem.layers }] : []),
          ...(showTiers ? [{ label: 'Tiers', value: customItem.tiers }] : []),
          { label: 'Size / Dimensions', value: sizeVal },
          ...(tierDimsText ? [{ label: 'Tier Breakdown', value: tierDimsText }] : []),
          { label: 'Flavor', value: customItem.flavor || 'Standard' },
          { label: 'Base Frosting', value: customItem.baseFrosting || customItem.frosting || 'Standard' },
          { label: 'Outer Finish', value: customItem.outerFinish || 'Standard' },
          { label: 'Add-ons', value: addOnsText || 'None' },
          { label: 'Dedication', value: customItem.dedication || 'None' },
          ...(stepNotesText ? [{ label: 'Additional Step Notes', value: stepNotesText }] : []),
          ...(customItem.notes ? [{ label: 'Baker Notes', value: customItem.notes }] : [])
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

    const deliveryFullAddress = [order.deliveryAddress, order.deliveryCity, order.deliveryPostalCode].filter(Boolean).join(', ');
    const hasGiftRecipient = Boolean(order.isForSomeoneElse || order.recipientName || order.recipientPhone || order.recipientAddress || order.giftMessage);
    orderDetailsSections.append(createOrderDetailCard('Schedule & Fulfillment', [
      { label: 'Requested Date', value: formatDateValue(order.deliveryDate) },
      { label: 'Requested Time', value: order.deliveryTime || 'Not provided' },
      { label: 'Fulfillment', value: order.isPickup ? 'Pickup' : 'Delivery' },
      ...(!order.isPickup ? [{ label: 'Delivery Address', value: deliveryFullAddress || 'Not provided' }] : []),
      ...(hasGiftRecipient ? [
        { label: 'Recipient Name', value: order.recipientName || 'Not provided' },
        ...(order.recipientPhone ? [{ label: 'Recipient Phone', value: order.recipientPhone }] : []),
        ...(order.recipientAddress ? [{ label: 'Recipient Address', value: order.recipientAddress }] : []),
        ...(order.giftMessage ? [{ label: 'Gift Message', value: order.giftMessage }] : [])
      ] : [{ label: 'Recipient', value: 'Self' }])
    ]));

    const orderNotes = combineUniqueNotes(order.specialInstructions, order.additionalInformation);
    const derivedDeliveryFee = !order.isPickup
      ? Math.max(0, Math.round((Number(order.totalAmount || 0) - Math.max(0, Number(order.subtotal || 0) - Number(order.discountAmount || 0))) * 100) / 100)
      : 0;
    const fulfillmentFeeNum = Number(customItem?.fulfillmentFee || 0) > 0
      ? Number(customItem.fulfillmentFee)
      : derivedDeliveryFee;
    const basePriceNum = Number(customItem?.selectionBasePrice ?? customItem?.sizePrice ?? 0);
    orderDetailsSections.append(createOrderDetailCard('Pricing & Notes', [
      ...(customItem ? [{ label: 'Base Price', value: basePriceNum > 0 ? fmtMoney(basePriceNum) : '---- (Owner to quote)' }] : []),
      { label: 'Subtotal', value: fmtMoney(order.subtotal) },
      ...(Number(order.discountAmount || 0) > 0 ? [{ label: 'Discount', value: `-${fmtMoney(order.discountAmount)}` }] : []),
      ...(fulfillmentFeeNum > 0 ? [{ label: 'Delivery Fee', value: fmtMoney(fulfillmentFeeNum) }] : []),
      ...(Number(order.taxAmount || 0) > 0 ? [{ label: 'Tax', value: fmtMoney(order.taxAmount) }] : []),
      { label: 'Total Amount', value: fmtMoney(order.totalAmount) },
      { label: 'Notes', value: orderNotes || 'None' }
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
        : 'Pending';
    }
    const bFulf = $('#branchBookingFulfillment');
    const bEta = $('#branchBookingEta');
    if (bFulf) bFulf.value = String(booking.fulfillmentMethod || '').toLowerCase() === 'pickup' ? 'pickup' : 'delivery';
    if (bEta) bEta.value = (booking.menu && typeof booking.menu === 'object' ? booking.menu.estimatedArrivalTime : '') || '';
    if (branchBookingStatusFeedback) branchBookingStatusFeedback.textContent = '';

    const formatInclusionList = raw => {
      if (!raw) return [];
      if (Array.isArray(raw)) {
        return raw.map(entry => {
          if (typeof entry === 'string') return entry.trim();
          if (entry && typeof entry === 'object') {
            const label = String(entry.name || entry.title || entry.label || entry.item || '').trim();
            const qty = Number(entry.quantity ?? entry.qty ?? 0);
            if (!label) return '';
            return qty > 1 ? `${label} (×${qty})` : label;
          }
          return '';
        }).filter(Boolean);
      }
      if (typeof raw === 'object') {
        if (Array.isArray(raw.inclusions)) return formatInclusionList(raw.inclusions);
        if (Array.isArray(raw.items)) return formatInclusionList(raw.items);
        if (Array.isArray(raw.selectedItems)) return formatInclusionList(raw.selectedItems);
      }
      return [];
    };

    const combineNotes = (...values) => {
      const seen = new Set();
      return values.map(v => String(v || '').trim()).filter(t => {
        if (!t) return false;
        const k = t.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      }).join(' | ');
    };

    const isBookingPickup = String(booking.fulfillmentMethod || '').trim().toLowerCase() === 'pickup';
    const paxText = booking.guestCount != null
      ? `${booking.guestCount} pax`
      : (booking.menu?.priceOption?.label || '');
    const fulfillmentLabel = isBookingPickup
      ? 'Pickup'
      : (booking.fulfillmentMethod ? String(booking.fulfillmentMethod).replace(/^\w/, c => c.toUpperCase()) : 'Delivery');

    orderDetailsSections.replaceChildren();
    orderDetailsSections.append(createOrderDetailCard('Booking Summary', [
      { label: 'Booking #', value: bookingNum },
      ...(booking.referenceNumber && booking.referenceNumber !== bookingNum ? [{ label: 'Reference #', value: booking.referenceNumber }] : []),
      { label: 'Branch', value: booking.branch?.name || (booking.branchId ? `Branch #${booking.branchId}` : 'Unassigned') },
      { label: 'Package', value: pkgTitle },
      ...(paxText ? [{ label: 'Pax', value: paxText }] : []),
      { label: 'Status', value: booking.bookingStatus || booking.status || 'Booking Requested' },
      { label: 'Payment Status', value: booking.paymentStatus || 'unpaid' },
      ...(booking.paymentMethod ? [{ label: 'Payment Method', value: booking.paymentMethod }] : []),
      { label: 'Booked On', value: formatDateValue(booking.createdAt) }
    ]));

    orderDetailsSections.append(createOrderDetailCard('Customer Information', [
      { label: 'Full Name', value: booking.clientName || booking.customer?.name || 'Not provided' },
      { label: 'Email', value: booking.email || booking.customer?.email || 'Not provided' },
      { label: 'Phone', value: booking.phone || booking.customer?.phone || 'Not provided' }
    ]));

    const includedList = formatInclusionList(booking.inclusions?.length ? booking.inclusions : booking.menu);
    const unselectedList = formatInclusionList(booking.unselectedInclusions);
    const packageItemCard = createOrderDetailCard('Package Inclusions', [
      { label: 'Included Items', value: includedList.length ? `${includedList.length} item${includedList.length === 1 ? '' : 's'}` : 'Standard package inclusions' },
      ...(unselectedList.length ? [{ label: 'Removed / Unselected', value: unselectedList.join(', ') }] : [])
    ]);
    if (includedList.length) {
      const ul = document.createElement('ul');
      ul.className = 'storefront-order-inclusions';
      includedList.forEach(itemText => {
        const li = document.createElement('li');
        li.textContent = itemText;
        ul.append(li);
      });
      packageItemCard.append(ul);
    }
    orderDetailsSections.append(packageItemCard);

    const addressText = String(booking.deliveryAddress || '').trim();
    const venueText = String(booking.venue || '').trim();
    const showVenue = venueText && venueText.toLowerCase() !== addressText.toLowerCase() && venueText.toLowerCase() !== 'branch pickup' && venueText.toLowerCase() !== 'to be confirmed';
    const hasBookingRecipient = Boolean(booking.isForSomeoneElse || booking.recipientName || booking.recipientContact || booking.recipientAddress || booking.giftMessage);

    orderDetailsSections.append(createOrderDetailCard('Schedule & Fulfillment', [
      { label: 'Event Date', value: formatDateValue(booking.eventDate) },
      { label: 'Event Time', value: booking.eventTime || 'Not provided' },
      { label: 'Fulfillment', value: fulfillmentLabel },
      ...(!isBookingPickup ? [{ label: 'Delivery Address', value: addressText || venueText || 'Not provided' }] : []),
      ...(showVenue ? [{ label: 'Venue', value: venueText }] : []),
      ...(hasBookingRecipient ? [
        { label: 'Recipient Name', value: booking.recipientName || 'Not provided' },
        ...(booking.recipientContact ? [{ label: 'Recipient Contact', value: booking.recipientContact }] : []),
        ...(booking.recipientAddress ? [{ label: 'Recipient Address', value: booking.recipientAddress }] : []),
        ...(booking.giftMessage ? [{ label: 'Gift Message', value: booking.giftMessage }] : [])
      ] : [{ label: 'Recipient', value: 'Self' }])
    ]));

    const bookingNotes = combineNotes(booking.notes, booking.additionalInformation);
    orderDetailsSections.append(createOrderDetailCard('Pricing & Notes', [
      ...(booking.confirmedPrice != null
        ? [{ label: 'Confirmed Price', value: fmtMoney(booking.confirmedPrice) }]
        : [{ label: 'Estimated Total', value: booking.total != null && Number(booking.total) > 0 ? fmtMoney(booking.total) : 'To be confirmed' }]),
      ...(Number(booking.deposit || 0) > 0 ? [{ label: 'Deposit', value: fmtMoney(booking.deposit) }] : []),
      { label: 'Notes', value: bookingNotes || 'None' }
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
    $('#orderDetailsModal [data-close]')?.focus();
  };
  $('#ordTable tbody')?.addEventListener('click', openOrderDetails);
  bookingRows?.addEventListener('click', openOrderDetails);

  if (updateBranchOrderStatusBtn) {
    updateBranchOrderStatusBtn.addEventListener('click', async () => {
      if (!activeBackendOrder || !canControlProductionStatus || updateBranchOrderStatusBtn.disabled) return;
      const nextStatus = branchOrderStatusSelect?.value;
      if (!nextStatus) return;
      updateBranchOrderStatusBtn.disabled = true;
      try {
        const csrfToken = await fetchBranchCsrfToken();
        const fulfVal = $('#branchOrderFulfillment')?.value || (activeBackendOrder.isPickup ? 'pickup' : 'delivery');
        const isPickup = fulfVal === 'pickup';
        const etaVal = String($('#branchOrderEta')?.value || '').trim();
        let shippingFee = 0;
        if (!isPickup) {
          const addr = [activeBackendOrder.deliveryAddress, activeBackendOrder.deliveryCity, activeBackendOrder.deliveryPostalCode].filter(Boolean).join(', ')
            || [activeBackendOrder.customer?.address, activeBackendOrder.customer?.city, activeBackendOrder.customer?.postalCode].filter(Boolean).join(', ');
          if (addr) {
            try {
              const qr = await fetch('/api/v1/public/shipping/quote', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ address: addr })
              });
              const qd = qr.ok ? await qr.json() : null;
              if (qd?.inRange && Number(qd.shippingFee) > 0) shippingFee = Number(qd.shippingFee);
            } catch (_e) {}
          }
        }
        const res = await fetch(`/api/v1/admin/orders/${encodeURIComponent(activeBackendOrder.id)}/status`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken
          },
          body: JSON.stringify({
            productionStatus: nextStatus,
            isPickup,
            shippingFee,
            estimatedArrivalTime: etaVal
          })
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
        const bFulfVal = $('#branchBookingFulfillment')?.value || 'delivery';
        const bEtaVal = String($('#branchBookingEta')?.value || '').trim();
        const res = await fetch(`/api/v1/admin/bookings/${encodeURIComponent(activeBackendBooking.id)}/status`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken
          },
          body: JSON.stringify({
            bookingStatus: nextStatus,
            fulfillmentMethod: bFulfVal,
            estimatedArrivalTime: bEtaVal
          })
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

  const p = $('#ordPeriod');

  function matchesPeriodFilter(isoDateStr, period) {
    if (!period) return true;
    if (!isoDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoDateStr)) return false;
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const todayIso = `${y}-${m}-${d}`;
    if (period === 'today') return isoDateStr === todayIso;
    if (period === 'month') return isoDateStr.slice(0, 7) === `${y}-${m}`;
    if (period === 'week') {
      const startOfToday = new Date(y, now.getMonth(), now.getDate());
      const dow = (startOfToday.getDay() + 6) % 7; // Monday = 0
      const weekStart = new Date(startOfToday);
      weekStart.setDate(weekStart.getDate() - dow);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 6);
      const toIso = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      return isoDateStr >= toIso(weekStart) && isoDateStr <= toIso(weekEnd);
    }
    return true;
  }

  function toBranchLocalIsoDate(raw) {
    if (!raw) return '';
    const str = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const dt = new Date(str);
    if (Number.isNaN(dt.getTime())) return str.slice(0, 10);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  function normalizeBranchPaymentBucket(rawPayment) {
    const val = String(rawPayment || '').trim().toLowerCase();
    if (val === 'paid' || val === 'completed' || val === 'succeeded') return 'paid';
    return 'unpaid';
  }

  function applyFilters(){
    const term = q.value.toLowerCase().trim();
    const st = s ? s.value.toLowerCase().trim() : '';
    const pay = payFilter ? payFilter.value.toLowerCase().trim() : '';
    const pr = p ? p.value.toLowerCase().trim() : '';
    const hasFilter = Boolean(term || st || pay || pr);
    let totalDataRows = 0;
    let shown = 0;

    $$('#ordTable tbody tr, #bookingRows tr, #branchPosRows tr').forEach(tr => {
      if (tr.querySelector('.table-empty') || tr.querySelector('[role="alert"]')) return;
      totalDataRows += 1;
      const rowStatus = String(tr.dataset.status || '').toLowerCase();
      const rowPay = String(tr.dataset.paymentStatus || '').toLowerCase();
      const paymentMatches = !pay || rowPay === pay;
      const periodMatches = !pr
        || matchesPeriodFilter(tr.dataset.createdIsoDate || '', pr)
        || matchesPeriodFilter(tr.dataset.scheduledIsoDate || '', pr)
        || matchesPeriodFilter(tr.dataset.isoDate || '', pr);
      const ok =
        (!term || (tr.dataset.search || tr.textContent).toLowerCase().indexOf(term) !== -1) &&
        (!st || rowStatus === st || rowStatus.includes(st)) &&
        paymentMatches &&
        periodMatches;
      tr.style.display = ok ? '' : 'none';
      if(ok) shown++;
    });

    $('#ordEmpty').style.display = (hasFilter && totalDataRows > 0 && shown === 0) ? 'block' : 'none';
  }

  q.addEventListener('input', applyFilters);
  s?.addEventListener('change', applyFilters);
  payFilter?.addEventListener('change', applyFilters);
  p?.addEventListener('change', applyFilters);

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
      const posOrders = allOrders
        .filter(o => String(o.channel || '').toLowerCase() === 'pos' || String(o.orderType || '').toLowerCase() === 'pos')
        .slice()
        .sort((a, b) => {
          const ta = new Date(a.createdAt || a.orderDate || 0).getTime() || 0;
          const tb = new Date(b.createdAt || b.orderDate || 0).getTime() || 0;
          if (tb !== ta) return tb - ta;
          return (Number(b.id) || 0) - (Number(a.id) || 0);
        });
      const bookings = Array.isArray(payload.bookings) ? payload.bookings : [];
      backendOrders = orders;
      backendBookings = bookings;
      // Branch Order & Booking Management is view-only
      canControlProductionStatus = false;
      const viewBtnLabel = 'View';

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
            tr.dataset.paymentStatus = normalizeBranchPaymentBucket(order.paymentStatus);
            tr.dataset.item = itemSummary || orderType;
            tr.dataset.createdIsoDate = toBranchLocalIsoDate(order.createdAt || order.orderDate);
        tr.dataset.scheduledIsoDate = toBranchLocalIsoDate(order.deliveryDate);
        tr.dataset.isoDate = tr.dataset.createdIsoDate || tr.dataset.scheduledIsoDate;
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
            tr.dataset.paymentStatus = normalizeBranchPaymentBucket(booking.paymentStatus);
            tr.dataset.item = pkgTitle;
            tr.dataset.createdIsoDate = toBranchLocalIsoDate(booking.createdAt);
        tr.dataset.scheduledIsoDate = toBranchLocalIsoDate(booking.eventDate);
        tr.dataset.isoDate = tr.dataset.createdIsoDate || tr.dataset.scheduledIsoDate;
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
      const posTbody = $('#branchPosRows');
      if (posTbody) {
        if (!posOrders.length) {
          posTbody.innerHTML = '<tr><td colspan="5" class="table-empty">No POS orders recorded yet.</td></tr>';
        } else {
          posTbody.replaceChildren(...posOrders.map(order => {
            const tr = document.createElement('tr');
            const posNum = order.orderNumber || `#POS-${order.id}`;
            const posCust = order.customer?.name || 'Walk-in Guest';
            const posBranch = order.branch?.name || (order.branchId ? `Branch #${order.branchId}` : 'Branch');
            const posStatus = order.paymentStatus === 'completed' ? 'Completed' : String(order.status || 'Pending');
            const posStatusLabel = order.paymentStatus === 'completed' ? 'Paid / Completed' : String(order.status || 'Pending');
            tr.dataset.type = 'POS';
            tr.dataset.status = posStatus;
            tr.dataset.paymentStatus = normalizeBranchPaymentBucket(order.paymentStatus || (posStatus === 'Completed' ? 'paid' : 'unpaid'));
            tr.dataset.createdIsoDate = toBranchLocalIsoDate(order.createdAt || order.orderDate);
            tr.dataset.scheduledIsoDate = '';
            tr.dataset.isoDate = tr.dataset.createdIsoDate;
            tr.dataset.search = `${posNum} ${posCust} ${posBranch} pos ${posStatus} ${posStatusLabel}`.toLowerCase();
            [posNum, posCust, posBranch, fmtMoney(order.totalAmount)].forEach((val, idx) => {
              const td = document.createElement('td');
              td.textContent = val;
              if (idx === 0) td.className = 'order-id-cell';
              tr.append(td);
            });
            const statusTd = document.createElement('td');
            const badge = document.createElement('span');
            badge.className = `status-badge ${statusBadgeClass(posStatus)}`;
            badge.textContent = posStatusLabel;
            statusTd.append(badge);
            tr.append(statusTd);
            return tr;
          }));
        }
      }

      const isTerminal = val => ['completed', 'cancelled'].includes(String(val || '').trim().toLowerCase());
      const isAwaitingStatus = val => {
        const sv = String(val || '').trim().toLowerCase();
        return !sv || sv === 'pending' || sv === 'booking requested' || sv === 'awaiting confirmation' || sv === 'quote requested' || sv === 'under review';
      };
      const awaitingOrders = orders.filter(o => {
        if (isTerminal(o.status) || isTerminal(o.productionStatus)) return false;
        return o.priceConfirmed === false || isAwaitingStatus(o.status) || isAwaitingStatus(o.productionStatus);
      }).length;
      const awaitingBookings = bookings.filter(b => {
        if (isTerminal(b.status) || isTerminal(b.bookingStatus)) return false;
        return b.priceConfirmed === false || isAwaitingStatus(b.status) || isAwaitingStatus(b.bookingStatus);
      }).length;
      const unpaidOrders = orders.filter(o => {
        if (String(o.status || '').trim().toLowerCase() === 'cancelled' || String(o.productionStatus || '').trim().toLowerCase() === 'cancelled') return false;
        return normalizeBranchPaymentBucket(o.paymentStatus) === 'unpaid';
      }).length;
      const unpaidBookings = bookings.filter(b => {
        if (String(b.status || '').trim().toLowerCase() === 'cancelled' || String(b.bookingStatus || '').trim().toLowerCase() === 'cancelled') return false;
        return normalizeBranchPaymentBucket(b.paymentStatus) === 'unpaid';
      }).length;
      const elAwaiting = $('#kpiAwaitingConfirmation');
      const elUnpaid = $('#kpiUnpaidService');
      if (elAwaiting) elAwaiting.textContent = String(awaitingOrders + awaitingBookings);
      if (elUnpaid) elUnpaid.textContent = String(unpaidOrders + unpaidBookings);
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

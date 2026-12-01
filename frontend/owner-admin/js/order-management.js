"use strict";

(() => {
  // Orders and bookings are loaded strictly from PostgreSQL (/api/v1/admin/orders-and-bookings).
  const websiteOrders = [];

  const productionStatuses = [
    { value: "Pending", badgeClass: "badge-amber" },
    { value: "Preparing", badgeClass: "badge-blue" },
    { value: "Baking", badgeClass: "badge-amber" },
    { value: "Decorating", badgeClass: "badge-pink" },
    { value: "Ready", badgeClass: "badge-teal" },
    { value: "Completed", badgeClass: "badge-teal" },
    { value: "Cancelled", badgeClass: "badge-red" }
  ];
  const bookingStatuses = [
    "Booking Requested",
    "Preparing",
    "Baking",
    "Decorating",
    "Ready",
    "Confirmed",
    "Completed",
    "Cancelled"
  ];
  const sharedDatabase = window.AngelizSharedDatabase || null;
  const rows = document.getElementById("websiteOrderRows");
  const bookingRows = document.getElementById("ownerBookingRows");
  const posOrderRows = document.getElementById("posOrderRows");
  const kpiPendingPackageOrders = document.getElementById("kpiPendingPackageOrders");
  const kpiCakeOrders = document.getElementById("kpiCakeOrders");
  const kpiCompletedCakeOrders = document.getElementById("kpiCompletedCakeOrders");
  const kpiPackageOrders = document.getElementById("kpiPackageOrders");
  const orderStatusUpdater = document.getElementById("orderStatusUpdater");
  const bookingStatusUpdater = document.getElementById("bookingStatusUpdater");
  const bookingStatusSelect = document.getElementById("bookingStatusSelect");
  const updateBookingStatusButton = document.getElementById("updateBookingStatus");
  const bookingStatusFeedback = document.getElementById("bookingStatusFeedback");
  const modal = document.getElementById("websiteOrderModal");
  const modalTitle = document.getElementById("websiteOrderTitle");
  const modalSubtitle = document.getElementById("websiteOrderSubtitle");
  const details = document.getElementById("websiteOrderDetails");
  const productionStatusSelect = document.getElementById("websiteOrderProductionStatus");
  const updateProductionStatusButton = document.getElementById("updateWebsiteOrderStatus");
  const statusFeedback = document.getElementById("websiteOrderStatusFeedback");
  const closeButtons = [...document.querySelectorAll("[data-close-website-order]")];
  if (
    !rows || !modal || !modalTitle || !modalSubtitle || !details
    || !orderStatusUpdater || !productionStatusSelect || !updateProductionStatusButton || !statusFeedback
    || !bookingRows || !bookingStatusUpdater || !bookingStatusSelect || !updateBookingStatusButton || !bookingStatusFeedback
    || closeButtons.length === 0
  ) {
    throw new TypeError("The website order table or details dialog is missing required elements.");
  }

  productionStatuses.forEach(status => {
    const option = document.createElement("option");
    option.value = status.value;
    option.textContent = status.value;
    productionStatusSelect.append(option);
  });
  bookingStatuses.forEach(status => {
    const option = document.createElement("option");
    option.value = status;
    option.textContent = status;
    bookingStatusSelect.append(option);
  });

  const assetBase = new URL("../../assets/", document.currentScript?.src || window.location.href);
  let activeTrigger = null;
  let activeOrder = null;
  let activeSharedRecord = null;
  let activeBackendOrder = null;
  let activeBackendBooking = null;
  let backendOrders = [];
  let backendBookings = [];
  let usingBackendData = false;

  function formatMoney(value) {
    if (value === null || value === undefined || value === "") return "To be confirmed";
    const num = Number(value);
    if (Number.isFinite(num)) {
      const sym = window.angelizCurrencySymbol || "₱";
      return `${sym}${num.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return String(value);
  }

  function formatDateValue(value) {
    if (!value) return "Not provided";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return String(value);
    return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  async function fetchCsrfToken() {
    const response = await fetch("/api/v1/auth/csrf", { credentials: "include" });
    if (!response.ok) throw new Error("Unable to fetch CSRF token.");
    const payload = await response.json();
    return payload.csrfToken || payload.csrf_token || "";
  }

  function getStatusStyle(statusValue) {
    const status = productionStatuses.find(item => item.value.toLowerCase() === String(statusValue || "").toLowerCase());
    return status ? status.badgeClass : "badge-blue";
  }

  function createFieldList(fields) {
    const list = document.createElement("dl");
    list.className = "storefront-order-fields";
    fields.forEach(field => {
      const row = document.createElement("div");
      const label = document.createElement("dt");
      const value = document.createElement("dd");
      label.textContent = field.label;
      value.textContent = field.value || "Not provided";
      row.append(label, value);
      list.append(row);
    });
    return list;
  }

  function createOrderCard(title, fields, note) {
    const card = document.createElement("section");
    card.className = "storefront-order-card";
    const heading = document.createElement("h3");
    heading.textContent = title;
    card.append(heading);
    if (fields.length) card.append(createFieldList(fields));
    if (note) {
      const noteElement = document.createElement("p");
      noteElement.className = "storefront-order-note";
      noteElement.textContent = note;
      card.append(noteElement);
    }
    return card;
  }

  function createProductSummary(product, includeDescription = false) {
    const card = document.createElement("section");
    card.className = "storefront-order-card storefront-order-product";
    const image = document.createElement("img");
    const imageSource = product.image || '';
    image.src = imageSource.startsWith('data:') || /^https?:/.test(imageSource)
      ? imageSource
      : new URL(imageSource.replace(/^\.\.\/assets\//, ''), assetBase).href;
    image.alt = product.name;
    const content = document.createElement("div");
    const category = document.createElement("p");
    category.className = "storefront-order-eyebrow";
    category.textContent = product.category;
    const name = document.createElement("h3");
    name.textContent = product.name;
    content.append(category, name);
    if (includeDescription && product.description) {
      const description = document.createElement("p");
      description.className = "storefront-order-description";
      description.textContent = product.description;
      content.append(description);
    }
    card.append(image, content);
    return card;
  }

  function createInclusionList(inclusions) {
    const list = document.createElement("ul");
    list.className = "storefront-order-inclusions";
    inclusions.forEach(inclusion => {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = inclusion.name || inclusion;
      item.append(name);
      list.append(item);
    });
    return list;
  }

  function appendRecipientCard(order) {
    const fields = [{ label: "Ordering for someone else?", value: order.recipient.value }];
    if (order.recipient.value === "Yes") fields.push(...order.recipient.fields);
    details.append(createOrderCard("Recipient", fields));
  }

  function renderCustomCake(order) {
    const referenceImages = Array.isArray(order.referenceImages) ? order.referenceImages : [order.referenceImage].filter(Boolean);
    const previewCard = document.createElement("section");
    previewCard.className = "storefront-order-card storefront-order-custom-preview";
    const previewContent = document.createElement("div");
    const heading = document.createElement("h3");
    heading.textContent = "Reference Images";
    const reference = document.createElement("p");
    reference.textContent = `Use as reference: ${order.previewUsedAsReference ? "Yes" : "No"}`;
    previewContent.append(heading, reference);
    const imageGallery = document.createElement('div');
    imageGallery.className = 'storefront-order-reference-gallery';
    referenceImages.forEach((referenceImage, index) => {
      const source = typeof referenceImage === 'string' ? referenceImage : referenceImage.dataUrl || referenceImage.assetUrl || referenceImage.asset;
      if (!source) return;
      const image = document.createElement('img');
      image.alt = `${(typeof referenceImage === 'object' && referenceImage.name) || 'Cake'} reference image ${index + 1}`;
      image.src = source.startsWith('data:') || /^https?:/.test(source) ? source : new URL(source.replace(/^\.\.\/assets\//, ''), assetBase).href;
      image.addEventListener('error', () => image.remove(), { once: true });
      imageGallery.appendChild(image);
    });
    if (!imageGallery.childElementCount) return;
    previewCard.append(previewContent, imageGallery);
    details.append(
      createOrderCard("Cake Customization", order.selections),
      previewCard,
      createOrderCard("Personalize & Schedule", order.contact)
    );
    appendRecipientCard(order);
    details.append(createOrderCard("Order Schedule", order.schedule));
    details.append(createOrderCard("Pricing", [
      { label: "Amount", value: "To be confirmed" }
    ]));
  }

  function renderPackage(order) {
    const packageCard = createProductSummary(order.package, true);
    const inclusionCard = createOrderCard("Package Inclusions", [
      { label: "Package price", value: order.package.price },
      { label: "Included items", value: `${order.package.inclusions.length} items` }
    ], order.package.priceNote);
    inclusionCard.append(createInclusionList(order.package.inclusions));
    details.append(packageCard, inclusionCard);
    details.append(createOrderCard("Customer Information", order.contact));
    appendRecipientCard(order);
    details.append(createOrderCard("Order Schedule", order.schedule));
  }

  function renderMenuOrder(order) {
    details.append(createProductSummary(order.product));
    details.append(createOrderCard("Product Information", [
      { label: "Classification", value: order.product.classification },
      { label: "Ingredients", value: order.product.ingredients },
      { label: "Allergens", value: order.product.allergens }
    ]));
    details.append(createOrderCard("Product Options", order.product.customization));
    details.append(createOrderCard("Price Summary", order.pricing, order.priceNote));
    details.append(createOrderCard("Cake Retouches", order.retouches));
    details.append(createOrderCard("Customer Information", order.contact));
    appendRecipientCard(order);
    details.append(createOrderCard("Order Schedule", order.schedule));
  }

  function renderOrderDetails(order) {
    activeSharedRecord = null;
    activeBackendOrder = null;
    activeBackendBooking = null;
    orderStatusUpdater.hidden = false;
    bookingStatusUpdater.hidden = true;
    modalTitle.textContent = `Order ${order.id}`;
    modalSubtitle.textContent = `${order.customer} · ${order.type}`;
    productionStatusSelect.value = order.productionStatus;
    statusFeedback.textContent = "";
    details.replaceChildren();

    if (order.flow === "customized") renderCustomCake(order);
    else if (order.flow === "package") renderPackage(order);
    else if (order.flow === "menu") renderMenuOrder(order);
    else throw new RangeError(`Unknown website order flow: ${order.flow}`);
  }

  function closeOrderDetails() {
    if (!modal.classList.contains("show")) return;
    modal.classList.remove("show");
    if (activeTrigger && activeTrigger.isConnected) activeTrigger.focus();
    activeTrigger = null;
    activeOrder = null;
    activeSharedRecord = null;
    activeBackendOrder = null;
    activeBackendBooking = null;
    orderStatusUpdater.hidden = false;
    bookingStatusUpdater.hidden = true;
  }

  function renderBackendOrderDetails(order) {
    activeBackendOrder = order;
    activeBackendBooking = null;
    activeSharedRecord = null;
    activeOrder = null;
    orderStatusUpdater.hidden = false;
    bookingStatusUpdater.hidden = true;
    const orderNum = order.orderNumber || `#ORD-${order.id}`;
    const customerName = order.customer?.name || "Customer";
    const orderTypeLabel = order.orderType || order.channel || "Website Order";
    modalTitle.textContent = `Order ${orderNum}`;
    modalSubtitle.textContent = `${customerName} · ${orderTypeLabel}`;
    const currentProdStatus = productionStatuses.find(
      s => s.value.toLowerCase() === String(order.productionStatus || order.status || "Preparing").toLowerCase()
    )?.value || "Preparing";
    productionStatusSelect.value = currentProdStatus;
    const orderQuoteInput = document.getElementById("orderQuotePrice");
    if (orderQuoteInput) {
      const amt = Number(order.totalAmount || 0);
      orderQuoteInput.value = Number.isFinite(amt) && amt > 0 ? String(amt) : "";
    }
    statusFeedback.textContent = "";
    details.replaceChildren();

    details.append(createOrderCard("Order Summary", [
      { label: "Order #", value: orderNum },
      { label: "Reference #", value: order.referenceNumber || "Not provided" },
      { label: "Branch", value: order.branch?.name || `Branch #${order.branchId}` },
      { label: "Channel", value: order.channel || "web" },
      { label: "Order Type", value: orderTypeLabel },
      { label: "Production Status", value: order.productionStatus || order.status || "Preparing" },
      { label: "Payment Method", value: order.paymentMethod || "Not provided" },
      { label: "Payment Status", value: order.paymentStatus || "pending" }
    ]));

    details.append(createOrderCard("Customer Information", [
      { label: "Full Name", value: customerName },
      { label: "Email", value: order.customer?.email || "Not provided" },
      { label: "Phone", value: order.customer?.phone || "Not provided" }
    ]));

    const items = Array.isArray(order.items) ? order.items : [];
    if (items.length) {
      const itemFields = items.map((item, idx) => {
        const name = item.product?.name || (item.customCakeRequest ? `Custom Cake (${item.customCakeRequest.occasion})` : `Item #${idx + 1}`);
        const customText = typeof item.customizations === "string" && !item.customizations.trim().startsWith("{")
          ? ` · ${item.customizations}`
          : "";
        return {
          label: name,
          value: `${formatMoney(item.subtotal)}${customText}`
        };
      });
      details.append(createOrderCard("Order Items", itemFields));

      const customItem = items.find(i => i.customCakeRequest)?.customCakeRequest;
      if (customItem) {
        const stepNotesText = customItem.stepNotes && typeof customItem.stepNotes === "object"
          ? Object.entries(customItem.stepNotes).map(([k, v]) => `${k}: ${v}`).join(" | ")
          : "";
        details.append(createOrderCard("Custom Cake Details", [
          { label: "Occasion", value: customItem.occasion },
          { label: "Theme & Color", value: customItem.theme },
          { label: "Structure", value: customItem.structureType || "Tier" },
          ...(customItem.layers ? [{ label: "Layers", value: customItem.layers }] : []),
          ...(customItem.tiers ? [{ label: "Tiers", value: customItem.tiers }] : []),
          { label: "Size / Dimensions", value: customItem.size },
          { label: "Flavor", value: customItem.flavor },
          { label: "Base Frosting", value: customItem.baseFrosting || customItem.frosting || "Standard" },
          { label: "Outer Finish", value: customItem.outerFinish || "Standard" },
          { label: "Add-ons", value: customItem.addOns || "None" },
          { label: "Total Base Pricing", value: formatMoney(customItem.selectionBasePrice) },
          { label: "Fulfillment Fee", value: formatMoney(customItem.fulfillmentFee) },
          { label: "Dedication", value: customItem.dedication || "None" },
          ...(stepNotesText ? [{ label: "Step Notes", value: stepNotesText }] : []),
          { label: "Notes", value: customItem.notes || "None" }
        ]));

        const refImgs = Array.isArray(customItem.referenceImages) ? customItem.referenceImages : [];
        if (refImgs.length) {
          const refCard = document.createElement("section");
          refCard.className = "storefront-order-card storefront-order-custom-preview";
          const refHeading = document.createElement("h3");
          refHeading.textContent = "Customer Reference Images";
          const refGallery = document.createElement("div");
          refGallery.className = "storefront-order-reference-gallery";
          refImgs.forEach((img, idx) => {
            const src = img.imageUrl || (img.id ? `/api/v1/admin/custom-cake-reference-images/${img.id}/image` : "");
            if (!src) return;
            const imgEl = document.createElement("img");
            imgEl.src = src;
            imgEl.alt = img.fileName || `Reference image ${idx + 1}`;
            imgEl.loading = "lazy";
            imgEl.addEventListener("error", () => imgEl.remove(), { once: true });
            refGallery.append(imgEl);
          });
          if (refGallery.childElementCount) {
            refCard.append(refHeading, refGallery);
            details.append(refCard);
          }
        }
      }
    }

    if (order.retouches) {
      const retouchEntries = typeof order.retouches === "object"
        ? Object.entries(order.retouches).map(([label, value]) => ({ label, value: String(value) }))
        : [{ label: "Retouches", value: String(order.retouches) }];
      if (retouchEntries.length) details.append(createOrderCard("Cake Retouches", retouchEntries));
    }

    details.append(createOrderCard("Recipient & Fulfillment", [
      { label: "Ordering for someone else?", value: order.isForSomeoneElse ? "Yes" : "No" },
      { label: "Recipient Name", value: order.recipientName || "Not provided" },
      { label: "Recipient Phone", value: order.recipientPhone || "Not provided" },
      { label: "Recipient Address", value: order.recipientAddress || "Not provided" },
      { label: "Gift Message", value: order.giftMessage || "Not provided" },
      { label: "Fulfillment", value: order.isPickup ? "Pickup" : "Delivery" },
      { label: "Delivery Address", value: [order.deliveryAddress, order.deliveryCity, order.deliveryPostalCode].filter(Boolean).join(", ") || "Not provided" },
      { label: "Requested Date", value: formatDateValue(order.deliveryDate) },
      { label: "Requested Time", value: order.deliveryTime || "Not provided" }
    ]));

    details.append(createOrderCard("Pricing & Notes", [
      { label: "Subtotal", value: formatMoney(order.subtotal) },
      { label: "Discount", value: formatMoney(order.discountAmount) },
      { label: "Tax", value: formatMoney(order.taxAmount) },
      { label: "Total Amount", value: formatMoney(order.totalAmount) },
      { label: "Special Instructions", value: order.specialInstructions || "None" },
      { label: "Additional Information", value: order.additionalInformation || "None" },
      { label: "Created", value: formatDateValue(order.createdAt) }
    ]));
  }

  function renderBackendBookingDetails(booking) {
    activeBackendBooking = booking;
    activeBackendOrder = null;
    activeSharedRecord = null;
    activeOrder = null;
    orderStatusUpdater.hidden = true;
    bookingStatusUpdater.hidden = false;
    const bookingNum = booking.bookingNumber || booking.id;
    const pkgTitle = booking.packageTitle || booking.menu?.packageTitle || booking.eventType || "Package / Event";
    modalTitle.textContent = `Booking ${bookingNum}`;
    modalSubtitle.textContent = `${booking.clientName || "Customer"} · ${pkgTitle}`;
    bookingStatusSelect.value = bookingStatuses.includes(booking.bookingStatus) ? booking.bookingStatus : "Booking Requested";
    const quoteInput = document.getElementById("bookingQuotePrice");
    if (quoteInput) quoteInput.value = booking.confirmedPrice != null ? String(booking.confirmedPrice) : (booking.total != null ? String(booking.total) : "");
    bookingStatusFeedback.textContent = "";
    details.replaceChildren();

    details.append(createOrderCard("Complete Booking Details", [
      { label: "Booking #", value: bookingNum },
      { label: "Reference #", value: booking.referenceNumber || "Not provided" },
      { label: "Branch", value: booking.branch?.name || (booking.branchId ? `Branch #${booking.branchId}` : "Unassigned") },
      { label: "Customer", value: booking.clientName || booking.customer?.name || "Not provided" },
      { label: "Email", value: booking.email || booking.customer?.email || "Not provided" },
      { label: "Phone", value: booking.phone || booking.customer?.phone || "Not provided" },
      { label: "Package / Event", value: pkgTitle },
      { label: "Package ID", value: booking.packageId || booking.menu?.packageId || "Not provided" },
      { label: "Event Type", value: booking.eventType || "Not provided" },
      { label: "Venue", value: booking.venue || "Not provided" },
      { label: "Pax", value: booking.guestCount != null ? String(booking.guestCount) : (booking.menu?.priceOption?.label || "Not provided") },
      { label: "Requested Date", value: formatDateValue(booking.eventDate) },
      { label: "Requested Time", value: booking.eventTime || "Not provided" },
      { label: "Fulfillment", value: booking.fulfillmentMethod || "Not provided" },
      { label: "Delivery Address", value: booking.deliveryAddress || "Not provided" },
      { label: "Booking Status", value: booking.bookingStatus || booking.status || "Booking Requested" },
      { label: "Payment Status", value: booking.paymentStatus || "unpaid" },
      { label: "Payment Method", value: booking.paymentMethod || "Not provided" },
      { label: "Price Status", value: booking.priceStatus || "Not provided" },
      { label: "Confirmed Price", value: booking.confirmedPrice != null ? formatMoney(booking.confirmedPrice) : "To be confirmed" },
      { label: "Total", value: formatMoney(booking.total) },
      { label: "Deposit", value: formatMoney(booking.deposit) },
      { label: "Recipient", value: [booking.recipientName, booking.recipientContact, booking.recipientAddress].filter(Boolean).join(" · ") || "Self" },
      { label: "Gift Message", value: booking.giftMessage || "Not provided" },
      { label: "Additional Information", value: booking.additionalInformation || "Not provided" },
      { label: "Notes", value: booking.notes || "Not provided" },
      { label: "Included Items", value: booking.inclusions ? JSON.stringify(booking.inclusions) : (booking.menu ? JSON.stringify(booking.menu) : "Not provided") },
      { label: "Unselected Items", value: booking.unselectedInclusions ? JSON.stringify(booking.unselectedInclusions) : "None" },
      { label: "Created", value: formatDateValue(booking.createdAt) }
    ]));
  }

  function renderSampleOrderRow(order) {
    const row = document.createElement('tr');
    row.dataset.websiteOrderId = order.id;
    [order.id, order.customer, 'Cabangan Branch', order.type, order.amount, 'Pending'].forEach((value, index) => {
      const cell = document.createElement('td');
      cell.textContent = value;
      if (index === 0) cell.className = 'strong';
      row.append(cell);
    });
    const statusCell = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = `badge ${getStatusStyle(order.productionStatus)}`;
    badge.dataset.productionStatus = '';
    badge.textContent = order.productionStatus;
    statusCell.appendChild(badge);
    row.appendChild(statusCell);
    const actionCell = document.createElement('td');
    const button = document.createElement('button');
    button.className = 'btn btn-outline btn-sm';
    button.type = 'button';
    button.dataset.viewWebsiteOrder = order.id;
    button.textContent = 'View';
    actionCell.appendChild(button);
    row.appendChild(actionCell);
    return row;
  }

  function renderBackendTables() {
    const webOrders = backendOrders.filter(o => o.channel !== "pos" && o.orderType !== "pos");
    const posOrders = backendOrders.filter(o => o.channel === "pos" || o.orderType === "pos");

    if (!webOrders.length) {
      rows.innerHTML = '<tr><td colspan="8">No booked cake orders found.</td></tr>';
    } else {
      rows.replaceChildren(...webOrders.map(order => {
        const row = document.createElement("tr");
        row.dataset.backendOrderId = String(order.id);
        const orderNum = order.orderNumber || `#ORD-${order.id}`;
        const customerName = order.customer?.name || "Customer";
        const branchName = order.branch?.name || `Branch #${order.branchId}`;
        const typeLabel = order.orderType || order.channel || "Order";
        const prodStatus = order.productionStatus || order.status || "Preparing";
        [orderNum, customerName, branchName, typeLabel, formatMoney(order.totalAmount), order.paymentStatus || "pending"].forEach((val, idx) => {
          const cell = document.createElement("td");
          cell.textContent = val;
          if (idx === 0) cell.className = "strong";
          row.append(cell);
        });
        const statusCell = document.createElement("td");
        const badge = document.createElement("span");
        badge.className = `badge ${getStatusStyle(prodStatus)}`;
        badge.dataset.productionStatus = "";
        badge.textContent = prodStatus;
        statusCell.append(badge);
        row.append(statusCell);
        const actionCell = document.createElement("td");
        const btn = document.createElement("button");
        btn.className = "btn btn-outline btn-sm";
        btn.type = "button";
        btn.dataset.viewBackendOrder = String(order.id);
        btn.textContent = "View / Update";
        actionCell.append(btn);
        row.append(actionCell);
        return row;
      }));
    }

    if (!backendBookings.length) {
      bookingRows.innerHTML = '<tr><td colspan="9">No booked package orders have been submitted.</td></tr>';
    } else {
      bookingRows.replaceChildren(...backendBookings.map(booking => {
        const row = document.createElement("tr");
        row.dataset.backendBookingId = String(booking.id);
        const bookingNum = booking.bookingNumber || booking.id;
        const pkgTitle = booking.packageTitle || booking.menu?.packageTitle || booking.eventType || "Package";
        const reqFor = [formatDateValue(booking.eventDate), booking.eventTime].filter(v => v && v !== "Not provided").join(" ");
        const bStatus = booking.bookingStatus || booking.status || "Booking Requested";
        [
          bookingNum,
          booking.clientName || booking.customer?.name || "Customer",
          booking.branch?.name || (booking.branchId ? `Branch #${booking.branchId}` : "Unassigned"),
          pkgTitle,
          reqFor || "Not provided",
          formatMoney(booking.confirmedPrice ?? booking.total),
          booking.paymentStatus || "unpaid"
        ].forEach((val, idx) => {
          const cell = document.createElement("td");
          cell.textContent = val;
          if (idx === 0) cell.className = "strong";
          row.append(cell);
        });
        const statusCell = document.createElement("td");
        const badge = document.createElement("span");
        badge.className = `badge ${bStatus === "Cancelled" ? "badge-red" : bStatus === "Confirmed" || bStatus === "Completed" ? "badge-teal" : "badge-amber"}`;
        badge.textContent = bStatus;
        statusCell.append(badge);
        row.append(statusCell);
        const actionCell = document.createElement("td");
        const btn = document.createElement("button");
        btn.className = "btn btn-outline btn-sm";
        btn.type = "button";
        btn.dataset.viewBackendBooking = String(booking.id);
        btn.textContent = "View / Update";
        actionCell.append(btn);
        row.append(actionCell);
        return row;
      }));
    }

    if (posOrderRows) {
      if (!posOrders.length) {
        posOrderRows.innerHTML = '<tr><td colspan="5" class="muted">No POS orders recorded yet.</td></tr>';
      } else {
        posOrderRows.replaceChildren(...posOrders.map(order => {
          const row = document.createElement("tr");
          [
            order.orderNumber || `#POS-${order.id}`,
            order.customer?.name || "Walk-in Guest",
            order.branch?.name || `Branch #${order.branchId}`,
            formatMoney(order.totalAmount)
          ].forEach((val, idx) => {
            const cell = document.createElement("td");
            cell.textContent = val;
            if (idx === 0) cell.className = "strong";
            row.append(cell);
          });
          const statusCell = document.createElement("td");
          const badge = document.createElement("span");
          badge.className = "badge badge-teal";
          badge.textContent = order.paymentStatus === "completed" ? "Paid / Completed" : String(order.status || "Pending");
          statusCell.append(badge);
          row.append(statusCell);
          return row;
        }));
      }
    }
  }

  function renderSharedBooking(record) {
    activeBackendOrder = null;
    activeBackendBooking = null;
    activeSharedRecord = record;
    details.replaceChildren();
    modalTitle.textContent = `Booking ${record.orderNumber}`;
    modalSubtitle.textContent = `${record.customerName || 'Customer'} · ${record.title}`;
    orderStatusUpdater.hidden = true;
    bookingStatusUpdater.hidden = false;
    bookingStatusSelect.value = record.bookingStatus || 'Booking Requested';
    bookingStatusFeedback.textContent = '';
    statusFeedback.textContent = '';
    const fields = [
      ['Order number', record.orderNumber], ['Reference', record.referenceNumber],
      ['Branch', record.branchName], ['Customer', record.customerName], ['Email', record.customerEmail], ['Phone', record.customerPhone],
      ['Package / event', record.title], ['Package ID', record.packageId], ['Pax', record.pax],
      ['Selected items', JSON.stringify(record.items || [])], ['Included items', JSON.stringify(record.inclusions || [])],
      ['Unselected items', JSON.stringify(record.unselectedInclusions || [])], ['Booking status', record.bookingStatus],
      ['Payment status', record.paymentStatus], ['Payment method', record.paymentMethod], ['Price status', record.priceStatus],
      ['Confirmed price', record.confirmedPrice], ['Total', record.total], ['Requested date', record.deliveryDate],
      ['Requested time', record.deliveryTime], ['Fulfillment', record.fulfillment], ['Delivery address', record.deliveryAddress],
      ['Recipient', [record.recipientName, record.recipientContact, record.recipientAddress].filter(Boolean).join(' · ')],
      ['Additional information', record.additionalInformation], ['Gift message', record.giftMessage], ['Notes', record.notes], ['Created', record.createdAt]
    ];
    details.append(createOrderCard('Complete Booking Details', fields.map(([label, value]) => ({ label, value: value || 'Not provided' }))));
    if (record.packageOffering?.image) {
      const image = document.createElement('img');
      image.className = 'shared-order-image';
      image.alt = record.title || 'Package image';
      image.src = new URL(record.packageOffering.image, assetBase).href;
      details.append(image);
    }
  }

  function renderSharedOrders() {
    const records = sharedDatabase.list('orders').filter(record => record.recordSource === 'branch-admin' && record.recordType !== 'booking' && !record.bookingOnly);
    rows.replaceChildren(...records.map(record => {
      const order = {
        id: record.orderNumber || record.id,
        customer: record.customerName || 'Customer',
        type: record.type || record.title || 'Order',
        amount: record.total || record.orderTotal || record.amount || 'Price to be confirmed',
        productionStatus: record.productionStatus || 'Preparing'
      };
      const row = document.createElement('tr');
      row.dataset.websiteOrderId = order.id;
      row.dataset.sharedOrderId = record.id;
      [order.id, order.customer, order.type, order.amount].forEach((value, index) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        if (index === 0) cell.className = 'strong';
        row.append(cell);
      });
      const statusCell = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `badge ${productionStatuses.find(item => item.value === order.productionStatus)?.badgeClass || 'badge-blue'}`;
      badge.dataset.productionStatus = '';
      badge.textContent = order.productionStatus;
      statusCell.appendChild(badge);
      row.appendChild(statusCell);
      const action = document.createElement('td');
      const view = document.createElement('button');
      view.className = 'btn btn-outline btn-sm';
      view.type = 'button';
      view.dataset.viewSharedOrder = record.id;
      view.textContent = 'View';
      action.appendChild(view);
      row.appendChild(action);
      return row;
    }));
    if (!records.length) rows.replaceChildren(...websiteOrders.map(order => {
      const row = document.createElement('tr');
      row.dataset.websiteOrderId = order.id;
      [order.id, order.customer, order.type, order.amount].forEach((value, index) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        if (index === 0) cell.className = 'strong';
        row.appendChild(cell);
      });
      const statusCell = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `badge ${getStatusStyle(order.productionStatus)}`;
      badge.dataset.productionStatus = '';
      badge.textContent = order.productionStatus;
      statusCell.appendChild(badge);
      row.appendChild(statusCell);
      const actionCell = document.createElement('td');
      const button = document.createElement('button');
      button.className = 'btn btn-outline btn-sm';
      button.type = 'button';
      button.dataset.viewWebsiteOrder = order.id;
      button.textContent = 'View';
      actionCell.appendChild(button);
      row.appendChild(actionCell);
      return row;
    }));
  }

  function renderSharedOrderDetails(record) {
    activeSharedRecord = record;
    activeOrder = record;
    modalTitle.textContent = `Order ${record.orderNumber}`;
    modalSubtitle.textContent = `${record.customerName || 'Customer'} · ${record.title || record.type}`;
    productionStatusSelect.value = productionStatuses.some(status => status.value === record.productionStatus) ? record.productionStatus : 'Preparing';
    statusFeedback.textContent = '';
    bookingStatusUpdater.hidden = true;
    details.replaceChildren(createOrderCard('Complete Order Details', Object.entries(record).filter(([, value]) => value !== undefined && value !== null && value !== '').map(([label, value]) => ({ label, value: typeof value === 'object' ? JSON.stringify(value, null, 2) : value }))));
  }

  function renderSharedBookings() {
    const records = sharedDatabase.list('orders').filter(record => record.recordSource === 'branch-admin' && (record.recordType === 'booking' || record.bookingOnly));
    bookingRows.replaceChildren();
    if (!records.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 9;
      cell.textContent = 'No branch bookings have been submitted.';
      row.appendChild(cell);
      bookingRows.appendChild(row);
      return;
    }
    records.forEach(record => {
      const row = document.createElement('tr');
      row.dataset.sharedBookingId = record.id;
      const values = [record.orderNumber, record.customerName, record.branchName, record.title, record.requestedFor, record.confirmedPrice || record.total, record.paymentStatus];
      values.forEach(value => {
        const cell = document.createElement('td');
        cell.textContent = value || 'Not provided';
        row.appendChild(cell);
      });
      const statusCell = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `badge ${record.bookingStatus === 'Cancelled' ? 'badge-red' : record.bookingStatus === 'Confirmed' ? 'badge-teal' : 'badge-amber'}`;
      badge.textContent = record.bookingStatus || 'Booking Requested';
      statusCell.appendChild(badge);
      row.appendChild(statusCell);
      const actionCell = document.createElement('td');
      const button = document.createElement('button');
      button.className = 'btn btn-outline btn-sm';
      button.type = 'button';
      button.textContent = 'View / Update';
      button.dataset.viewSharedBooking = record.id;
      actionCell.appendChild(button);
      row.appendChild(actionCell);
      bookingRows.appendChild(row);
    });
  }

  function renderSharedOrders() {
    const records = sharedDatabase.list('orders').filter(record => record.recordType !== 'booking' && !record.bookingOnly);
    if (!records.length) {
      rows.replaceChildren(...websiteOrders.map(renderSampleOrderRow));
      return;
    }
    rows.replaceChildren(...records.map(record => {
      const row = document.createElement('tr');
      row.dataset.sharedOrderId = record.id;
      row.dataset.websiteOrderId = record.orderNumber || record.id;
      const values = [record.orderNumber || record.id, record.customerName || 'Customer', record.branchName || 'Unassigned', record.type || record.title || 'Order', record.total || record.orderTotal || record.amount || 'Price to be confirmed', record.paymentStatus || 'Not provided'];
      values.forEach((value, index) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        if (index === 0) cell.className = 'strong';
        row.appendChild(cell);
      });
      const statusCell = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `badge ${getStatusStyle(record.productionStatus || 'Preparing')}`;
      badge.dataset.productionStatus = '';
      badge.textContent = record.productionStatus || 'Preparing';
      statusCell.appendChild(badge);
      row.appendChild(statusCell);
      const actionCell = document.createElement('td');
      const button = document.createElement('button');
      button.className = 'btn btn-outline btn-sm';
      button.type = 'button';
      button.dataset.viewSharedOrder = record.id;
      button.textContent = 'View';
      actionCell.appendChild(button);
      row.appendChild(actionCell);
      return row;
    }));
  }

  function updateOrderAndBookingKpis() {
    const cakeOrdersList = backendOrders.filter(
      o => String(o.channel || '').toLowerCase() !== 'pos' && String(o.orderType || '').toLowerCase() !== 'pos'
    );
    const completedCakeCount = cakeOrdersList.filter(o => {
      const st = String(o.status || '').trim().toLowerCase();
      const prodSt = String(o.productionStatus || '').trim().toLowerCase();
      return st === 'completed' || prodSt === 'completed';
    }).length;
    const pendingPackageCount = backendBookings.filter(b => {
      const st = String(b.status || '').trim().toLowerCase();
      const bSt = String(b.bookingStatus || '').trim().toLowerCase();
      return !['completed', 'cancelled'].includes(st) && !['completed', 'cancelled'].includes(bSt);
    }).length;
    if (kpiPendingPackageOrders) kpiPendingPackageOrders.textContent = String(pendingPackageCount);
    if (kpiCakeOrders) kpiCakeOrders.textContent = String(cakeOrdersList.length);
    if (kpiCompletedCakeOrders) kpiCompletedCakeOrders.textContent = String(completedCakeCount);
    if (kpiPackageOrders) kpiPackageOrders.textContent = String(backendBookings.length);
  }

  async function loadFromBackend() {
    try {
      const response = await fetch("/api/v1/admin/orders-and-bookings", { credentials: "include" });
      if (!response.ok) throw new Error('Could not load orders and bookings.');
      const payload = await response.json();
      usingBackendData = true;
      backendOrders = Array.isArray(payload.orders) ? payload.orders : [];
      backendBookings = Array.isArray(payload.bookings) ? payload.bookings : [];
      updateOrderAndBookingKpis();
      renderBackendTables();
    } catch (error) {
      usingBackendData = false;
      const errText = String(error.message || 'Could not load records.').replace(/[<>&]/g, '');
      rows.innerHTML = `<tr><td colspan="8" role="alert" style="color:#a61d24;text-align:center;padding:18px;">Error loading orders: ${errText}</td></tr>`;
      if (bookingRows) {
        bookingRows.innerHTML = `<tr><td colspan="9" role="alert" style="color:#a61d24;text-align:center;padding:18px;">Error loading bookings: ${errText}</td></tr>`;
      }
      if (posOrderRows) {
        posOrderRows.innerHTML = `<tr><td colspan="5" role="alert" style="color:#a61d24;text-align:center;padding:18px;">Error loading POS orders: ${errText}</td></tr>`;
      }
    }
  }

  rows.addEventListener('click', event => {
    const backendButton = event.target.closest('[data-view-backend-order]');
    if (backendButton) {
      const order = backendOrders.find(item => String(item.id) === backendButton.dataset.viewBackendOrder);
      if (!order) return;
      activeTrigger = backendButton;
      renderBackendOrderDetails(order);
      modal.classList.add('show');
      productionStatusSelect.focus();
      return;
    }
    const sharedButton = event.target.closest('[data-view-shared-order]');
    if (sharedButton && sharedDatabase) {
      activeTrigger = sharedButton;
      activeOrder = null;
      activeSharedRecord = sharedDatabase.get('orders', sharedButton.dataset.viewSharedOrder);
      if (!activeSharedRecord) return;
      renderSharedOrderDetails(activeSharedRecord);
      modal.classList.add('show');
      productionStatusSelect.focus();
      return;
    }
    const trigger = event.target.closest('[data-view-website-order]');
    if (!trigger) return;
    const order = websiteOrders.find(item => item.id === trigger.dataset.viewWebsiteOrder);
    if (!order) return;
    activeTrigger = trigger;
    activeOrder = order;
    activeSharedRecord = null;
    renderOrderDetails(order);
    modal.classList.add('show');
    productionStatusSelect.focus();
  });

  bookingRows.addEventListener('click', event => {
    const backendButton = event.target.closest('[data-view-backend-booking]');
    if (backendButton) {
      const booking = backendBookings.find(item => String(item.id) === backendButton.dataset.viewBackendBooking);
      if (!booking) return;
      activeTrigger = backendButton;
      renderBackendBookingDetails(booking);
      modal.classList.add('show');
      bookingStatusSelect.focus();
      return;
    }
    const button = event.target.closest('[data-view-shared-booking]');
    if (!button || !sharedDatabase) return;
    activeTrigger = button;
    activeOrder = null;
    activeSharedRecord = sharedDatabase.get('orders', button.dataset.viewSharedBooking);
    if (!activeSharedRecord) return;
    renderSharedBooking(activeSharedRecord);
    modal.classList.add('show');
    bookingStatusSelect.focus();
  });

  const sendOrderQuoteBtn = document.getElementById("sendOrderQuoteBtn");
  if (sendOrderQuoteBtn) {
    sendOrderQuoteBtn.addEventListener("click", async () => {
      if (!activeBackendOrder) return;
      const quoteInput = document.getElementById("orderQuotePrice");
      const amount = Number(quoteInput?.value);
      if (!Number.isFinite(amount) || amount <= 0) {
        statusFeedback.textContent = "Enter a valid price amount greater than 0.";
        quoteInput?.focus();
        return;
      }
      sendOrderQuoteBtn.disabled = true;
      try {
        const csrfToken = await fetchCsrfToken();
        const response = await fetch(`/api/v1/admin/orders/${encodeURIComponent(activeBackendOrder.id)}/confirm`, {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken
          },
          body: JSON.stringify({ totalAmount: amount })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Could not confirm order price.");
        const updated = payload.item || activeBackendOrder;
        await loadFromBackend();
        if (modal.classList.contains('show')) {
          renderBackendOrderDetails(updated);
          statusFeedback.textContent = payload.emailSent
            ? `Confirmed at ${formatMoney(amount)} and emailed customer. They can now pay in Profile.`
            : `Confirmed at ${formatMoney(amount)}. Customer can now choose a payment method and pay in Profile.`;
        }
      } catch (error) {
        statusFeedback.textContent = error.message || "Could not confirm order price.";
      } finally {
        sendOrderQuoteBtn.disabled = false;
      }
    });
  }

  const sendBookingQuoteBtn = document.getElementById("sendBookingQuoteBtn");
  if (sendBookingQuoteBtn) {
    sendBookingQuoteBtn.addEventListener("click", async () => {
      if (!activeBackendBooking) return;
      const quoteInput = document.getElementById("bookingQuotePrice");
      const amount = Number(quoteInput?.value);
      if (!Number.isFinite(amount) || amount <= 0) {
        bookingStatusFeedback.textContent = "Enter a valid quote amount greater than 0.";
        quoteInput?.focus();
        return;
      }
      sendBookingQuoteBtn.disabled = true;
      try {
        const csrfToken = await fetchCsrfToken();
        const response = await fetch(`/api/v1/admin/catering-bookings/${encodeURIComponent(activeBackendBooking.id)}`, {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken
          },
          body: JSON.stringify({
            confirmedPrice: amount,
            total: amount,
            priceStatus: "confirmed",
            status: "confirmed",
            bookingStatus: "Confirmed"
          })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Could not send quote.");
        const updated = payload.item || activeBackendBooking;
        await loadFromBackend();
        if (modal.classList.contains('show')) {
          renderBackendBookingDetails(updated);
          bookingStatusFeedback.textContent = payload.emailSent
            ? `Quote of ${formatMoney(amount)} confirmed and emailed to customer. They can now pay in Profile.`
            : `Quote of ${formatMoney(amount)} sent. Customer can now choose a payment method and pay in Profile.`;
        }
      } catch (error) {
        bookingStatusFeedback.textContent = error.message || "Could not send quote.";
      } finally {
        sendBookingQuoteBtn.disabled = false;
      }
    });
  }

  updateBookingStatusButton.addEventListener('click', async () => {
    if (activeBackendBooking) {
      if (updateBookingStatusButton.disabled) return;
      updateBookingStatusButton.disabled = true;
      try {
        const csrfToken = await fetchCsrfToken();
        const nextStatus = bookingStatusSelect.value;
        const response = await fetch(`/api/v1/admin/bookings/${encodeURIComponent(activeBackendBooking.id)}/status`, {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken
          },
          body: JSON.stringify({ bookingStatus: nextStatus })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Could not update booking status.");
        const updated = payload.item;
        await loadFromBackend();
        if (modal.classList.contains('show')) {
          renderBackendBookingDetails(updated);
          bookingStatusFeedback.textContent = `Booking status updated to ${nextStatus}.`;
        }
      } catch (error) {
        bookingStatusFeedback.textContent = error.message || "Could not update booking status.";
      } finally {
        updateBookingStatusButton.disabled = false;
      }
      return;
    }
    if (!activeSharedRecord || !sharedDatabase) return;
    try {
      const nextStatus = bookingStatusSelect.value;
      const nextState = nextStatus === 'Cancelled' ? 'cancelled-preview' : nextStatus === 'Confirmed' ? 'confirmed-preview' : `${nextStatus.toLowerCase().replace(/\\s+/g, '-')}-preview`;
      activeSharedRecord = sharedDatabase.updateOrder(activeSharedRecord.id, { bookingStatus: nextStatus, status: nextState, productionStatus: nextStatus });
      renderSharedBookings();
      renderSharedBooking(activeSharedRecord);
      bookingStatusFeedback.textContent = `Booking status updated to ${bookingStatusSelect.value}.`;
    } catch (error) {
      bookingStatusFeedback.textContent = error.message;
    }
  });

  updateProductionStatusButton.addEventListener('click', async () => {
    const status = productionStatuses.find(item => item.value === productionStatusSelect.value);
    if (!status) return;
    if (activeBackendOrder) {
      if (updateProductionStatusButton.disabled) return;
      updateProductionStatusButton.disabled = true;
      try {
        const csrfToken = await fetchCsrfToken();
        const response = await fetch(`/api/v1/admin/orders/${encodeURIComponent(activeBackendOrder.id)}/status`, {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": csrfToken
          },
          body: JSON.stringify({ productionStatus: status.value })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Could not update order status.");
        const updated = payload.item;
        await loadFromBackend();
        if (modal.classList.contains('show')) {
          renderBackendOrderDetails(updated);
          statusFeedback.textContent = `Production status updated to ${status.value}.`;
        }
      } catch (error) {
        statusFeedback.textContent = error.message || "Could not update order status.";
      } finally {
        updateProductionStatusButton.disabled = false;
      }
      return;
    }
    if (activeSharedRecord?.recordType === 'order' && sharedDatabase) {
      activeSharedRecord = sharedDatabase.updateOrder(activeSharedRecord.id, { productionStatus: status.value });
      renderSharedOrders();
      renderSharedOrderDetails(activeSharedRecord);
      statusFeedback.textContent = `Production status updated to ${status.value}.`;
      return;
    }
    if (!activeOrder) throw new Error("A website order must be open before updating its production status.");
    const row = [...rows.querySelectorAll("tr")]
      .find(item => item.dataset.websiteOrderId === activeOrder.id);
    const statusBadge = row?.querySelector("[data-production-status]");
    if (!statusBadge) throw new Error(`The production status cell for ${activeOrder.id} is missing.`);

    activeOrder.productionStatus = status.value;
    statusBadge.className = `badge ${status.badgeClass}`;
    statusBadge.textContent = status.value;
    statusFeedback.textContent = `Production status updated to ${status.value}.`;
  });

  function renderBranchBookings() {
    if (usingBackendData || !sharedDatabase) return;
    renderSharedOrders();
    renderSharedBookings();
  }
  window.refreshOwnerOrderManagement = loadFromBackend;
  loadFromBackend();
  if (sharedDatabase) {
    window.addEventListener(sharedDatabase.eventName, renderBranchBookings);
    window.addEventListener('storage', event => {
      if (event.key === sharedDatabase.key) renderBranchBookings();
    });
  }
  closeButtons.forEach(button => button.addEventListener("click", closeOrderDetails));
  modal.addEventListener("click", event => {
    if (event.target === modal) closeOrderDetails();
  });
  document.addEventListener("keydown", event => {
    if (!modal.classList.contains("show")) return;
    if (event.key === "Escape") {
      closeOrderDetails();
      return;
    }
    if (event.key !== "Tab") return;

    const focusableElements = [...modal.querySelectorAll(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )].filter(element => !element.hidden && element.getClientRects().length > 0);
    if (focusableElements.length === 0) return;
    const first = focusableElements[0];
    const last = focusableElements[focusableElements.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
})();

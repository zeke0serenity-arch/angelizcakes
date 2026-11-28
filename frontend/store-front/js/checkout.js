"use strict";

window.initializeCheckoutFragment = function initializeCheckoutFragment(root, product, imageUrl, options = {}) {
  if (!(root instanceof HTMLElement)) throw new TypeError("The checkout fragment is missing.");
  if (!product || typeof product.id !== "string" || typeof product.name !== "string") {
    throw new TypeError("The selected product is missing checkout information.");
  }
  if (typeof imageUrl !== "string" || !imageUrl) {
    throw new TypeError("The selected product image is missing.");
  }
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new TypeError("Checkout options must be an object.");
  }
  if (options.onPlaceOrder && typeof options.onPlaceOrder !== "function") {
    throw new TypeError("The checkout order callback must be a function.");
  }

  const form = root.querySelector("[data-checkout-form]");
  const productImage = root.querySelector("[data-checkout-image]");
  const deliveryAddressField = root.querySelector("[data-delivery-address-field]");
  const pickupLocationField = root.querySelector("[data-pickup-location-field]");
  const deliveryAddress = root.querySelector("#deliveryAddress");
  const recipientToggle = root.querySelector("#forSomeoneElse");
  const recipientToggleGroup = root.querySelector("[data-recipient-toggle-group]");
  const recipientFields = root.querySelector("[data-recipient-fields]");
  const productName = root.querySelector("[data-checkout-name]");
  const productPrice = root.querySelector("[data-checkout-price]");
  const placeOrderButton = root.querySelector(".checkout-submit-button");
  const checkoutToolbar = root.querySelector(".checkout-toolbar");
  const pageTitle = root.querySelector(".checkout-page-title");
  const receipt = root.querySelector("[data-order-receipt]");
  const receiptTitle = root.querySelector("#receiptTitle");
  const receiptOrder = root.querySelector("[data-receipt-order]");
  const receiptReference = root.querySelector("[data-receipt-reference]");
  const receiptDate = root.querySelector("[data-receipt-date]");
  const receiptMethod = root.querySelector("[data-receipt-method]");
  const receiptPrice = root.querySelector("[data-receipt-price]");
  const retouchesTitle = root.querySelector("#retouchesTitle");
  const shippingTotal = root.querySelector("[data-checkout-shipping]");
  const orderTotal = root.querySelector("[data-checkout-total]");
  const priceNote = root.querySelector("[data-checkout-price-note]");
  if (
    !form || !productImage || !deliveryAddressField || !pickupLocationField
    || !deliveryAddress || !recipientToggle || !recipientToggleGroup || !recipientFields
    || !form.elements.recipientName || !form.elements.recipientContact || !form.elements.recipientAddress
    || !productName || !productPrice || !retouchesTitle || !shippingTotal
    || !orderTotal || !priceNote || !form.elements.customerName
    || !form.elements.customerEmail || !form.elements.customerPhone
    || !form.elements.deliveryDate || !form.elements.deliveryTime || !form.elements.fulfillment
    || !placeOrderButton || !checkoutToolbar || !pageTitle || !receipt || !receiptTitle
    || !receiptOrder || !receiptReference || !receiptDate || !receiptMethod || !receiptPrice
  ) {
    throw new TypeError("The checkout form is missing required fields.");
  }

  const priceMatch = String(product.price || "").match(/[\d,]+(?:\.\d{1,2})?/);
  const priceValue = priceMatch ? Number(priceMatch[0].replace(/,/g, "")) : Number.NaN;
  const hasPrice = Number.isFinite(priceValue) && priceValue >= 0;
  const isValidEmail = value => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
  const isValidPhone = value => /^09[0-9]{9}$/.test(value);
  const formatPrice = amount => `${window.angelizCurrencySymbol || "₱"}${amount.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

  productImage.src = imageUrl;
  productImage.alt = product.name;
  productName.textContent = product.name;
  productPrice.textContent = product.price || "To be confirmed";
  const cakeCategories = new Set([
    "cakes", "wedding", "birthday", "debut", "anniversary",
    "baptism", "monthly milestone", "house blessing", "gender reveal cakes"
  ]);
  const isCakeProduct = cakeCategories.has(String(product.category || "").toLowerCase()) || /cake/i.test(String(product.category || product.name || ""));
  retouchesTitle.textContent = isCakeProduct ? "Cake Retouches" : "Special Requests";
  root.querySelectorAll(".cake-only").forEach(field => {
    field.hidden = !isCakeProduct;
  });

  const primaryBranch = (Array.isArray(window.storefrontData?.locations) && window.storefrontData.locations[0])
    || window.storefrontData?.location
    || null;
  const pickupNameEl = pickupLocationField.querySelector("[data-pickup-branch-name], strong");
  const pickupAddrEl = pickupLocationField.querySelector("[data-pickup-branch-address], span");
  if (pickupNameEl && primaryBranch?.name) pickupNameEl.textContent = primaryBranch.name;
  if (pickupAddrEl && (primaryBranch?.address || primaryBranch?.description)) {
    pickupAddrEl.textContent = primaryBranch.address || primaryBranch.description;
  }

  let activeShippingQuote = null;
  const deliveryShippingCtrl = window.angelizAttachDeliveryAutocomplete?.(deliveryAddress, {
    getIsDelivery: () => form.elements.fulfillment.value !== "pickup",
    onQuote: quote => {
      activeShippingQuote = quote;
      renderShippingAndTotal();
    }
  });

  function applyCustomerAutofill(profileData) {
    if (!profileData || typeof profileData !== "object") return;
    if (!form.elements.customerName.value.trim() && profileData.fullName) {
      form.elements.customerName.value = profileData.fullName;
    }
    if (!form.elements.customerEmail.value.trim() && profileData.email) {
      form.elements.customerEmail.value = profileData.email;
    }
    if (!form.elements.customerPhone.value.trim() && profileData.phone) {
      form.elements.customerPhone.value = profileData.phone;
    }
    if (!deliveryAddress.value.trim() && profileData.address) {
      deliveryAddress.value = profileData.address;
      if (form.elements.fulfillment.value !== "pickup") {
        deliveryShippingCtrl?.refresh?.();
      }
    }
    updateCustomerContactValidity();
  }

  document.addEventListener("storefront:auth-changed", () => {
    if (!root.isConnected) return;
    updateFulfillment();
    window.angelizLoadCustomerAutofill?.(true).then(applyCustomerAutofill).catch(() => {});
  });

  const authCustomer = window.angelizAuthenticatedCustomer;
  const savedProfile = readSavedProfile();
  applyCustomerAutofill({
    fullName: authCustomer?.name || savedProfile.fullName || "",
    email: authCustomer?.email || savedProfile.email || "",
    phone: authCustomer?.phone || savedProfile.phone || "",
    address: [authCustomer?.address, authCustomer?.city, authCustomer?.postalCode].filter(Boolean).join(", ") || savedProfile.address || ""
  });
  window.angelizLoadCustomerAutofill?.().then(applyCustomerAutofill).catch(() => {});

  const localDate = new Date();
  const timezoneOffset = localDate.getTimezoneOffset() * 60000;
  form.elements.deliveryDate.min = new Date(localDate.getTime() - timezoneOffset).toISOString().slice(0, 10);
  placeOrderButton.addEventListener("click", async () => {
    placeOrderButton.disabled = true;
    await deliveryShippingCtrl?.ensureQuoted?.();
    if (!form.reportValidity()) {
      placeOrderButton.disabled = false;
      return;
    }
    const placedAt = new Date();
    const fulfillmentMethod = form.elements.fulfillment.value === "pickup" ? "Pickup" : "Delivery";
    const shippingSummaryNote = deliveryShippingCtrl?.getSummaryNote?.() || "";
    const extraInfoRaw = form.elements.additionalInformation.value.trim();
    const combinedAdditionalInfo = [extraInfoRaw, shippingSummaryNote].filter(Boolean).join(" | ");
    try {
      const placement = await options.onPlaceOrder?.({
        product,
        customerName: form.elements.customerName.value.trim(),
        customerEmail: form.elements.customerEmail.value.trim(),
        customerPhone: form.elements.customerPhone.value.trim(),
        cakeAge: form.elements.cakeAge.value.trim(),
        dedicationName: form.elements.dedicationName.value.trim(),
        cakeCharacter: form.elements.cakeCharacter.value.trim(),
        itemSpecifications: form.elements.itemSpecifications.value.trim(),
        forSomeoneElse: Boolean(recipientToggle.checked),
        recipientName: recipientToggle.checked ? form.elements.recipientName.value.trim() : "",
        recipientContact: recipientToggle.checked ? form.elements.recipientContact.value.trim() : "",
        recipientAddress: recipientToggle.checked ? form.elements.recipientAddress.value.trim() : "",
        giftMessage: recipientToggle.checked ? form.elements.giftMessage.value.trim() : "",
        deliveryDate: form.elements.deliveryDate.value,
        deliveryTime: form.elements.deliveryTime.value,
        fulfillment: form.elements.fulfillment.value,
        deliveryAddress: deliveryAddress.value.trim(),
        paymentMethod: "",
        orderTotal: orderTotal.textContent.trim(),
        additionalInformation: combinedAdditionalInfo
      });
      receiptOrder.textContent = placement?.orderNumber || "Pending confirmation";
      receiptReference.textContent = placement?.referenceNumber || "Pending confirmation";
      receiptDate.textContent = new Intl.DateTimeFormat("en-PH", {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(placedAt);
      receiptMethod.textContent = `${fulfillmentMethod} · Pay in Profile after owner confirmation`;
      receiptPrice.textContent = orderTotal.textContent.trim();
      checkoutToolbar.hidden = true;
      pageTitle.hidden = true;
      form.hidden = true;
      receipt.hidden = false;
      root.setAttribute("aria-labelledby", "receiptTitle");
      receiptTitle.focus({ preventScroll: true });
      receiptTitle.scrollIntoView({ behavior: "instant", block: "center" });
    } catch (error) {
      console.error("Could not save order to the database.", error);
      placeOrderButton.disabled = false;
      const errText = error?.message || "Order could not be saved. Please try again.";
      root.querySelectorAll("[data-checkout-price-note]").forEach(el => {
        el.textContent = errText;
      });
    }
  });
  form.addEventListener("submit", event => event.preventDefault());

  function renderShippingAndTotal() {
    const isPickup = form.elements.fulfillment.value === "pickup";
    if (isPickup) {
      shippingTotal.textContent = "₱0.00 (Branch Pick-up)";
      orderTotal.textContent = !hasPrice ? "To be confirmed" : formatPrice(priceValue);
      return;
    }
    if (activeShippingQuote && activeShippingQuote.inRange) {
      const fee = Number(activeShippingQuote.shippingFee || 0);
      const km = Number(activeShippingQuote.distanceKm || 0).toFixed(2);
      shippingTotal.textContent = `${formatPrice(fee)} (${km} km)`;
      orderTotal.textContent = !hasPrice ? "To be confirmed" : formatPrice(priceValue + fee);
    } else if (activeShippingQuote && activeShippingQuote.inRange === false) {
      shippingTotal.textContent = "Out of delivery range";
      orderTotal.textContent = !hasPrice ? "To be confirmed" : formatPrice(priceValue);
    } else {
      shippingTotal.textContent = "₱29/km (enter address)";
      orderTotal.textContent = !hasPrice ? "To be confirmed" : formatPrice(priceValue);
    }
  }

  function updateFulfillment() {
    const isPickup = form.elements.fulfillment.value === "pickup";
    deliveryAddressField.hidden = isPickup;
    pickupLocationField.hidden = !isPickup;
    deliveryAddress.required = !isPickup;
    if (isPickup) {
      activeShippingQuote = null;
      deliveryShippingCtrl?.clear?.();
    } else {
      deliveryShippingCtrl?.refresh?.();
    }
    renderShippingAndTotal();
    priceNote.textContent =
      "Estimated total only — the bakery will confirm your final price and notify you by email once your quote is ready to pay in your Profile.";
  }

  function updateRecipientDetails() {
    const isForSomeoneElse = recipientToggle.checked;
    recipientToggleGroup.dataset.value = isForSomeoneElse ? "yes" : "no";
    recipientFields.hidden = !isForSomeoneElse;
    form.elements.recipientName.required = isForSomeoneElse;
    form.elements.recipientContact.required = isForSomeoneElse;
    form.elements.recipientAddress.required = isForSomeoneElse;
    updateRecipientContactValidity();
  }

  function updateRecipientContactValidity() {
    setFormatValidity(
      form.elements.recipientContact,
      value => isValidEmail(value) || isValidPhone(value),
      "Enter a valid email address or an 11-digit Philippine mobile number starting with 09."
    );
  }

  function updateCustomerContactValidity() {
    setFormatValidity(form.elements.customerEmail, isValidEmail, "Enter a valid email address.");
    setFormatValidity(
      form.elements.customerPhone,
      isValidPhone,
      "Enter an 11-digit Philippine mobile number starting with 09."
    );
  }

  function setFormatValidity(input, isValid, message) {
    if (!input.required) {
      input.setCustomValidity("");
      return;
    }

    const value = input.value.trim();
    if (!value) {
      input.setCustomValidity(input.value ? message : "");
      return;
    }
    input.setCustomValidity(isValid(value) ? "" : message);
  }

  recipientToggle.addEventListener("change", updateRecipientDetails);
  form.elements.recipientContact.addEventListener("input", updateRecipientContactValidity);
  form.elements.customerEmail.addEventListener("input", updateCustomerContactValidity);
  form.elements.customerPhone.addEventListener("input", updateCustomerContactValidity);
  form.querySelectorAll('input[name="fulfillment"]').forEach(input => {
    input.addEventListener("change", updateFulfillment);
  });
  updateFulfillment();
  updateRecipientDetails();
};

function readSavedProfile() {
  let profile = {};
  let session = {};

  try {
    const saved = JSON.parse(localStorage.getItem("angeliz_customer_profile") || "{}");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
      throw new TypeError("The saved customer profile must be an object.");
    }
    profile = saved;
  } catch (error) {
    console.error("Could not read the saved customer profile.", error);
  }

  try {
    const savedSession = JSON.parse(localStorage.getItem("angeliz_customer_session") || "{}");
    if (savedSession && typeof savedSession === "object" && !Array.isArray(savedSession)) {
      session = savedSession;
    }
  } catch (error) {
    console.error("Could not read the customer session.", error);
  }

  return {
    fullName: typeof profile.fullName === "string" ? profile.fullName : "",
    email: typeof profile.email === "string" ? profile.email : typeof session.email === "string" ? session.email : "",
    phone: typeof profile.phone === "string" ? profile.phone : "",
    address: typeof profile.address === "string" ? profile.address : ""
  };
}

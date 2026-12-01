"use strict";

// Step definitions — options & pricing are loaded from the bakery catalog (window.storefrontData.customizationOptions).
const customizationSamples = [
  {
    stepNum: 1,
    field: "Occasion",
    stepKey: "occasion",
    title: "What's the occasion?",
    optionalInput: {
      label: "Custom occasion or extra detail (optional)",
      placeholder: "e.g., 50th Golden Anniversary, Baby Shower, Baptism…"
    }
  },
  {
    stepNum: 2,
    field: "Theme & Color",
    stepKey: "theme",
    title: "Pick your theme & color",
    optionalInput: {
      label: "Custom theme, color palette, or motif (optional)",
      placeholder: "e.g., Blush pink & sage green with gold accents…"
    }
  },
  {
    stepNum: 3,
    field: "Cake Structure",
    stepKey: "structure",
    title: "Choose your cake structure",
    staticOptions: [
      {
        label: "Layer",
        description: "Single-body cake built with stacked cake layers sharing the same width."
      },
      {
        label: "Tier",
        description: "Multi-level stacked cake where each tier can have its own height and width."
      }
    ]
  },
  {
    stepNum: 4,
    field: "Layers / Tiers",
    stepKey: "structure_size",
    title: "Choose your cake layers or tiers",
    dynamicStructureSizes: true,
    priced: true,
    optionalInput: {
      label: "Custom size or structure note (optional)",
      placeholder: "e.g., Heart-shaped cake, extra tall base, specific proportions…"
    }
  },
  {
    stepNum: 5,
    field: "Flavor",
    stepKey: "flavor",
    title: "Pick your flavor",
    priced: true,
    optionalInput: {
      label: "Custom flavor or filling request (optional)",
      placeholder: "e.g., Less sweet, strawberry compote filling, dark chocolate ganache…"
    }
  },
  {
    stepNum: 6,
    field: "Base Frosting",
    stepKey: "base_frosting",
    fallbackStepKeys: ["frosting"],
    title: "Choose your base frosting",
    priced: true,
    optionalInput: {
      label: "Custom base frosting note (optional)",
      placeholder: "e.g., Light buttercream coat, Swiss meringue, cream cheese…"
    }
  },
  {
    stepNum: 7,
    field: "Outer Finish",
    stepKey: "outer_finish",
    title: "Choose your outer finish",
    priced: true,
    optionalInput: {
      label: "Custom outer finish note (optional)",
      placeholder: "e.g., Smooth matte, watercolor ombre, textured palette knife, drip…"
    }
  },
  {
    stepNum: 8,
    field: "Add-ons",
    stepKey: "add_ons",
    title: "Choose add-ons (optional)",
    priced: true,
    multiSelect: true,
    skippable: true,
    optionalInput: {
      label: "Custom add-on request (optional)",
      placeholder: "e.g., Custom acrylic topper, fresh flowers, macarons, edible print…"
    }
  },
  {
    stepNum: 9,
    field: "Personalize & Schedule",
    title: "Personalize & schedule",
    form: true,
    fields: [
      {
        name: "dedication",
        label: "Cake dedication text (optional)",
        type: "textarea",
        placeholder: "e.g., Happy 18th Birthday, Maria! 💗",
        maxLength: 120,
        rows: 1,
        wide: true
      },
      {
        name: "customerName",
        label: "Your full name *",
        type: "text",
        placeholder: "Juan Dela Cruz",
        required: true,
        gridSpan: 2
      },
      { name: "email", label: "Email *", type: "email", placeholder: "you@example.com", required: true, gridSpan: 2 },
      {
        name: "contactNumber",
        label: "Phone *",
        type: "tel",
        placeholder: "09XXXXXXXXX",
        inputMode: "numeric",
        pattern: "09[0-9]{9}",
        title: "Enter an 11-digit Philippine mobile number starting with 09.",
        maxLength: 11,
        gridSpan: 2,
        required: true
      },
      {
        type: "recipient-toggle",
        label: "Ordering for someone else?",
        fields: [
          { name: "recipientName", label: "Recipient name *", type: "text", required: true, maxLength: 120 },
          {
            name: "recipientContact",
            label: "Recipient email or phone *",
            type: "text",
            placeholder: "Email or 09XXXXXXXXX",
            required: true,
            maxLength: 254
          },
          {
            name: "recipientAddress",
            label: "Recipient address *",
            type: "text",
            required: true,
            maxLength: 250
          },
          { name: "giftMessage", label: "Gift message (optional)", type: "textarea", maxLength: 500, rows: 2 }
        ]
      },
      { name: "dateNeeded", label: "Preferred date *", type: "date", required: true, gridSpan: 2 },
      { name: "timeNeeded", label: "Preferred time *", type: "time", required: true, gridSpan: 2 },
      {
        type: "fulfillment",
        label: "Delivery or pickup *",
        options: [
          { value: "delivery", label: "Delivery" },
          { value: "pickup", label: "Pick up" }
        ],
        gridSpan: 3
      },
      {
        name: "deliveryAddress",
        label: "Delivery address *",
        type: "text",
        placeholder: "House/building, street, barangay, city",
        required: true,
        conditional: "delivery",
        gridSpan: 3
      },
      {
        type: "pickup-location",
        label: "Pickup location",
        gridSpan: 3
      },
      {
        name: "referenceImages",
        label: "Insert image for reference (optional)",
        type: "file",
        accept: "image/jpeg,image/png,image/webp",
        multiple: true,
        wide: true
      },
      {
        name: "notes",
        label: "Extra notes for our bakers (optional)",
        type: "textarea",
        placeholder: "Reference images, allergy concerns, texture preferences…",
        rows: 2,
        maxLength: 1000,
        wide: true
      }
    ]
  }
];

window.initializeCustomizationWizard = function initializeCustomizationWizard(root, options = {}) {
  if (!(root instanceof HTMLElement)) throw new TypeError("The customization wizard root is missing.");
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new TypeError("Customization wizard options must be an object.");
  }
  if (options.onPlaceOrder && typeof options.onPlaceOrder !== "function") {
    throw new TypeError("The custom cake order callback must be a function.");
  }

  const stepper = root.querySelector("[data-wizard-stepper]");
  const stage = root.querySelector("[data-wizard-content]");
  const summary = root.querySelector("[data-wizard-summary]");
  const toolbar = root.querySelector(".customization-wizard-toolbar");
  const pageHeader = root.querySelector(".customization-wizard-header");
  if (!stepper || !stage || !summary || !toolbar || !pageHeader) {
    throw new TypeError("The customization wizard is missing a required container.");
  }

  const dbCustomizationOptions = Array.isArray(options.customizationOptions)
    ? options.customizationOptions
    : Array.isArray(window.storefrontData?.customizationOptions)
      ? window.storefrontData.customizationOptions
      : [];

  function getOptionLabel(opt) {
    return String(opt?.displayName || opt?.value || opt?.name || "").trim();
  }

  function getOptionPrice(opt) {
    return Number(opt?.price ?? opt?.priceModifier ?? 0);
  }

  function getDbOptionsByKeys(keys) {
    const normalizedKeys = keys
      .map(k => String(k || "").trim().toLowerCase())
      .filter(Boolean);
    for (const key of normalizedKeys) {
      const exact = dbCustomizationOptions
        .filter(opt => {
          if (!opt || opt.isActive === false) return false;
          const optField = String(opt.field || "").trim().toLowerCase();
          return optField === key;
        })
        .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));
      if (exact.length) return exact;
    }
    for (const key of normalizedKeys) {
      const loose = dbCustomizationOptions
        .filter(opt => {
          if (!opt || opt.isActive === false) return false;
          const optField = String(opt.field || "").trim().toLowerCase();
          const optStepStr = String(opt.step || "").trim().toLowerCase();
          return optField.includes(key) || optStepStr.includes(key);
        })
        .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));
      if (loose.length) return loose;
    }
    return [];
  }

  function getStructureMode() {
    return String(selections[2] || "").trim().toLowerCase() === "layer" ? "layer" : "tier";
  }

  function getEffectiveStepKey(step) {
    if (step.dynamicStructureSizes) {
      return getStructureMode() === "layer" ? "layers" : "tiers";
    }
    return step.stepKey || "";
  }

  function getEffectiveStepFieldLabel(step) {
    if (step.dynamicStructureSizes) {
      return getStructureMode() === "layer" ? "Layers" : "Tiers";
    }
    return step.field;
  }

  function getEffectiveStepTitle(step) {
    if (step.dynamicStructureSizes) {
      return getStructureMode() === "layer" ? "How many cake layers?" : "How many cake tiers?";
    }
    return step.title;
  }

  function getDbOptionsForStep(step) {
    if (!step || step.form || step.staticOptions) return [];
    const primaryKey = getEffectiveStepKey(step);
    const fallbackKeys = Array.isArray(step.fallbackStepKeys) ? step.fallbackStepKeys : [];
    return getDbOptionsByKeys([primaryKey, ...fallbackKeys]);
  }

  function getTierInchRates() {
    const allSizeOpts = [
      ...getDbOptionsByKeys(["tiers"]),
      ...getDbOptionsByKeys(["layers"])
    ];
    const hOpt = allSizeOpts.find(o => /per inch height/i.test(getOptionLabel(o)));
    const wOpt = allSizeOpts.find(o => /per inch width/i.test(getOptionLabel(o)));
    return {
      heightRate: getOptionPrice(hOpt),
      widthRate: getOptionPrice(wOpt)
    };
  }

  function calcLiveTierSizeCost() {
    if (letBakeryDecideTierSizes) return 0;
    const { heightRate, widthRate } = getTierInchRates();
    const isLayerMode = getStructureMode() === "layer";
    if (isLayerMode) {
      const totalHeight = tierDimensions.reduce((sum, dim) => {
        const h = Number(dim.height || 0);
        return sum + (Number.isFinite(h) && h > 0 ? h : 0);
      }, 0);
      const sharedW = Number(tierDimensions[0]?.width || 0);
      const widthCost = Number.isFinite(sharedW) && sharedW > 0 ? sharedW * widthRate : 0;
      return totalHeight * heightRate + widthCost;
    }
    return tierDimensions.reduce((sum, dim) => {
      const h = Number(dim.height || 0);
      const w = Number(dim.width || 0);
      return sum + (Number.isFinite(h) && h > 0 ? h * heightRate : 0) + (Number.isFinite(w) && w > 0 ? w * widthRate : 0);
    }, 0);
  }

  function syncTierDimensionsCount(sizeLabel) {
    const match = /(\d+)/.exec(String(sizeLabel || ""));
    const count = match ? Math.max(1, Math.min(6, Number(match[1]))) : 1;
    const sharedWidth = tierDimensions[0]?.width || "";
    while (tierDimensions.length < count) {
      tierDimensions.push({
        height: "",
        width: getStructureMode() === "layer" ? sharedWidth : ""
      });
    }
    if (tierDimensions.length > count) tierDimensions.length = count;
    if (getStructureMode() === "layer") {
      tierDimensions.forEach(dim => {
        dim.width = sharedWidth;
      });
    }
  }

  const formatCurrency = amt => `${window.angelizCurrencySymbol || "₱"}${Number(amt || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const selections = new Array(customizationSamples.length).fill(null);
  const stepCustomInputs = new Array(customizationSamples.length).fill("");
  const tierDimensions = [
    { height: "", width: "" }
  ];
  const authCustomer = window.angelizAuthenticatedCustomer;
  const finalDetails = {
    dedication: "",
    customerName: authCustomer?.name || "",
    contactNumber: authCustomer?.phone || "",
    email: authCustomer?.email || "",
    recipientName: "",
    recipientContact: "",
    recipientAddress: "",
    giftMessage: "",
    dateNeeded: "",
    timeNeeded: "",
    fulfillment: "delivery",
    deliveryAddress: [authCustomer?.address, authCustomer?.city, authCustomer?.postalCode].filter(Boolean).join(", "),
    paymentMethod: "",
    notes: ""
  };

  function applyCustomizationAutofill(profileData) {
    if (!profileData || typeof profileData !== "object") return;
    if (!finalDetails.customerName && profileData.fullName) finalDetails.customerName = profileData.fullName;
    if (!finalDetails.email && profileData.email) finalDetails.email = profileData.email;
    if (!finalDetails.contactNumber && profileData.phone) finalDetails.contactNumber = profileData.phone;
    if (!finalDetails.deliveryAddress && profileData.address) finalDetails.deliveryAddress = profileData.address;
    const syncInput = (name, val) => {
      if (!val) return;
      const el = root.querySelector(`[name="${name}"]`);
      if (el && !el.value.trim()) el.value = val;
    };
    syncInput("customerName", finalDetails.customerName);
    syncInput("email", finalDetails.email);
    syncInput("contactNumber", finalDetails.contactNumber);
    syncInput("deliveryAddress", finalDetails.deliveryAddress);
    if (finalDetails.fulfillment === "delivery") {
      const addrEl = root.querySelector('[name="deliveryAddress"]');
      if (addrEl && addrEl.value.trim()) {
        addrEl.__sfShippingController?.refresh?.();
      }
    }
  }
  window.angelizLoadCustomerAutofill?.().then(applyCustomizationAutofill).catch(() => {});
  document.addEventListener("storefront:auth-changed", () => {
    if (!root.isConnected) return;
    window.angelizLoadCustomerAutofill?.(true).then(applyCustomizationAutofill).catch(() => {});
  });

  const isValidEmail = value => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
  const isValidPhone = value => /^09[0-9]{9}$/.test(value);
  let isForSomeoneElse = false;
  let useCakePreviewAsReference = false;
  let selectedReferenceImages = [];
  let finalStepStatus;
  let deliveryAddressControl;
  let pickupLocationField;
  let letBakeryDecideTierSizes = false;
  let currentStep = 0;

  const stepIndicators = customizationSamples.map((step, index) => {
    const indicator = document.createElement("li");
    indicator.textContent = String(index + 1);
    indicator.setAttribute("aria-label", `Step ${index + 1}: ${step.field}`);
    stepper.append(indicator);
    return indicator;
  });

  function makeButton(label, primary = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `customization-wizard-action${primary ? " is-primary" : ""}`;
    button.textContent = label;
    return button;
  }

  function hasStepSelection(stepIndex) {
    const step = customizationSamples[stepIndex];
    if (!step) return false;
    if (step.form || step.skippable) return true;
    const sel = selections[stepIndex];
    const hasSel = Array.isArray(sel) ? sel.length > 0 : Boolean(sel);
    if (step.optionalInput) {
      return hasSel || Boolean(String(stepCustomInputs[stepIndex] || "").trim());
    }
    return hasSel;
  }

  function formatStepDisplayValue(stepIndex, fallback = "Standard") {
    const step = customizationSamples[stepIndex];
    const sel = selections[stepIndex];
    const customNote = String(stepCustomInputs[stepIndex] || "").trim();
    const selText = Array.isArray(sel) ? sel.join(", ") : String(sel || "").trim();
    if (selText && customNote) return `${selText} (${customNote})`;
    if (selText) return selText;
    if (customNote) return customNote;
    return step?.skippable ? "None (Skipped)" : fallback;
  }

  function formatStructureDimensionsText() {
    const isLayerMode = getStructureMode() === "layer";
    if (letBakeryDecideTierSizes) return "Baker decides sizes";
    if (isLayerMode) {
      const sharedW = String(tierDimensions[0]?.width || "").trim();
      const heights = tierDimensions
        .map((dim, idx) => (dim.height ? `Layer ${idx + 1}: H ${dim.height}in` : ""))
        .filter(Boolean);
      const parts = [];
      if (sharedW) parts.push(`Shared width ${sharedW}in`);
      if (heights.length) parts.push(heights.join("; "));
      return parts.join(" · ");
    }
    return tierDimensions
      .map((dim, idx) => {
        const dims = [];
        if (dim.height) dims.push(`H ${dim.height}in`);
        if (dim.width) dims.push(`W ${dim.width}in`);
        return dims.length ? `Tier ${idx + 1}: ${dims.join(" x ")}` : "";
      })
      .filter(Boolean)
      .join("; ");
  }

  function renderReferenceImages(container) {
    container.replaceChildren();
    selectedReferenceImages.forEach(({ file, url }, index) => {
      const figure = document.createElement("figure");
      figure.className = "customization-wizard-reference-image";
      const image = document.createElement("img");
      image.src = url;
      image.alt = `Reference image ${index + 1}: ${file.name}`;
      const caption = document.createElement("figcaption");
      caption.textContent = file.name;
      figure.append(image, caption);
      container.append(figure);
    });
  }

  function revokeReferenceImageUrls() {
    selectedReferenceImages.forEach(({ url }) => URL.revokeObjectURL(url));
    selectedReferenceImages = [];
  }

  function releaseReferenceImagesOnViewChange(event) {
    if (event.detail?.view === "customization-wizard") return;
    revokeReferenceImageUrls();
    document.removeEventListener("storefront:view-changed", releaseReferenceImagesOnViewChange);
  }

  document.addEventListener("storefront:view-changed", releaseReferenceImagesOnViewChange);

  function setFinalStepStatus(message, invalidField) {
    finalStepStatus.textContent = message;
    if (invalidField) invalidField.focus();
  }

  function validateFinalDetails() {
    const finalStep = customizationSamples[customizationSamples.length - 1];
    const requiredFields = finalStep.fields.flatMap(field => {
      if (field.type === "recipient-toggle") {
        return isForSomeoneElse ? field.fields.filter(recipientField => recipientField.required) : [];
      }
      if (!field.name || !field.required || (field.conditional && field.conditional !== finalDetails.fulfillment)) {
        return [];
      }
      return [field];
    });
    for (const field of requiredFields) {
      const value = finalDetails[field.name];
      if (!value.trim()) {
        const input = stage.querySelector(`[name="${field.name}"]`);
        setFinalStepStatus(`Please complete ${field.label.replace(" *", "").toLowerCase()}.`, input);
        return false;
      }
    }

    Object.keys(finalDetails).forEach(key => {
      finalDetails[key] = finalDetails[key].trim();
    });

    if (!isValidEmail(finalDetails.email)) {
      setFinalStepStatus("Please enter a valid email address.", stage.querySelector('[name="email"]'));
      return false;
    }

    if (!isValidPhone(finalDetails.contactNumber)) {
      setFinalStepStatus(
        "Enter an 11-digit Philippine mobile number starting with 09.",
        stage.querySelector('[name="contactNumber"]')
      );
      return false;
    }

    if (
      isForSomeoneElse
      && !isValidEmail(finalDetails.recipientContact)
      && !isValidPhone(finalDetails.recipientContact)
    ) {
      setFinalStepStatus(
        "Enter a valid recipient email address or an 11-digit Philippine mobile number starting with 09.",
        stage.querySelector('[name="recipientContact"]')
      );
      return false;
    }

    const dateInput = stage.querySelector('[name="dateNeeded"]');
    if (finalDetails.dateNeeded < dateInput.min) {
      setFinalStepStatus("Please choose today or a future date.", dateInput);
      return false;
    }

    if (finalDetails.fulfillment === "delivery" && deliveryAddressControl && !deliveryAddressControl.checkValidity()) {
      setFinalStepStatus(
        deliveryAddressControl.validationMessage || "Please enter a valid in-range delivery address (Sorsogon City Centro to Tiwi Centro).",
        deliveryAddressControl
      );
      return false;
    }

    setFinalStepStatus("");
    return true;
  }

  function resetFinalDetails() {
    Object.keys(finalDetails).forEach(key => {
      finalDetails[key] = ({
        paymentMethod: "Cash on delivery / pickup",
        fulfillment: "delivery"
      })[key] || "";
    });
    isForSomeoneElse = false;
    deliveryAddressControl = undefined;
    pickupLocationField = undefined;
    revokeReferenceImageUrls();
  }

  function renderEditableField(detail, container, disabled = false, required = detail.required) {
    const field = document.createElement("div");
    field.className = "customization-wizard-detail";
    if (detail.wide) field.classList.add("is-wide");
    else if (detail.gridSpan) field.classList.add(`is-span-${detail.gridSpan}`);

    const fieldId = `customization-${detail.name}`;
    const label = document.createElement("label");
    label.htmlFor = fieldId;
    label.textContent = detail.label;
    let value;

    if (detail.type === "select") {
      value = document.createElement("select");
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Select an option…";
      value.append(placeholder);
      detail.options.forEach(optionText => {
        const option = document.createElement("option");
        option.textContent = optionText;
        option.value = optionText;
        value.append(option);
      });
      value.value = finalDetails[detail.name];
    } else if (detail.type === "file") {
      value = document.createElement("input");
      value.type = "file";
      value.accept = detail.accept;
      value.multiple = detail.multiple;
    } else if (detail.type === "textarea") {
      value = document.createElement("textarea");
      if (detail.placeholder) value.placeholder = detail.placeholder;
      if (detail.maxLength) value.maxLength = detail.maxLength;
      if (detail.rows) value.rows = detail.rows;
      value.value = finalDetails[detail.name];
    } else {
      value = document.createElement("input");
      value.type = detail.type;
      if (detail.placeholder) value.placeholder = detail.placeholder;
      if (detail.inputMode) value.inputMode = detail.inputMode;
      if (detail.pattern) value.pattern = detail.pattern;
      if (detail.title) value.title = detail.title;
      if (detail.maxLength) value.maxLength = detail.maxLength;
      value.value = finalDetails[detail.name];
      if (detail.type === "date") {
        const today = new Date();
        value.min = [
          today.getFullYear(),
          String(today.getMonth() + 1).padStart(2, "0"),
          String(today.getDate()).padStart(2, "0")
        ].join("-");
      }
    }

    value.className = "customization-wizard-detail-value";
    value.id = fieldId;
    value.name = detail.name;
    value.required = Boolean(required);
    value.disabled = disabled;
    field.append(label, value);
    if (detail.name === "deliveryAddress") {
      window.angelizAttachDeliveryAutocomplete?.(value, {
        getIsDelivery: () => finalDetails.fulfillment === "delivery"
      });
    }

    if (detail.type === "file") {
      const referencePreview = document.createElement("div");
      referencePreview.className = "customization-wizard-detail-preview";
      referencePreview.setAttribute("aria-live", "polite");
      renderReferenceImages(referencePreview);
      field.append(referencePreview);
      value.addEventListener("change", () => {
        const files = [...value.files];
        const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
        if (files.length > 3) {
          value.value = "";
          revokeReferenceImageUrls();
          renderReferenceImages(referencePreview);
          setFinalStepStatus("Choose up to 3 reference images.");
          return;
        }
        if (files.some(file => !allowedTypes.has(file.type) || file.size > 512 * 1024)) {
          value.value = "";
          revokeReferenceImageUrls();
          renderReferenceImages(referencePreview);
          setFinalStepStatus("Use JPG, PNG, or WebP images up to 512 KB each.");
          return;
        }
        revokeReferenceImageUrls();
        selectedReferenceImages = files.map(file => ({ file, url: URL.createObjectURL(file) }));
        renderReferenceImages(referencePreview);
        setFinalStepStatus("");
      });
    } else {
      const updateValue = () => {
        finalDetails[detail.name] = value.value;
        if (finalStepStatus.textContent) setFinalStepStatus("");
      };
      value.addEventListener("input", updateValue);
      value.addEventListener("change", updateValue);
    }

    container.append(field);
    return { field, value };
  }

  function renderRecipientToggle(detail, container) {
    const group = document.createElement("div");
    group.className = "customization-wizard-recipient-toggle is-wide";
    group.dataset.value = isForSomeoneElse ? "yes" : "no";

    const copy = document.createElement("div");
    copy.className = "customization-wizard-recipient-copy";
    const title = document.createElement("span");
    title.className = "customization-wizard-recipient-title";
    title.textContent = detail.label;
    copy.append(title);

    const toggleLabel = document.createElement("label");
    toggleLabel.className = "customization-wizard-recipient-switch";
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.id = "customization-recipient-toggle";
    toggle.checked = isForSomeoneElse;
    toggle.setAttribute("role", "switch");
    toggle.setAttribute("aria-label", "Order for someone else");
    toggle.setAttribute("aria-controls", "customization-recipient-fields");
    const track = document.createElement("span");
    track.className = "customization-wizard-recipient-switch-track";
    track.setAttribute("aria-hidden", "true");
    const thumb = document.createElement("span");
    track.append(thumb);
    toggleLabel.append(toggle, track);

    const toggleOptions = document.createElement("div");
    toggleOptions.className = "customization-wizard-recipient-switch-options";
    const noLabel = document.createElement("button");
    noLabel.type = "button";
    noLabel.className = "customization-wizard-recipient-option";
    noLabel.textContent = "No";
    noLabel.dataset.recipientNo = "";
    const yesLabel = document.createElement("button");
    yesLabel.type = "button";
    yesLabel.className = "customization-wizard-recipient-option";
    yesLabel.textContent = "Yes";
    yesLabel.dataset.recipientYes = "";
    noLabel.setAttribute("aria-pressed", String(!isForSomeoneElse));
    yesLabel.setAttribute("aria-pressed", String(isForSomeoneElse));
    toggle.setAttribute("aria-expanded", String(isForSomeoneElse));
    toggleOptions.append(noLabel, toggleLabel, yesLabel);

    const recipientFields = document.createElement("div");
    recipientFields.className = "customization-wizard-recipient-fields";
    recipientFields.id = "customization-recipient-fields";
    recipientFields.hidden = !isForSomeoneElse;
    const recipientControls = detail.fields.map(field => (
      renderEditableField(field, recipientFields, !isForSomeoneElse, isForSomeoneElse && field.required).value
    ));

    function setRecipientMode(enabled) {
      isForSomeoneElse = enabled;
      toggle.checked = enabled;
      group.dataset.value = isForSomeoneElse ? "yes" : "no";
      recipientFields.hidden = !isForSomeoneElse;
      toggle.setAttribute("aria-expanded", String(isForSomeoneElse));
      recipientControls.forEach((control, index) => {
        control.disabled = !isForSomeoneElse;
        control.required = isForSomeoneElse && detail.fields[index].required;
      });
      noLabel.setAttribute("aria-pressed", String(!isForSomeoneElse));
      yesLabel.setAttribute("aria-pressed", String(isForSomeoneElse));
      if (finalStepStatus.textContent) setFinalStepStatus("");
    }

    noLabel.addEventListener("click", () => setRecipientMode(false));
    yesLabel.addEventListener("click", () => setRecipientMode(true));
    toggle.addEventListener("change", () => setRecipientMode(toggle.checked));

    group.append(copy, toggleOptions, recipientFields);
    container.append(group);
  }

  function updateFulfillmentDisplay() {
    const isDelivery = finalDetails.fulfillment === "delivery";
    if (deliveryAddressControl) {
      deliveryAddressControl.closest(".customization-wizard-detail").hidden = !isDelivery;
      deliveryAddressControl.disabled = !isDelivery;
      deliveryAddressControl.required = isDelivery;
      if (isDelivery) {
        deliveryAddressControl.__sfShippingController?.refresh?.();
      } else {
        deliveryAddressControl.__sfShippingController?.clear?.();
      }
    }
    if (pickupLocationField) pickupLocationField.hidden = isDelivery;
  }

  function renderFulfillmentChoices(detail, container) {
    const fieldset = document.createElement("fieldset");
    fieldset.className = `customization-wizard-fulfillment is-span-${detail.gridSpan || 6}`;
    const legend = document.createElement("legend");
    legend.textContent = detail.label;
    fieldset.append(legend);

    detail.options.forEach(option => {
      const label = document.createElement("label");
      label.className = "customization-wizard-fulfillment-choice";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "fulfillment";
      input.value = option.value;
      input.checked = finalDetails.fulfillment === option.value;
      const text = document.createElement("span");
      text.textContent = option.label;
      input.addEventListener("change", () => {
        if (!input.checked) return;
        finalDetails.fulfillment = input.value;
        updateFulfillmentDisplay();
        if (finalStepStatus.textContent) setFinalStepStatus("");
      });
      label.append(input, text);
      fieldset.append(label);
    });

    container.append(fieldset);
  }

  function getPrimaryPickupBranch() {
    const primary = (Array.isArray(window.storefrontData?.locations) && window.storefrontData.locations[0])
      || window.storefrontData?.location
      || null;
    return {
      name: primary?.name || "Main Branch",
      address: primary?.address || primary?.description || "Bakery Main Studio"
    };
  }

  function renderPickupLocation(detail, container) {
    const field = document.createElement("div");
    field.className = "customization-wizard-detail customization-wizard-pickup-location";
    if (detail.gridSpan) field.classList.add(`is-span-${detail.gridSpan}`);
    else field.classList.add("is-wide");
    field.hidden = finalDetails.fulfillment !== "pickup";
    const label = document.createElement("span");
    label.className = "customization-wizard-pickup-label";
    label.textContent = detail.label;
    const pickupBranch = getPrimaryPickupBranch();
    const location = document.createElement("address");
    const branch = document.createElement("strong");
    branch.textContent = pickupBranch.name;
    const address = document.createElement("span");
    address.textContent = pickupBranch.address;
    location.append(branch, address);
    field.append(label, location);
    container.append(field);
    pickupLocationField = field;
  }

  function renderStep() {
    const step = customizationSamples[currentStep];
    stepper.hidden = false;
    stage.hidden = false;
    summary.hidden = true;
    stage.replaceChildren();

    stepIndicators.forEach((indicator, index) => {
      if (index === currentStep) indicator.setAttribute("aria-current", "step");
      else indicator.removeAttribute("aria-current");
    });

    const title = document.createElement("h2");
    title.className = "customization-wizard-step-title";
    title.tabIndex = -1;
    title.textContent = getEffectiveStepTitle(step);

    const actions = document.createElement("div");
    actions.className = "customization-wizard-actions";
    const previousButton = makeButton("Previous");
    previousButton.hidden = currentStep === 0;
    previousButton.addEventListener("click", () => {
      currentStep -= 1;
      renderStep();
    });

    const rightActions = document.createElement("div");
    rightActions.className = "customization-wizard-actions-right";

    let skipButton = null;
    if (step.skippable) {
      skipButton = makeButton("Skip");
      skipButton.classList.add("is-skip");
      skipButton.addEventListener("click", () => {
        selections[currentStep] = [];
        stepCustomInputs[currentStep] = "";
        currentStep += 1;
        renderStep();
      });
      rightActions.append(skipButton);
    }

    const nextButton = makeButton(
      step.form ? "Review My Cake" : "Next",
      true
    );
    const syncNextDisabled = () => {
      nextButton.disabled = !hasStepSelection(currentStep);
    };
    syncNextDisabled();

    nextButton.addEventListener("click", async () => {
      if (step.form) {
        if (finalDetails.fulfillment === "delivery" && deliveryAddressControl?.__sfShippingController?.ensureQuoted) {
          nextButton.disabled = true;
          try {
            await deliveryAddressControl.__sfShippingController.ensureQuoted();
          } finally {
            nextButton.disabled = false;
          }
        }
        if (validateFinalDetails()) {
          const shipNote = deliveryAddressControl?.__sfShippingController?.getSummaryNote?.() || "";
          if (shipNote && !String(finalDetails.additionalInformation || "").includes("Delivery Quote:")) {
            finalDetails.additionalInformation = [String(finalDetails.additionalInformation || "").trim(), shipNote]
              .filter(Boolean)
              .join(" | ");
          }
          renderSummary();
        }
        return;
      }
      if (!hasStepSelection(currentStep)) return;
      currentStep += 1;
      renderStep();
    });
    rightActions.append(nextButton);
    actions.append(previousButton, rightActions);

    let details;
    if (step.form) {
      details = document.createElement("div");
      details.className = "customization-wizard-details";
      finalStepStatus = document.createElement("p");
      finalStepStatus.className = "customization-wizard-form-status";
      finalStepStatus.setAttribute("role", "status");
      finalStepStatus.setAttribute("aria-live", "polite");
      deliveryAddressControl = undefined;
      pickupLocationField = undefined;

      step.fields.forEach(detail => {
        if (detail.type === "recipient-toggle") {
          renderRecipientToggle(detail, details);
          return;
        }
        if (detail.type === "fulfillment") {
          renderFulfillmentChoices(detail, details);
          return;
        }
        if (detail.type === "pickup-location") {
          renderPickupLocation(detail, details);
          return;
        }

        const { value } = renderEditableField(detail, details);
        if (detail.name === "deliveryAddress") deliveryAddressControl = value;
      });
      updateFulfillmentDisplay();
    }

    let tierList;
    let tierSizePanel;
    let tierDecisionLabel;
    let tierSizeFields;
    let renderTierInputs = () => {};
    let stepDbOptions = step.form || step.staticOptions
      ? []
      : getDbOptionsForStep(step).filter(opt => !step.dynamicStructureSizes || !/per inch (height|width)/i.test(getOptionLabel(opt)));

    if (step.dynamicStructureSizes) {
      const isLayerMode = getStructureMode() === "layer";
      const unitLabel = isLayerMode ? "Layer" : "Tier";
      stepDbOptions = [...stepDbOptions].sort((a, b) => {
        const na = Number((/(\d+)/.exec(getOptionLabel(a)) || [])[1] || 99);
        const nb = Number((/(\d+)/.exec(getOptionLabel(b)) || [])[1] || 99);
        return na - nb;
      });
      if (selections[currentStep]) syncTierDimensionsCount(selections[currentStep]);

      tierSizePanel = document.createElement("div");
      tierSizePanel.className = "customization-wizard-tier-size-panel";

      tierDecisionLabel = document.createElement("label");
      tierDecisionLabel.className = "customization-wizard-bakery-choice";
      const decideCheckbox = document.createElement("input");
      decideCheckbox.type = "checkbox";
      decideCheckbox.checked = letBakeryDecideTierSizes;
      const decideText = document.createElement("span");
      decideText.textContent = "Let the baker decide the sizes";
      tierDecisionLabel.append(decideCheckbox, decideText);

      tierSizeFields = document.createElement("div");
      tierSizeFields.className = "customization-wizard-tier-sizes";
      tierSizeFields.hidden = letBakeryDecideTierSizes;

      renderTierInputs = () => {
        tierSizeFields.replaceChildren();
        const isMultiLayer = isLayerMode && tierDimensions.length > 1;
        tierSizeFields.classList.toggle("is-bound-width", isMultiLayer);

        if (isMultiLayer) {
          const sharedBox = document.createElement("fieldset");
          sharedBox.className = "customization-wizard-tier-size is-shared-width";
          const sharedLegend = document.createElement("legend");
          sharedLegend.textContent = "Shared Width (All Layers)";
          sharedBox.append(sharedLegend);

          const widthField = document.createElement("label");
          widthField.className = "customization-wizard-tier-dimension";
          const widthLabel = document.createElement("span");
          widthLabel.textContent = "Width (inches) — bound across all layers";
          const widthInput = document.createElement("input");
          widthInput.type = "number";
          widthInput.min = "1";
          widthInput.step = "any";
          widthInput.inputMode = "decimal";
          widthInput.value = tierDimensions[0]?.width || "";
          widthInput.setAttribute("aria-label", "Shared width in inches for all layers");
          widthInput.addEventListener("input", () => {
            tierDimensions.forEach(dim => {
              dim.width = widthInput.value;
            });
          });
          widthField.append(widthLabel, widthInput);
          sharedBox.append(widthField);
          tierSizeFields.append(sharedBox);

          tierDimensions.forEach((dimensions, index) => {
            const row = document.createElement("fieldset");
            row.className = "customization-wizard-tier-size is-single-dim";
            const legend = document.createElement("legend");
            legend.textContent = `Layer ${index + 1}`;
            row.append(legend);

            const field = document.createElement("label");
            field.className = "customization-wizard-tier-dimension";
            const label = document.createElement("span");
            label.textContent = "Height (inches)";
            const input = document.createElement("input");
            input.type = "number";
            input.min = "1";
            input.step = "any";
            input.inputMode = "decimal";
            input.value = dimensions.height;
            input.setAttribute("aria-label", `Layer ${index + 1} height in inches`);
            input.addEventListener("input", () => {
              dimensions.height = input.value;
            });
            field.append(label, input);
            row.append(field);
            tierSizeFields.append(row);
          });
          return;
        }

        tierDimensions.forEach((dimensions, index) => {
          const row = document.createElement("fieldset");
          row.className = "customization-wizard-tier-size";
          const legend = document.createElement("legend");
          legend.textContent = `${unitLabel} ${index + 1}`;
          row.append(legend);

          ["height", "width"].forEach(dimension => {
            const field = document.createElement("label");
            field.className = "customization-wizard-tier-dimension";
            const label = document.createElement("span");
            label.textContent = dimension === "height" ? "Height (inches)" : "Width (inches)";
            const input = document.createElement("input");
            input.type = "number";
            input.min = "1";
            input.step = "any";
            input.inputMode = "decimal";
            input.value = dimensions[dimension];
            input.setAttribute("aria-label", `${unitLabel} ${index + 1} ${dimension} in inches`);
            input.addEventListener("input", () => {
              dimensions[dimension] = input.value;
              if (isLayerMode && dimension === "width") {
                tierDimensions.forEach(d => {
                  d.width = input.value;
                });
              }
            });
            field.append(label, input);
            row.append(field);
          });
          tierSizeFields.append(row);
        });
      };
      renderTierInputs();

      decideCheckbox.addEventListener("change", () => {
        letBakeryDecideTierSizes = decideCheckbox.checked;
        tierSizeFields.hidden = letBakeryDecideTierSizes;
      });
      tierSizePanel.append(tierDecisionLabel, tierSizeFields);
    }

    let optionsContainer;
    if (!step.form && step.dynamicStructureSizes) {
      tierList = document.createElement("div");
      tierList.className = "customization-wizard-tier-list customization-wizard-options-scroll";
      if (!stepDbOptions.length) {
        const emptyMsg = document.createElement("p");
        emptyMsg.className = "customization-wizard-form-status";
        emptyMsg.setAttribute("role", "status");
        emptyMsg.textContent = `No preset options for "${getEffectiveStepFieldLabel(step)}" yet. You can enter your preference below.`;
        tierList.append(emptyMsg);
      } else {
        const cardEntries = [];
        stepDbOptions.forEach(opt => {
          const optLabel = getOptionLabel(opt);
          const isSelected = selections[currentStep] === optLabel;

          const card = document.createElement("div");
          card.className = "customization-wizard-tier-card";
          if (isSelected) card.classList.add("is-selected");

          const header = document.createElement("button");
          header.type = "button";
          header.className = "customization-wizard-tier-card-header";
          header.setAttribute("aria-pressed", String(isSelected));
          header.setAttribute("aria-expanded", String(isSelected));

          const sampleTitle = document.createElement("span");
          sampleTitle.className = "customization-wizard-sample-title";
          sampleTitle.textContent = optLabel;
          const chevron = document.createElement("span");
          chevron.className = "customization-wizard-tier-chevron";
          chevron.setAttribute("aria-hidden", "true");
          header.append(sampleTitle, chevron);

          const body = document.createElement("div");
          body.className = "customization-wizard-tier-card-body";
          body.hidden = !isSelected;
          if (isSelected) {
            body.append(tierSizePanel);
          }

          cardEntries.push({ optLabel, card, header, body });
          header.addEventListener("click", () => {
            selections[currentStep] = optLabel;
            syncTierDimensionsCount(optLabel);
            cardEntries.forEach(entry => {
              const active = entry.card === card;
              entry.card.classList.toggle("is-selected", active);
              entry.header.setAttribute("aria-pressed", String(active));
              entry.header.setAttribute("aria-expanded", String(active));
              entry.body.hidden = !active;
            });
            tierSizePanel.hidden = false;
            body.append(tierSizePanel);
            renderTierInputs();
            syncNextDisabled();
          });

          card.append(header, body);
          tierList.append(card);
        });
      }
    } else if (!step.form && step.staticOptions) {
      optionsContainer = document.createElement("div");
      optionsContainer.className = "customization-wizard-options-grid customization-wizard-options-scroll";
      step.staticOptions.forEach(opt => {
        const optLabel = opt.label;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "customization-wizard-sample";
        const isSelected = selections[currentStep] === optLabel;
        btn.setAttribute("aria-pressed", String(isSelected));
        if (isSelected) btn.classList.add("is-selected");

        const sampleTitle = document.createElement("span");
        sampleTitle.className = "customization-wizard-sample-title";
        sampleTitle.textContent = optLabel;
        btn.append(sampleTitle);

        if (opt.description) {
          const desc = document.createElement("span");
          desc.className = "customization-wizard-sample-description";
          desc.textContent = opt.description;
          btn.append(desc);
        }

        btn.addEventListener("click", () => {
          const prevMode = selections[currentStep];
          selections[currentStep] = optLabel;
          if (prevMode && prevMode !== optLabel) {
            selections[3] = null;
            tierDimensions.splice(0, tierDimensions.length, { height: "", width: "" });
            letBakeryDecideTierSizes = false;
          }
          optionsContainer.querySelectorAll(".customization-wizard-sample").forEach(b => {
            const active = b === btn;
            b.setAttribute("aria-pressed", String(active));
            b.classList.toggle("is-selected", active);
          });
          syncNextDisabled();
        });
        optionsContainer.append(btn);
      });
    } else if (!step.form) {
      optionsContainer = document.createElement("div");
      optionsContainer.className = "customization-wizard-options-grid customization-wizard-options-scroll";
      if (!stepDbOptions.length) {
        const emptyMsg = document.createElement("p");
        emptyMsg.className = "customization-wizard-form-status";
        emptyMsg.setAttribute("role", "status");
        emptyMsg.textContent = step.skippable
          ? `No preset options for "${step.field}" yet. You can enter a custom request below or skip this step.`
          : `No preset options for "${step.field}" yet. You can enter your preference below.`;
        optionsContainer.append(emptyMsg);
      } else {
        if (step.multiSelect && !Array.isArray(selections[currentStep])) {
          selections[currentStep] = [];
        }
        stepDbOptions.forEach(opt => {
          const optLabel = getOptionLabel(opt);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "customization-wizard-sample";
          const isSelected = step.multiSelect
            ? Array.isArray(selections[currentStep]) && selections[currentStep].includes(optLabel)
            : selections[currentStep] === optLabel;
          btn.setAttribute("aria-pressed", String(isSelected));
          if (isSelected) btn.classList.add("is-selected");

          const sampleTitle = document.createElement("span");
          sampleTitle.className = "customization-wizard-sample-title";
          sampleTitle.textContent = optLabel;
          btn.append(sampleTitle);

          btn.addEventListener("click", () => {
            if (step.multiSelect) {
              const list = Array.isArray(selections[currentStep]) ? [...selections[currentStep]] : [];
              const idx = list.indexOf(optLabel);
              if (idx >= 0) list.splice(idx, 1);
              else list.push(optLabel);
              selections[currentStep] = list;
              const nowActive = list.includes(optLabel);
              btn.setAttribute("aria-pressed", String(nowActive));
              btn.classList.toggle("is-selected", nowActive);
            } else {
              selections[currentStep] = optLabel;
              optionsContainer.querySelectorAll(".customization-wizard-sample").forEach(b => {
                const active = b === btn;
                b.setAttribute("aria-pressed", String(active));
                b.classList.toggle("is-selected", active);
              });
            }
            syncNextDisabled();
          });
          optionsContainer.append(btn);
        });
      }
    }

    let optionalInputBlock = null;
    if (!step.form && step.optionalInput) {
      optionalInputBlock = document.createElement("div");
      optionalInputBlock.className = "customization-wizard-custom-input";
      const inputId = `customization-step-input-${step.stepNum}`;
      const label = document.createElement("label");
      label.htmlFor = inputId;
      label.textContent = step.optionalInput.label;
      const input = document.createElement("input");
      input.type = "text";
      input.id = inputId;
      input.className = "customization-wizard-detail-value";
      input.placeholder = step.optionalInput.placeholder || "Type your custom request (optional)…";
      input.maxLength = 180;
      input.value = stepCustomInputs[currentStep] || "";
      input.addEventListener("input", () => {
        stepCustomInputs[currentStep] = input.value;
        syncNextDisabled();
      });
      optionalInputBlock.append(label, input);
    }

    stage.append(title);
    if (details) stage.append(details);
    if (step.form && finalStepStatus) stage.append(finalStepStatus);
    if (tierList) {
      stage.append(tierList);
    } else if (optionsContainer) {
      stage.append(optionsContainer);
    }
    if (optionalInputBlock) stage.append(optionalInputBlock);
    stage.append(actions);
    title.focus({ preventScroll: true });
  }

  function renderSummary() {
    stepper.hidden = true;
    stage.hidden = true;
    summary.hidden = false;
    summary.replaceChildren();

    const title = document.createElement("h2");
    title.textContent = "Your customization";
    const PLACEHOLDER_PREVIEW_SVG = `data:image/svg+xml,${encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#fff9fa"/><g stroke="#b65272" stroke-width="5"><path d="M225 193h190v100H225z" fill="#f3d9e0"/><path d="M260 128h120v65H260z" fill="#fff"/><path d="M225 215q24 20 48 0t48 0 48 0 46 0" fill="none"/><path d="M280 94v34m40-34v34m40-34v34" fill="none" stroke-linecap="round"/></g><path d="M280 93q0-12 8-12t8 12m24 0q0-12 8-12t8 12m24 0q0-12 8-12t8 12" fill="#e9a43b"/></svg>'
    )}`;
    const DEFAULT_PREVIEW_NOTE =
      "Preview is for reference only; the finished cake may vary slightly.";
    const preview = document.createElement("figure");
    preview.className = "customization-wizard-cake-preview";
    const previewImage = document.createElement("img");
    previewImage.dataset.cakePreview = "";
    previewImage.alt = "Custom cake preview";
    previewImage.src = window.__angelizGeneratedCakePreview || PLACEHOLDER_PREVIEW_SVG;
    const previewLoader = document.createElement("div");
    previewLoader.className = "customization-wizard-cake-preview-loader";
    previewLoader.hidden = true;
    previewLoader.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles fa-spin" aria-hidden="true"></i><span>Generating cake preview…</span>';
    const recreateButton = document.createElement("button");
    recreateButton.type = "button";
    recreateButton.className = "customization-wizard-cake-preview-recreate";
    recreateButton.setAttribute("aria-label", "Recreate AI cake preview");
    const recreateIcon = document.createElement("i");
    recreateIcon.className = "fa-solid fa-rotate";
    recreateIcon.setAttribute("aria-hidden", "true");
    const recreateLabel = document.createElement("span");
    recreateLabel.textContent = "Recreate";
    recreateButton.append(recreateIcon, recreateLabel);
    const previewReferenceLabel = document.createElement("label");
    previewReferenceLabel.className = "customization-wizard-cake-preview-reference";
    const previewReferenceToggle = document.createElement("input");
    previewReferenceToggle.type = "checkbox";
    previewReferenceToggle.checked = useCakePreviewAsReference;
    previewReferenceToggle.setAttribute("aria-describedby", "customizationCakePreviewNote");
    const previewReferenceText = document.createElement("span");
    previewReferenceText.textContent = "Use as reference";
    previewReferenceLabel.append(previewReferenceToggle, previewReferenceText);
    previewReferenceToggle.addEventListener("change", () => {
      useCakePreviewAsReference = previewReferenceToggle.checked;
      preview.dataset.useAsReference = String(useCakePreviewAsReference);
    });
    const previewNote = document.createElement("p");
    previewNote.className = "customization-wizard-cake-preview-note";
    previewNote.id = "customizationCakePreviewNote";
    previewNote.textContent = DEFAULT_PREVIEW_NOTE;
    preview.append(previewImage, previewLoader, recreateButton, previewReferenceLabel, previewNote);

    let previewVariation = 0;
    let previewRequestId = 0;
    async function generateAiCakePreview(isRecreate = false) {
      if (isRecreate && previewVariation >= 3) {
        previewNote.textContent = "Maximum preview variations reached for this design. You can still book your order or adjust selections.";
        return;
      }
      const reqId = ++previewRequestId;
      if (isRecreate) previewVariation += 1;
      preview.classList.add("is-loading");
      previewLoader.hidden = false;
      recreateButton.disabled = true;
      previewNote.textContent = "Generating your AI cake preview from your exact selections…";
      try {
        const isLayerMode = getStructureMode() === "layer";
        const structureLabel = selections[2] || "Tier";
        const sizeSummary = formatStructureDimensionsText();
        const stepCustomNotes = customizationSamples
          .map((s, idx) => {
            const note = String(stepCustomInputs[idx] || "").trim();
            return note ? `${getEffectiveStepFieldLabel(s)}: ${note}` : "";
          })
          .filter(Boolean)
          .join(" | ");
        const combinedNotes = [stepCustomNotes, finalDetails.notes || ""].filter(Boolean).join(" | ");
        const refImages = await Promise.all(
          selectedReferenceImages.slice(0, 3).map(({ file }) => readReferenceImage(file).catch(() => null))
        );
        const response = await fetch("/api/v1/public/custom-cake-preview", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            occasion: formatStepDisplayValue(0, "Celebration"),
            theme: formatStepDisplayValue(1, "Classic elegant"),
            structureType: structureLabel,
            layers: isLayerMode ? formatStepDisplayValue(3, "Standard layers") : "Standard layers",
            tiers: isLayerMode ? "1 Tier" : formatStepDisplayValue(3, "1 Tier"),
            tierSizes: sizeSummary,
            flavor: formatStepDisplayValue(4, "Vanilla"),
            frosting: formatStepDisplayValue(5, "Buttercream"),
            outerFinish: formatStepDisplayValue(6, ""),
            addOns: formatStepDisplayValue(7, ""),
            dedication: finalDetails.dedication || "",
            notes: combinedNotes,
            giftMessage: isForSomeoneElse ? (finalDetails.giftMessage || "") : "",
            variation: previewVariation,
            referenceImages: refImages.filter(Boolean).map(img => ({ dataUrl: img.dataUrl }))
          })
        });
        const payload = await response.json().catch(() => ({}));
        if (reqId !== previewRequestId || !preview.isConnected) return;
        if (!response.ok || !payload.imageDataUrl) {
          if (payload.code === "GEMINI_NOT_CONFIGURED") {
            previewNote.textContent = "Live AI preview is not configured yet. Showing placeholder illustration.";
          } else {
            previewNote.textContent = payload.error || "Could not generate AI preview right now. You can click Recreate to retry or continue booking.";
          }
          return;
        }
        window.__angelizGeneratedCakePreview = payload.imageDataUrl;
        previewImage.src = payload.imageDataUrl;
        previewNote.textContent = DEFAULT_PREVIEW_NOTE;
      } catch (_err) {
        if (reqId !== previewRequestId || !preview.isConnected) return;
        previewNote.textContent = "Could not connect to AI preview right now. You can click Recreate to retry or continue booking.";
      } finally {
        if (reqId === previewRequestId && preview.isConnected) {
          preview.classList.remove("is-loading");
          previewLoader.hidden = true;
          recreateButton.disabled = false;
        }
      }
    }

    recreateButton.addEventListener("click", () => {
      generateAiCakePreview(true);
    });
    generateAiCakePreview(false);
    const list = document.createElement("dl");
    list.className = "customization-wizard-summary-list";

    function createSummaryRow(labelText, valueText) {
      const row = document.createElement("div");
      const label = document.createElement("dt");
      label.textContent = labelText;
      const value = document.createElement("dd");
      value.textContent = valueText;
      row.append(label, value);
      return row;
    }

    function appendSummaryRow(labelText, valueText) {
      list.append(createSummaryRow(labelText, valueText));
    }

    let recipientSummaryRow;
    customizationSamples.forEach((step, index) => {
      if (step.form) {
        step.fields.forEach(field => {
          if (field.type === "recipient-toggle") {
            if (!isForSomeoneElse) {
              recipientSummaryRow = createSummaryRow(field.label, "No");
              return;
            }

            const row = document.createElement("div");
            row.className = "customization-wizard-summary-recipient";
            const header = document.createElement("div");
            header.className = "customization-wizard-summary-recipient-header";
            const headerLabel = document.createElement("span");
            headerLabel.textContent = field.label;
            const headerValue = document.createElement("strong");
            headerValue.textContent = "Yes";
            header.append(headerLabel, headerValue);
            const recipientList = document.createElement("dl");
            recipientList.className = "customization-wizard-summary-recipient-list";
            field.fields.forEach(recipientField => {
              const value = finalDetails[recipientField.name];
              if (!value && !recipientField.required) return;
              recipientList.append(
                createSummaryRow(recipientField.label.replace(" *", ""), value || "Not provided")
              );
            });
            row.append(header, recipientList);
            recipientSummaryRow = row;
            return;
          }
          if (field.type === "fulfillment") {
            const option = field.options.find(choice => choice.value === finalDetails.fulfillment);
            appendSummaryRow(field.label.replace(" *", ""), option?.label || "Not provided");
            return;
          }
          if (field.type === "pickup-location") {
            if (finalDetails.fulfillment === "pickup") {
              const pickupBranch = getPrimaryPickupBranch();
              appendSummaryRow(
                field.label,
                `${pickupBranch.name} — ${pickupBranch.address}`
              );
            }
            return;
          }
          if (field.conditional && field.conditional !== finalDetails.fulfillment) return;

          if (field.type === "file" && !selectedReferenceImages.length) return;
          const value = field.type === "file"
            ? selectedReferenceImages.map(({ file }) => file.name).join(", ")
            : finalDetails[field.name];
          if (!value && !field.required) return;
          appendSummaryRow(field.label.replace(" *", ""), value);
        });
        return;
      }

      const label = getEffectiveStepFieldLabel(step);
      let value;
      if (step.dynamicStructureSizes) {
        const baseVal = formatStepDisplayValue(index, "Standard");
        const dimSummary = formatStructureDimensionsText();
        value = dimSummary ? `${baseVal} · ${dimSummary}` : baseVal;
      } else {
        value = formatStepDisplayValue(index, "Standard");
      }
      appendSummaryRow(label, value);
    });
    if (recipientSummaryRow) list.append(recipientSummaryRow);

    function calculateCustomizationPricing() {
      const findOptionPrice = (stepDef, selectedLabel) => {
        if (!stepDef || !selectedLabel) return 0;
        const normalized = String(selectedLabel).trim().toLowerCase();
        const opts = getDbOptionsForStep(stepDef);
        const match = opts.find(opt => getOptionLabel(opt).toLowerCase() === normalized)
          || opts.find(opt => normalized.includes(getOptionLabel(opt).toLowerCase()));
        return getOptionPrice(match);
      };

      const occasionPrice = findOptionPrice(customizationSamples[0], selections[0]);
      const themePrice = findOptionPrice(customizationSamples[1], selections[1]);
      const isLayerMode = getStructureMode() === "layer";
      const structureSizePrice = findOptionPrice(customizationSamples[3], selections[3]);
      const layersPrice = isLayerMode ? structureSizePrice : 0;
      const tiersPrice = isLayerMode ? 0 : structureSizePrice;
      const sizePrice = calcLiveTierSizeCost();
      const flavorPrice = findOptionPrice(customizationSamples[4], selections[4]);
      const baseFrostingPrice = findOptionPrice(customizationSamples[5], selections[5]);
      const outerFinishPrice = findOptionPrice(customizationSamples[6], selections[6]);
      const addOnsList = Array.isArray(selections[7]) ? selections[7] : (selections[7] ? [selections[7]] : []);
      const addOnsPrice = addOnsList.reduce((sum, label) => sum + findOptionPrice(customizationSamples[7], label), 0);

      const fulfillmentOpt = dbCustomizationOptions.find(opt =>
        opt && opt.isActive !== false
        && String(opt.field || "").toLowerCase() === "fulfillment"
        && String(opt.value || "").trim().toLowerCase() === String(finalDetails.fulfillment || "").trim().toLowerCase()
      );
      const fulfillmentFee = Number(fulfillmentOpt?.fee ?? fulfillmentOpt?.price ?? 0);

      const subtotal = occasionPrice + themePrice + layersPrice + tiersPrice + sizePrice
        + flavorPrice + baseFrostingPrice + outerFinishPrice + addOnsPrice + fulfillmentFee;
      const occasionLc = String(selections[0] || "").trim().toLowerCase();
      const promos = Array.isArray(window.storefrontData?.promotions) ? window.storefrontData.promotions : [];
      let bestDiscount = 0;
      let bestPromoLabel = "";
      promos.forEach(promo => {
        if (!promo || promo.isActive === false) return;
        const desc = String(promo.description || "").trim();
        const targets = desc
          ? desc.split(",").map(t => t.trim().toLowerCase()).filter(Boolean)
          : (Array.isArray(promo.applicableProducts) ? promo.applicableProducts : [])
              .map(t => String(t || "").trim().toLowerCase())
              .filter(Boolean);
        const matches = !targets.length
          || targets.includes("all offerings")
          || targets.includes("custom cake")
          || targets.includes("custom cakes")
          || (occasionLc && targets.includes(occasionLc));
        if (!matches) return;
        const val = Number(promo.discountValue || 0);
        if (!(val > 0)) return;
        const dType = String(promo.discountType || "percentage").trim().toLowerCase();
        const isFixed = ["fixed", "amount", "flat"].includes(dType);
        const disc = isFixed
          ? Math.min(subtotal, val)
          : Math.round((subtotal * Math.min(100, val) / 100) * 100) / 100;
        if (disc > bestDiscount) {
          bestDiscount = disc;
          bestPromoLabel = isFixed
            ? `-${formatCurrency(val)} ${promo.name || "Promotion"}`
            : `-${Math.min(100, val)}% ${promo.name || "Promotion"}`;
        }
      });
      const discountAmount = Math.round(bestDiscount * 100) / 100;
      const total = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);
      return {
        occasionPrice,
        themePrice,
        layersPrice,
        tiersPrice,
        sizePrice,
        flavorPrice,
        frostingPrice: baseFrostingPrice,
        baseFrostingPrice,
        outerFinishPrice,
        addOnsPrice,
        fulfillmentFee,
        subtotal,
        discountAmount,
        promoLabel: bestPromoLabel,
        total
      };
    }

    const pricing = calculateCustomizationPricing();
    window.__angelizLastCustomizationPricing = pricing;
    appendSummaryRow("Total Base", formatCurrency(pricing.subtotal));
    if (pricing.discountAmount > 0) {
      appendSummaryRow(`Promotion (${pricing.promoLabel})`, `-${formatCurrency(pricing.discountAmount)}`);
      appendSummaryRow("Estimated Total", formatCurrency(pricing.total));
    }
    appendSummaryRow(
      "Price Confirmation",
      "Estimated base total only — the bakery will confirm your final price and notify you by email once your quote is ready to pay in your Profile."
    );

    const actions = document.createElement("div");
    actions.className = "customization-wizard-review-actions";
    const restartButton = makeButton("Start over");
    restartButton.addEventListener("click", () => {
      selections.fill(null);
      stepCustomInputs.fill("");
      resetFinalDetails();
      tierDimensions.splice(0, tierDimensions.length, { height: "", width: "" });
      letBakeryDecideTierSizes = false;
      useCakePreviewAsReference = false;
      window.__angelizGeneratedCakePreview = "";
      currentStep = 0;
      renderStep();
    });
    const summaryStatus = document.createElement("p");
    summaryStatus.className = "customization-wizard-detail-status";
    summaryStatus.setAttribute("role", "alert");
    summaryStatus.setAttribute("aria-live", "polite");
    document.addEventListener("storefront:auth-changed", () => {
      if (summaryStatus.isConnected) summaryStatus.textContent = "";
    });

    const placeOrderButton = makeButton("Book Order", true);
    placeOrderButton.addEventListener("click", async () => {
      placeOrderButton.disabled = true;
      summaryStatus.textContent = "";
      try {
        await renderReceipt();
      } catch (error) {
        console.error("Could not save the custom cake request.", error);
        placeOrderButton.disabled = false;
        summaryStatus.textContent = error?.message || "The request could not be saved. Please try again.";
      }
    });
    actions.append(restartButton, placeOrderButton);
    summary.append(title, preview, list, summaryStatus, actions);
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }

  function readReferenceImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener("load", () => resolve({ name: file.name, type: file.type, size: file.size, dataUrl: reader.result }), { once: true });
      reader.addEventListener("error", () => reject(reader.error || new Error(`Could not read ${file.name}.`)), { once: true });
      reader.readAsDataURL(file);
    });
  }

  async function renderReceipt() {
    const referenceImages = await Promise.all(selectedReferenceImages.map(({ file }) => readReferenceImage(file)));
    if (useCakePreviewAsReference && window.__angelizGeneratedCakePreview && String(window.__angelizGeneratedCakePreview).startsWith("data:image/")) {
      const mimeMatch = /^data:(image\/[a-z0-9.+-]+);base64,/i.exec(window.__angelizGeneratedCakePreview);
      const mimeType = mimeMatch ? mimeMatch[1] : "image/png";
      const ext = mimeType.includes("jpeg") ? "jpg" : mimeType.includes("webp") ? "webp" : "png";
      referenceImages.unshift({
        name: `ai-cake-preview.${ext}`,
        type: mimeType,
        size: window.__angelizGeneratedCakePreview.length,
        dataUrl: window.__angelizGeneratedCakePreview
      });
    }
    const isLayerMode = getStructureMode() === "layer";
    const structureType = selections[2] || "Tier";
    const designName = [finalDetails.dedication || selections[0] || stepCustomInputs[0] || "Custom cake", selections[1] || stepCustomInputs[1]].filter(Boolean).join(" · ").slice(0, 120);
    const cakeSelections = customizationSamples.flatMap((step, index) => {
      if (step.form) return [];
      const customInput = String(stepCustomInputs[index] || "").trim();
      if (step.dynamicStructureSizes) {
        const sizes = tierDimensions.map((dimensions, idx) => ({
          tier: idx + 1,
          unit: isLayerMode ? "layer" : "tier",
          height: dimensions.height,
          width: dimensions.width
        }));
        return [{
          key: getEffectiveStepKey(step),
          label: getEffectiveStepFieldLabel(step),
          value: selections[index] || customInput || "Standard",
          customNote: customInput,
          structureType,
          letBakerDecideSizes: letBakeryDecideTierSizes,
          sizes: letBakeryDecideTierSizes ? [] : sizes
        }];
      }
      if (step.multiSelect) {
        const arr = Array.isArray(selections[index]) ? selections[index] : [];
        return [{
          key: step.stepKey,
          label: step.field,
          value: arr.join(", "),
          values: arr,
          customNote: customInput
        }];
      }
      return [{
        key: step.stepKey,
        label: step.field,
        value: selections[index] || customInput || (step.skippable ? "" : "Standard"),
        customNote: customInput
      }];
    });
    const stepNotesObj = {};
    customizationSamples.forEach((step, index) => {
      if (step.form) return;
      const note = String(stepCustomInputs[index] || "").trim();
      if (note) stepNotesObj[getEffectiveStepFieldLabel(step)] = note;
    });
    const activePricing = window.__angelizLastCustomizationPricing || null;
    const placement = options.onPlaceOrder
      ? await options.onPlaceOrder({
        title: "Fully Custom Cake",
        designName,
        structureType,
        selections: cakeSelections,
        stepNotes: Object.keys(stepNotesObj).length ? stepNotesObj : null,
        calculatedTotal: activePricing?.total ?? 0,
        priceBreakdown: activePricing,
        orderTotal: formatCurrency(activePricing?.total ?? 0),
        referenceImages,
        customerName: finalDetails.customerName,
        email: finalDetails.email,
        contactNumber: finalDetails.contactNumber,
        recipientName: isForSomeoneElse ? finalDetails.recipientName : "",
        recipientContact: isForSomeoneElse ? finalDetails.recipientContact : "",
        recipientAddress: isForSomeoneElse ? finalDetails.recipientAddress : "",
        giftMessage: isForSomeoneElse ? finalDetails.giftMessage : "",
        dedication: finalDetails.dedication,
        dateNeeded: finalDetails.dateNeeded,
        timeNeeded: finalDetails.timeNeeded,
        fulfillment: finalDetails.fulfillment,
        deliveryAddress: finalDetails.fulfillment === "delivery" ? finalDetails.deliveryAddress : "",
        paymentMethod: finalDetails.paymentMethod,
        notes: finalDetails.notes,
        referenceImageNames: referenceImages.map(image => image.name)
      })
      : null;

    summary.replaceChildren();
    toolbar.hidden = true;
    pageHeader.hidden = true;
    root.setAttribute("aria-labelledby", "customizationWizardReceiptTitle");

    const card = document.createElement("section");
    card.className = "customization-wizard-receipt-card";
    card.setAttribute("aria-labelledby", "customizationWizardReceiptTitle");

    const heading = document.createElement("div");
    heading.className = "customization-wizard-receipt-heading";
    const icon = document.createElement("span");
    icon.className = "customization-wizard-receipt-icon";
    icon.setAttribute("aria-hidden", "true");
    const check = document.createElement("i");
    check.className = "fa-solid fa-check";
    icon.append(check);
    const title = document.createElement("h1");
    title.id = "customizationWizardReceiptTitle";
    title.tabIndex = -1;
    title.textContent = "Booking Confirmation";
    heading.append(icon, title);

    const details = document.createElement("dl");
    details.className = "customization-wizard-receipt-details";
    const placedAt = new Date();
    const fulfillment = finalDetails.fulfillment === "pickup" ? "Pick up" : "Delivery";
    const requestedFor = `${finalDetails.dateNeeded} · ${finalDetails.timeNeeded}`;

    function appendReceiptRow(labelText, valueText) {
      const row = document.createElement("div");
      const label = document.createElement("dt");
      label.textContent = labelText;
      const value = document.createElement("dd");
      value.textContent = valueText;
      row.append(label, value);
      details.append(row);
    }

    appendReceiptRow("Booking No.", placement?.orderNumber || "Pending confirmation");
    appendReceiptRow("Reference No.", placement?.referenceNumber || "Pending confirmation");
    appendReceiptRow(
      "Date / Time",
      new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short" }).format(placedAt)
    );
    appendReceiptRow("Customer", finalDetails.customerName);
    appendReceiptRow("Requested for", requestedFor);
    appendReceiptRow("Method", `${fulfillment} · Pay in Profile after owner confirmation`);
    if (placement?.orderTotal || activePricing?.total != null) {
      appendReceiptRow("Estimated Total", placement?.orderTotal || formatCurrency(activePricing?.total ?? 0));
    }

    const note = document.createElement("p");
    note.className = "customization-wizard-receipt-note";
    const bizName = window.angelizSystemSettings?.businessName || window.storefrontData?.settings?.brandName || "Angeliz Cakes";
    note.textContent =
      `Your custom cake request has been submitted to ${bizName}. You can track its status in your Profile.`;

    const homeLink = document.createElement("a");
    homeLink.className = "customization-wizard-receipt-home";
    homeLink.href = "#home";
    const homeIcon = document.createElement("i");
    homeIcon.className = "fa-solid fa-house";
    homeIcon.setAttribute("aria-hidden", "true");
    const homeLabel = document.createElement("span");
    homeLabel.textContent = "Return to Homepage";
    homeLink.append(homeIcon, homeLabel);

    card.append(heading, details, homeLink, note);
    summary.append(card);
    title.focus({ preventScroll: true });
    title.scrollIntoView({ behavior: "instant", block: "center" });
  }

  renderStep();
};

"use strict";

/* Add future injected views here with their fragment, assets, initializer, and lifecycle hooks. */
(async function initializeStorefront() {
  const mount = document.getElementById("storefrontBodyMount");
  const profileTrigger = document.getElementById("profileIcon");
  if (!mount || !profileTrigger) throw new Error("The storefront body mount or profile button is missing.");

  const customerAuthOverlay = document.getElementById("customerAuthOverlay");
  const customerAuthStatus = document.getElementById("customerAuthStatus");
  const customerLoginForm = document.getElementById("customerLoginForm");
  const connectionBanner = document.getElementById("storefrontConnectionBanner");
  const connectionText = document.getElementById("storefrontConnectionText");

  document.getElementById("storefrontRetryBtn")?.addEventListener("click", () => {
    window.location.reload();
  });

  function showConnectionBanner(message) {
    if (!connectionBanner) return;
    if (connectionText) {
      connectionText.textContent = message || "Couldn't load data. Please check your internet connection and try again.";
    }
    connectionBanner.hidden = false;
  }

  function hideConnectionBanner() {
    if (connectionBanner) connectionBanner.hidden = true;
  }

  let lastSessionError = "";

  async function fetchCustomerSession() {
    lastSessionError = "";
    try {
      const res = await fetch("/api/v1/auth/me", { credentials: "include" });
      if (!res.ok) {
        if (res.status === 403) {
          const errData = await res.json().catch(() => ({}));
          lastSessionError = errData.error || "Your account has been suspended. Please contact the bakery.";
        }
        return null;
      }
      const data = await res.json();
      return data.user?.role === "customer" ? data.user : null;
    } catch (_err) {
      return null;
    }
  }

  async function getCsrfToken() {
    const res = await fetch("/api/v1/auth/csrf", { credentials: "include" });
    if (!res.ok) throw new Error("Couldn't connect to the server. Please check your internet connection and try again.");
    const data = await res.json();
    return data.csrfToken;
  }

  let stayOnViewAfterLogin = false;
  let lastAuthTrigger = null;

  function resetModalMfaStep() {
    const mfaStep = customerLoginForm?.querySelector("[data-mfa-step]");
    if (mfaStep) {
      mfaStep.hidden = true;
      const mfaInput = mfaStep.querySelector("input");
      if (mfaInput) {
        mfaInput.value = "";
        mfaInput.required = false;
        mfaInput.disabled = true;
      }
    }
    const submitBtn = customerLoginForm?.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Sign In";
    }
  }

  function openCustomerAuthModal(mode = "login", options = {}) {
    if (mode === "register") {
      window.location.href = "html/register.html";
      return;
    }
    if (!customerAuthOverlay) {
      window.location.href = "html/login.html";
      return;
    }
    lastAuthTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const favOverlay = document.getElementById("favOverlay");
    if (favOverlay?.classList.contains("is-open")) {
      favOverlay.classList.remove("is-open");
      favOverlay.setAttribute("aria-hidden", "true");
      document.getElementById("navFavIcon")?.setAttribute("aria-expanded", "false");
    }
    stayOnViewAfterLogin = Boolean(options?.stayOnView);
    resetModalMfaStep();
    showModalResetForm(false);
    customerAuthOverlay.classList.add("is-open");
    customerAuthOverlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("panel-open");
    if (customerAuthStatus) customerAuthStatus.textContent = options?.statusMessage || "";
    const firstInput = customerLoginForm?.querySelector('input[name="email"]') || customerAuthOverlay.querySelector("button, input");
    setTimeout(() => firstInput?.focus(), 0);
  }

  const customerResetForm = document.getElementById("customerResetForm");
  const customerAuthTitle = document.getElementById("customerAuthTitle");
  let modalResetConfirmStep = false;

  function showModalResetForm(show) {
    if (!customerResetForm || !customerLoginForm) return;
    modalResetConfirmStep = false;
    customerResetForm.hidden = !show;
    customerLoginForm.hidden = show;
    if (customerAuthTitle) customerAuthTitle.textContent = show ? "Reset Password" : "Sign In";
    const confirmFields = customerResetForm.querySelector("[data-modal-reset-confirm]");
    const resetSubmitBtn = document.getElementById("customerResetSubmitBtn");
    if (confirmFields) {
      confirmFields.hidden = true;
      confirmFields.querySelectorAll("input").forEach(inp => {
        inp.value = "";
        inp.required = false;
        inp.disabled = true;
      });
    }
    if (resetSubmitBtn) {
      resetSubmitBtn.disabled = false;
      resetSubmitBtn.textContent = "Send Reset Code";
    }
    const resetEmailInput = customerResetForm.querySelector('input[name="resetEmail"]');
    if (show && resetEmailInput) {
      resetEmailInput.value = customerLoginForm.querySelector('input[name="email"]')?.value?.trim() || "";
      resetEmailInput.readOnly = false;
      resetEmailInput.focus();
      if (customerAuthStatus) customerAuthStatus.textContent = "Enter your email to receive a 6-digit reset code.";
    }
  }

  function closeCustomerAuthModal() {
    if (!customerAuthOverlay) return;
    customerAuthOverlay.classList.remove("is-open");
    customerAuthOverlay.setAttribute("aria-hidden", "true");
    if (!document.querySelector(".panel-overlay.is-open")) {
      document.body.classList.remove("panel-open");
    }
    resetModalMfaStep();
    showModalResetForm(false);
    if (customerAuthStatus) customerAuthStatus.textContent = "";
    if (lastAuthTrigger && lastAuthTrigger.isConnected) {
      lastAuthTrigger.focus();
    }
    lastAuthTrigger = null;
  }

  if (customerAuthOverlay) {
    document.getElementById("openModalResetPasswordBtn")?.addEventListener("click", () => {
      resetModalMfaStep();
      showModalResetForm(true);
    });
    document.getElementById("backToModalLoginBtn")?.addEventListener("click", () => {
      showModalResetForm(false);
      if (customerAuthStatus) customerAuthStatus.textContent = "";
    });
    customerResetForm?.addEventListener("submit", async event => {
      event.preventDefault();
      const resetSubmitBtn = document.getElementById("customerResetSubmitBtn");
      const emailInput = customerResetForm.querySelector('input[name="resetEmail"]');
      const codeInput = customerResetForm.querySelector('input[name="resetCode"]');
      const newPassInput = customerResetForm.querySelector('input[name="newPassword"]');
      const confirmPassInput = customerResetForm.querySelector('input[name="confirmPassword"]');
      const confirmFields = customerResetForm.querySelector("[data-modal-reset-confirm]");
      const email = String(emailInput?.value || "").trim();
      if (!email) return;
      if (resetSubmitBtn) resetSubmitBtn.disabled = true;
      try {
        if (!modalResetConfirmStep) {
          if (customerAuthStatus) customerAuthStatus.textContent = "Sending reset code…";
          const res = await window.storefrontApi.sendPasswordReset(email);
          modalResetConfirmStep = true;
          if (emailInput) emailInput.readOnly = true;
          if (confirmFields) {
            confirmFields.hidden = false;
            confirmFields.querySelectorAll("input").forEach(inp => {
              inp.disabled = false;
              inp.required = true;
            });
          }
          if (resetSubmitBtn) resetSubmitBtn.textContent = "Update Password";
          if (customerAuthStatus) customerAuthStatus.textContent = res?.message || "Reset code sent. Check your email and enter your new password below.";
          codeInput?.focus();
        } else {
          const code = String(codeInput?.value || "").trim();
          const newPassword = String(newPassInput?.value || "");
          const confirmPassword = String(confirmPassInput?.value || "");
          if (newPassword.length < 12) {
            if (customerAuthStatus) customerAuthStatus.textContent = "Password must be at least 12 characters long.";
            newPassInput?.focus();
            return;
          }
          if (newPassword !== confirmPassword) {
            if (customerAuthStatus) customerAuthStatus.textContent = "Passwords do not match.";
            confirmPassInput?.focus();
            return;
          }
          if (customerAuthStatus) customerAuthStatus.textContent = "Updating password…";
          await window.storefrontApi.confirmPasswordReset({ email, code, newPassword });
          showModalResetForm(false);
          const loginEmailField = customerLoginForm?.querySelector('input[name="email"]');
          if (loginEmailField) loginEmailField.value = email;
          if (customerAuthStatus) customerAuthStatus.textContent = "Password updated! You can now sign in with your new password.";
        }
      } catch (err) {
        if (customerAuthStatus) customerAuthStatus.textContent = err?.message || "Could not complete password reset.";
      } finally {
        if (resetSubmitBtn) resetSubmitBtn.disabled = false;
      }
    });
    document.getElementById("closeCustomerAuthBtn")?.addEventListener("click", closeCustomerAuthModal);
    customerAuthOverlay.addEventListener("click", event => {
      if (event.target === customerAuthOverlay) closeCustomerAuthModal();
    });
    document.addEventListener("keydown", event => {
      if (!customerAuthOverlay.classList.contains("is-open")) return;
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        closeCustomerAuthModal();
        return;
      }
      if (event.key === "Tab") {
        const focusables = [...customerAuthOverlay.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
          .filter(el => el.offsetParent !== null);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });

    function readLoginLocation(timeoutMs = 4500) {
      if (!navigator.geolocation) return Promise.resolve(null);
      return new Promise(resolve => {
        let settled = false;
        const done = val => {
          if (settled) return;
          settled = true;
          resolve(val);
        };
        const timer = setTimeout(() => done(null), timeoutMs);
        navigator.geolocation.getCurrentPosition(
          pos => {
            clearTimeout(timer);
            done({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy
            });
          },
          () => {
            clearTimeout(timer);
            done(null);
          },
          { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 }
        );
      });
    }

    customerLoginForm?.addEventListener("submit", async event => {
      event.preventDefault();
      const submitBtn = customerLoginForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      if (customerAuthStatus) customerAuthStatus.textContent = "Signing in...";
      try {
        const formData = new FormData(customerLoginForm);
        const mfaInput = customerLoginForm.querySelector('input[name="mfaCode"]');
        const isMfaStep = Boolean(mfaInput && !mfaInput.closest('[data-mfa-step]')?.hidden);
        const [csrfToken, browserLocation] = await Promise.all([
          getCsrfToken(),
          isMfaStep ? Promise.resolve(null) : readLoginLocation()
        ]);
        const res = await fetch(isMfaStep ? "/api/v1/auth/mfa/verify" : "/api/v1/auth/login", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
          body: JSON.stringify(isMfaStep
            ? { code: String(mfaInput.value || "").trim() }
            : {
                email: String(formData.get("email") || "").trim(),
                password: String(formData.get("password") || ""),
                ...(browserLocation ? { location: browserLocation } : {})
              })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (isMfaStep && (res.status === 400 || String(data.error || "").toLowerCase().includes("too many"))) {
            resetModalMfaStep();
          }
          if (customerAuthStatus) customerAuthStatus.textContent = data.error || "Sign in failed.";
          return;
        }
        if (data.mfaRequired) {
          let mfaStep = customerLoginForm.querySelector('[data-mfa-step]');
          if (!mfaStep) {
            mfaStep = document.createElement('label');
            mfaStep.className = 'auth-field';
            mfaStep.setAttribute('data-mfa-step', 'true');
            mfaStep.innerHTML = '<span>6-Digit Verification Code</span><input type="text" name="mfaCode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required placeholder="Enter 6-digit code">';
            customerLoginForm.insertBefore(mfaStep, submitBtn);
          }
          mfaStep.hidden = false;
          const mfaField = mfaStep.querySelector('input');
          if (mfaField) {
            mfaField.disabled = false;
            mfaField.required = true;
            mfaField.value = "";
            mfaField.focus();
          }
          if (submitBtn) submitBtn.textContent = "Verify Code";
          if (customerAuthStatus) customerAuthStatus.textContent = data.message || "Enter the 6-digit code sent to your email.";
          return;
        }
        const userRole = data.user?.role;
        if (userRole === "super_admin") {
          window.location.replace("/owner-admin/");
          return;
        }
        if (userRole === "admin") {
          window.location.replace("/branch-admin/");
          return;
        }
        window.angelizAuthenticatedCustomer = data.user;
        window.storefrontApi?.invalidateAuthCache?.();
        localStorage.removeItem("angeliz_static_customer_signed_out");
        const shouldStay = stayOnViewAfterLogin;
        stayOnViewAfterLogin = false;
        closeCustomerAuthModal();
        document.dispatchEvent(new CustomEvent("storefront:auth-changed", { detail: { user: data.user } }));
        window.storefrontApi?.get("/api/storefront/favorites").then(favs => {
          localStorage.setItem("angeliz_header_favorites", JSON.stringify(Array.isArray(favs) ? favs : []));
          document.dispatchEvent(new CustomEvent("header:mock-favorites-updated", { detail: { favorites: favs || [] } }));
        }).catch(() => {});
        if (!shouldStay) {
          document.dispatchEvent(new CustomEvent("storefront:show-profile"));
        }
      } catch (err) {
        if (customerAuthStatus) customerAuthStatus.textContent = err.message || "Unable to sign in right now.";
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  window.angelizOpenCustomerAuth = openCustomerAuthModal;
  window.angelizFetchCustomerSession = fetchCustomerSession;

  // Bind core header controls immediately so nav, search, favorites, and profile always work
  // even while catalog data is loading or if the catalog request fails.
  (function bindCoreHeaderControls() {
    if (window.__storefrontCoreHeaderBound) return;
    window.__storefrontCoreHeaderBound = true;

    const navHeader = document.querySelector(".navbar");
    const navMenu = document.getElementById("navMenu");
    const navToggle = document.getElementById("navToggle");
    const navSearchBox = document.getElementById("navSearchBox");
    const navSearchToggle = document.getElementById("navSearchToggle");
    const headerSearch = document.getElementById("headerSearch");
    const searchResults = document.getElementById("searchResults");
    const favoritesTrigger = document.getElementById("navFavIcon");
    const favoritesOverlay = document.getElementById("favOverlay");
    const favoritesList = document.getElementById("favItemsList");
    const favoritesBadge = document.getElementById("favCount");

    function setNavOpen(isOpen) {
      if (!navMenu || !navToggle) return;
      navMenu.classList.toggle("is-open", isOpen);
      navToggle.setAttribute("aria-expanded", String(isOpen));
      navToggle.setAttribute("aria-label", isOpen ? "Close navigation menu" : "Open navigation menu");
      const icon = navToggle.querySelector("i");
      if (icon) icon.className = isOpen ? "fa-solid fa-xmark" : "fa-solid fa-bars";
    }

    function closeSearch(restoreFocus = false) {
      if (!navSearchBox || !navSearchBox.classList.contains("is-open")) return;
      navSearchBox.classList.remove("is-open");
      navSearchToggle?.setAttribute("aria-expanded", "false");
      navSearchToggle?.setAttribute("aria-label", "Open search");
      navHeader?.classList.remove("search-expanded");
      if (searchResults) searchResults.hidden = true;
      if (restoreFocus) navSearchToggle?.focus();
    }

    function renderFallbackSearch() {
      if (window.__storefrontInteractionsLoaded) return;
      if (!headerSearch || !searchResults) return;
      const q = headerSearch.value.trim().toLowerCase();
      if (!q) {
        searchResults.hidden = true;
        return;
      }
      const products = window.storefrontData?.products || [];
      const matches = products.filter(p => `${p.name} ${p.category}`.toLowerCase().includes(q));
      searchResults.hidden = false;
      searchResults.classList.toggle("is-message", matches.length === 0);
      if (!matches.length) {
        searchResults.textContent = products.length ? "No matching treats found." : "Catalog is unavailable right now.";
        return;
      }
      searchResults.replaceChildren();
      matches.forEach(p => {
        const row = document.createElement("div");
        row.className = "search-result";
        row.setAttribute("role", "listitem");
        const a = document.createElement("a");
        a.className = "search-result-details";
        a.href = "#menu";
        a.dataset.viewProduct = p.id;
        const strong = document.createElement("strong");
        strong.textContent = p.name;
        const span = document.createElement("span");
        span.textContent = `${p.category} · ${p.price}`;
        a.append(strong, span);
        row.append(a);
        searchResults.append(row);
      });
    }

    function openFavPanel() {
      if (!favoritesOverlay || !favoritesTrigger) return;
      if (!window.__storefrontInteractionsLoaded && favoritesList && !favoritesList.children.length) {
        favoritesList.innerHTML = '<div class="favorites-empty"><i class="fa-regular fa-heart" aria-hidden="true"></i><strong>No favorites yet</strong><span>Save a treat you love and it will appear here.</span></div>';
        if (favoritesBadge) favoritesBadge.textContent = "0";
      }
      favoritesOverlay.classList.add("is-open");
      favoritesOverlay.setAttribute("aria-hidden", "false");
      favoritesTrigger.setAttribute("aria-expanded", "true");
      document.body.classList.add("panel-open");
      favoritesOverlay.querySelector("[data-close-panel]")?.focus();
    }

    function closeFavPanel() {
      if (!favoritesOverlay) return;
      favoritesOverlay.classList.remove("is-open");
      favoritesOverlay.setAttribute("aria-hidden", "true");
      favoritesTrigger?.setAttribute("aria-expanded", "false");
      if (!document.querySelector(".panel-overlay.is-open")) {
        document.body.classList.remove("panel-open");
      }
    }

    navToggle?.addEventListener("click", () => {
      const opening = !navMenu?.classList.contains("is-open");
      if (opening) closeSearch();
      setNavOpen(Boolean(opening));
    });

    navMenu?.querySelectorAll(".nav-link").forEach(link => {
      link.addEventListener("click", () => setNavOpen(false));
    });

    navSearchToggle?.addEventListener("click", event => {
      event.stopPropagation();
      if (!navSearchBox) return;
      if (navSearchBox.classList.contains("is-open")) {
        closeSearch();
        return;
      }
      setNavOpen(false);
      navSearchBox.classList.add("is-open");
      navSearchToggle.setAttribute("aria-expanded", "true");
      navSearchToggle.setAttribute("aria-label", "Close search");
      navHeader?.classList.add("search-expanded");
      setTimeout(() => headerSearch?.focus(), 0);
      renderFallbackSearch();
    });

    headerSearch?.addEventListener("input", renderFallbackSearch);
    headerSearch?.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      headerSearch.value = "";
      if (searchResults) searchResults.hidden = true;
      closeSearch(true);
    });

    navSearchBox?.addEventListener("focusout", event => {
      if (!navSearchBox.classList.contains("is-open")) return;
      if (event.relatedTarget instanceof Node && navSearchBox.contains(event.relatedTarget)) return;
      closeSearch();
    });

    document.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      if (document.getElementById("customerAuthOverlay")?.classList.contains("is-open")) return;
      if (favoritesOverlay?.classList.contains("is-open")) {
        closeFavPanel();
        favoritesTrigger?.focus();
      }
    });

    document.addEventListener("pointerdown", event => {
      if (navSearchBox?.classList.contains("is-open") && !navSearchBox.contains(event.target)) {
        closeSearch();
      }
      if (navMenu?.classList.contains("is-open") && !navHeader?.contains(event.target)) {
        setNavOpen(false);
      }
    });

    favoritesTrigger?.addEventListener("click", () => {
      setNavOpen(false);
      closeSearch();
      if (!window.__storefrontInteractionsLoaded) openFavPanel();
    });

    favoritesOverlay?.addEventListener("click", event => {
      if (window.__storefrontInteractionsLoaded) return;
      if (
        event.target === favoritesOverlay
        || event.target.closest("[data-close-panel]")
        || event.target.closest('a[href^="#"]')
      ) {
        closeFavPanel();
      }
    });

    profileTrigger.addEventListener("click", () => {
      setNavOpen(false);
      document.dispatchEvent(new CustomEvent("storefront:show-profile"));
    });
  })();

  const fragmentViews = {
    profile: {
      event: "storefront:show-profile",
      label: "the customer profile",
      fragment: { path: "html/profile.html", selector: "main#storefrontProfile" },
      stylesheet: { path: "css/profile.css", id: "storefrontProfileStylesheet" },
      script: {
        path: "js/profile.js",
        id: "storefrontProfileScript",
        initializer: "initializeProfileFragment"
      },
      errorMessage: "The customer profile could not be loaded. Please try again.",
      toggleToPrevious: true,
      backFallbackHash: "#home",
      homeNavigation: "restore",
      onEnter(root) {
        root.querySelector("h1")?.focus();
        profileTrigger.setAttribute("aria-expanded", "true");
        profileTrigger.setAttribute("aria-label", "Close customer profile");
      },
      onError: closeProfileTrigger,
      onLeave() {
        window.__angelizProfileAbort?.abort();
        closeProfileTrigger();
      }
    },
    "product-detail": {
      event: "storefront:show-product-detail",
      label: "the product details",
      fragment: { path: "html/product-detail.html", selector: "main#storefrontProductDetail" },
      stylesheet: { path: "css/product-detail.css", id: "storefrontProductDetailStylesheet" },
      script: {
        path: "js/product-detail.js",
        id: "storefrontProductDetailScript",
        initializer: "initializeProductDetailFragment"
      },
      errorMessage: "The product details could not be loaded. Please try again.",
      homeNavigation: "restore",
      backFallbackHash: "#menu",
      canOpen() {
        return true;
      },
      validate(detail) {
        if (!detail?.product || typeof detail.product.id !== "string" || !detail.product.details) {
          throw new TypeError("The selected product is missing static detail data.");
        }
        if (typeof detail.imageUrl !== "string" || !detail.imageUrl) {
          throw new TypeError("The selected product image is missing.");
        }
      },
      initialize(root, detail) {
        return window.initializeProductDetailFragment(root, detail.product, detail.imageUrl);
      }
    },
    "customization-wizard": {
      event: "storefront:show-customization-wizard",
      label: "the cake customization wizard",
      fragment: { path: "html/customization.html", selector: "main#storefrontCustomizationWizard" },
      stylesheet: { path: "css/customization.css", id: "storefrontCustomizationStylesheet" },
      script: {
        path: "js/customization.js",
        id: "storefrontCustomizationScript",
        initializer: "initializeCustomizationWizard"
      },
      errorMessage: "The cake customization wizard could not be loaded. Please try again.",
      homeNavigation: "restore",
      backFallbackHash: "#customize",
      canOpen(activeView) {
        return activeView === "home";
      },
      async initialize(root) {
        await window.initializeCustomizationWizard(root, {
          onPlaceOrder: async order => {
            const design = await window.storefrontApi.post("/api/storefront/saved-designs", {
              name: order.designName,
              email: order.email,
              selections: order.selections,
              referenceImages: order.referenceImages,
              dedication: order.dedication,
              notes: order.notes
            });
            const placedOrder = await window.storefrontApi.post("/api/storefront/orders", {
              ...order,
              type: "custom-cake",
              customerEmail: order.email,
              savedDesignId: design.id,
              referenceImages: order.referenceImages
            });
            return { ...placedOrder, savedDesign: design };
          }
        });
      }
    },
    "service-package": {
      event: "storefront:show-service-package",
      label: "the service package",
      fragment: { path: "html/service-package.html", selector: "main#storefrontServicePackage" },
      stylesheet: { path: "css/service-package.css", id: "storefrontServicePackageStylesheet" },
      script: {
        path: "js/service-package.js",
        id: "storefrontServicePackageScript",
        initializer: "initializeServicePackageFragment"
      },
      errorMessage: "The package details could not be loaded. Please try again.",
      homeNavigation: "restore",
      backFallbackHash: "#services",
      canOpen(activeView) {
        return activeView === "home";
      },
      validate(detail) {
        const offering = detail?.packageOffering;
        const hasProductItems = Array.isArray(offering?.itemIds) && offering.itemIds.length > 0;
        const hasFixedInclusions = Array.isArray(offering?.inclusions) && offering.inclusions.length > 0;
        if (
          !offering
          || typeof offering.id !== "string"
          || typeof offering.title !== "string"
          || (!hasProductItems && !hasFixedInclusions)
          || !Array.isArray(detail.products)
        ) {
          throw new TypeError("The selected package is missing static package data.");
        }
        if (typeof detail.imageUrl !== "string" || !detail.imageUrl) {
          throw new TypeError("The selected package image is missing.");
        }
      },
      initialize(root, detail) {
        window.initializeServicePackageFragment(
          root,
          detail.packageOffering,
          detail.products,
          detail.imageUrl,
          order => window.storefrontApi.post("/api/storefront/orders", {
            ...order,
            type: "package",
            packageId: detail.packageOffering.id,
            customerEmail: order.order?.customerEmail
          })
        );
      }
    },
    checkout: {
      event: "storefront:show-checkout",
      label: "checkout",
      fragment: { path: "html/checkout.html", selector: "main#storefrontCheckout" },
      stylesheet: { path: "css/checkout.css", id: "storefrontCheckoutStylesheet" },
      script: {
        path: "js/checkout.js",
        id: "storefrontCheckoutScript",
        initializer: "initializeCheckoutFragment"
      },
      errorMessage: "Checkout could not be loaded. Please try again.",
      homeNavigation: "restore",
      backFallbackHash: "#menu",
      canOpen(activeView) {
        return activeView === "product-detail";
      },
      validate(detail) {
        if (!detail?.product || typeof detail.product.id !== "string" || typeof detail.product.name !== "string") {
          throw new TypeError("The selected product is missing checkout information.");
        }
        if (typeof detail.imageUrl !== "string" || !detail.imageUrl) {
          throw new TypeError("The selected product image is missing.");
        }
      },
      initialize(root, detail) {
        window.initializeCheckoutFragment(root, detail.product, detail.imageUrl, {
          onPlaceOrder: order => window.storefrontApi.post("/api/storefront/orders", {
            ...order,
            type: "product",
            productId: detail.product.id,
            customerEmail: order.customerEmail
          })
        });
      }
    }
  };

  let activeView = "home";
  let activeViewDetail = null;
  let homepageMain = null;
  let viewRequest = null;
  const viewHistory = [];
  const stylesheetPromises = new Map();
  const scriptPromises = new Map();

  function closeProfileTrigger() {
    profileTrigger.setAttribute("aria-expanded", "false");
    profileTrigger.setAttribute("aria-label", "Open customer profile");
  }

  function announceViewChange() {
    document.dispatchEvent(new CustomEvent("storefront:view-changed", {
      detail: { view: activeView }
    }));
  }

  async function fetchMain(path, selector) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`${path} request failed with status ${response.status}.`);

    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const main = page.querySelector(selector);
    if (!main) throw new Error(`${path} is missing ${selector}.`);

    return document.importNode(main, true);
  }

  function loadStylesheet(asset) {
    if (stylesheetPromises.has(asset.id)) return stylesheetPromises.get(asset.id);
    const existing = document.getElementById(asset.id);
    if (existing) return Promise.resolve(existing);

    const stylesheet = document.createElement("link");
    stylesheet.id = asset.id;
    stylesheet.rel = "stylesheet";
    stylesheet.href = asset.path;

    const request = new Promise((resolve, reject) => {
      stylesheet.addEventListener("load", () => resolve(stylesheet), { once: true });
      stylesheet.addEventListener("error", () => reject(new Error(`Could not load ${asset.path}.`)), { once: true });
      document.head.append(stylesheet);
    }).catch(error => {
      stylesheet.remove();
      stylesheetPromises.delete(asset.id);
      throw error;
    });

    stylesheetPromises.set(asset.id, request);
    return request;
  }

  function loadScript(asset) {
    if (typeof window[asset.initializer] === "function") return Promise.resolve();
    if (scriptPromises.has(asset.id)) return scriptPromises.get(asset.id);

    const script = document.createElement("script");
    script.id = asset.id;
    script.src = asset.path;
    const request = new Promise((resolve, reject) => {
      script.addEventListener("load", () => resolve(), { once: true });
      script.addEventListener("error", () => reject(new Error(`Could not load ${asset.path}.`)), { once: true });
      document.body.append(script);
    }).then(() => {
      if (typeof window[asset.initializer] !== "function") {
        throw new Error(`${asset.path} did not expose ${asset.initializer}.`);
      }
    }).catch(error => {
      script.remove();
      scriptPromises.delete(asset.id);
      throw error;
    });

    scriptPromises.set(asset.id, request);
    return request;
  }

  function showViewError(name, error) {
    const view = fragmentViews[name];
    console.error(`Could not display ${view.label}.`, error);
    activeView = "home";
    activeViewDetail = null;
    viewHistory.length = 0;
    mount.setAttribute("aria-busy", "false");
    if (homepageMain) mount.replaceChildren(homepageMain);
    announceViewChange();

    const status = document.createElement("p");
    status.setAttribute("role", "alert");
    status.textContent = view.errorMessage;
    mount.append(status);

    if (view.stylesheet) {
      document.getElementById(view.stylesheet.id)?.remove();
      stylesheetPromises.delete(view.stylesheet.id);
    }
    view.onError?.();
  }

  function createStorefrontViewSkeleton() {
    const wrap = document.createElement("div");
    wrap.className = "sf-skeleton-view";
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML =
      '<div class="sf-skel sf-skel-pill" style="width:110px;height:36px;"></div>' +
      '<div class="sf-skeleton-view-body">' +
        '<div class="sf-skel" style="width:100%;height:260px;border-radius:16px;"></div>' +
        '<div style="display:flex;flex-direction:column;gap:14px;">' +
          '<div class="sf-skel sf-skel-line" style="width:120px;height:14px;"></div>' +
          '<div class="sf-skel sf-skel-line" style="width:68%;height:34px;"></div>' +
          '<div class="sf-skel sf-skel-line" style="width:92%;height:16px;"></div>' +
          '<div class="sf-skel sf-skel-line" style="width:84%;height:16px;"></div>' +
          '<div class="sf-skel sf-skel-line" style="width:40%;height:24px;margin-top:8px;"></div>' +
          '<div class="sf-skel sf-skel-pill" style="width:180px;height:44px;margin-top:8px;"></div>' +
        '</div>' +
      '</div>';
    return wrap;
  }

  async function injectView(name, detail, recordHistory = true, token = navToken) {
    const view = fragmentViews[name];
    if (!view) throw new RangeError(`Unknown storefront view: ${name}`);

    try {
      view.validate?.(detail);
      mount.setAttribute("aria-busy", "true");
      mount.replaceChildren(createStorefrontViewSkeleton());
      window.scrollTo({ top: 0, behavior: "instant" });

      const assets = [
        fetchMain(view.fragment.path, view.fragment.selector),
        view.stylesheet ? loadStylesheet(view.stylesheet) : Promise.resolve(),
        view.script ? loadScript(view.script) : Promise.resolve()
      ];
      const [fragment] = await Promise.all(assets);
      if (token !== navToken) return;
      const previousView = {
        name: activeView,
        detail: activeViewDetail,
        hash: window.location.hash || "#home",
        scrollY: window.scrollY
      };
      fragmentViews[activeView]?.onLeave?.();
      mount.replaceChildren(fragment);
      window.scrollTo({ top: 0, behavior: "instant" });

      if (view.initialize) await view.initialize(fragment, detail);
      else if (view.script) await window[view.script.initializer](fragment, detail);
      if (token !== navToken) return;
      view.onEnter?.(fragment, detail);
      if (recordHistory) viewHistory.push(previousView);
      activeView = name;
      activeViewDetail = detail;
      mount.setAttribute("aria-busy", "false");
      announceViewChange();
    } catch (error) {
      if (token !== navToken) return;
      showViewError(name, error);
    }
  }

  let navToken = 0;

  function restoreHomepage(hash, scrollY) {
    navToken += 1;
    viewRequest = null;
    if (!homepageMain) throw new Error("The original storefront homepage is unavailable.");
    fragmentViews[activeView]?.onLeave?.();
    mount.replaceChildren(homepageMain);
    activeView = "home";
    activeViewDetail = null;
    viewHistory.length = 0;
    mount.setAttribute("aria-busy", "false");
    const destinationHash = hash || "#home";
    window.location.hash = destinationHash;
    if (Number.isFinite(scrollY)) {
      window.scrollTo({ top: scrollY, behavior: "instant" });
    } else {
      document.getElementById(destinationHash.slice(1))?.scrollIntoView();
    }
    announceViewChange();
  }

  function restorePreviousView(fallbackHash) {
    if (viewRequest) return;
    const previousView = viewHistory.pop();
    if (!previousView || previousView.name === "home") {
      restoreHomepage(previousView?.hash || fallbackHash, previousView?.scrollY);
      return;
    }

    const token = ++navToken;
    viewRequest = injectView(previousView.name, previousView.detail, false, token).finally(() => {
      if (token === navToken) viewRequest = null;
    });
  }

  Object.entries(fragmentViews).forEach(([name, view]) => {
    document.addEventListener(view.event, async event => {
      if (viewRequest) return;
      const token = ++navToken;
      if (name === "profile" && activeView !== name) {
        viewRequest = Promise.resolve();
        const authUser = await fetchCustomerSession();
        if (token !== navToken) return;
        window.angelizAuthenticatedCustomer = authUser;
        if (!authUser && customerAuthOverlay && !event.detail?.allowPreview) {
          viewRequest = null;
          openCustomerAuthModal("login", { statusMessage: lastSessionError || "" });
          return;
        }
        viewRequest = null;
      }
      if (view.toggleToPrevious && activeView === name) {
        restorePreviousView(view.backFallbackHash);
        return;
      }
      if (view.canOpen && !view.canOpen(activeView, event.detail)) return;
      if (viewRequest) return;

      viewRequest = injectView(name, event.detail, true, token).finally(() => {
        if (token === navToken) viewRequest = null;
      });
    });
  });

  document.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    const customizeButton = event.target.closest("#startCustomizingBtn");
    if (customizeButton) {
      event.preventDefault();
      document.dispatchEvent(new CustomEvent("storefront:show-customization-wizard"));
      return;
    }
    if (activeView === "home") return;
    const view = fragmentViews[activeView];
    const backLink = event.target.closest("[data-storefront-back]");
    if (backLink) {
      event.preventDefault();
      restorePreviousView(view.backFallbackHash || "#home");
      return;
    }
    const hashLink = event.target.closest('a[href^="#"]');
    const destinationHash = hashLink?.getAttribute("href");
    if (!destinationHash) return;

    event.preventDefault();
    if (view.homeNavigation === "restore") {
      restoreHomepage(destinationHash);
    } else {
      window.location.href = `index.html${destinationHash}`;
    }
  });

  try {
    mount.setAttribute("aria-busy", "true");
    homepageMain = await fetchMain("html/homepage.html", "main#storefrontHome");
    mount.replaceChildren(homepageMain);
    mount.setAttribute("aria-busy", "false");
  } catch (error) {
    console.error("Could not inject the storefront homepage.", error);
    const status = document.createElement("p");
    status.setAttribute("role", "alert");
    status.textContent = "The homepage could not be loaded. Please reload the page.";
    mount.replaceChildren(status);
    mount.setAttribute("aria-busy", "false");
    return;
  }

  try {
    mount.setAttribute("aria-busy", "true");
    const [settings, categories, products, services, serviceCategories, gallery, feedbacks, location, locations, about, contact, paymentMethods, favorites, customizationOptions, promotions] = await Promise.all([
      "/api/storefront/settings",
      "/api/storefront/categories",
      "/api/storefront/products",
      "/api/storefront/services",
      "/api/storefront/service-categories",
      "/api/storefront/gallery",
      "/api/storefront/reviews",
      "/api/storefront/location",
      "/api/storefront/locations",
      "/api/storefront/about",
      "/api/storefront/contact",
      "/api/storefront/payment-methods",
      "/api/storefront/favorites",
      "/api/storefront/customization-options",
      "/api/storefront/promotions"
    ].map(path => window.storefrontApi.get(path)));

    const dbCategories = Array.isArray(categories) && categories.length
      ? categories.map(cat => ({
          id: cat.id,
          label: cat.label || cat.name || "Menu",
          productCategories: Array.isArray(cat.productCategories) && cat.productCategories.length
            ? cat.productCategories
            : [cat.label || cat.name || "Menu"]
        }))
      : [];
    const mergedProducts = Array.isArray(products) ? products : [];

    window.storefrontData = {
      settings,
      heroSlides: settings.heroSlides,
      categories: dbCategories,
      products: mergedProducts,
      services,
      serviceCategories,
      gallery,
      feedbacks,
      location,
      locations,
      about,
      contact,
      paymentMethods,
      favorites,
      customizationOptions,
      promotions: Array.isArray(promotions) ? promotions : []
    };

    hideConnectionBanner();
    const homepageInteractions = { path: "index.js", id: "storefrontInteractionsScript" };
    const script = document.createElement("script");
    script.id = homepageInteractions.id;
    script.src = homepageInteractions.path;
    await new Promise((resolve, reject) => {
      script.addEventListener("load", resolve, { once: true });
      script.addEventListener("error", () => reject(new Error(`Could not load ${homepageInteractions.path}.`)), { once: true });
      document.body.append(script);
    });
  } catch (error) {
    console.error("Could not initialize storefront interactions.", error);
    showConnectionBanner(error?.message || "Couldn't load data. Please check your internet connection and try again.");
  }
})();

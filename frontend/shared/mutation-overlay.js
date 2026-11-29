(function () {
  "use strict";

  if (window.__angelizMutationOverlayInstalled || typeof window.fetch !== "function") {
    return;
  }
  window.__angelizMutationOverlayInstalled = true;

  const OVERLAY_ID = "angelizMutationOverlay";
  const STYLE_ID = "angelizMutationOverlayStyles";
  const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);
  const IGNORED_PATH_PATTERNS = [
    /\/api\/v1\/public\/shipping\/quote(?:$|\?)/i
  ];

  let inFlightCount = 0;
  let activeOverlayState = "idle"; // "idle" | "loading" | "success" | "error"
  let hideTimerId = null;
  let dialogEl = null;
  let spinnerEl = null;
  let iconEl = null;
  let titleEl = null;
  let messageEl = null;
  let dismissBtnEl = null;

  function injectStyles() {
    if (document.getElementById(STYLE_ID) || !document.head) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      dialog#${OVERLAY_ID} {
        position: fixed;
        inset: 0;
        margin: auto;
        border: 1px solid #f5d5de;
        border-radius: 20px;
        background: #ffffff;
        color: #3a2830;
        padding: 26px 28px;
        width: min(380px, calc(100vw - 32px));
        box-shadow: 0 24px 60px rgba(58, 40, 48, 0.18);
        font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        text-align: center;
        z-index: 2147483647;
        outline: none;
      }
      dialog#${OVERLAY_ID}::backdrop {
        background: rgba(58, 40, 48, 0.42);
        backdrop-filter: blur(4px);
      }
      dialog#${OVERLAY_ID}[hidden],
      dialog#${OVERLAY_ID}:not([open]) {
        display: none;
      }
      #${OVERLAY_ID} .amo-body {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
      }
      #${OVERLAY_ID} .amo-spinner {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        border: 3.5px solid #fdf0f3;
        border-top-color: #0f766e;
        animation: amoSpin 0.8s linear infinite;
      }
      #${OVERLAY_ID} .amo-icon {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        display: grid;
        place-items: center;
        font-size: 20px;
        font-weight: 800;
      }
      #${OVERLAY_ID} .amo-icon.is-success {
        background: rgba(45, 212, 191, 0.16);
        color: #0f766e;
      }
      #${OVERLAY_ID} .amo-icon.is-error {
        background: #fdebec;
        color: #b91c1c;
      }
      #${OVERLAY_ID} .amo-title {
        margin: 0;
        font-size: 1.05rem;
        font-weight: 700;
        color: #9a4560;
      }
      #${OVERLAY_ID} .amo-msg {
        margin: 0;
        font-size: 0.92rem;
        line-height: 1.45;
        color: #6b5058;
      }
      #${OVERLAY_ID} .amo-dismiss {
        margin-top: 4px;
        border: 0;
        border-radius: 999px;
        background: linear-gradient(135deg, #b85a7a, #9a4560);
        color: #fff;
        font: inherit;
        font-size: 0.88rem;
        font-weight: 700;
        padding: 9px 22px;
        cursor: pointer;
      }
      #${OVERLAY_ID} .amo-dismiss:hover {
        background: linear-gradient(135deg, #2dd4bf, #0f766e);
      }
      @keyframes amoSpin {
        to { transform: rotate(360deg); }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureDialog() {
    injectStyles();
    if (dialogEl && dialogEl.isConnected) return dialogEl;
    const existing = document.getElementById(OVERLAY_ID);
    if (existing) {
      dialogEl = existing;
      spinnerEl = existing.querySelector(".amo-spinner");
      iconEl = existing.querySelector(".amo-icon");
      titleEl = existing.querySelector(".amo-title");
      messageEl = existing.querySelector(".amo-msg");
      dismissBtnEl = existing.querySelector(".amo-dismiss");
      return dialogEl;
    }
    if (!document.body) return null;

    dialogEl = document.createElement("dialog");
    dialogEl.id = OVERLAY_ID;
    dialogEl.setAttribute("aria-live", "assertive");
    dialogEl.setAttribute("aria-busy", "true");
    dialogEl.innerHTML = `
      <div class="amo-body">
        <div class="amo-spinner" aria-hidden="true"></div>
        <div class="amo-icon" hidden aria-hidden="true"></div>
        <h3 class="amo-title">Please wait…</h3>
        <p class="amo-msg">Processing your request…</p>
        <button type="button" class="amo-dismiss" hidden>OK</button>
      </div>
    `;
    spinnerEl = dialogEl.querySelector(".amo-spinner");
    iconEl = dialogEl.querySelector(".amo-icon");
    titleEl = dialogEl.querySelector(".amo-title");
    messageEl = dialogEl.querySelector(".amo-msg");
    dismissBtnEl = dialogEl.querySelector(".amo-dismiss");

    dialogEl.addEventListener("cancel", function (event) {
      if (inFlightCount > 0 || activeOverlayState === "loading") {
        event.preventDefault();
      }
    });
    dismissBtnEl.addEventListener("click", function () {
      hideOverlayNow();
    });
    dialogEl.addEventListener("click", function (event) {
      if (inFlightCount === 0 && activeOverlayState !== "loading" && event.target === dialogEl) {
        hideOverlayNow();
      }
    });

    document.body.appendChild(dialogEl);
    return dialogEl;
  }

  function hideOverlayNow() {
    if (hideTimerId) {
      clearTimeout(hideTimerId);
      hideTimerId = null;
    }
    activeOverlayState = "idle";
    if (dialogEl) {
      dialogEl.setAttribute("aria-busy", "false");
      if (dialogEl.open) {
        try {
          dialogEl.close();
        } catch (_) {}
      }
    }
  }

  function sanitizeText(text) {
    if (!text) return "";
    return String(text)
      .replace(/\s*\(HTTP\s*\d+\)/gi, "")
      .replace(/\bfrom (the )?(database|backend|db)\b/gi, "")
      .replace(/\bto (the )?(database|backend|db)\b/gi, "")
      .replace(/\bin (the )?(database|backend|db)\b/gi, "")
      .replace(/\b(database|backend)\b/gi, "records")
      .replace(/\bDB\b/g, "records")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function describeAction(method, url) {
    const path = String(url || "").toLowerCase();
    if (path.includes("/paymongo/checkout")) {
      return {
        loadingTitle: "Processing Payment…",
        loadingMessage: "Please wait while we process your payment.",
        successTitle: "Payment Updated",
        successMessage: "Your payment has been processed."
      };
    }
    if (path.includes("/received")) {
      return {
        loadingTitle: "Confirming Receipt…",
        loadingMessage: "Updating your order status.",
        successTitle: "Order Received",
        successMessage: "Thank you for confirming receipt."
      };
    }
    if (path.includes("/feedback") || path.includes("/reviews")) {
      return {
        loadingTitle: "Submitting Feedback…",
        loadingMessage: "Saving your rating and review.",
        successTitle: "Thank You!",
        successMessage: "Your feedback has been submitted."
      };
    }
    if (path.includes("/customer/orders")) {
      return {
        loadingTitle: "Placing Order…",
        loadingMessage: "Please wait while we place your order.",
        successTitle: "Order Placed",
        successMessage: "Your order has been placed."
      };
    }
    if (path.includes("/custom-cake-preview")) {
      return {
        loadingTitle: "Generating Preview…",
        loadingMessage: "Creating your cake design preview.",
        successTitle: "Preview Ready",
        successMessage: "Your cake preview is ready."
      };
    }
    if (path.includes("/custom-cake")) {
      return {
        loadingTitle: "Submitting Cake Request…",
        loadingMessage: "Please wait while we submit your custom cake details.",
        successTitle: "Request Submitted",
        successMessage: "Your custom cake request has been sent."
      };
    }
    if (path.includes("/catering-bookings")) {
      return {
        loadingTitle: method === "DELETE" ? "Removing Booking…" : "Saving Booking…",
        loadingMessage: "Please wait while we update your booking.",
        successTitle: method === "DELETE" ? "Booking Removed" : "Booking Saved",
        successMessage: method === "DELETE" ? "The booking has been removed." : "Your booking has been saved."
      };
    }
    if (path.includes("/inquiries")) {
      return {
        loadingTitle: "Sending Inquiry…",
        loadingMessage: "Please wait while we send your message.",
        successTitle: "Inquiry Sent",
        successMessage: "Thank you! Your inquiry has been received."
      };
    }
    if (path.includes("/login") || path.includes("/mfa")) {
      return {
        loadingTitle: "Signing In…",
        loadingMessage: "Verifying your credentials.",
        successTitle: "Signed In",
        successMessage: "Welcome back!"
      };
    }
    if (path.includes("/logout")) {
      return {
        loadingTitle: "Signing Out…",
        loadingMessage: "Please wait while we sign you out.",
        successTitle: "Signed Out",
        successMessage: "You have been signed out."
      };
    }
    if (path.includes("/register")) {
      return {
        loadingTitle: "Creating Account…",
        loadingMessage: "Setting up your account.",
        successTitle: "Account Created",
        successMessage: "Your account is ready."
      };
    }
    if (path.includes("/favorites")) {
      return {
        loadingTitle: "Updating Favorites…",
        loadingMessage: "Updating your favorites list.",
        successTitle: "Favorites Updated",
        successMessage: "Your favorites list has been updated."
      };
    }
    if (path.includes("/pos")) {
      return {
        loadingTitle: "Processing Sale…",
        loadingMessage: "Recording transaction details.",
        successTitle: "Sale Recorded",
        successMessage: "Transaction recorded successfully."
      };
    }
    if (method === "DELETE") {
      return {
        loadingTitle: "Removing…",
        loadingMessage: "Please wait while we remove this record.",
        successTitle: "Removed",
        successMessage: "The record has been removed."
      };
    }
    if (method === "PATCH" || method === "PUT") {
      return {
        loadingTitle: "Updating…",
        loadingMessage: "Saving your changes. Please wait.",
        successTitle: "Saved",
        successMessage: "Your changes have been saved."
      };
    }
    return {
      loadingTitle: "Saving…",
      loadingMessage: "Please wait while we complete your request.",
      successTitle: "Completed",
      successMessage: "Your request has been completed."
    };
  }

  function showLoading(actionInfo) {
    if (hideTimerId) {
      clearTimeout(hideTimerId);
      hideTimerId = null;
    }
    const dlg = ensureDialog();
    if (!dlg) return;

    activeOverlayState = "loading";
    dlg.setAttribute("aria-busy", "true");
    spinnerEl.hidden = false;
    iconEl.hidden = true;
    iconEl.className = "amo-icon";
    dismissBtnEl.hidden = true;
    titleEl.textContent = actionInfo.loadingTitle;
    messageEl.textContent = actionInfo.loadingMessage;

    if (document.activeElement && typeof document.activeElement.blur === "function" && !dlg.contains(document.activeElement)) {
      try {
        document.activeElement.blur();
      } catch (_) {}
    }

    if (!dlg.open) {
      try {
        dlg.showModal();
      } catch (_) {}
    }
  }

  function showCompletion(isSuccess, title, message, autoCloseMs) {
    const dlg = ensureDialog();
    if (!dlg) return;

    if (hideTimerId) {
      clearTimeout(hideTimerId);
      hideTimerId = null;
    }
    activeOverlayState = isSuccess ? "success" : "error";
    dlg.setAttribute("aria-busy", "false");
    spinnerEl.hidden = true;
    iconEl.hidden = false;
    iconEl.className = isSuccess ? "amo-icon is-success" : "amo-icon is-error";
    iconEl.textContent = isSuccess ? "✓" : "!";
    titleEl.textContent = sanitizeText(title) || (isSuccess ? "Completed" : "Action Failed");
    messageEl.textContent = sanitizeText(message) || (isSuccess ? "Changes saved." : "Something went wrong. Please try again.");
    dismissBtnEl.hidden = isSuccess;

    if (!dlg.open) {
      try {
        dlg.showModal();
      } catch (_) {}
    }

    hideTimerId = setTimeout(function () {
      if (inFlightCount === 0) {
        hideOverlayNow();
      }
    }, autoCloseMs);
  }

  function blockInputDuringMutation(event) {
    if (inFlightCount <= 0) return;
    if (event.type === "keydown" && event.key === "F5") return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  [
    "keydown",
    "keypress",
    "keyup",
    "mousedown",
    "pointerdown",
    "click",
    "submit",
    "touchstart",
    "input",
    "change"
  ].forEach(function (eventName) {
    window.addEventListener(eventName, blockInputDuringMutation, true);
  });

  function resolveRequestInfo(input, init) {
    let url = "";
    let method = "GET";
    let skipHeader = false;

    if (typeof input === "string") {
      url = input;
    } else if (input && typeof input.url === "string") {
      url = input.url;
      if (input.method) method = String(input.method);
      if (input.headers && typeof input.headers.get === "function") {
        skipHeader = input.headers.get("X-Skip-Loading-Overlay") === "1";
      }
    }

    if (init && init.method) {
      method = String(init.method);
    }
    method = method.toUpperCase();

    if (init && init.headers) {
      if (typeof init.headers.get === "function") {
        skipHeader = skipHeader || init.headers.get("X-Skip-Loading-Overlay") === "1";
      } else if (typeof init.headers === "object") {
        const hdr = init.headers["X-Skip-Loading-Overlay"] || init.headers["x-skip-loading-overlay"];
        skipHeader = skipHeader || String(hdr || "") === "1";
      }
    }

    return { url, method, skipHeader };
  }

  function shouldTrackRequest(info) {
    if (info.skipHeader) return false;
    if (!MUTATING_METHODS.has(info.method)) return false;
    const urlStr = String(info.url || "");
    if (!urlStr.includes("/api/")) return false;
    return !IGNORED_PATH_PATTERNS.some(function (rx) { return rx.test(urlStr); });
  }

  const originalFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const info = resolveRequestInfo(input, init);
    if (!shouldTrackRequest(info)) {
      return originalFetch(input, init);
    }

    const actionInfo = describeAction(info.method, info.url);
    inFlightCount += 1;
    showLoading(actionInfo);

    try {
      const response = await originalFetch(input, init);
      let body = null;
      try {
        body = await response.clone().json();
      } catch (_) {}

      inFlightCount = Math.max(0, inFlightCount - 1);
      if (inFlightCount === 0) {
        if (response.ok) {
          if (body && body.checkoutUrl) {
            showCompletion(true, "Redirecting to Payment…", "Opening the secure payment page.", 900);
          } else {
            const customMsg = (body && typeof body.message === "string" && body.message.trim())
              ? body.message.trim()
              : actionInfo.successMessage;
            showCompletion(true, actionInfo.successTitle, customMsg, 1100);
          }
        } else {
          const errMsg = (body && (body.error || body.message))
            ? String(body.error || body.message)
            : "Could not complete your request. Please try again.";
          showCompletion(false, "Unable to Complete", errMsg, 2600);
        }
      }
      return response;
    } catch (error) {
      inFlightCount = Math.max(0, inFlightCount - 1);
      if (inFlightCount === 0) {
        const errMsg = (error && error.message)
          ? String(error.message)
          : "Connection error. Please check your internet connection and try again.";
        showCompletion(false, "Request Failed", errMsg, 2600);
      }
      throw error;
    }
  };
})();

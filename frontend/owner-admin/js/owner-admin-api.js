"use strict";

/**
 * Owner Admin (Super Admin)-only API client & Auth Guard targeting /api/v1/admin/*.
 * Strictly separated from Storefront and Branch Admin request layers.
 */
(function () {
  const API_BASE = "/api/v1";
  let csrfTokenCache = "";
  let authState = {
    authenticated: false,
    user: null,
    profile: null,
    branches: [],
    activeBranchId: null
  };

  async function requestJson(url, options = {}) {
    const res = await fetch(url, {
      credentials: "include",
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && String(url || "").includes("/api/v1/admin/")) {
        authState.authenticated = false;
        authState.user = null;
        csrfTokenCache = "";
        if (typeof redirectToHomepage === "function") {
          redirectToHomepage();
        }
      }
      const err = new Error(data.error || data.message || `Request failed (${res.status})`);
      err.status = res.status;
      err.payload = data;
      throw err;
    }
    return data;
  }

  async function getCsrfToken(force = false) {
    if (csrfTokenCache && !force) return csrfTokenCache;
    const data = await requestJson(`${API_BASE}/auth/csrf`);
    csrfTokenCache = data.csrfToken || "";
    return csrfTokenCache;
  }

  async function mutateJson(method, url, body) {
    const token = await getCsrfToken();
    try {
      return await requestJson(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": token
        },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
    } catch (err) {
      if (err.status === 403 && /csrf/i.test(String(err.message || ""))) {
        const fresh = await getCsrfToken(true);
        return requestJson(url, {
          method,
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": fresh
          },
          body: body !== undefined ? JSON.stringify(body) : undefined
        });
      }
      throw err;
    }
  }

  function fitSidebarAdminName(nameEl) {
    if (!nameEl) return;
    const rawW = nameEl.parentElement?.clientWidth || 0;
    const availableWidth = rawW > 40 ? rawW : 216;
    nameEl.style.whiteSpace = "nowrap";
    for (const size of [16, 15, 14, 13, 12]) {
      nameEl.style.fontSize = `${size}px`;
      if (nameEl.scrollWidth <= availableWidth) {
        return;
      }
    }
    nameEl.style.whiteSpace = "normal";
    nameEl.style.fontSize = "13.5px";
    if (nameEl.scrollHeight > 72) {
      nameEl.style.fontSize = "12.5px";
    }
  }

  function applyProfileToShell() {
    const headerBrand = "Angeliz Cakes";
    const sidebarOwnerName = "Arch. Maria Mae Angela V. Guiriba";
    const initials = "MG";

    const nameEl = document.querySelector(".ac-name");
    const initialsEl = document.querySelector(".ac-avatar-initials");
    const headerNameEl = document.querySelector(".owner-admin-profile-name");
    if (nameEl) {
      nameEl.textContent = sidebarOwnerName;
      fitSidebarAdminName(nameEl);
      requestAnimationFrame(() => fitSidebarAdminName(nameEl));
    }
    if (initialsEl) initialsEl.textContent = initials;
    if (headerNameEl) {
      headerNameEl.textContent = headerBrand;
      headerNameEl.title = headerBrand;
    }
  }

  // Hide portal until active super_admin session is verified (prevents unauthenticated flash or Back-button rollback)
  document.documentElement.style.visibility = "hidden";

  function redirectToHomepage() {
    document.documentElement.style.visibility = "hidden";
    window.location.replace("/store-front/");
  }

  async function refreshSession() {
    try {
      const me = await requestJson(`${API_BASE}/auth/me`, { cache: "no-store" });
      if (me.user?.role !== "super_admin") {
        authState.authenticated = false;
        return false;
      }
      const [profileRes, ctxRes] = await Promise.all([
        requestJson(`${API_BASE}/admin/profile`, { cache: "no-store" }).catch(() => ({})),
        requestJson(`${API_BASE}/admin/branch-context`, { cache: "no-store" }).catch(() => ({}))
      ]);
      authState = {
        authenticated: true,
        user: me.user,
        profile: profileRes.profile || me.user,
        branches: Array.isArray(ctxRes.branches) ? ctxRes.branches : [],
        activeBranchId: ctxRes.activeBranchId ?? null
      };
      applyProfileToShell();
      return true;
    } catch (_err) {
      authState.authenticated = false;
      return false;
    }
  }

  let idleTimeoutTimer = null;
  let idleTimeoutMinutes = 30;
  let idleListenersBound = false;

  function resetIdleTimer() {
    if (!authState.authenticated) return;
    window.clearTimeout(idleTimeoutTimer);
    idleTimeoutTimer = window.setTimeout(() => {
      alert(`Your session timed out after ${idleMinutesOrDefault()} minutes of inactivity.`);
      logout();
    }, Math.max(1, idleTimeoutMinutes) * 60 * 1000);
  }

  function idleMinutesOrDefault() {
    return Number(idleTimeoutMinutes) || 30;
  }

  function applySystemSettings(settings) {
    if (!settings || typeof settings !== "object") return;
    window.angelizSystemSettings = settings;
    const match = String(settings.currency || "PHP (₱)").match(/\(([^)]+)\)/);
    window.angelizCurrencySymbol = match ? match[1] : "₱";
    idleTimeoutMinutes = Number(settings.sessionTimeoutMinutes) || 30;
    if (!idleListenersBound) {
      idleListenersBound = true;
      ["mousemove", "mousedown", "keydown", "touchstart", "scroll"].forEach(evt => {
        window.addEventListener(evt, resetIdleTimer, { passive: true });
      });
    }
    resetIdleTimer();
    document.dispatchEvent(new CustomEvent("angeliz:system-settings-updated", { detail: settings }));
  }

  async function ensureAuthenticated() {
    const ok = await refreshSession();
    if (!ok) {
      redirectToHomepage();
      return new Promise(() => {});
    }
    document.documentElement.style.visibility = "";
    requestJson(`${API_BASE}/system-settings`, { cache: "no-store" })
      .then(res => applySystemSettings(res.settings))
      .catch(() => {});
    return authState;
  }

  async function logout() {
    window.clearTimeout(idleTimeoutTimer);
    try {
      await mutateJson("POST", `${API_BASE}/auth/logout`, {});
    } catch (_err) {}
    csrfTokenCache = "";
    authState = { authenticated: false, user: null, profile: null, branches: [], activeBranchId: null };
    redirectToHomepage();
  }

  // Block browser Back-button / BFCache rollback after logout
  window.addEventListener("pageshow", async event => {
    if (event.persisted || !authState.authenticated) {
      document.documentElement.style.visibility = "hidden";
      const ok = await refreshSession();
      if (!ok) {
        redirectToHomepage();
      } else {
        document.documentElement.style.visibility = "";
      }
    }
  });

  function bindLogoutButton() {
    const btn = document.getElementById("ownerAdminLogoutButton");
    if (!btn || btn.dataset.logoutBound === "true") return;
    btn.dataset.logoutBound = "true";
    btn.addEventListener("click", () => {
      btn.disabled = true;
      logout();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindLogoutButton, { once: true });
  } else {
    bindLogoutButton();
  }

  window.ownerAdminApi = {
    get state() {
      return authState;
    },
    requestJson,
    mutateJson,
    ensureAuthenticated,
    refreshSession,
    logout,
    applySystemSettings,
    getBranches() {
      return requestJson(`${API_BASE}/admin/branch-management?limit=100`);
    },
    createBranch(payload) {
      return mutateJson("POST", `${API_BASE}/admin/branches`, payload);
    },
    updateBranch(branchId, payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/branch-management/${encodeURIComponent(branchId)}`, payload);
    },
    deleteBranch(branchId) {
      return mutateJson("DELETE", `${API_BASE}/admin/branches/${encodeURIComponent(branchId)}`);
    },
    getBranchAdmins() {
      return requestJson(`${API_BASE}/admin/branch-admins`);
    },
    createBranchAdmin(payload) {
      return mutateJson("POST", `${API_BASE}/admin/branch-admins`, payload);
    },
    getBranchReports() {
      return requestJson(`${API_BASE}/admin/branch-reports?limit=100`);
    },
    updateBranchReport(id, payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/branch-reports/${encodeURIComponent(id)}`, payload);
    },
    getOrdersAndBookings(branchId) {
      const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : "";
      return requestJson(`${API_BASE}/admin/orders-and-bookings${qs}`);
    },
    updateOrderStatus(orderId, payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/orders/${encodeURIComponent(orderId)}/status`, payload);
    },
    updateBookingStatus(bookingId, payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/bookings/${encodeURIComponent(bookingId)}/status`, payload);
    },
    getProducts() {
      return requestJson(`${API_BASE}/admin/products?limit=200`);
    },
    createProduct(payload) {
      return mutateJson("POST", `${API_BASE}/admin/products`, payload);
    },
    updateProduct(id, payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/products/${encodeURIComponent(id)}`, payload);
    },
    deleteProduct(id) {
      return mutateJson("DELETE", `${API_BASE}/admin/products/${encodeURIComponent(id)}`);
    },
    getPackages() {
      return requestJson(`${API_BASE}/admin/packages`);
    },
    createPackage(payload) {
      return mutateJson("POST", `${API_BASE}/admin/catering-packages`, payload);
    },
    updatePackage(id, payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/catering-packages/${encodeURIComponent(id)}`, payload);
    },
    deletePackage(id) {
      return mutateJson("DELETE", `${API_BASE}/admin/catering-packages/${encodeURIComponent(id)}`);
    },
    getCustomers() {
      return requestJson(`${API_BASE}/admin/customers?limit=200`);
    },
    updateCustomer(id, payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/customers/${encodeURIComponent(id)}`, payload);
    },
    emailCustomer(id, message) {
      return mutateJson("POST", `${API_BASE}/admin/customers/${encodeURIComponent(id)}/email`, { message });
    },
    getInquiries() {
      return requestJson(`${API_BASE}/admin/inquiries?limit=200`);
    },
    getConversations() {
      return requestJson(`${API_BASE}/admin/conversations?limit=200`);
    },
    replyConversation(conversationId, message) {
      return mutateJson("POST", `${API_BASE}/admin/conversations/${encodeURIComponent(conversationId)}/email-reply`, { message });
    },
    updateConversation(conversationId, payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/conversations/${encodeURIComponent(conversationId)}`, payload);
    },
    getInternalMessages() {
      return requestJson(`${API_BASE}/admin/internal-messages`);
    },
    sendInternalMessage(branchId, body) {
      return mutateJson("POST", `${API_BASE}/admin/internal-messages`, { branchId, body });
    },
    markInternalThreadRead(branchId) {
      return mutateJson("PATCH", `${API_BASE}/admin/internal-messages/${encodeURIComponent(branchId)}/read`, {});
    },
    getPromotions() {
      return requestJson(`${API_BASE}/admin/promotions?limit=100`);
    },
    createPromotion(payload) {
      return mutateJson("POST", `${API_BASE}/admin/promotions`, payload);
    },
    updatePromotion(id, payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/promotions/${encodeURIComponent(id)}`, payload);
    },
    deletePromotion(id) {
      return mutateJson("DELETE", `${API_BASE}/admin/promotions/${encodeURIComponent(id)}`);
    },
    getCustomizationOptions() {
      return requestJson(`${API_BASE}/admin/customization-options?limit=200`);
    },
    createCustomizationOption(payload) {
      return mutateJson("POST", `${API_BASE}/admin/customization-options`, payload);
    },
    deleteCustomizationOption(id) {
      return mutateJson("DELETE", `${API_BASE}/admin/customization-options/${encodeURIComponent(id)}`);
    },
    getNotifications() {
      return requestJson(`${API_BASE}/admin/notifications?limit=50`);
    },
    markNotificationRead(id) {
      return mutateJson("PATCH", `${API_BASE}/admin/notifications/${encodeURIComponent(id)}`, { isRead: true });
    },
    getPortfolioImages() {
      return requestJson(`${API_BASE}/admin/portfolio-images?limit=50`);
    },
    async uploadPortfolioImage(formData) {
      const doUpload = async token => {
        const res = await fetch(`${API_BASE}/admin/portfolio-images`, {
          method: "POST",
          credentials: "include",
          headers: { "X-CSRF-Token": token },
          body: formData
        });
        const data = await res.json().catch(() => ({}));
        return { res, data };
      };
      let { res, data } = await doUpload(await getCsrfToken());
      if (!res.ok && res.status === 403 && /csrf/i.test(String(data.error || data.message || ""))) {
        ({ res, data } = await doUpload(await getCsrfToken(true)));
      }
      if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
      return data;
    },
    deletePortfolioImage(id) {
      return mutateJson("DELETE", `${API_BASE}/admin/portfolio-images/${encodeURIComponent(id)}`);
    },
    getFeedback() {
      return requestJson(`${API_BASE}/admin/feedback?limit=200`);
    },
    updateFeedback(id, payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/feedback/${encodeURIComponent(id)}`, payload);
    },
    getInventoryLots() {
      return requestJson(`${API_BASE}/admin/inventory-lots?limit=100`);
    },
    getAdminAccounts() {
      return requestJson(`${API_BASE}/admin/accounts`);
    },
    getAuditLogs() {
      return requestJson(`${API_BASE}/admin/audit-logs?limit=100`);
    },
    getLoginHistory() {
      return requestJson(`${API_BASE}/admin/login-history`);
    },
    getAdminGeofence(adminId) {
      return requestJson(`${API_BASE}/admin/branch-admins/${encodeURIComponent(adminId)}/geofence`);
    },
    setAdminGeofence(adminId, payload) {
      return mutateJson("PUT", `${API_BASE}/admin/branch-admins/${encodeURIComponent(adminId)}/geofence`, payload);
    },
    deleteAdminGeofence(adminId) {
      return mutateJson("DELETE", `${API_BASE}/admin/branch-admins/${encodeURIComponent(adminId)}/geofence`);
    },
    getSystemSettings() {
      return requestJson(`${API_BASE}/system-settings`);
    },
    updateSystemSettings(payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/system-settings`, payload);
    },
    getTrustedDevices() {
      return requestJson(`${API_BASE}/admin/trusted-devices`);
    },
    deleteTrustedDevice(id) {
      return mutateJson("DELETE", `${API_BASE}/admin/trusted-devices/${encodeURIComponent(id)}`);
    },
    verifyMfaCode(code) {
      return mutateJson("POST", `${API_BASE}/auth/mfa/verify`, { code });
    },
    getBranchSettings() {
      return requestJson(`${API_BASE}/admin/branch-settings?limit=50`);
    },
    updateBranchSettings(id, payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/branch-settings/${encodeURIComponent(id)}`, payload);
    }
  };
})();

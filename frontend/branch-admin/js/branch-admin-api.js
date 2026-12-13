"use strict";

/**
 * Branch Admin-only API client & Auth Guard targeting /api/v1/admin/*.
 * Strictly separated from Storefront and Owner Admin request layers.
 */
(function () {
  const API_BASE = "/api/v1";
  let csrfTokenCache = "";
  let authState = {
    authenticated: false,
    user: null,
    profile: null,
    branchId: null,
    branchName: ""
  };

  const getResponseCache = new Map();
  const inFlightGetRequests = new Map();
  const GET_CACHE_TTL_MS = 1800;

  function invalidateGetCache() {
    getResponseCache.clear();
  }

  async function requestJson(url, options = {}) {
    const method = String(options.method || "GET").toUpperCase();
    const isCacheableGet = method === "GET" && !options.body && !options.noCache && !String(url).includes("/auth/");
    if (isCacheableGet) {
      const cached = getResponseCache.get(url);
      if (cached && (Date.now() - cached.ts) < GET_CACHE_TTL_MS) {
        return cached.data;
      }
      if (inFlightGetRequests.has(url)) {
        return inFlightGetRequests.get(url);
      }
    }
    const run = (async () => {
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
          invalidateGetCache();
          if (typeof redirectToHomepage === "function") {
            redirectToHomepage();
          }
        }
        const err = new Error(data.error || data.message || `Request failed (${res.status})`);
        err.status = res.status;
        err.payload = data;
        throw err;
      }
      if (isCacheableGet) {
        if (getResponseCache.size > 120) getResponseCache.clear();
        getResponseCache.set(url, { ts: Date.now(), data });
      }
      return data;
    })();
    if (!isCacheableGet) return run;
    inFlightGetRequests.set(url, run);
    try {
      return await run;
    } finally {
      if (inFlightGetRequests.get(url) === run) {
        inFlightGetRequests.delete(url);
      }
    }
  }

  async function getCsrfToken(force = false) {
    if (csrfTokenCache && !force) return csrfTokenCache;
    const data = await requestJson(`${API_BASE}/auth/csrf`);
    csrfTokenCache = data.csrfToken || "";
    return csrfTokenCache;
  }

  async function mutateJson(method, url, body, extraHeaders = {}) {
    invalidateGetCache();
    const token = await getCsrfToken();
    try {
      return await requestJson(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": token,
          ...extraHeaders
        },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
    } catch (err) {
      if (err.status === 403 && /csrf/i.test(String(err.message || ""))) {
        const fresh = await getCsrfToken(true);
        return await requestJson(url, {
          method,
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": fresh,
            ...extraHeaders
          },
          body: body !== undefined ? JSON.stringify(body) : undefined
        });
      }
      throw err;
    } finally {
      invalidateGetCache();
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
    const displayName = authState.profile?.name || authState.user?.name || authState.user?.email || "Branch Manager";
    const branchLabel = authState.branchName || "Angeliz Cakes";
    const initials = displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(part => part[0].toUpperCase())
      .join("") || "BM";

    const nameEl = document.querySelector(".ac-name");
    const initialsEl = document.querySelector(".ac-avatar-initials");
    const headerNameEl = document.querySelector(".owner-admin-profile-name");
    if (nameEl) {
      nameEl.textContent = displayName;
      fitSidebarAdminName(nameEl);
      requestAnimationFrame(() => fitSidebarAdminName(nameEl));
    }
    if (initialsEl) initialsEl.textContent = initials;
    if (headerNameEl) {
      headerNameEl.textContent = branchLabel;
      headerNameEl.title = branchLabel;
    }
  }

  // Hide portal until active admin/super_admin session is verified (prevents unauthenticated flash or Back-button rollback)
  document.documentElement.style.visibility = "hidden";

  function redirectToHomepage() {
    document.documentElement.style.visibility = "hidden";
    window.location.replace("/store-front/");
  }

  async function refreshSession() {
    try {
      const me = await requestJson(`${API_BASE}/auth/me`, { cache: "no-store" });
      const role = me.user?.role;
      if (role !== "admin" && role !== "super_admin") {
        authState.authenticated = false;
        return false;
      }
      const [profileRes, ctxRes] = await Promise.all([
        requestJson(`${API_BASE}/admin/profile`, { cache: "no-store" }).catch(() => ({})),
        requestJson(`${API_BASE}/admin/branch-context`, { cache: "no-store" }).catch(() => ({}))
      ]);
      const branches = Array.isArray(ctxRes.branches) ? ctxRes.branches : [];
      const activeBranchId = ctxRes.activeBranchId ?? me.user?.branchId ?? branches[0]?.id ?? null;
      const activeBranch = branches.find(b => b.id === activeBranchId) || branches[0];
      authState = {
        authenticated: true,
        user: me.user,
        profile: profileRes.profile || me.user,
        branchId: activeBranchId,
        branchName: activeBranch?.name || "Angeliz Cakes"
      };
      applyProfileToShell();
      return true;
    } catch (_err) {
      authState.authenticated = false;
      return false;
    }
  }

  async function syncSystemSettings() {
    try {
      const res = await requestJson(`${API_BASE}/system-settings`, { cache: "no-store" });
      if (res.settings) {
        window.angelizSystemSettings = res.settings;
        const m = String(res.settings.currency || "PHP (₱)").match(/\(([^)]+)\)/);
        window.angelizCurrencySymbol = m ? m[1] : "₱";
      }
    } catch (_err) {}
  }

  async function ensureAuthenticated() {
    const ok = await refreshSession();
    if (!ok) {
      redirectToHomepage();
      return new Promise(() => {});
    }
    document.documentElement.style.visibility = "";
    syncSystemSettings();
    return authState;
  }

  async function logout() {
    try {
      await mutateJson("POST", `${API_BASE}/auth/logout`, {});
    } catch (_err) {
      // Proceed to clear local session state even if server already expired cookie
    }
    csrfTokenCache = "";
    authState = { authenticated: false, user: null, profile: null, branchId: null, branchName: "" };
    try {
      localStorage.removeItem("angeliz_pos_transactions");
    } catch (_err) {
      // Ignore storage errors
    }
    redirectToHomepage();
  }

  // Block browser Back-button / BFCache rollback after logout
  window.addEventListener("pageshow", async event => {
    if (event.persisted) {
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
    const btn = document.getElementById("branchAdminLogoutButton");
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

  window.branchAdminApi = {
    get state() {
      return authState;
    },
    requestJson,
    mutateJson,
    ensureAuthenticated,
    refreshSession,
    logout,
    getOrdersAndBookings() {
      const qs = authState.branchId ? `?branchId=${encodeURIComponent(authState.branchId)}` : "";
      return requestJson(`${API_BASE}/admin/orders-and-bookings${qs}`);
    },
    getCatalog() {
      return requestJson(`${API_BASE}/catalog`);
    },
    getPackages() {
      return requestJson(`${API_BASE}/admin/packages`);
    },
    getPosProducts() {
      return requestJson(`${API_BASE}/admin/branch-inventory/products`);
    },
    getPosSummary() {
      const qs = authState.branchId ? `?branchId=${encodeURIComponent(authState.branchId)}` : "";
      return requestJson(`${API_BASE}/admin/pos-summary${qs}`);
    },
    createPosSale(payload) {
      return mutateJson("POST", `${API_BASE}/admin/pos-sales`, {
        branchId: authState.branchId || payload.branchId || 1,
        ...payload
      });
    },
    getInventory() {
      return requestJson(`${API_BASE}/admin/branch-inventory`);
    },
    getInventoryLots() {
      return requestJson(`${API_BASE}/admin/inventory-lots`);
    },
    receiveInventory(payload) {
      return mutateJson("POST", `${API_BASE}/admin/branch-inventory/receive`, payload);
    },
    submitStockRequest(payload) {
      return mutateJson("POST", `${API_BASE}/admin/stock-requests`, {
        ref: payload.ref,
        productId: payload.productId,
        productName: payload.productName,
        qty: payload.qty,
        targetBranchId: payload.targetBranchId || null,
        date: payload.date,
        reason: payload.reason
      });
    },
    getBranchReportSummary(reportDate) {
      const qs = reportDate ? `?reportDate=${encodeURIComponent(reportDate)}` : "";
      return requestJson(`${API_BASE}/admin/branch-reports/summary${qs}`);
    },
    submitDailyReport(payload) {
      return mutateJson("POST", `${API_BASE}/admin/branch-reports`, {
        branchId: authState.branchId || undefined,
        reportDate: payload.reportDate,
        reportData: payload.reportData || {
          orders: payload.orders || {},
          sales: payload.sales || {},
          cashChecking: payload.cashChecking || {},
          notes: payload.notes || ""
        }
      });
    },
    getDailyReports() {
      return requestJson(`${API_BASE}/admin/branch-reports`);
    },
    getCustomers() {
      return requestJson(`${API_BASE}/admin/customers?limit=200`);
    },
    getInquiries() {
      return requestJson(`${API_BASE}/admin/inquiries?limit=100`);
    },
    getNotifications() {
      return requestJson(`${API_BASE}/admin/notifications?limit=50`);
    },
    markNotificationRead(id) {
      return mutateJson("PATCH", `${API_BASE}/admin/notifications/${encodeURIComponent(id)}`, { isRead: true });
    },
    getConversations() {
      return requestJson(`${API_BASE}/admin/conversations?limit=200`);
    },
    replyConversation(conversationId, message) {
      return mutateJson("POST", `${API_BASE}/admin/conversations/${encodeURIComponent(conversationId)}/email-reply`, { message });
    },
    getInternalMessages() {
      return requestJson(`${API_BASE}/admin/internal-messages`);
    },
    sendInternalMessage(branchId, body) {
      return mutateJson("POST", `${API_BASE}/admin/internal-messages`, {
        branchId: authState.branchId || branchId,
        body
      });
    },
    markInternalThreadRead(branchId) {
      const targetId = authState.branchId || branchId;
      return mutateJson("PATCH", `${API_BASE}/admin/internal-messages/${encodeURIComponent(targetId)}/read`, {}, {
        "X-Skip-Loading-Overlay": "1"
      });
    },
    getStaff() {
      return requestJson(`${API_BASE}/admin/staff`);
    },
    getShifts() {
      return requestJson(`${API_BASE}/admin/staff-shifts`);
    },
    createShift(payload) {
      return mutateJson("POST", `${API_BASE}/admin/staff-shifts`, {
        branchId: authState.branchId || undefined,
        ...payload
      });
    },
    updateShift(id, payload) {
      return mutateJson("PATCH", `${API_BASE}/admin/staff-shifts/${encodeURIComponent(id)}`, payload);
    },
    createPackageBooking(payload) {
      return mutateJson("POST", `${API_BASE}/public/catering-bookings`, {
        branchId: authState.branchId || 1,
        ...payload
      });
    },
    createWalkInCakeOrder(payload) {
      return mutateJson("POST", `${API_BASE}/admin/orders/walk-in`, {
        branchId: authState.branchId || 1,
        ...payload
      });
    },
    createOrderInquiry(payload) {
      return mutateJson("POST", `${API_BASE}/admin/inquiries`, {
        branchId: authState.branchId || undefined,
        ...payload
      });
    }
  };
})();

"use strict";

(function () {
  const stage = document.getElementById("authStage");
  const banner = document.getElementById("authConnectionBanner");
  const bannerText = document.getElementById("authConnectionText");
  const loginForm = document.getElementById("loginPageForm");
  const registerForm = document.getElementById("registerPageForm");
  const loginStatus = document.getElementById("loginStatus");
  const registerStatus = document.getElementById("registerStatus");

  document.getElementById("authRetryBtn")?.addEventListener("click", () => window.location.reload());

  function resetLoginMfaStep() {
    const mfaStep = loginForm?.querySelector("[data-mfa-step]");
    if (mfaStep) {
      mfaStep.hidden = true;
      const mfaInput = mfaStep.querySelector("input");
      if (mfaInput) {
        mfaInput.value = "";
        mfaInput.required = false;
        mfaInput.disabled = true;
      }
    }
    const submitBtn = loginForm?.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "LOG IN";
    }
  }

  function resetRegisterMfaStep() {
    const mfaStep = registerForm?.querySelector("[data-reg-mfa-step]");
    if (mfaStep) {
      mfaStep.hidden = true;
      const mfaInput = mfaStep.querySelector("input");
      if (mfaInput) {
        mfaInput.value = "";
        mfaInput.required = false;
        mfaInput.disabled = true;
      }
    }
    const submitBtn = registerForm?.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "REGISTER";
    }
  }

  function setMode(mode, updateHistory = true) {
    const isRegister = mode === "register";
    resetLoginMfaStep();
    resetRegisterMfaStep();
    if (typeof showResetPasswordForm === "function") showResetPasswordForm(false);
    stage?.classList.toggle("is-register", isRegister);
    const loginPanel = loginForm?.closest(".auth-form-panel, section, div");
    const registerPanel = registerForm?.closest(".auth-form-panel, section, div");
    if (loginPanel && registerPanel && loginPanel !== registerPanel) {
      loginPanel.inert = isRegister;
      registerPanel.inert = !isRegister;
    }
    document.title = isRegister ? "Register · Angeliz Cakes" : "Log In · Angeliz Cakes";
    if (banner) banner.hidden = true;
    if (loginStatus) loginStatus.textContent = "";
    if (registerStatus) registerStatus.textContent = "";
    if (updateHistory && window.history?.replaceState) {
      const targetFile = isRegister ? "register.html" : "login.html";
      if (!window.location.pathname.endsWith(targetFile)) {
        window.history.replaceState({ mode }, "", `${targetFile}${window.location.search || ""}`);
      }
    }
  }

  function getCustomerRedirectUrl() {
    const params = new URLSearchParams(window.location.search);
    const next = String(params.get("next") || "").trim();
    if (next === "profile") return "../index.html#profile";
    if (next.startsWith("#") && /^#[A-Za-z0-9_-]+$/.test(next)) {
      return `../index.html${next}`;
    }
    return "../index.html";
  }

  function getServerOAuthNextPath() {
    const params = new URLSearchParams(window.location.search);
    const next = String(params.get("next") || "").trim();
    if (next === "profile") return "/store-front/#profile";
    if (next.startsWith("#") && /^#[A-Za-z0-9_-]+$/.test(next)) {
      return `/store-front/${next}`;
    }
    return "";
  }

  const oauthNextPath = getServerOAuthNextPath();
  if (oauthNextPath) {
    document.querySelectorAll('a[href="/login/google"]').forEach(link => {
      link.setAttribute("href", `/login/google?next=${encodeURIComponent(oauthNextPath)}`);
    });
  }

  document.querySelectorAll("[data-switch-mode]").forEach(trigger => {
    trigger.addEventListener("click", event => {
      event.preventDefault();
      setMode(trigger.dataset.switchMode, true);
    });
  });

  const resetForm = document.getElementById("resetPasswordPageForm");
  const loginHeading = document.getElementById("loginHeading");
  const authLinksRow = loginForm?.parentElement?.querySelector(".auth-links-row");
  let resetStepConfirm = false;

  function showResetPasswordForm(show) {
    if (!resetForm || !loginForm) return;
    resetStepConfirm = false;
    resetForm.hidden = !show;
    loginForm.hidden = show;
    if (authLinksRow) authLinksRow.hidden = show;
    if (loginHeading) loginHeading.textContent = show ? "RESET PASSWORD" : "LOG IN";
    const confirmFields = resetForm.querySelector("[data-reset-confirm-fields]");
    const submitBtn = resetForm.querySelector("[data-reset-submit]");
    if (confirmFields) {
      confirmFields.hidden = true;
      confirmFields.querySelectorAll("input").forEach(inp => {
        inp.value = "";
        inp.required = false;
        inp.disabled = true;
      });
    }
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "SEND RESET CODE";
    }
    if (show) {
      const loginEmail = loginForm.querySelector('input[name="email"]')?.value?.trim() || "";
      const resetEmailInput = resetForm.querySelector('input[name="resetEmail"]');
      if (resetEmailInput) {
        resetEmailInput.value = loginEmail;
        resetEmailInput.readOnly = false;
        resetEmailInput.focus();
      }
      if (loginStatus) loginStatus.textContent = "Enter your email to receive a 6-digit password reset code.";
    }
  }

  document.querySelectorAll("[data-forgot-password]").forEach(trigger => {
    trigger.addEventListener("click", event => {
      event.preventDefault();
      resetLoginMfaStep();
      showResetPasswordForm(true);
    });
  });

  document.querySelectorAll("[data-back-to-login]").forEach(trigger => {
    trigger.addEventListener("click", event => {
      event.preventDefault();
      showResetPasswordForm(false);
      if (loginStatus) loginStatus.textContent = "";
    });
  });

  resetForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const submitBtn = resetForm.querySelector("[data-reset-submit]");
    const emailInput = resetForm.querySelector('input[name="resetEmail"]');
    const codeInput = resetForm.querySelector('input[name="resetCode"]');
    const newPassInput = resetForm.querySelector('input[name="newPassword"]');
    const confirmPassInput = resetForm.querySelector('input[name="confirmPassword"]');
    const confirmFields = resetForm.querySelector("[data-reset-confirm-fields]");
    const email = String(emailInput?.value || "").trim();
    if (!email) return;

    if (submitBtn) submitBtn.disabled = true;
    if (banner) banner.hidden = true;
    try {
      const csrfToken = await getCsrfToken();
      if (!resetStepConfirm) {
        if (loginStatus) loginStatus.textContent = "";
        const sendRes = await fetch("/api/v1/auth/password-reset/send", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
          body: JSON.stringify({ email })
        });
        const sendData = await sendRes.json().catch(() => ({}));
        if (!sendRes.ok) {
          if (loginStatus) loginStatus.textContent = sendData.error || "Could not send password reset code.";
          return;
        }
        resetStepConfirm = true;
        if (emailInput) emailInput.readOnly = true;
        if (confirmFields) {
          confirmFields.hidden = false;
          confirmFields.querySelectorAll("input").forEach(inp => {
            inp.disabled = false;
            inp.required = true;
          });
        }
        if (submitBtn) submitBtn.textContent = "UPDATE PASSWORD";
        if (loginStatus) loginStatus.textContent = sendData.message || "Reset code sent. Check your email and enter your new password below.";
        codeInput?.focus();
      } else {
        const code = String(codeInput?.value || "").trim();
        const newPassword = String(newPassInput?.value || "");
        const confirmPassword = String(confirmPassInput?.value || "");
        if (newPassword.length < 12) {
          window.angelizLoadingOverlay?.hide();
          if (loginStatus) loginStatus.textContent = "Password must be at least 12 characters long.";
          newPassInput?.focus();
          return;
        }
        if (newPassword !== confirmPassword) {
          window.angelizLoadingOverlay?.hide();
          if (loginStatus) loginStatus.textContent = "Passwords do not match.";
          confirmPassInput?.focus();
          return;
        }
        if (loginStatus) loginStatus.textContent = "";
        const confirmRes = await fetch("/api/v1/auth/password-reset/confirm", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
          body: JSON.stringify({ email, code, newPassword })
        });
        const confirmData = await confirmRes.json().catch(() => ({}));
        if (!confirmRes.ok) {
          if (loginStatus) loginStatus.textContent = confirmData.error || "Could not reset password.";
          return;
        }
        showResetPasswordForm(false);
        const loginEmailField = loginForm?.querySelector('input[name="email"]');
        if (loginEmailField) loginEmailField.value = email;
        if (loginStatus) loginStatus.textContent = "Password updated! You can now sign in with your new password.";
      }
    } catch (_err) {
      if (loginStatus) loginStatus.textContent = "";
      showConnectionError();
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  function showConnectionError() {
    if (!banner) return;
    if (bannerText) {
      bannerText.textContent = "Couldn't reach the server. Please check your internet connection and try again.";
    }
    banner.hidden = false;
  }

  async function getCsrfToken() {
    const res = await fetch("/api/v1/auth/csrf", { credentials: "include" });
    if (!res.ok) throw new Error("network");
    const data = await res.json();
    return data.csrfToken || "";
  }

  function readBrowserLocation(timeoutMs = 4500) {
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

  loginForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const submitBtn = loginForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    if (banner) banner.hidden = true;
    if (loginStatus) loginStatus.textContent = "";
    try {
      const formData = new FormData(loginForm);
      const mfaInput = loginForm.querySelector('input[name="mfaCode"]');
      const isMfaStep = Boolean(mfaInput && !mfaInput.closest('[data-mfa-step]')?.hidden);
      const [csrfToken, browserLocation] = await Promise.all([
        getCsrfToken(),
        isMfaStep ? Promise.resolve(null) : readBrowserLocation()
      ]);
      const res = await fetch(isMfaStep ? "/api/v1/auth/mfa/verify" : "/api/v1/auth/login", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken
        },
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
          resetLoginMfaStep();
        }
        if (loginStatus) loginStatus.textContent = data.error || "Invalid email or password.";
        return;
      }
      if (data.mfaRequired) {
        let mfaStep = loginForm.querySelector('[data-mfa-step]');
        if (!mfaStep) {
          mfaStep = document.createElement('label');
          mfaStep.className = 'auth-field';
          mfaStep.setAttribute('data-mfa-step', 'true');
          mfaStep.innerHTML = '<span>6-Digit OTP</span><input type="text" name="mfaCode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required placeholder="Enter 6-digit OTP">';
          loginForm.insertBefore(mfaStep, submitBtn);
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
        if (loginStatus) loginStatus.textContent = data.message || "Enter the 6-digit OTP sent to your email.";
        return;
      }
      localStorage.removeItem("angeliz_static_customer_signed_out");
      const userRole = data.user?.role;
      if (userRole === "super_admin") {
        window.location.replace("/owner-admin/");
      } else if (userRole === "admin") {
        window.location.replace("/branch-admin/");
      } else {
        window.location.replace(getCustomerRedirectUrl());
      }
    } catch (_err) {
      if (loginStatus) loginStatus.textContent = "";
      showConnectionError();
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  registerForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (banner) banner.hidden = true;
    const submitBtn = registerForm.querySelector('button[type="submit"]');
    const regMfaInput = registerForm.querySelector('input[name="regMfaCode"]');
    const isRegMfaStep = Boolean(regMfaInput && !regMfaInput.closest('[data-reg-mfa-step]')?.hidden);

    if (!isRegMfaStep) {
      const formData = new FormData(registerForm);
      const password = String(formData.get("password") || "");
      const confirmPassword = String(formData.get("confirmPassword") || "");
      if (password.length < 12) {
        window.angelizLoadingOverlay?.hide();
        if (registerStatus) registerStatus.textContent = "Password must be at least 12 characters.";
        return;
      }
      if (password !== confirmPassword) {
        window.angelizLoadingOverlay?.hide();
        if (registerStatus) registerStatus.textContent = "Passwords do not match.";
        return;
      }
    }

    if (submitBtn) submitBtn.disabled = true;
    if (registerStatus) registerStatus.textContent = "";
    try {
      const csrfToken = await getCsrfToken();
      const formData = new FormData(registerForm);
      const res = await fetch(isRegMfaStep ? "/api/v1/auth/mfa/verify" : "/api/v1/auth/register", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken
        },
        body: JSON.stringify(isRegMfaStep
          ? { code: String(regMfaInput.value || "").trim() }
          : {
              name: String(formData.get("name") || "").trim(),
              email: String(formData.get("email") || "").trim(),
              phone: String(formData.get("phone") || "").trim() || null,
              password: String(formData.get("password") || "")
            })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (isRegMfaStep && (res.status === 400 || String(data.error || "").toLowerCase().includes("too many"))) {
          const registeredEmail = String(formData.get("email") || "").trim();
          setMode("login", true);
          const loginEmailInput = loginForm?.querySelector('input[name="email"]');
          if (loginEmailInput && registeredEmail) loginEmailInput.value = registeredEmail;
          if (loginStatus) {
            loginStatus.textContent = `${data.error || "OTP expired."} Your account was created — please log in to receive a new OTP.`;
          }
          return;
        }
        if (registerStatus) registerStatus.textContent = data.error || (isRegMfaStep ? "Invalid OTP." : "Could not create account.");
        return;
      }
      if (data.mfaRequired) {
        let mfaStep = registerForm.querySelector('[data-reg-mfa-step]');
        if (!mfaStep) {
          mfaStep = document.createElement('label');
          mfaStep.className = 'auth-field';
          mfaStep.setAttribute('data-reg-mfa-step', 'true');
          mfaStep.innerHTML = '<span>6-Digit OTP</span><input type="text" name="regMfaCode" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required placeholder="Enter 6-digit OTP">';
          registerForm.insertBefore(mfaStep, submitBtn);
        }
        mfaStep.hidden = false;
        const mfaField = mfaStep.querySelector('input');
        if (mfaField) {
          mfaField.disabled = false;
          mfaField.required = true;
          mfaField.value = "";
          mfaField.focus();
        }
        if (submitBtn) submitBtn.textContent = "VERIFY CODE";
        if (registerStatus) registerStatus.textContent = data.message || "Enter the 6-digit OTP sent to your email.";
        return;
      }
      localStorage.removeItem("angeliz_static_customer_signed_out");
      window.location.href = getCustomerRedirectUrl();
    } catch (_err) {
      if (registerStatus) registerStatus.textContent = "";
      showConnectionError();
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  setMode(stage?.dataset.initialMode || "login", false);
  const initialStatus = new URLSearchParams(window.location.search).get("status");
  if (initialStatus && loginStatus) {
    loginStatus.textContent = initialStatus;
  }
})();

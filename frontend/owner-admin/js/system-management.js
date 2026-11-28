(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let toastTimer;
  function showToast(msg) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }

  const CURRENCIES = ['PHP (₱)', 'USD ($)', 'EUR (€)', 'SGD (S$)', 'JPY (¥)'];
  const TIMEZONES = [
    'Asia/Manila',
    'UTC',
    'Asia/Singapore',
    'Asia/Tokyo',
    'America/Los_Angeles',
    'America/New_York',
    'Europe/London'
  ];

  let currentSettings = {
    businessName: 'Angeliz Cakes',
    currency: 'PHP (₱)',
    timezone: 'Asia/Manila',
    mfaRoles: [],
    sessionTimeoutMinutes: 30
  };
  let trustedDevices = [];

  function formatMfaLabel(roles) {
    if (!Array.isArray(roles) || !roles.length) return 'Disabled (No roles)';
    const labels = { super_admin: 'Super Admin', admin: 'Branch Admin', customer: 'Customer' };
    return roles.map(r => labels[r] || r).join(', ');
  }

  function applySettingsToDom() {
    if ($('set-business')) $('set-business').textContent = currentSettings.businessName;
    if ($('set-currency')) $('set-currency').textContent = currentSettings.currency;
    if ($('set-timezone')) $('set-timezone').textContent = currentSettings.timezone;
    if ($('sec-twofa')) $('sec-twofa').textContent = formatMfaLabel(currentSettings.mfaRoles);
    if ($('sec-session')) $('sec-session').textContent = `${currentSettings.sessionTimeoutMinutes} min idle`;
  }

  function renderTrustedDevices() {
    const list = $('trustedDeviceList');
    if (!list) return;
    if (!trustedDevices.length) {
      list.innerHTML = '<p class="device-empty">No trusted devices registered yet. Devices are added automatically after a Super Admin completes one-time code verification.</p>';
      return;
    }
    list.innerHTML = trustedDevices.map(device => {
      const lastUsed = device.lastUsedAt ? new Date(device.lastUsedAt).toLocaleString('en-PH') : 'Unknown';
      const detail = [device.ipAddress ? `IP: ${device.ipAddress}` : '', `Last used: ${lastUsed}`].filter(Boolean).join(' · ');
      return `
        <div class="device-row">
          <div>
            <div class="strong">${esc(device.deviceName || 'Trusted Device')}</div>
            <div class="muted">${esc(detail)}</div>
          </div>
          <button class="btn btn-outline btn-sm" type="button" data-remove-device="${esc(device.id)}">Revoke</button>
        </div>
      `;
    }).join('');
  }

  async function showDeviceManager() {
    openModal('Manage Trusted Devices', `
      <p class="device-note">Trusted devices registered to your Super Admin account via one-time email verification code. Future logins on these devices skip the code prompt until revoked.</p>
      <div class="device-list" id="trustedDeviceList"><p class="muted">Loading trusted devices…</p></div>
    `, null, 'Close');
    try {
      const res = await window.ownerAdminApi.getTrustedDevices();
      trustedDevices = Array.isArray(res.items) ? res.items : [];
      if ($('sec-sessions')) {
        $('sec-sessions').textContent = `${trustedDevices.length} device${trustedDevices.length === 1 ? '' : 's'}`;
      }
      renderTrustedDevices();
    } catch (err) {
      const list = $('trustedDeviceList');
      if (list) list.innerHTML = `<p role="alert" style="color:#a61d24;">Error loading trusted devices: ${esc(err.message || 'Connection failed')}</p>`;
    }
  }

  $('manageDevices')?.addEventListener('click', showDeviceManager);

  $('editSettings')?.addEventListener('click', () => {
    const currencyOpts = CURRENCIES.map(c => `<option value="${esc(c)}"${currentSettings.currency === c ? ' selected' : ''}>${esc(c)}</option>`).join('');
    const tzOpts = TIMEZONES.map(tz => `<option value="${esc(tz)}"${currentSettings.timezone === tz ? ' selected' : ''}>${esc(tz)}</option>`).join('');
    openModal('Edit System Settings', `
      <label class="field">Business Name
        <input id="s-business" value="${esc(currentSettings.businessName)}">
      </label>
      <label class="field">Currency (applies system-wide)
        <select id="s-currency">${currencyOpts}</select>
      </label>
      <label class="field">Timezone
        <select id="s-timezone">${tzOpts}</select>
      </label>
    `, async () => {
      const next = {
        businessName: $('s-business').value.trim() || 'Angeliz Cakes',
        currency: $('s-currency').value,
        timezone: $('s-timezone').value
      };
      try {
        const res = await window.ownerAdminApi.updateSystemSettings(next);
        currentSettings = { ...currentSettings, ...(res.settings || next) };
        applySettingsToDom();
        window.ownerAdminApi.applySystemSettings?.(currentSettings);
        showToast('System settings saved to database');
        return true;
      } catch (err) {
        alert(err.message || 'Could not save system settings.');
        return false;
      }
    });
  });

  $('manageSecurity')?.addEventListener('click', () => {
    const hasRole = r => Array.isArray(currentSettings.mfaRoles) && currentSettings.mfaRoles.includes(r);
    const curMin = Number(currentSettings.sessionTimeoutMinutes || 30);
    openModal('Security & Access', `
      <fieldset class="field" style="border:1px solid #eadbe0;border-radius:10px;padding:12px;">
        <legend style="font-size:13px;font-weight:700;padding:0 6px;">Multi-Factor Authentication (Select Roles)</legend>
        <label style="display:flex;align-items:center;gap:8px;margin-top:6px;font-weight:500;">
          <input type="checkbox" id="mfa-super_admin" value="super_admin"${hasRole('super_admin') ? ' checked' : ''}> Super Admin (with Trusted Device remembering)
        </label>
        <label style="display:flex;align-items:center;gap:8px;margin-top:6px;font-weight:500;">
          <input type="checkbox" id="mfa-admin" value="admin"${hasRole('admin') ? ' checked' : ''}> Branch Admin
        </label>
        <label style="display:flex;align-items:center;gap:8px;margin-top:6px;font-weight:500;">
          <input type="checkbox" id="mfa-customer" value="customer"${hasRole('customer') ? ' checked' : ''}> Customer
        </label>
      </fieldset>
      <label class="field" style="margin-top:12px;">Session Timeout (counts from idle standby)
        <select id="sec-f-session">
          <option value="15"${curMin === 15 ? ' selected' : ''}>15 min idle</option>
          <option value="30"${curMin === 30 ? ' selected' : ''}>30 min idle</option>
          <option value="60"${curMin === 60 ? ' selected' : ''}>60 min idle</option>
        </select>
      </label>
    `, async () => {
      const selectedRoles = ['super_admin', 'admin', 'customer'].filter(r => $(`mfa-${r}`)?.checked);
      const timeoutMinutes = Number($('sec-f-session').value) || 30;
      try {
        const res = await window.ownerAdminApi.updateSystemSettings({
          mfaRoles: selectedRoles,
          sessionTimeoutMinutes: timeoutMinutes
        });
        currentSettings = { ...currentSettings, ...(res.settings || { mfaRoles: selectedRoles, sessionTimeoutMinutes: timeoutMinutes }) };
        applySettingsToDom();
        window.ownerAdminApi.applySystemSettings?.(currentSettings);
        showToast('Security settings saved to database');
        return true;
      } catch (err) {
        alert(err.message || 'Could not save security settings.');
        return false;
      }
    });
  });

  /* ---------- modal engine ---------- */
  let onSaveHandler = null;
  function openModal(title, bodyHTML, onSave, saveLabel = 'Save changes') {
    const modal = $('modal');
    if (!modal) return;
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = bodyHTML;
    $('modalSave').textContent = saveLabel;
    onSaveHandler = onSave;
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    const modal = $('modal');
    if (!modal) return;
    modal.classList.remove('open');
    document.body.style.overflow = '';
    onSaveHandler = null;
  }
  $('modalSave')?.addEventListener('click', async () => {
    const saveBtn = $('modalSave');
    if (!onSaveHandler) return closeModal();
    if (saveBtn?.disabled) return;
    if (saveBtn) saveBtn.disabled = true;
    try {
      const res = await onSaveHandler();
      if (res !== false) closeModal();
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  });
  $('modalCancel')?.addEventListener('click', closeModal);
  $('modalClose')?.addEventListener('click', closeModal);
  $('modal')?.addEventListener('click', e => { if (e.target === $('modal')) closeModal(); });
  document.addEventListener('keydown', e => {
    const modal = $('modal');
    if (e.key === 'Escape' && modal && modal.classList.contains('open')) {
      closeModal();
    }
  });
  $('modalBody')?.addEventListener('click', async e => {
    const gpsBtn = e.target.closest('#useCurrentGpsBtn');
    if (gpsBtn) {
      if (!navigator.geolocation) {
        alert('Browser geolocation is not supported on this device.');
        return;
      }
      gpsBtn.disabled = true;
      gpsBtn.textContent = 'Getting GPS…';
      navigator.geolocation.getCurrentPosition(
        pos => {
          const latEl = $('geo-lat');
          const lngEl = $('geo-lng');
          if (latEl) latEl.value = pos.coords.latitude.toFixed(6);
          if (lngEl) lngEl.value = pos.coords.longitude.toFixed(6);
          gpsBtn.disabled = false;
          gpsBtn.textContent = 'Use My Current Location';
          showToast('GPS coordinates filled');
        },
        err => {
          gpsBtn.disabled = false;
          gpsBtn.textContent = 'Use My Current Location';
          alert(err.message || 'Could not read current GPS location. Please allow location access or enter coordinates manually.');
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
      return;
    }
    const clearGeoBtn = e.target.closest('#clearGeofenceBtn');
    if (clearGeoBtn) {
      const adminId = clearGeoBtn.dataset.adminId;
      if (!adminId || !confirm('Remove the login geofence restriction for this Branch Admin?')) return;
      clearGeoBtn.disabled = true;
      try {
        await window.ownerAdminApi.deleteAdminGeofence(adminId);
        closeModal();
        showToast('Branch admin geofence cleared');
        await loadSystemManagementFromDb();
      } catch (err) {
        alert(err.message || 'Could not clear geofence.');
        clearGeoBtn.disabled = false;
      }
      return;
    }
    const button = e.target.closest('button[data-remove-device]');
    if (!button) return;
    const deviceId = button.dataset.removeDevice;
    button.disabled = true;
    try {
      await window.ownerAdminApi.deleteTrustedDevice(deviceId);
      trustedDevices = trustedDevices.filter(d => String(d.id) !== String(deviceId));
      renderTrustedDevices();
      if ($('sec-sessions')) {
        $('sec-sessions').textContent = `${trustedDevices.length} device${trustedDevices.length === 1 ? '' : 's'}`;
      }
      showToast('Trusted device revoked');
    } catch (err) {
      alert(err.message || 'Could not revoke trusted device.');
      button.disabled = false;
    }
  });

  function openSetLocationModal(admin) {
    const fence = admin.geofence || null;
    const labelVal = fence?.label || admin.branchName || '';
    const latVal = fence?.latitude != null ? String(fence.latitude) : '';
    const lngVal = fence?.longitude != null ? String(fence.longitude) : '';
    const radVal = fence?.radiusMeters != null ? String(fence.radiusMeters) : '100';
    const enforcedChecked = fence ? fence.enforced !== false : true;
    openModal(
      `Set Login Location · ${admin.name || admin.email}`,
      `
        <p class="device-note">Restrict this Branch Admin account to sign in only within the specified GPS radius around their branch.</p>
        <label class="field">Location Label
          <input id="geo-label" value="${esc(labelVal)}" placeholder="e.g. Main Branch — Legazpi">
        </label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
          <label class="field">Latitude
            <input id="geo-lat" type="number" step="any" value="${esc(latVal)}" placeholder="13.139100">
          </label>
          <label class="field">Longitude
            <input id="geo-lng" type="number" step="any" value="${esc(lngVal)}" placeholder="123.743800">
          </label>
        </div>
        <div style="margin:8px 0;">
          <button class="btn btn-outline btn-sm" id="useCurrentGpsBtn" type="button">Use My Current Location</button>
          ${fence ? `<button class="btn btn-outline btn-sm" id="clearGeofenceBtn" data-admin-id="${esc(admin.id)}" type="button" style="margin-left:6px;color:#b91c1c;">Clear Location</button>` : ''}
        </div>
        <label class="field">Allowed Radius (meters, 20 – 1,000)
          <input id="geo-radius" type="number" min="20" max="1000" value="${esc(radVal)}">
        </label>
        <label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-weight:600;font-size:13px;">
          <input type="checkbox" id="geo-enforced"${enforcedChecked ? ' checked' : ''}>
          Enforce geofencing on Branch Admin login
        </label>
      `,
      async () => {
        const latitude = Number($('geo-lat')?.value);
        const longitude = Number($('geo-lng')?.value);
        const radiusMeters = Number($('geo-radius')?.value || 250);
        const label = ($('geo-label')?.value || '').trim();
        const enforced = Boolean($('geo-enforced')?.checked);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          alert('Please enter valid latitude and longitude (or click "Use My Current Location").');
          return false;
        }
        try {
          await window.ownerAdminApi.setAdminGeofence(admin.id, {
            label,
            latitude,
            longitude,
            radiusMeters,
            enforced
          });
          showToast('Branch admin login location saved');
          await loadSystemManagementFromDb();
          return true;
        } catch (err) {
          alert(err.message || 'Could not save branch admin location.');
          return false;
        }
      },
      'Save Location'
    );
  }

  async function loadSystemManagementFromDb() {
    if (!window.ownerAdminApi) return;

    // 1. Ensure Super Admin email is always populated directly from authenticated profile/session
    const ownerEmailEl = $('systemOwnerEmail');
    let ownerEmail = window.ownerAdminApi.state?.user?.email || window.ownerAdminApi.state?.profile?.email || '';
    if (!ownerEmail) {
      try {
        const me = await window.ownerAdminApi.requestJson('/api/v1/auth/me');
        ownerEmail = me.user?.email || '';
      } catch (_err) {}
    }
    if (ownerEmailEl) ownerEmailEl.textContent = ownerEmail || 'Not available';

    // 2. Load System Settings & Trusted Device count
    try {
      const [settingsRes, devicesRes] = await Promise.all([
        window.ownerAdminApi.getSystemSettings(),
        window.ownerAdminApi.getTrustedDevices().catch(() => ({ items: [] }))
      ]);
      if (settingsRes.settings) {
        currentSettings = { ...currentSettings, ...settingsRes.settings };
        applySettingsToDom();
        window.ownerAdminApi.applySystemSettings?.(currentSettings);
      }
      trustedDevices = Array.isArray(devicesRes.items) ? devicesRes.items : [];
      if ($('sec-sessions')) {
        $('sec-sessions').textContent = `${trustedDevices.length} device${trustedDevices.length === 1 ? '' : 's'}`;
      }
    } catch (err) {
      showToast(err.message || 'Could not load system settings from database.');
    }

    // 3. Load all Branch Admin accounts with real email, branch, and status
    const adminRowsBody = $('systemAdminRows');
    if (adminRowsBody) {
      try {
        const res = await window.ownerAdminApi.getBranchAdmins();
        const admins = Array.isArray(res.items) ? res.items : [];
        adminRowsBody.querySelectorAll('tr[data-db-admin]').forEach(tr => tr.remove());
        admins.forEach(a => {
          const tr = document.createElement('tr');
          tr.dataset.dbAdmin = 'true';
          const tdName = document.createElement('td');
          tdName.className = 'strong';
          tdName.textContent = a.name || a.email || 'Branch Admin';
          const tdEmail = document.createElement('td');
          tdEmail.textContent = a.email || '—';
          const tdBranch = document.createElement('td');
          tdBranch.textContent = a.branchName || (a.branchId ? `Branch #${a.branchId}` : 'Unassigned');
          const tdStatus = document.createElement('td');
          const badge = document.createElement('span');
          const inactive = String(a.status || '').toLowerCase() === 'inactive' || a.isActive === false;
          badge.className = inactive ? 'badge badge-gray' : 'badge badge-teal';
          badge.textContent = inactive ? 'Inactive' : 'Active';
          tdStatus.append(badge);
          const tdAction = document.createElement('td');
          const btn = document.createElement('button');
          btn.className = 'btn btn-outline btn-sm';
          btn.type = 'button';
          btn.textContent = a.geofence
            ? `Location (${a.geofence.radiusMeters}m)`
            : 'Set Location';
          btn.title = a.geofence
            ? `${a.geofence.label || 'Geofenced'}: ${a.geofence.latitude}, ${a.geofence.longitude} (${a.geofence.enforced ? 'Enforced' : 'Paused'})`
            : 'Set allowed GPS login location for this Branch Admin';
          btn.addEventListener('click', () => openSetLocationModal(a));
          tdAction.append(btn);
          tr.append(tdName, tdEmail, tdBranch, tdStatus, tdAction);
          adminRowsBody.append(tr);
        });
      } catch (err) {
        const errRow = document.createElement('tr');
        errRow.dataset.dbAdmin = 'true';
        errRow.innerHTML = `<td colspan="5" role="alert" style="color:#a61d24;">Error loading branch admins: ${esc(err.message || 'Connection failed')}</td>`;
        adminRowsBody.append(errRow);
      }
    }

    // 3b. Load live Session & Location Tracking from login-history
    const sessionRowsBody = $('systemSessionRows');
    if (sessionRowsBody) {
      try {
        const histRes = await window.ownerAdminApi.getLoginHistory();
        const sessions = Array.isArray(histRes.items) ? histRes.items : [];
        if (!sessions.length) {
          sessionRowsBody.innerHTML = '<tr><td colspan="6" class="muted">No login sessions recorded yet.</td></tr>';
        } else {
          sessionRowsBody.replaceChildren(...sessions.slice(0, 30).map(item => {
            const tr = document.createElement('tr');
            const tdAcc = document.createElement('td');
            tdAcc.className = 'strong';
            tdAcc.textContent = item.account || item.email || '—';
            const tdRole = document.createElement('td');
            tdRole.textContent = item.role === 'super_admin' ? 'Super Admin' : item.role === 'admin' ? 'Branch Admin' : (item.role || 'Customer');
            const tdRes = document.createElement('td');
            const rBadge = document.createElement('span');
            const resText = String(item.result || 'Successful');
            rBadge.className = /block|fail/i.test(resText) ? 'badge badge-gray' : 'badge badge-teal';
            rBadge.textContent = resText;
            tdRes.append(rBadge);
            const tdLoc = document.createElement('td');
            if (item.latitude != null && item.longitude != null) {
              const link = document.createElement('a');
              link.href = `https://maps.google.com/?q=${encodeURIComponent(`${item.latitude},${item.longitude}`)}`;
              link.target = '_blank';
              link.rel = 'noopener noreferrer';
              link.style.color = '#0F766E';
              link.style.fontWeight = '600';
              link.textContent = item.location || `${item.latitude}, ${item.longitude}`;
              tdLoc.append(link);
            } else {
              tdLoc.textContent = item.location || (item.ipAddress ? `IP: ${item.ipAddress}` : '—');
            }
            const tdDev = document.createElement('td');
            tdDev.textContent = String(item.device || 'Browser').slice(0, 48);
            const tdTime = document.createElement('td');
            const dt = item.createdAt ? new Date(item.createdAt) : null;
            tdTime.textContent = dt && !Number.isNaN(dt.getTime())
              ? dt.toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: currentSettings.timezone || 'Asia/Manila' })
              : '—';
            tr.append(tdAcc, tdRole, tdRes, tdLoc, tdDev, tdTime);
            return tr;
          }));
        }
      } catch (err) {
        sessionRowsBody.innerHTML = `<tr><td colspan="6" role="alert" style="color:#a61d24;">Error loading session locations: ${esc(err.message || 'Connection failed')}</td></tr>`;
      }
    }

    // 4. Load live Activity Logs from PostgreSQL AuditLog
    const auditList = $('systemAuditLogList');
    if (auditList) {
      try {
        const res = await window.ownerAdminApi.getAuditLogs();
        const logs = Array.isArray(res.items) ? res.items : [];
        if (!logs.length) {
          auditList.innerHTML = '<div class="log-row"><span class="muted">No activity logs recorded in the database yet.</span></div>';
        } else {
          auditList.replaceChildren(...logs.slice(0, 25).map(log => {
            const row = document.createElement('div');
            row.className = 'log-row';
            const text = document.createElement('span');
            text.className = 'muted';
            text.textContent = `${log.changedBy || 'System'} · ${log.action} (${log.entity} #${log.entityId})`;
            const tag = document.createElement('span');
            tag.className = 'tag';
            const d = log.createdAt ? new Date(log.createdAt) : null;
            tag.textContent = d && !Number.isNaN(d.getTime())
              ? d.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', timeZone: currentSettings.timezone || 'Asia/Manila' })
              : '';
            row.append(text, tag);
            return row;
          }));
        }
      } catch (err) {
        auditList.innerHTML = `<div class="log-row"><span role="alert" style="color:#a61d24;">Error loading activity logs from database: ${esc(err.message || 'Connection failed')}</span></div>`;
      }
    }
  }

  window.refreshOwnerSystemManagement = loadSystemManagementFromDb;
  loadSystemManagementFromDb();
})();

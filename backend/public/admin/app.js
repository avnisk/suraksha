(() => {
  const TOKEN_KEY = 'suraksha_admin_token';
  const USER_KEY = 'suraksha_admin_user';

  let authToken = sessionStorage.getItem(TOKEN_KEY) || null;
  let currentUser = (() => {
    try { return JSON.parse(sessionStorage.getItem(USER_KEY) || 'null'); } catch { return null; }
  })();
  let challengeId = null;
  let currentStatus = 'PENDING';
  let currentReports = [];
  let approvedByGeohash = new Map();
  let miniMaps = [];
  let hotspotMap = null;
  let hotspotLayer = null;

  const $ = (id) => document.getElementById(id);

  function showError(el, msg) {
    if (!msg) {
      el.hidden = true;
      el.textContent = '';
    } else {
      el.hidden = false;
      el.textContent = msg;
    }
  }

  function setSession(token, user) {
    authToken = token;
    currentUser = user;
    if (token) {
      sessionStorage.setItem(TOKEN_KEY, token);
      sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
    }
  }

  async function apiFetch(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function renderAuthState() {
    const loggedIn = Boolean(authToken && currentUser);
    $('login-view').hidden = loggedIn;
    $('app-view').hidden = !loggedIn;
    $('topbar-user-area').hidden = !loggedIn;
    if (loggedIn) {
      $('user-badge').textContent = `${currentUser.role} · ${currentUser.phone}`;
      loadQueue();
    }
  }

  $('otp-request-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    showError($('login-error'), null);
    $('dev-otp-hint').hidden = true;
    const phone = $('phone-input').value.trim();
    const btn = $('request-otp-btn');
    btn.disabled = true;
    try {
      const data = await apiFetch('/api/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ phone })
      });
      challengeId = data.challengeId;
      $('otp-verify-form').hidden = false;
      if (data.developmentOtp) {
        $('dev-otp-hint').hidden = false;
        $('dev-otp-hint').textContent = `Dev OTP hint: ${data.developmentOtp}`;
      }
      $('otp-input').focus();
    } catch (err) {
      showError($('login-error'), err.message);
    } finally {
      btn.disabled = false;
    }
  });

  $('otp-verify-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    showError($('login-error'), null);
    const phone = $('phone-input').value.trim();
    const code = $('otp-input').value.trim();
    const btn = $('verify-otp-btn');
    btn.disabled = true;
    try {
      const data = await apiFetch('/api/auth/admin/login', {
        method: 'POST',
        body: JSON.stringify({ phone, challengeId, code })
      });
      setSession(data.accessToken, data.user);
      $('otp-input').value = '';
      $('dev-otp-hint').hidden = true;
      renderAuthState();
    } catch (err) {
      const msg = (err.status === 401 || err.status === 403)
        ? 'admin or moderator role required'
        : err.message;
      showError($('login-error'), msg);
    } finally {
      btn.disabled = false;
    }
  });

  $('logout-btn').addEventListener('click', () => {
    setSession(null, null);
    challengeId = null;
    $('otp-verify-form').hidden = true;
    renderAuthState();
  });

  document.querySelectorAll('.nav-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.nav-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const section = tab.dataset.section;
      $('section-queue').hidden = section !== 'queue';
      $('section-analytics').hidden = section !== 'analytics';
      if (section === 'analytics') {
        loadAnalytics();
      } else {
        loadQueue();
      }
    });
  });

  document.querySelectorAll('.status-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.status-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      currentStatus = tab.dataset.status;
      loadQueue();
    });
  });

  $('refresh-queue-btn').addEventListener('click', loadQueue);
  $('refresh-analytics-btn').addEventListener('click', loadAnalytics);

  function destroyMiniMaps() {
    for (const m of miniMaps) {
      try { m.remove(); } catch { /* ignore */ }
    }
    miniMaps = [];
  }

  async function loadQueue() {
    showError($('global-error'), null);
    try {
      const [queueRes, approvedRes] = await Promise.all([
        apiFetch(`/api/reports/admin/queue?status=${encodeURIComponent(currentStatus)}&limit=100`),
        apiFetch('/api/reports/admin/queue?status=APPROVED&limit=100')
      ]);
      currentReports = queueRes.reports || [];
      approvedByGeohash = new Map();
      for (const r of (approvedRes.reports || [])) {
        const list = approvedByGeohash.get(r.geohash) || [];
        list.push(r);
        approvedByGeohash.set(r.geohash, list);
      }
      renderQueue();
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        setSession(null, null);
        renderAuthState();
        showError($('login-error'), 'admin or moderator role required');
      } else {
        showError($('global-error'), err.message);
      }
    }
  }

  function renderQueue() {
    destroyMiniMaps();
    const listEl = $('queue-list');
    listEl.textContent = '';
    $('queue-empty').hidden = currentReports.length > 0;

    for (const report of currentReports) {
      const card = document.createElement('article');
      card.className = 'card report-card';

      const badges = document.createElement('div');
      badges.className = 'badge-row';

      const catBadge = document.createElement('span');
      catBadge.className = 'badge badge-cat';
      catBadge.textContent = report.category;
      badges.appendChild(catBadge);

      const statusBadge = document.createElement('span');
      statusBadge.className = `badge badge-status-${report.status}`;
      statusBadge.textContent = report.status;
      badges.appendChild(statusBadge);

      if (report.spamFlag) {
        const spamBadge = document.createElement('span');
        spamBadge.className = 'badge badge-spam';
        spamBadge.textContent = 'Spam / Profanity Flag';
        badges.appendChild(spamBadge);
      }
      if (report.duplicateCandidateId) {
        const dupBadge = document.createElement('span');
        dupBadge.className = 'badge badge-dup';
        dupBadge.textContent = `Possible duplicate: ${report.duplicateCandidateId.slice(0, 8)}`;
        badges.appendChild(dupBadge);
      }
      card.appendChild(badges);

      const meta = document.createElement('div');
      meta.className = 'report-meta';
      const occurred = new Date(report.occurredAt).toLocaleString();
      meta.textContent = `Geohash ${report.geohash} · Occurred ${occurred}`;
      card.appendChild(meta);

      const desc = document.createElement('p');
      desc.className = 'report-desc';
      desc.textContent = report.description || '(No description provided)';
      card.appendChild(desc);

      if (report.moderationNote) {
        const noteEl = document.createElement('div');
        noteEl.className = 'report-meta';
        noteEl.textContent = `Moderation note: ${report.moderationNote}`;
        card.appendChild(noteEl);
      }

      const mapDiv = document.createElement('div');
      mapDiv.className = 'mini-map';
      card.appendChild(mapDiv);

      if (report.status === 'PENDING') {
        const actionBox = document.createElement('div');
        actionBox.className = 'action-box';

        const noteInput = document.createElement('input');
        noteInput.type = 'text';
        noteInput.placeholder = 'Optional moderation note...';
        noteInput.maxLength = 500;
        actionBox.appendChild(noteInput);

        const sameCellApproved = (approvedByGeohash.get(report.geohash) || []).filter((r) => r.id !== report.id);
        let mergeSelect = null;
        if (sameCellApproved.length > 0) {
          mergeSelect = document.createElement('select');
          const placeholderOpt = document.createElement('option');
          placeholderOpt.value = '';
          placeholderOpt.textContent = 'Select approved report in same geohash to merge...';
          mergeSelect.appendChild(placeholderOpt);
          for (const target of sameCellApproved) {
            const opt = document.createElement('option');
            opt.value = target.id;
            const snippet = (target.description || target.category).slice(0, 36);
            opt.textContent = `${target.id.slice(0, 8)} · ${snippet}`;
            mergeSelect.appendChild(opt);
          }
          actionBox.appendChild(mergeSelect);
        }

        const btnRow = document.createElement('div');
        btnRow.className = 'action-buttons';

        const approveBtn = document.createElement('button');
        approveBtn.type = 'button';
        approveBtn.className = 'btn btn-approve';
        approveBtn.textContent = 'Approve';
        approveBtn.addEventListener('click', () => handleModerate(report, 'APPROVE', noteInput.value.trim()));
        btnRow.appendChild(approveBtn);

        const rejectBtn = document.createElement('button');
        rejectBtn.type = 'button';
        rejectBtn.className = 'btn btn-reject';
        rejectBtn.textContent = 'Reject';
        rejectBtn.addEventListener('click', () => handleModerate(report, 'REJECT', noteInput.value.trim()));
        btnRow.appendChild(rejectBtn);

        if (mergeSelect) {
          const mergeBtn = document.createElement('button');
          mergeBtn.type = 'button';
          mergeBtn.className = 'btn btn-merge';
          mergeBtn.textContent = 'Merge';
          mergeBtn.addEventListener('click', () => {
            const duplicateOf = mergeSelect.value;
            if (!duplicateOf) {
              showError($('global-error'), 'Select an approved report in the same geohash to merge into.');
              return;
            }
            handleModerate(report, 'MERGE', noteInput.value.trim(), duplicateOf);
          });
          btnRow.appendChild(mergeBtn);
        }

        actionBox.appendChild(btnRow);
        card.appendChild(actionBox);
      }

      listEl.appendChild(card);

      if (window.L) {
        const map = L.map(mapDiv, {
          center: [report.lat, report.lon],
          zoom: 15,
          attributionControl: false,
          zoomControl: false
        });
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
        L.marker([report.lat, report.lon]).addTo(map);
        miniMaps.push(map);
      }
    }
  }

  async function handleModerate(report, action, note, duplicateOf) {
    showError($('global-error'), null);
    const prevReports = [...currentReports];
    // Optimistic update
    currentReports = currentReports.filter((r) => r.id !== report.id);
    renderQueue();

    try {
      await apiFetch(`/api/reports/admin/${encodeURIComponent(report.id)}/moderate`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          ...(note ? { note } : {}),
          ...(duplicateOf ? { duplicateOf } : {})
        })
      });
      await loadQueue();
    } catch (err) {
      // Rollback on failure
      currentReports = prevReports;
      renderQueue();
      showError($('global-error'), err.message);
    }
  }

  async function loadAnalytics() {
    showError($('global-error'), null);
    try {
      const [overview, reportsData, heatmapData, modStats] = await Promise.all([
        apiFetch('/api/admin/analytics/overview'),
        apiFetch('/api/admin/analytics/reports?days=30'),
        apiFetch('/api/admin/analytics/heatmap?days=180'),
        apiFetch('/api/admin/analytics/moderation?days=90')
      ]);
      renderOverviewCards(overview, modStats);
      renderCategoryChart(reportsData.byCategoryAndStatus || []);
      renderDailyChart(reportsData.daily || []);
      renderHotspotMap(heatmapData.points || []);
    } catch (err) {
      showError($('global-error'), err.message);
    }
  }

  function renderOverviewCards(overview, modStats) {
    const grid = $('overview-cards');
    grid.textContent = '';
    const r = overview.reports || {};
    const cards = [
      { label: 'Registered Users', value: overview.users ?? 0 },
      { label: 'Active Alerts', value: overview.activeAlerts ?? 0 },
      { label: 'Active Trips', value: overview.activeTrips ?? 0 },
      { label: 'Pending Reports', value: r.pending ?? 0 },
      { label: 'Approved Reports', value: r.approved ?? 0 },
      { label: 'Rejected / Merged', value: `${r.rejected ?? 0} / ${r.merged ?? 0}` },
      {
        label: 'Moderation Turnaround',
        value: modStats.medianHours != null ? `${modStats.medianHours} h` : 'N/A',
        sub: modStats.within24hPct != null ? `${modStats.within24hPct}% within 24h (${modStats.count} moderated)` : 'No moderated reports yet'
      }
    ];

    for (const item of cards) {
      const card = document.createElement('div');
      card.className = 'stat-card';
      const label = document.createElement('div');
      label.className = 'stat-label';
      label.textContent = item.label;
      const val = document.createElement('div');
      val.className = 'stat-value';
      val.textContent = String(item.value);
      card.appendChild(label);
      card.appendChild(val);
      if (item.sub) {
        const sub = document.createElement('div');
        sub.className = 'stat-sub';
        sub.textContent = item.sub;
        card.appendChild(sub);
      }
      grid.appendChild(card);
    }
  }

  function createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function renderCategoryChart(rows) {
    const box = $('category-chart');
    box.textContent = '';
    const totals = new Map();
    for (const row of rows) {
      totals.set(row.category, (totals.get(row.category) || 0) + Number(row.count || 0));
    }
    const entries = [...totals.entries()];
    if (entries.length === 0) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'No report data in the last 30 days.';
      box.appendChild(p);
      return;
    }

    const maxVal = Math.max(...entries.map(([, v]) => v), 1);
    const svg = createSvgEl('svg', { viewBox: `0 0 460 ${entries.length * 36 + 16}`, width: '100%' });

    entries.forEach(([cat, count], idx) => {
      const y = idx * 36 + 10;
      const barW = Math.max(4, Math.round((count / maxVal) * 230));

      const label = createSvgEl('text', { x: 4, y: y + 17, 'font-size': 12, fill: '#1b2432' });
      label.textContent = cat;
      svg.appendChild(label);

      const rect = createSvgEl('rect', { x: 150, y: y + 4, width: barW, height: 18, rx: 4, fill: '#0f5f7a' });
      svg.appendChild(rect);

      const val = createSvgEl('text', { x: 158 + barW, y: y + 17, 'font-size': 12, fill: '#1b2432', 'font-weight': 600 });
      val.textContent = String(count);
      svg.appendChild(val);
    });

    box.appendChild(svg);
  }

  function renderDailyChart(dailyRows) {
    const box = $('daily-chart');
    box.textContent = '';
    const byDay = new Map();
    for (const row of dailyRows) {
      const dayKey = String(row.day).slice(0, 10);
      byDay.set(dayKey, (byDay.get(dayKey) || 0) + Number(row.count || 0));
    }
    const entries = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    if (entries.length === 0) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'No daily report activity in the last 30 days.';
      box.appendChild(p);
      return;
    }

    const W = 460;
    const H = 190;
    const pad = 26;
    const maxVal = Math.max(...entries.map(([, v]) => v), 1);
    const svg = createSvgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%' });

    const pts = entries.map(([, val], idx) => {
      const x = entries.length === 1 ? W / 2 : pad + (idx / (entries.length - 1)) * (W - pad * 2);
      const y = H - pad - (val / maxVal) * (H - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    svg.appendChild(createSvgEl('line', { x1: pad, y1: H - pad, x2: W - pad, y2: H - pad, stroke: '#dce2ec' }));
    if (pts.length > 1) {
      svg.appendChild(createSvgEl('polyline', { fill: 'none', stroke: '#0f5f7a', 'stroke-width': 2.5, points: pts.join(' ') }));
    }
    pts.forEach((pt, idx) => {
      const [cx, cy] = pt.split(',');
      svg.appendChild(createSvgEl('circle', { cx, cy, r: 4, fill: '#0f5f7a' }));
      if (idx === 0 || idx === pts.length - 1) {
        const t = createSvgEl('text', { x: cx, y: H - 6, 'font-size': 10, fill: '#5a6679', 'text-anchor': idx === 0 ? 'start' : 'end' });
        t.textContent = entries[idx][0];
        svg.appendChild(t);
      }
    });

    box.appendChild(svg);
  }

  function renderHotspotMap(points) {
    if (!window.L) return;
    if (!hotspotMap) {
      const center = points[0]?.center ? [points[0].center.lat, points[0].center.lon] : [12.9716, 77.5946];
      hotspotMap = L.map('hotspot-map', { center, zoom: 12 });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
      }).addTo(hotspotMap);
      hotspotLayer = L.layerGroup().addTo(hotspotMap);
    }
    hotspotLayer.clearLayers();
    setTimeout(() => hotspotMap.invalidateSize(), 50);

    if (points.length === 0) return;
    const bounds = [];
    for (const p of points) {
      const radius = Math.max(8, Math.min(34, 8 + Number(p.riskWeight || 0) * 6));
      const circle = L.circleMarker([p.center.lat, p.center.lon], {
        radius,
        color: '#b42318',
        fillColor: '#f04438',
        fillOpacity: 0.45,
        weight: 1.5
      });
      const popupEl = document.createElement('div');
      popupEl.textContent = `Cell ${p.geohash} · ${p.count} reports · riskWeight ${p.riskWeight}`;
      circle.bindPopup(popupEl);
      circle.addTo(hotspotLayer);
      bounds.push([p.center.lat, p.center.lon]);
    }
    if (bounds.length > 0) {
      hotspotMap.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
    }
  }

  renderAuthState();
})();

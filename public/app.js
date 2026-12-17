(() => {
  const state = {
    mode: 'zip',
    zipFile: null,
    iconFile: null,
    iconImageObj: null,
    pkgManuallyEdited: false,
    building: false,
  };

  const els = {
    sdkStatus: document.getElementById('sdk-status'),
    sdkStatusText: document.getElementById('sdk-status-text'),
    tabs: document.querySelectorAll('.mode-tab'),
    panels: {
      zip: document.getElementById('panel-zip'),
      url: document.getElementById('panel-url'),
      html: document.getElementById('panel-html'),
    },
    zipDropzone: document.getElementById('zip-dropzone'),
    zipFileInput: document.getElementById('zip-file-input'),
    zipFileBadge: document.getElementById('zip-file-badge'),
    targetUrl: document.getElementById('target-url'),
    htmlContent: document.getElementById('html-content'),
    loadSampleHtmlBtn: document.getElementById('load-sample-html-btn'),
    appName: document.getElementById('app-name'),
    packageName: document.getElementById('package-name'),
    versionName: document.getElementById('version-name'),
    versionCode: document.getElementById('version-code'),
    orientation: document.getElementById('orientation'),
    themeColor: document.getElementById('theme-color'),
    swatches: document.querySelectorAll('.swatch'),
    uploadIconBtn: document.getElementById('upload-icon-btn'),
    resetIconBtn: document.getElementById('reset-icon-btn'),
    iconFileInput: document.getElementById('icon-file-input'),
    iconPreviewMini: document.getElementById('icon-preview-mini'),
    iconPreviewPhone: document.getElementById('icon-preview-phone'),
    optFullscreen: document.getElementById('opt-fullscreen'),
    optZoom: document.getElementById('opt-zoom'),
    optCamera: document.getElementById('opt-camera'),
    optMic: document.getElementById('opt-mic'),
    optLocation: document.getElementById('opt-location'),
    geminiApiKey: document.getElementById('gemini-api-key'),
    form: document.getElementById('apk-form'),
    buildBtn: document.getElementById('build-btn'),
    buildBtnText: document.getElementById('build-btn-text'),
    buildProgress: document.getElementById('build-progress'),
    progressLabel: document.getElementById('progress-label'),
    progressPct: document.getElementById('progress-pct'),
    progressFill: document.getElementById('progress-fill'),
    buildLog: document.getElementById('build-log'),
    buildResult: document.getElementById('build-result'),
    resultTitle: document.getElementById('result-title'),
    resultMeta: document.getElementById('result-meta'),
    resultDownloadLink: document.getElementById('result-download-link'),
    buildError: document.getElementById('build-error'),
    phoneStatusbar: document.getElementById('phone-statusbar'),
    phoneAppLabel: document.getElementById('phone-app-label'),
    previewHomeBtn: document.getElementById('preview-home-btn'),
    previewAppBtn: document.getElementById('preview-app-btn'),
    phoneViewHome: document.getElementById('phone-view-home'),
    phoneViewApp: document.getElementById('phone-view-app'),
    liveHtmlIframe: document.getElementById('live-html-iframe'),
    appPreviewPlaceholder: document.getElementById('app-preview-placeholder'),
    placeholderTitle: document.getElementById('placeholder-title'),
    placeholderDesc: document.getElementById('placeholder-desc'),
    specPkg: document.getElementById('spec-pkg'),
    specVer: document.getElementById('spec-ver'),
    historyList: document.getElementById('history-list'),
    historyCount: document.getElementById('history-count'),
    guideModal: document.getElementById('guide-modal'),
    openGuideBtn: document.getElementById('open-guide-btn'),
    closeGuideBtn: document.getElementById('close-guide-btn'),
  };

  const SAMPLE_AI_STUDIO_HTML = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Catatan Pintar AI</title>
  <style>
    * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
    body { margin: 0; background: #f4f7f6; color: #10201d; min-height: 100vh; padding: 18px; }
    .card { background: #fff; border-radius: 16px; padding: 18px; box-shadow: 0 4px 16px rgba(0,0,0,0.06); margin-bottom: 14px; }
    h1 { margin: 0 0 6px; font-size: 20px; color: #0f766e; }
    p { margin: 0 0 12px; font-size: 13px; color: #526360; }
    textarea { width: 100%; min-height: 84px; padding: 10px; border-radius: 10px; border: 1px solid #cbd5e1; font-size: 14px; }
    button { margin-top: 10px; width: 100%; background: #0f766e; color: #fff; border: 0; padding: 12px; border-radius: 10px; font-weight: 700; font-size: 14px; }
    .note { padding: 12px; background: #eff7f6; border-radius: 10px; margin-top: 8px; font-size: 13.5px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Catatan Pintar AI</h1>
    <p>Contoh aplikasi dari Google AI Studio yang dibundel menjadi APK Android.</p>
    <textarea id="inp" placeholder="Tulis ide atau tugas hari ini..."></textarea>
    <button onclick="addNote()">Simpan Catatan</button>
  </div>
  <div class="card">
    <strong>Daftar Catatan</strong>
    <div id="list"></div>
  </div>
  <script>
    const key = 'ai_studio_notes_v1';
    let notes = ['Aplikasi berhasil berjalan sebagai APK Android!'];
    try {
      const saved = localStorage.getItem(key);
      if (saved) notes = JSON.parse(saved);
    } catch (e) {}
    function render() {
      document.getElementById('list').innerHTML = notes.map((n) => '<div class="note">' + n.replace(/</g, '&lt;') + '</div>').join('');
    }
    function addNote() {
      const el = document.getElementById('inp');
      if (!el.value.trim()) return;
      notes.unshift(el.value.trim());
      try { localStorage.setItem(key, JSON.stringify(notes)); } catch (e) {}
      el.value = '';
      render();
    }
    render();
  </script>
</body>
</html>`;

  function slugifyPackage(name) {
    const slug = (name || 'app')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .replace(/^[0-9]+/, '') || 'myapp';
    return `com.aistudio.${slug.slice(0, 26)}`;
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function shadeHex(hex, factor) {
    const clean = hex.replace('#', '');
    const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
    const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
    const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function drawIconCanvas(canvas) {
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);

    if (state.iconImageObj) {
      const img = state.iconImageObj;
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2;
      const sy = (img.height - side) / 2;
      ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
      return;
    }

    const color = els.themeColor.value || '#0F766E';
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, shadeHex(color, 1.15));
    grad.addColorStop(1, shadeHex(color, 0.68));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.beginPath();
    ctx.ellipse(size * 0.42, size * 0.15, size * 0.62, size * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const words = (els.appName.value || 'AI')
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const initials = words.length >= 2
      ? (words[0][0] + words[1][0]).toUpperCase()
      : (words[0] || 'AI').slice(0, 2).toUpperCase();

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(size * 0.42)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, size / 2, size / 2 + size * 0.02);
  }

  function refreshPreview() {
    const name = (els.appName.value || 'AI Studio App').trim();
    const pkg = (els.packageName.value || 'com.aistudio.app').trim();
    const ver = `${els.versionName.value || '1.0.0'} (${els.versionCode.value || '1'})`;
    const color = els.themeColor.value || '#0F766E';

    els.phoneAppLabel.textContent = name;
    els.specPkg.textContent = pkg;
    els.specVer.textContent = ver;
    els.phoneStatusbar.style.background = color;
    els.placeholderTitle.textContent = name;

    drawIconCanvas(els.iconPreviewMini);
    drawIconCanvas(els.iconPreviewPhone);

    if (state.mode === 'html' && els.htmlContent.value.trim()) {
      els.liveHtmlIframe.style.display = 'block';
      els.appPreviewPlaceholder.style.display = 'none';
      if (els.liveHtmlIframe.dataset.lastHtml !== els.htmlContent.value) {
        els.liveHtmlIframe.dataset.lastHtml = els.htmlContent.value;
        els.liveHtmlIframe.srcdoc = els.htmlContent.value;
      }
    } else {
      els.liveHtmlIframe.style.display = 'none';
      els.appPreviewPlaceholder.style.display = 'flex';
      if (state.mode === 'url' && els.targetUrl.value.trim()) {
        els.placeholderDesc.textContent = `WebView akan memuat: ${els.targetUrl.value.trim()}`;
      } else if (state.mode === 'zip' && state.zipFile) {
        els.placeholderDesc.textContent = `Bundel ZIP siap dikompilasi: ${state.zipFile.name} (${formatBytes(state.zipFile.size)})`;
      } else {
        els.placeholderDesc.textContent = 'Pilih ZIP, masukkan URL, atau tempel kode HTML untuk melihat pratinjau aplikasi Anda.';
      }
    }
  }

  function setMode(mode) {
    state.mode = mode;
    els.tabs.forEach((t) => {
      const active = t.dataset.mode === mode;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', String(active));
    });
    Object.keys(els.panels).forEach((key) => {
      els.panels[key].classList.toggle('active', key === mode);
    });
    refreshPreview();
  }

  // Tabs
  els.tabs.forEach((tab) => {
    tab.addEventListener('click', () => setMode(tab.dataset.mode));
  });

  // Preview switcher
  els.previewHomeBtn.addEventListener('click', () => {
    els.previewHomeBtn.classList.add('active');
    els.previewAppBtn.classList.remove('active');
    els.phoneViewHome.classList.add('active');
    els.phoneViewApp.classList.remove('active');
  });

  els.previewAppBtn.addEventListener('click', () => {
    els.previewAppBtn.classList.add('active');
    els.previewHomeBtn.classList.remove('active');
    els.phoneViewApp.classList.add('active');
    els.phoneViewHome.classList.remove('active');
    refreshPreview();
  });

  // ZIP file picker & drag-and-drop
  function handleZipSelected(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.zip')) {
      showError('File yang diunggah harus berformat .zip hasil ekspor Google AI Studio.');
      return;
    }
    hideError();
    state.zipFile = file;
    els.zipFileBadge.textContent = `${file.name} (${formatBytes(file.size)})`;
    els.zipFileBadge.style.display = 'inline-flex';
    // Suggest app name from zip filename if default
    if (els.appName.value === 'AI Studio App') {
      const clean = file.name.replace(/\.zip$/i, '').replace(/[-_]+/g, ' ').trim();
      if (clean) {
        const titled = clean.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 40);
        els.appName.value = titled;
        if (!state.pkgManuallyEdited) {
          els.packageName.value = slugifyPackage(titled);
        }
      }
    }
    refreshPreview();
  }

  els.zipDropzone.addEventListener('click', () => els.zipFileInput.click());
  els.zipDropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      els.zipFileInput.click();
    }
  });
  els.zipFileInput.addEventListener('change', (e) => handleZipSelected(e.target.files[0]));
  ['dragenter', 'dragover'].forEach((evt) => {
    els.zipDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.zipDropzone.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    els.zipDropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      els.zipDropzone.classList.remove('dragover');
    });
  });
  els.zipDropzone.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    handleZipSelected(file);
  });

  // Sample HTML loader
  els.loadSampleHtmlBtn.addEventListener('click', () => {
    els.htmlContent.value = SAMPLE_AI_STUDIO_HTML;
    els.appName.value = 'Catatan Pintar AI';
    if (!state.pkgManuallyEdited) {
      els.packageName.value = slugifyPackage('Catatan Pintar AI');
    }
    els.previewAppBtn.click();
    refreshPreview();
  });

  // Form reactive sync
  els.appName.addEventListener('input', () => {
    if (!state.pkgManuallyEdited) {
      els.packageName.value = slugifyPackage(els.appName.value);
    }
    refreshPreview();
  });
  els.packageName.addEventListener('input', () => {
    state.pkgManuallyEdited = true;
    refreshPreview();
  });
  els.versionName.addEventListener('input', refreshPreview);
  els.versionCode.addEventListener('input', refreshPreview);
  els.targetUrl.addEventListener('input', refreshPreview);
  els.htmlContent.addEventListener('input', refreshPreview);

  // Color swatches
  els.swatches.forEach((btn) => {
    btn.addEventListener('click', () => {
      els.swatches.forEach((s) => s.classList.remove('active'));
      btn.classList.add('active');
      els.themeColor.value = btn.dataset.color;
      refreshPreview();
    });
  });
  els.themeColor.addEventListener('input', () => {
    els.swatches.forEach((s) => s.classList.remove('active'));
    refreshPreview();
  });

  // Custom icon upload
  els.uploadIconBtn.addEventListener('click', () => els.iconFileInput.click());
  els.iconFileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    state.iconFile = file;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        state.iconImageObj = img;
        els.resetIconBtn.style.display = 'inline-block';
        refreshPreview();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  els.resetIconBtn.addEventListener('click', () => {
    state.iconFile = null;
    state.iconImageObj = null;
    els.iconFileInput.value = '';
    els.resetIconBtn.style.display = 'none';
    refreshPreview();
  });

  // Guide modal
  els.openGuideBtn.addEventListener('click', () => els.guideModal.classList.add('open'));
  els.closeGuideBtn.addEventListener('click', () => els.guideModal.classList.remove('open'));
  els.guideModal.addEventListener('click', (e) => {
    if (e.target === els.guideModal) els.guideModal.classList.remove('open');
  });

  function showError(msg) {
    els.buildError.textContent = msg;
    els.buildError.classList.add('visible');
  }
  function hideError() {
    els.buildError.classList.remove('visible');
    els.buildError.textContent = '';
  }

  function triggerDownload(url, fileName) {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || '';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function setBuilding(active) {
    state.building = active;
    els.buildBtn.disabled = active;
    els.buildBtnText.textContent = active
      ? 'Sedang Mengompilasi APK...'
      : 'Bangun & Unduh APK Sekarang';
  }

  // Build form submission
  els.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.building) return;

    hideError();
    els.buildResult.classList.remove('visible');

    if (state.mode === 'zip' && !state.zipFile) {
      showError('Silakan pilih file .zip hasil ekspor Google AI Studio terlebih dahulu.');
      return;
    }
    if (state.mode === 'url' && !/^https?:\/\/.+/i.test(els.targetUrl.value.trim())) {
      showError('Masukkan URL aplikasi yang valid (dimulai dengan https:// atau http://).');
      return;
    }
    if (state.mode === 'html' && !els.htmlContent.value.trim()) {
      showError('Tempel kode HTML aplikasi terlebih dahulu, atau klik "Muat Contoh Aplikasi AI Studio".');
      return;
    }

    const hasFiles = Boolean((state.mode === 'zip' && state.zipFile) || state.iconFile);
    let fetchOpts;
    if (hasFiles) {
      const fd = new FormData();
      fd.append('mode', state.mode);
      fd.append('appName', els.appName.value.trim() || 'AI Studio App');
      fd.append('packageName', els.packageName.value.trim());
      fd.append('versionName', els.versionName.value.trim() || '1.0.0');
      fd.append('versionCode', els.versionCode.value || '1');
      fd.append('themeColor', els.themeColor.value || '#0F766E');
      fd.append('orientation', els.orientation.value);
      fd.append('fullscreen', String(els.optFullscreen.checked));
      fd.append('enableZoom', String(els.optZoom.checked));
      fd.append('enableCamera', String(els.optCamera.checked));
      fd.append('enableMic', String(els.optMic.checked));
      fd.append('enableLocation', String(els.optLocation.checked));
      fd.append('geminiApiKey', els.geminiApiKey.value.trim());

      if (state.mode === 'zip' && state.zipFile) {
        fd.append('zipFile', state.zipFile, state.zipFile.name);
      } else if (state.mode === 'url') {
        fd.append('targetUrl', els.targetUrl.value.trim());
      } else if (state.mode === 'html') {
        fd.append('htmlContent', els.htmlContent.value);
      }
      if (state.iconFile) {
        fd.append('iconFile', state.iconFile, state.iconFile.name);
      }
      fetchOpts = { method: 'POST', body: fd };
    } else {
      const payload = {
        mode: state.mode,
        appName: els.appName.value.trim() || 'AI Studio App',
        packageName: els.packageName.value.trim(),
        versionName: els.versionName.value.trim() || '1.0.0',
        versionCode: els.versionCode.value || '1',
        themeColor: els.themeColor.value || '#0F766E',
        orientation: els.orientation.value,
        fullscreen: els.optFullscreen.checked,
        enableZoom: els.optZoom.checked,
        enableCamera: els.optCamera.checked,
        enableMic: els.optMic.checked,
        enableLocation: els.optLocation.checked,
        geminiApiKey: els.geminiApiKey.value.trim(),
      };
      if (state.mode === 'url') payload.targetUrl = els.targetUrl.value.trim();
      if (state.mode === 'html') payload.htmlContent = els.htmlContent.value;
      fetchOpts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      };
    }

    setBuilding(true);
    els.buildProgress.classList.add('visible');
    els.progressFill.style.width = '5%';
    els.progressPct.textContent = '5%';
    els.progressLabel.textContent = 'Mengunggah konfigurasi ke compiler Android...';
    els.buildLog.textContent = '[5%] Mengirim proyek ke server kompilasi...\n';

    try {
      const resp = await fetch('/api/build', fetchOpts);
      const rawText = await resp.text();
      let data = null;
      try { data = JSON.parse(rawText); } catch {}
      if (!resp.ok || !data) {
        throw new Error((data && data.error) || `Server mengembalikan respons ${resp.status}: ${rawText.slice(0, 120)}`);
      }

      const evtSource = new EventSource(`/api/jobs/${data.jobId}/events`);

      evtSource.addEventListener('progress', (ev) => {
        const p = JSON.parse(ev.data);
        els.progressFill.style.width = `${p.percent}%`;
        els.progressPct.textContent = `${p.percent}%`;
        els.progressLabel.textContent = p.message;
        els.buildLog.textContent += `[${p.percent}%] ${p.message}\n`;
        els.buildLog.scrollTop = els.buildLog.scrollHeight;
      });

      evtSource.addEventListener('complete', (ev) => {
        evtSource.close();
        const result = JSON.parse(ev.data);
        setBuilding(false);

        els.resultTitle.textContent = `${result.appName} siap dipasang!`;
        els.resultMeta.textContent = `${result.fileName} • ${formatBytes(result.sizeBytes)} • ${(result.durationMs / 1000).toFixed(1)} dtk`;
        els.resultDownloadLink.href = result.downloadUrl;
        els.resultDownloadLink.setAttribute('download', result.fileName);
        els.buildResult.classList.add('visible');

        loadHistory();
        // Auto-download APK directly!
        triggerDownload(result.downloadUrl, result.fileName);
      });

      evtSource.addEventListener('error', (ev) => {
        evtSource.close();
        setBuilding(false);
        if (ev.data) {
          try {
            const errData = JSON.parse(ev.data);
            showError(errData.error || 'Kompilasi APK gagal.');
            return;
          } catch {}
        }
        showError('Koneksi kompilasi terputus. Silakan coba lagi.');
      });
    } catch (err) {
      setBuilding(false);
      showError(err.message || 'Terjadi kesalahan saat membangun APK.');
    }
  });

  // Load build history
  async function loadHistory() {
    try {
      const resp = await fetch('/api/builds');
      const data = await resp.json();
      const builds = data.builds || [];
      els.historyCount.textContent = `${builds.length} file`;

      if (!builds.length) {
        els.historyList.innerHTML = '<div class="history-empty">Belum ada APK yang dibuat. Hasil kompilasi akan tersimpan di sini agar bisa diunduh kembali.</div>';
        return;
      }

      els.historyList.innerHTML = '';
      for (const b of builds) {
        const row = document.createElement('div');
        row.className = 'history-item';

        const info = document.createElement('div');
        info.className = 'history-info';

        const nameEl = document.createElement('div');
        nameEl.className = 'history-name';
        nameEl.textContent = b.appName;

        const metaEl = document.createElement('div');
        metaEl.className = 'history-meta';
        metaEl.textContent = `${b.packageName} • v${b.versionName} • ${formatBytes(b.sizeBytes)}`;

        info.appendChild(nameEl);
        info.appendChild(metaEl);

        const actions = document.createElement('div');
        actions.className = 'history-actions';

        const dl = document.createElement('a');
        dl.className = 'btn-sm primary';
        dl.href = b.downloadUrl;
        dl.download = b.fileName;
        dl.textContent = 'Unduh';

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn-sm danger';
        del.textContent = 'Hapus';
        del.addEventListener('click', async () => {
          await fetch(`/api/builds/${encodeURIComponent(b.buildId)}`, { method: 'DELETE' });
          loadHistory();
        });

        actions.appendChild(dl);
        actions.appendChild(del);
        row.appendChild(info);
        row.appendChild(actions);
        els.historyList.appendChild(row);
      }
    } catch {}
  }

  async function checkHealth() {
    try {
      const resp = await fetch('/api/health');
      const data = await resp.json();
      if (data.status === 'ok') {
        els.sdkStatus.classList.add('ready');
        els.sdkStatusText.textContent = `Android SDK ${data.buildTools} Siap`;
      }
    } catch {
      els.sdkStatusText.textContent = 'Server tidak terhubung';
    }
  }

  // Initialize
  refreshPreview();
  checkHealth();
  loadHistory();
})();

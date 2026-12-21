/**
 * GoWithSu Admin Dashboard Logic (admin.html)
 * Handles password authentication (sessionStorage token),
 * client-side Canvas image compression (max-width 1600px, JPEG 0.82 -> Base64),
 * visual itinerary_json editor, and 5 CRUD tabs: Tours, Schedules, Leads, Photo_Albums, Config.
 */
(function () {
  'use strict';

  const cfg = window.GoWithSu;
  const api = window.GoWithSuAPI;

  const state = {
    activeTab: 'tours',
    customerSubTab: 'registrations', // 'registrations' | 'leads'
    leadFilter: 'ALL',
    regScheduleFilter: 'ALL',
    regStatusFilter: 'ALL',
    registrations: [],
    analyticsDays: 14,
    analyticsData: null,
    faceSummary: {}, // album_id -> { scannedPhotos, totalFaces, peopleCount }
    faceScan: {
      album: null,
      isScanning: false,
      abortRequested: false,
      people: [],
      selectedIds: new Set(),
    },
    config: {},
    tours: [],
    schedules: [],
    leads: [],
    albums: [],
  };

  document.addEventListener('DOMContentLoaded', () => {
    bindAuthEvents();
    bindTabEvents();
    bindModalEvents();
    bindTourFormEvents();
    bindScheduleFormEvents();
    bindRegistrationsEvents();
    bindAlbumFormEvents();
    bindFaceScanEvents();
    bindConfigFormEvents();
    bindAnalyticsEvents();

    // Auto-login if session token exists
    if (api.getAdminToken()) {
      showDashboard();
      loadAdminData();
    } else {
      showLogin();
    }

    window.addEventListener('admin:unauthorized', (e) => {
      cfg.showToast(e.detail || 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 'error');
      showLogin();
    });
  });

  /* =========================================================================
     AUTHENTICATION & VIEW SWITCHING
     ========================================================================= */
  function showLogin() {
    document.getElementById('admin-dashboard')?.classList.add('hidden');
    document.getElementById('admin-login-screen')?.classList.remove('hidden');
    document.getElementById('admin-password')?.focus();
  }

  function showDashboard() {
    document.getElementById('admin-login-screen')?.classList.add('hidden');
    document.getElementById('admin-dashboard')?.classList.remove('hidden');
    switchTab(state.activeTab);
  }

  function bindAuthEvents() {
    const loginForm = document.getElementById('admin-login-form');
    const loginBtn = document.getElementById('admin-login-btn');
    const errEl = document.getElementById('login-error-msg');

    loginForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const password = document.getElementById('admin-password').value;
      if (!password) return;

      errEl?.classList.add('hidden');
      loginBtn.disabled = true;
      loginBtn.textContent = 'Đang xác thực...';

      try {
        await api.adminLogin(password);
        document.getElementById('admin-password').value = '';
        showDashboard();
        cfg.showToast('Đăng nhập quản trị thành công!', 'success');
        await loadAdminData();
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message || 'Mật khẩu không đúng.';
          errEl.classList.remove('hidden');
        }
      } finally {
        loginBtn.disabled = false;
        loginBtn.textContent = 'Đăng nhập quản trị';
      }
    });

    document.getElementById('admin-logout-btn')?.addEventListener('click', () => {
      api.setAdminToken('');
      cfg.showToast('Đã đăng xuất khỏi trang quản trị.', 'info');
      showLogin();
    });

    document.getElementById('admin-refresh-btn')?.addEventListener('click', () => {
      loadAdminData();
      loadAnalyticsData();
      loadRegistrationsData();
    });
  }

  async function loadAdminData() {
    const loader = document.getElementById('admin-loading');
    loader?.classList.remove('hidden');

    try {
      let data;
      try {
        data = await api.getAdminData();
      } catch (err) {
        // Fallback: if backend hasn't implemented getAdminData yet, load public initData so UI stays usable
        if (/unknown|không hợp lệ|action/i.test(err.message || '')) {
          const pub = await api.getInitData(true);
          data = { ...pub, leads: [] };
          cfg.showToast('Đã tải dữ liệu cơ bản (chưa có action getAdminData trên GAS).', 'info');
        } else {
          throw err;
        }
      }

      state.config = data.config || {};
      state.tours = data.tours || [];
      state.schedules = data.schedules || [];
      state.leads = data.leads || [];
      state.albums = data.albums || [];

      cfg.applySiteConfig(state.config);
      updateTabCounts();
      renderToursTab();
      renderSchedulesTab();
      renderLeadsTab();
      renderAlbumsTab();
      populateConfigTab();
      loadAnalyticsData();
      loadFaceAdminSummary();
      loadRegistrationsData();
    } catch (err) {
      cfg.showToast(err.message || 'Không thể tải dữ liệu quản trị.', 'error');
    } finally {
      loader?.classList.add('hidden');
    }
  }

  function updateTabCounts() {
    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };
    setText('tab-count-tours', state.tours.length);
    setText('tab-count-schedules', state.schedules.length);
    const totalCustomers = state.registrations.length + state.leads.length;
    setText('tab-count-leads', totalCustomers);
    setText('sub-count-regs', state.registrations.length);
    setText('sub-count-leads', state.leads.length);
    setText('tab-count-albums', state.albums.length);
    setText('mob-count-tours', state.tours.length);
    setText('mob-count-schedules', state.schedules.length);
    setText('mob-count-leads', totalCustomers);
    setText('mob-count-albums', state.albums.length);
  }

  function bindTabEvents() {
    document.querySelectorAll('.admin-tab-btn, .admin-mobile-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.dataset.tab);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.className = `admin-tab-btn px-4 py-2 rounded-lg whitespace-nowrap transition-colors ${
        active
          ? 'bg-[#2a4d14] text-white'
          : 'text-neutral-600 hover:bg-[#f4f7f1] hover:text-[#2a4d14]'
      }`;
    });
    document.querySelectorAll('.admin-mobile-tab').forEach((btn) => {
      btn.setAttribute('data-active', String(btn.dataset.tab === tabName));
    });
    document.querySelectorAll('.admin-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== `panel-${tabName}`);
    });
    if (tabName === 'analytics' && !state.analyticsData) {
      loadAnalyticsData();
    }
  }

  function bindModalEvents() {
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.closeModal)?.classList.add('hidden');
      });
    });

    ['tour-modal', 'schedule-modal', 'album-modal'].forEach((id) => {
      const modal = document.getElementById(id);
      modal?.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.add('hidden');
      });
    });
  }

  /* =========================================================================
     CLIENT-SIDE CANVAS IMAGE COMPRESSION (max-width 1600px, JPEG 0.82)
     ========================================================================= */
  function compressImageToBase64(file, maxWidth = 1600, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không thể đọc file ảnh.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Định dạng ảnh không hợp lệ.'));
        img.onload = () => {
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;

          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);

          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          const base64 = dataUrl.split(',')[1];
          const cleanName = (file.name || 'image').replace(/\.[^/.]+$/, '') + '.jpg';
          resolve({ base64, dataUrl, fileName: cleanName, mimeType: 'image/jpeg' });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function compressAndUploadToDrive(file, folderType = 'TOUR') {
    const compressed = await compressImageToBase64(file, 1600, 0.82);
    const res = await api.uploadImage({
      folderType,
      base64: compressed.dataUrl,
      filename: compressed.fileName,
    });
    const fileId = res?.fileId || res?.file_id || res?.id || (typeof res === 'string' ? res : '');
    if (!fileId) {
      throw new Error('Máy chủ không trả về Drive File ID sau khi upload.');
    }
    return { fileId, previewUrl: compressed.dataUrl };
  }

  /* =========================================================================
     TAB 1: TOURS CRUD + VISUAL ITINERARY_JSON EDITOR
     ========================================================================= */
  function renderToursTab() {
    const list = document.getElementById('admin-tours-list');
    if (!list) return;

    if (!state.tours.length) {
      list.innerHTML = `<div class="col-span-full bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">Chưa có tour nào. Nhấn "+ Thêm Tour mới" để bắt đầu.</div>`;
      return;
    }

    list.innerHTML = state.tours
      .map((tour) => {
        const thumbUrl = cfg.getDriveImageUrl(tour.thumbnail_id, 'w600', 'tour');
        const isActive = !tour.status || String(tour.status).toUpperCase() === 'ACTIVE';
        return `
          <div class="bg-white rounded-xl border border-neutral-200 p-4 flex flex-col sm:flex-row gap-4 items-start">
            <img
              src="${thumbUrl}"
              alt="${cfg.escapeHtml(tour.title)}"
              onerror="this.onerror=null;this.src=window.GoWithSu.FALLBACK_IMAGES.tour;"
              class="w-full sm:w-24 h-36 sm:h-24 rounded-lg object-cover bg-neutral-100 shrink-0"
            />
            <div class="flex-1 w-full min-w-0 space-y-1.5">
              <div class="flex items-start justify-between gap-2">
                <h3 class="font-extrabold text-slate-900 text-sm sm:text-base line-clamp-1">${cfg.escapeHtml(tour.title)}</h3>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                  isActive ? 'bg-[#f4f7f1] text-[#2a4d14]' : 'bg-slate-100 text-slate-500'
                }">${cfg.escapeHtml(tour.status || 'ACTIVE')}</span>
              </div>
              <p class="text-xs text-slate-500 font-mono truncate">/${cfg.escapeHtml(tour.slug || '')}</p>
              <div class="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span class="px-2 py-0.5 rounded-md bg-slate-100 font-semibold">${cfg.escapeHtml(tour.category || 'Trekking')}</span>
                <span>Độ khó ${tour.difficulty || 1}/5</span>
                <span>• ${tour.elevation_m || 0}m</span>
                <span>• ${tour.distance_km || 0}km</span>
                <span>• ${cfg.escapeHtml(tour.duration || '')}</span>
              </div>
              <div class="pt-2 flex items-center gap-2">
                <button type="button" data-edit-tour="${cfg.escapeHtml(tour.tour_id)}" class="px-3 py-1.5 rounded-lg bg-[#f4f7f1] hover:bg-[#e7efe0] text-[#2a4d14] text-xs font-medium">
                  Chỉnh sửa
                </button>
                <button type="button" data-del-tour="${cfg.escapeHtml(tour.tour_id)}" class="ml-auto px-3 py-1.5 rounded-lg text-red-600 hover:bg-red-50 text-xs font-bold">
                  Xóa
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    list.querySelectorAll('[data-edit-tour]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tour = state.tours.find((t) => String(t.tour_id) === btn.dataset.editTour);
        if (tour) openTourModal(tour);
      });
    });

    list.querySelectorAll('[data-del-tour]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.delTour;
        if (!window.confirm('Bạn có chắc chắn muốn xóa tour này?')) return;
        try {
          await api.deleteTour(id);
          cfg.showToast('Đã xóa tour thành công!', 'success');
          await loadAdminData();
        } catch (err) {
          cfg.showToast(err.message || 'Xóa tour thất bại.', 'error');
        }
      });
    });
  }

  function addSimpleListRow(containerId, value = '', placeholder = '') {
    const container = document.getElementById(containerId);
    if (!container) return;
    const row = document.createElement('div');
    row.className = 'flex items-center gap-2';
    row.innerHTML = `
      <input type="text" value="${cfg.escapeHtml(value)}" placeholder="${cfg.escapeHtml(placeholder)}" class="flex-1 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#2a4d14]" />
      <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" aria-label="Xóa dòng">
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
      </button>
    `;
    row.querySelector('button').addEventListener('click', () => row.remove());
    container.appendChild(row);
  }

  function addDayRow(dayObj = {}) {
    const container = document.getElementById('editor-days');
    if (!container) return;
    const nextNum = container.children.length + 1;
    const row = document.createElement('div');
    row.className = 'p-3 rounded-xl bg-white border border-slate-200 space-y-2';
    row.innerHTML = `
      <div class="flex items-center gap-2">
        <input type="text" data-day-field="day" value="${cfg.escapeHtml(dayObj.day || `Ngày ${nextNum}`)}" placeholder="Ngày 1" class="w-24 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold" />
        <input type="text" data-day-field="title" value="${cfg.escapeHtml(dayObj.title || '')}" placeholder="Tiêu đề lịch trình trong ngày..." class="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold" />
        <button type="button" class="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" aria-label="Xóa ngày">
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>
      <textarea data-day-field="desc" rows="2" placeholder="Mô tả chi tiết hoạt động, quãng đường, bữa ăn..." class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs">${cfg.escapeHtml(dayObj.desc || dayObj.description || '')}</textarea>
    `;
    row.querySelector('button').addEventListener('click', () => row.remove());
    container.appendChild(row);
  }

  function renderGalleryPreviews() {
    const input = document.getElementById('tf-gallery-ids');
    const container = document.getElementById('tf-gallery-previews');
    if (!input || !container) return;
    const ids = cfg.parseGalleryIds(input.value);
    container.innerHTML = ids
      .map(
        (id, idx) => `
        <div class="relative w-14 h-14 rounded-lg overflow-hidden border border-slate-200 shrink-0 group">
          <img src="${cfg.getDriveImageUrl(id, 'w600', 'tour')}" alt="" class="w-full h-full object-cover" />
          <button type="button" data-rm-gal="${idx}" class="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center opacity-90 hover:opacity-100">×</button>
        </div>
      `
      )
      .join('');

    container.querySelectorAll('[data-rm-gal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const arr = cfg.parseGalleryIds(input.value);
        arr.splice(Number(btn.dataset.rmGal), 1);
        input.value = arr.join(',');
        renderGalleryPreviews();
      });
    });
  }

  function openTourModal(tour = null) {
    const heading = document.getElementById('tour-modal-heading');
    if (heading) heading.textContent = tour ? `Chỉnh sửa Tour: ${tour.title}` : 'Thêm Tour mới';

    document.getElementById('tf-tour-id').value = tour?.tour_id || '';
    document.getElementById('tf-title').value = tour?.title || '';
    document.getElementById('tf-slug').value = tour?.slug || '';
    document.getElementById('tf-category').value = tour?.category || 'Trekking';
    document.getElementById('tf-difficulty').value = String(tour?.difficulty || 3);
    document.getElementById('tf-elevation').value = tour?.elevation_m ?? '';
    document.getElementById('tf-distance').value = tour?.distance_km ?? '';
    document.getElementById('tf-duration').value = tour?.duration || '';
    document.getElementById('tf-zalo-prefill').value = tour?.zalo_prefill || '';
    document.getElementById('tf-status').value = tour?.status || 'ACTIVE';
    document.getElementById('tf-thumb-id').value = tour?.thumbnail_id || '';
    document.getElementById('tf-gallery-ids').value = tour?.gallery_ids || '';

    const thumbPrev = document.getElementById('tf-thumb-preview');
    if (thumbPrev) {
      thumbPrev.src = cfg.getDriveImageUrl(tour?.thumbnail_id, 'w600', 'tour');
    }
    renderGalleryPreviews();

    // Populate visual itinerary_json editor
    const itin = cfg.parseItineraryJson(tour?.itinerary_json);
    ['editor-highlights', 'editor-days', 'editor-included', 'editor-checklist'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = '';
    });

    (itin.highlights.length ? itin.highlights : ['']).forEach((v) =>
      addSimpleListRow('editor-highlights', v, 'VD: Săn biển mây sống lưng khủng long')
    );
    (itin.days.length ? itin.days : [{ day: 'Ngày 1', title: '', desc: '' }]).forEach((d) =>
      addDayRow(d)
    );
    (itin.included.length ? itin.included : ['']).forEach((v) =>
      addSimpleListRow('editor-included', v, 'VD: Xe đưa đón 2 chiều, Porter...')
    );
    (itin.checklist.length ? itin.checklist : ['']).forEach((v) =>
      addSimpleListRow('editor-checklist', v, 'VD: Giày trekking chống trượt')
    );

    document.getElementById('tour-modal')?.classList.remove('hidden');
  }

  function bindTourFormEvents() {
    document.getElementById('btn-new-tour')?.addEventListener('click', () => openTourModal(null));

    // Auto-slugify when creating new tour
    document.getElementById('tf-title')?.addEventListener('input', (e) => {
      if (!document.getElementById('tf-tour-id').value) {
        document.getElementById('tf-slug').value = cfg.slugify(e.target.value);
      }
    });

    document.getElementById('tf-thumb-id')?.addEventListener('input', (e) => {
      const prev = document.getElementById('tf-thumb-preview');
      if (prev) prev.src = cfg.getDriveImageUrl(e.target.value, 'w600', 'tour');
    });

    document.getElementById('tf-gallery-ids')?.addEventListener('input', renderGalleryPreviews);

    // Visual editor add buttons
    document.getElementById('btn-add-highlight')?.addEventListener('click', () =>
      addSimpleListRow('editor-highlights', '', 'Điểm nhấn mới...')
    );
    document.getElementById('btn-add-day')?.addEventListener('click', () => addDayRow());
    document.getElementById('btn-add-included')?.addEventListener('click', () =>
      addSimpleListRow('editor-included', '', 'Dịch vụ bao gồm...')
    );
    document.getElementById('btn-add-checklist')?.addEventListener('click', () =>
      addSimpleListRow('editor-checklist', '', 'Vật dụng cần chuẩn bị...')
    );

    // Thumbnail upload with Canvas compression
    document.getElementById('tf-thumb-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      cfg.showToast('Đang nén ảnh (1600px, JPEG 0.82) và tải lên Drive...', 'info', 3000);
      try {
        const { fileId, previewUrl } = await compressAndUploadToDrive(file, 'TOUR');
        document.getElementById('tf-thumb-id').value = fileId;
        document.getElementById('tf-thumb-preview').src = previewUrl;
        cfg.showToast('Đã upload ảnh bìa Tour thành công!', 'success');
      } catch (err) {
        cfg.showToast(err.message || 'Upload ảnh thất bại.', 'error');
      } finally {
        e.target.value = '';
      }
    });

    // Multi-file gallery upload with Canvas compression
    document.getElementById('tf-gallery-files')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      cfg.showToast(`Đang nén và tải lên ${files.length} ảnh gallery...`, 'info', 3500);
      const input = document.getElementById('tf-gallery-ids');
      const existing = cfg.parseGalleryIds(input.value);
      let uploaded = 0;

      for (const file of files) {
        try {
          const { fileId } = await compressAndUploadToDrive(file, 'TOUR');
          existing.push(fileId);
          uploaded++;
        } catch (err) {
          cfg.showToast(`Lỗi upload ${file.name}: ${err.message}`, 'error');
        }
      }
      input.value = existing.join(',');
      renderGalleryPreviews();
      if (uploaded > 0) {
        cfg.showToast(`Đã tải lên ${uploaded}/${files.length} ảnh vào thư viện Tour!`, 'success');
      }
      e.target.value = '';
    });

    // Submit Tour Form
    document.getElementById('tour-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById('tf-save-btn');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Đang lưu...';

      const readList = (id) =>
        Array.from(document.querySelectorAll(`#${id} input`))
          .map((i) => i.value.trim())
          .filter(Boolean);

      const days = Array.from(document.querySelectorAll('#editor-days > div'))
        .map((row) => ({
          day: row.querySelector('[data-day-field="day"]')?.value.trim() || '',
          title: row.querySelector('[data-day-field="title"]')?.value.trim() || '',
          desc: row.querySelector('[data-day-field="desc"]')?.value.trim() || '',
        }))
        .filter((d) => d.day || d.title || d.desc);

      const itineraryObj = {
        highlights: readList('editor-highlights'),
        days,
        included: readList('editor-included'),
        checklist: readList('editor-checklist'),
      };

      const title = document.getElementById('tf-title').value.trim();
      const payload = {
        tour_id: document.getElementById('tf-tour-id').value.trim(),
        title,
        slug: document.getElementById('tf-slug').value.trim() || cfg.slugify(title),
        category: document.getElementById('tf-category').value,
        difficulty: Number(document.getElementById('tf-difficulty').value) || 3,
        elevation_m: Number(document.getElementById('tf-elevation').value) || 0,
        distance_km: Number(document.getElementById('tf-distance').value) || 0,
        duration: document.getElementById('tf-duration').value.trim(),
        zalo_prefill:
          document.getElementById('tf-zalo-prefill').value.trim() ||
          `Chào admin, mình muốn nhận tư vấn chi tiết tour ${title}!`,
        thumbnail_id: cfg.extractDriveFileId(document.getElementById('tf-thumb-id').value),
        gallery_ids: cfg.parseGalleryIds(document.getElementById('tf-gallery-ids').value).join(','),
        itinerary_json: JSON.stringify(itineraryObj),
        status: document.getElementById('tf-status').value,
      };

      try {
        await api.saveTour(payload);
        document.getElementById('tour-modal')?.classList.add('hidden');
        cfg.showToast('Đã lưu thông tin Tour thành công!', 'success');
        await loadAdminData();
      } catch (err) {
        cfg.showToast(err.message || 'Lưu Tour thất bại.', 'error');
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Lưu thông tin Tour';
      }
    });
  }

  /* =========================================================================
     TAB 2: SCHEDULES CRUD
     ========================================================================= */
  function buildRegisterLink(scheduleId = '') {
    const origin =
      !window.location.hostname ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.protocol === 'file:'
        ? 'https://gowithsu.io.vn'
        : window.location.origin;
    return scheduleId
      ? `${origin}/register.html?sch=${encodeURIComponent(scheduleId)}`
      : `${origin}/register.html`;
  }

  function renderSchedulesTab() {
    const container = document.getElementById('admin-schedules-list');
    if (!container) return;

    const tourMap = new Map(state.tours.map((t) => [String(t.tour_id), t.title]));
    const regCountBySch = new Map();
    state.registrations.forEach((r) => {
      if (String(r.status).toUpperCase() === 'CANCELLED') return;
      const sid = String(r.schedule_id || '');
      if (sid) regCountBySch.set(sid, (regCountBySch.get(sid) || 0) + 1);
    });

    if (!state.schedules.length) {
      container.innerHTML = `<div class="p-10 text-center text-sm text-slate-500">Chưa có lịch khởi hành nào.</div>`;
      return;
    }

    const rows = state.schedules
      .map((sch) => {
        const tourTitle = tourMap.get(String(sch.tour_id)) || sch.tour_id;
        const isOpen = String(sch.status).toUpperCase() === 'OPEN';
        const regCount = regCountBySch.get(String(sch.schedule_id)) || 0;
        return `
          <tr class="hover:bg-slate-50">
            <td class="px-5 py-3.5 font-bold text-slate-900 text-sm">${cfg.escapeHtml(tourTitle)}</td>
            <td class="px-5 py-3.5 text-sm whitespace-nowrap">${cfg.formatDateVN(sch.start_date)} → ${cfg.formatDateVN(sch.end_date)}</td>
            <td class="px-5 py-3.5 text-xs font-bold text-[#2a4d14]">${cfg.escapeHtml(sch.slots_status || '—')}</td>
            <td class="px-5 py-3.5">
              <span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${
                isOpen ? 'bg-[#f4f7f1] text-[#2a4d14]' : 'bg-slate-100 text-slate-600'
              }">${cfg.escapeHtml(sch.status || 'OPEN')}</span>
            </td>
            <td class="px-5 py-3.5 text-xs text-slate-500 max-w-xs truncate">${cfg.escapeHtml(sch.note || '—')}</td>
            <td class="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
              <button type="button" data-copy-reg-link="${cfg.escapeHtml(sch.schedule_id)}" class="px-2.5 py-1 rounded-lg bg-[#2a4d14] hover:bg-[#1f3b0e] text-white text-[11px] font-medium" title="Copy link form đăng ký gửi khách trên Zalo">Copy link ĐK</button>
              <button type="button" data-view-sch-regs="${cfg.escapeHtml(sch.schedule_id)}" class="px-2.5 py-1 rounded-lg bg-[#f4f7f1] hover:bg-[#e7efe0] text-[#2a4d14] text-[11px] font-semibold">Đoàn (${regCount})</button>
              <button type="button" data-edit-sch="${cfg.escapeHtml(sch.schedule_id)}" class="text-xs font-bold text-[#111111] hover:text-[#2a4d14]">Sửa</button>
              <button type="button" data-del-sch="${cfg.escapeHtml(sch.schedule_id)}" class="text-xs font-bold text-red-600 hover:underline">Xóa</button>
            </td>
          </tr>
        `;
      })
      .join('');

    const mobileCards = state.schedules
      .map((sch) => {
        const tourTitle = tourMap.get(String(sch.tour_id)) || sch.tour_id;
        const isOpen = String(sch.status).toUpperCase() === 'OPEN';
        const regCount = regCountBySch.get(String(sch.schedule_id)) || 0;
        return `
          <div class="p-4 border-b border-neutral-100 last:border-b-0 space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div class="font-bold text-[#111111] text-sm leading-snug">${cfg.escapeHtml(tourTitle)}</div>
              <span class="shrink-0 px-2 py-0.5 rounded text-[11px] font-medium ${
                isOpen ? 'bg-[#f4f7f1] text-[#2a4d14]' : 'bg-neutral-100 text-neutral-500'
              }">${cfg.escapeHtml(sch.status || 'OPEN')}</span>
            </div>
            <div class="text-xs text-neutral-700">
              ${cfg.formatDateVN(sch.start_date)} → ${cfg.formatDateVN(sch.end_date)} · <strong class="text-[#2a4d14]">${cfg.escapeHtml(sch.slots_status || '—')}</strong>
            </div>
            ${sch.note ? `<p class="text-xs italic text-neutral-500">${cfg.escapeHtml(sch.note)}</p>` : ''}
            <div class="pt-2 flex flex-wrap items-center gap-2">
              <button type="button" data-copy-reg-link="${cfg.escapeHtml(sch.schedule_id)}" class="px-3 py-1.5 rounded-lg bg-[#2a4d14] text-white text-xs font-medium">Copy link ĐK</button>
              <button type="button" data-view-sch-regs="${cfg.escapeHtml(sch.schedule_id)}" class="px-3 py-1.5 rounded-lg bg-[#f4f7f1] text-[#2a4d14] text-xs font-semibold">Đoàn (${regCount})</button>
              <button type="button" data-edit-sch="${cfg.escapeHtml(sch.schedule_id)}" class="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-[#111111] text-xs font-medium">Sửa</button>
              <button type="button" data-del-sch="${cfg.escapeHtml(sch.schedule_id)}" class="px-2 py-1.5 rounded-lg text-red-700 hover:bg-red-50 text-xs font-medium ml-auto">Xóa</button>
            </div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="hidden md:block overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-neutral-50 border-b border-neutral-200 text-xs font-semibold uppercase text-neutral-500">
              <th class="px-5 py-3">Cung đường</th>
              <th class="px-5 py-3">Ngày đi — về</th>
              <th class="px-5 py-3">Tình trạng chỗ</th>
              <th class="px-5 py-3">Trạng thái</th>
              <th class="px-5 py-3">Ghi chú</th>
              <th class="px-5 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-neutral-100">${rows}</tbody>
        </table>
      </div>
      <div class="md:hidden">${mobileCards}</div>
    `;

    container.querySelectorAll('[data-copy-reg-link]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const link = buildRegisterLink(btn.dataset.copyRegLink);
        await cfg.copyToClipboard(link);
        cfg.showToast('Đã copy link đăng ký đợt này! Dán gửi khách qua Zalo ngay.', 'success', 3200);
      });
    });

    container.querySelectorAll('[data-view-sch-regs]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.regScheduleFilter = btn.dataset.viewSchRegs;
        switchCustomerSubTab('registrations');
        switchTab('leads');
        renderRegistrationsTab();
      });
    });

    container.querySelectorAll('[data-edit-sch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sch = state.schedules.find((s) => String(s.schedule_id) === btn.dataset.editSch);
        if (sch) openScheduleModal(sch);
      });
    });

    container.querySelectorAll('[data-del-sch]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('Xóa lịch khởi hành này?')) return;
        try {
          await api.deleteSchedule(btn.dataset.delSch);
          cfg.showToast('Đã xóa lịch khởi hành.', 'success');
          await loadAdminData();
        } catch (err) {
          cfg.showToast(err.message || 'Xóa lịch thất bại.', 'error');
        }
      });
    });
  }

  function openScheduleModal(sch = null) {
    const select = document.getElementById('sf-tour-id');
    if (select) {
      select.innerHTML = state.tours
        .map((t) => `<option value="${cfg.escapeHtml(t.tour_id)}">${cfg.escapeHtml(t.title)}</option>`)
        .join('');
    }
    document.getElementById('schedule-modal-heading').textContent = sch
      ? 'Cập nhật lịch khởi hành'
      : 'Tạo lịch khởi hành mới';
    document.getElementById('sf-schedule-id').value = sch?.schedule_id || '';
    if (sch?.tour_id && select) select.value = sch.tour_id;
    document.getElementById('sf-start-date').value = cfg.formatDateForInput(sch?.start_date);
    document.getElementById('sf-end-date').value = cfg.formatDateForInput(sch?.end_date);
    document.getElementById('sf-slots-status').value = sch?.slots_status || 'Còn 8 chỗ';
    document.getElementById('sf-status').value = sch?.status || 'OPEN';
    document.getElementById('sf-note').value = sch?.note || '';

    document.getElementById('schedule-modal')?.classList.remove('hidden');
  }

  function bindScheduleFormEvents() {
    document.getElementById('btn-new-schedule')?.addEventListener('click', () => openScheduleModal(null));
    document.getElementById('btn-copy-general-reg-link')?.addEventListener('click', async () => {
      await cfg.copyToClipboard(buildRegisterLink(''));
      cfg.showToast('Đã copy link đăng ký chung! Gửi cho khách trên Zalo ngay.', 'success', 3000);
    });

    document.querySelectorAll('[data-slot-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('sf-slots-status').value = btn.dataset.slotPreset;
      });
    });

    document.getElementById('schedule-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('sf-save-btn');
      btn.disabled = true;
      btn.textContent = 'Đang lưu...';

      const payload = {
        schedule_id: document.getElementById('sf-schedule-id').value.trim(),
        tour_id: document.getElementById('sf-tour-id').value,
        start_date: document.getElementById('sf-start-date').value,
        end_date: document.getElementById('sf-end-date').value,
        slots_status: document.getElementById('sf-slots-status').value.trim(),
        status: document.getElementById('sf-status').value,
        note: document.getElementById('sf-note').value.trim(),
      };

      try {
        await api.saveSchedule(payload);
        document.getElementById('schedule-modal')?.classList.add('hidden');
        cfg.showToast('Đã lưu lịch khởi hành!', 'success');
        await loadAdminData();
      } catch (err) {
        cfg.showToast(err.message || 'Lưu lịch khởi hành thất bại.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Lưu lịch khởi hành';
      }
    });
  }

  /* =========================================================================
     TAB 3: LEADS MANAGEMENT
     ========================================================================= */
  function renderLeadsTab() {
    const container = document.getElementById('admin-leads-list');
    if (!container) return;

    // Bind filter buttons once
    document.querySelectorAll('[data-lead-filter]').forEach((btn) => {
      const active = btn.dataset.leadFilter === state.leadFilter;
      btn.className = `px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
        active ? 'bg-[#2a4d14] text-white' : 'bg-white border border-neutral-200 text-neutral-600 hover:border-[#2a4d14]'
      }`;
      btn.onclick = () => {
        state.leadFilter = btn.dataset.leadFilter;
        renderLeadsTab();
      };
    });

    const tourMap = new Map(state.tours.map((t) => [String(t.tour_id), t.title]));

    const filtered = state.leads.filter((lead) => {
      const leadStatus = String(lead.contact_status || lead.status || 'NEW').toUpperCase();
      if (state.leadFilter === 'ALL') return true;
      return leadStatus === state.leadFilter;
    });

    if (!filtered.length) {
      container.innerHTML = `<div class="p-10 text-center text-sm text-slate-500">Không có khách hàng nào ở trạng thái này.</div>`;
      return;
    }

    const rows = filtered
      .map((lead) => {
        const phone = cfg.normalizeVNPhone(lead.zalo_phone || lead.phone);
        const zaloUrl = `https://zalo.me/${phone}`;
        const status = String(lead.contact_status || lead.status || 'NEW').toUpperCase();
        const leadId = lead.lead_id || lead.id || '';
        const tourLabel =
          tourMap.get(String(lead.tour_id)) ||
          (lead.tour_id && lead.tour_id !== 'GENERAL' ? lead.tour_id : 'Tư vấn chung');

        return `
          <tr class="hover:bg-slate-50">
            <td class="px-5 py-3.5">
              <div class="font-bold text-slate-900 text-sm">${cfg.escapeHtml(lead.customer_name || lead.name || '—')}</div>
              <div class="text-xs text-slate-500 font-mono">${cfg.escapeHtml(phone)}</div>
            </td>
            <td class="px-5 py-3.5 text-sm text-slate-700">
              <div class="font-semibold">${cfg.escapeHtml(tourLabel)}</div>
              <div class="text-xs text-slate-500">Số người: ${cfg.escapeHtml(lead.pax_estimate || lead.pax_count || 1)}</div>
            </td>
            <td class="px-5 py-3.5 text-xs text-slate-600 max-w-xs">
              ${cfg.escapeHtml(lead.note || '—')}
              ${lead.created_at ? `<div class="text-[11px] text-slate-400 mt-0.5">${cfg.formatDateVN(lead.created_at)}</div>` : ''}
            </td>
            <td class="px-5 py-3.5">
              <select
                data-lead-status="${cfg.escapeHtml(leadId)}"
                class="px-2.5 py-1.5 rounded-lg border text-xs font-bold ${
                  status === 'NEW'
                    ? 'border-orange-300 bg-orange-50 text-orange-700'
                    : status === 'CONSULTING'
                      ? 'border-blue-300 bg-blue-50 text-blue-700'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                }"
              >
                <option value="NEW" ${status === 'NEW' ? 'selected' : ''}>NEW</option>
                <option value="CONSULTING" ${status === 'CONSULTING' ? 'selected' : ''}>CONSULTING</option>
                <option value="CLOSED" ${status === 'CLOSED' ? 'selected' : ''}>CLOSED</option>
              </select>
            </td>
            <td class="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
              <a
                href="${zaloUrl}"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#2a4d14] hover:bg-[#1f3b0e] text-white text-xs font-medium"
              >
                Mở Zalo khách
              </a>
              <button
                type="button"
                data-del-lead="${cfg.escapeHtml(leadId)}"
                class="text-xs font-bold text-red-600 hover:underline"
              >
                Xóa
              </button>
            </td>
          </tr>
        `;
      })
      .join('');

    const mobileLeadCards = filtered
      .map((lead) => {
        const phone = cfg.normalizeVNPhone(lead.zalo_phone || lead.phone);
        const zaloUrl = `https://zalo.me/${phone}`;
        const status = String(lead.contact_status || lead.status || 'NEW').toUpperCase();
        const leadId = lead.lead_id || lead.id || '';
        const tourLabel =
          tourMap.get(String(lead.tour_id)) ||
          (lead.tour_id && lead.tour_id !== 'GENERAL' ? lead.tour_id : 'Tư vấn chung');

        return `
          <div class="p-4 border-b border-neutral-100 last:border-b-0 space-y-2.5">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="font-bold text-[#111111] text-sm truncate">${cfg.escapeHtml(lead.customer_name || lead.name || '—')}</div>
                <div class="text-xs text-neutral-500 font-mono">${cfg.escapeHtml(phone)}</div>
              </div>
              <select
                data-lead-status="${cfg.escapeHtml(leadId)}"
                class="px-2 py-1 rounded-lg border border-neutral-300 bg-white text-xs font-semibold text-[#111111] shrink-0"
              >
                <option value="NEW" ${status === 'NEW' ? 'selected' : ''}>NEW</option>
                <option value="CONSULTING" ${status === 'CONSULTING' ? 'selected' : ''}>CONSULTING</option>
                <option value="CLOSED" ${status === 'CLOSED' ? 'selected' : ''}>CLOSED</option>
              </select>
            </div>
            <div class="text-xs text-neutral-700">
              <span class="font-semibold">${cfg.escapeHtml(tourLabel)}</span> · ${cfg.escapeHtml(lead.pax_estimate || lead.pax_count || 1)} người
            </div>
            ${lead.note ? `<p class="text-xs italic text-neutral-500 break-words">${cfg.escapeHtml(lead.note)}</p>` : ''}
            <div class="pt-2 flex items-center justify-between gap-2">
              <a
                href="${zaloUrl}"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center justify-center px-3.5 py-1.5 rounded-lg bg-[#2a4d14] hover:bg-[#1f3b0e] text-white text-xs font-medium"
              >
                Mở Zalo khách
              </a>
              <button
                type="button"
                data-del-lead="${cfg.escapeHtml(leadId)}"
                class="px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-700 hover:bg-red-50"
              >
                Xóa
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="hidden md:block overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-neutral-50 border-b border-neutral-200 text-xs font-semibold uppercase text-neutral-500">
              <th class="px-5 py-3">Khách hàng</th>
              <th class="px-5 py-3">Cung đường / Số khách</th>
              <th class="px-5 py-3">Ghi chú</th>
              <th class="px-5 py-3">Trạng thái</th>
              <th class="px-5 py-3 text-right">Liên hệ</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-neutral-100">${rows}</tbody>
        </table>
      </div>
      <div class="md:hidden">${mobileLeadCards}</div>
    `;

    container.querySelectorAll('select[data-lead-status]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const leadId = sel.dataset.leadStatus;
        const newStatus = sel.value;
        const target = state.leads.find((l) => String(l.lead_id || l.id) === String(leadId));
        if (!target) return;
        try {
          const phone = cfg.normalizeVNPhone(target.zalo_phone || target.phone);
          await api.saveLead({
            lead_id: target.lead_id,
            tour_id: target.tour_id || 'GENERAL',
            schedule_id: target.schedule_id || '',
            customer_name: target.customer_name || '',
            zalo_phone: phone ? `'${phone}` : '',
            pax_estimate: Number(target.pax_estimate) || 1,
            note: target.note || '',
            contact_status: newStatus,
            created_at: target.created_at || new Date().toISOString(),
          });
          target.contact_status = newStatus;
          cfg.showToast(`Đã cập nhật trạng thái sang ${newStatus}`, 'success');
          renderLeadsTab();
        } catch (err) {
          cfg.showToast(err.message || 'Cập nhật trạng thái thất bại.', 'error');
        }
      });
    });

    container.querySelectorAll('[data-del-lead]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('Xóa thông tin khách tư vấn này?')) return;
        try {
          await api.deleteLead(btn.dataset.delLead);
          cfg.showToast('Đã xóa lead.', 'success');
          await loadAdminData();
        } catch (err) {
          cfg.showToast(err.message || 'Xóa lead thất bại.', 'error');
        }
      });
    });
  }

  /* =========================================================================
     TAB 4: PHOTO ALBUMS (CREATE DRIVE FOLDER + RANDOM UNIQUE 4-DIGIT PIN)
     ========================================================================= */
  function isAlbumActive(album) {
    if (album.is_active === undefined || album.is_active === '') return true;
    return album.is_active === true || String(album.is_active).toUpperCase() === 'TRUE' || album.is_active === 1;
  }

  function generateUniquePin() {
    const existingPins = new Set(
      state.albums.map((a) => String(a.pin_code || '').padStart(4, '0'))
    );
    for (let attempt = 0; attempt < 200; attempt++) {
      const candidate = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
      if (!existingPins.has(candidate)) return candidate;
    }
    return String(Math.floor(Math.random() * 10000)).padStart(4, '0');
  }

  function renderAlbumsTab() {
    const container = document.getElementById('admin-albums-list');
    if (!container) return;

    if (!state.albums.length) {
      container.innerHTML = `<div class="col-span-full bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">Chưa có Album nào. Nhấn "+ Tạo Album mới" để tạo kho ảnh bảo mật bằng PIN.</div>`;
      return;
    }

    container.innerHTML = state.albums
      .map((alb) => {
        const coverUrl = cfg.getDriveImageUrl(alb.cover_photo_id, 'w600', 'album');
        const active = isAlbumActive(alb);
        const pinStr = alb.pin_code !== undefined && alb.pin_code !== ''
          ? String(alb.pin_code).padStart(4, '0')
          : '••••';

        return `
          <div class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm flex flex-col">
            <div class="relative h-36 bg-slate-900">
              <img
                src="${coverUrl}"
                alt="${cfg.escapeHtml(alb.album_name)}"
                onerror="this.onerror=null;this.src=window.GoWithSu.FALLBACK_IMAGES.album;"
                class="w-full h-full object-cover ${active ? '' : 'opacity-50 grayscale'}"
              />
              <div class="absolute top-2.5 right-2.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked="${active}"
                  data-toggle-album="${cfg.escapeHtml(alb.album_id)}"
                  class="toggle-switch shadow"
                  title="Bật/Tắt hiển thị công khai"
                ></button>
              </div>
              <div class="absolute bottom-2.5 left-3 flex items-center gap-1.5">
                <span class="px-2.5 py-1 rounded bg-black/80 text-white font-mono text-xs font-bold tracking-widest">
                  PIN: ${cfg.escapeHtml(pinStr)}
                </span>
                <button
                  type="button"
                  data-copy-pin="${cfg.escapeHtml(pinStr)}"
                  class="px-2 py-1 rounded-lg bg-white/90 hover:bg-white text-slate-900 text-[11px] font-bold"
                >
                  Copy PIN
                </button>
              </div>
            </div>

            <div class="p-4 flex-1 flex flex-col gap-2">
              <h3 class="font-extrabold text-slate-900 text-sm line-clamp-1">${cfg.escapeHtml(alb.album_name)}</h3>
              <p class="text-xs text-slate-500">Ngày đi: ${cfg.formatDateVN(alb.trip_date)}</p>
              ${
                alb.drive_folder_id
                  ? `<a href="https://drive.google.com/drive/folders/${encodeURIComponent(alb.drive_folder_id)}" target="_blank" rel="noopener noreferrer" class="text-[11px] font-mono text-[#2a4d14] hover:underline truncate">Drive: ${cfg.escapeHtml(alb.drive_folder_id)}</a>`
                  : '<span class="text-[11px] text-amber-600 font-semibold">Chưa gắn thư mục Drive</span>'
              }
              ${(() => {
                const fs = state.faceSummary[String(alb.album_id)];
                if (fs && fs.scannedPhotos > 0) {
                  return `<p class="text-[11px] text-[#2a4d14] font-medium">AI khuôn mặt: Đã quét ${fs.scannedPhotos} ảnh · ${fs.peopleCount} người</p>`;
                }
                return '<p class="text-[11px] italic text-neutral-400">AI khuôn mặt: Chưa quét</p>';
              })()}

              <div class="pt-3 mt-auto border-t border-slate-100 flex items-center justify-between gap-1.5 flex-wrap">
                <div class="flex items-center gap-1.5">
                  <button type="button" data-edit-album="${cfg.escapeHtml(alb.album_id)}" class="px-2.5 py-1.5 rounded-lg bg-[#f4f7f1] hover:bg-[#e7efe0] text-[#2a4d14] text-xs font-medium">
                    Chỉnh sửa
                  </button>
                  <button type="button" data-scan-album="${cfg.escapeHtml(alb.album_id)}" class="px-2.5 py-1.5 rounded-lg bg-[#111111] hover:bg-[#2a4d14] text-white text-xs font-medium transition-colors">
                    Quét mặt
                  </button>
                </div>
                <button type="button" data-del-album="${cfg.escapeHtml(alb.album_id)}" class="px-2.5 py-1.5 rounded-lg text-red-600 hover:bg-red-50 text-xs font-bold">
                  Xóa
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('[data-copy-pin]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pin = btn.dataset.copyPin;
        await cfg.copyToClipboard(pin);
        cfg.showToast(`Đã copy mã PIN: ${pin} để gửi cho khách!`, 'success');
      });
    });

    container.querySelectorAll('[data-toggle-album]').forEach((toggle) => {
      toggle.addEventListener('click', async () => {
        const alb = state.albums.find((a) => String(a.album_id) === toggle.dataset.toggleAlbum);
        if (!alb) return;
        const nextState = !isAlbumActive(alb);
        try {
          await api.saveAlbum({
            ...alb,
            trip_date: cfg.formatDateForInput(alb.trip_date) || alb.trip_date,
            is_active: nextState,
          });
          alb.is_active = nextState;
          cfg.showToast(nextState ? 'Đã bật hiển thị Album.' : 'Đã ẩn Album khỏi trang khách.', 'success');
          renderAlbumsTab();
        } catch (err) {
          cfg.showToast(err.message || 'Không thể đổi trạng thái Album.', 'error');
        }
      });
    });

    container.querySelectorAll('[data-edit-album]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const alb = state.albums.find((a) => String(a.album_id) === btn.dataset.editAlbum);
        if (alb) openAlbumModal(alb);
      });
    });

    container.querySelectorAll('[data-scan-album]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const alb = state.albums.find((a) => String(a.album_id) === btn.dataset.scanAlbum);
        if (alb) openFaceScanModal(alb);
      });
    });

    container.querySelectorAll('[data-del-album]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('Xóa Album này khỏi danh sách? (Ảnh trên Drive vẫn được giữ nguyên)')) return;
        try {
          await api.deleteAlbum(btn.dataset.delAlbum);
          cfg.showToast('Đã xóa Album.', 'success');
          await loadAdminData();
        } catch (err) {
          cfg.showToast(err.message || 'Xóa Album thất bại.', 'error');
        }
      });
    });
  }

  function openAlbumModal(album = null) {
    document.getElementById('album-modal-heading').textContent = album
      ? 'Chỉnh sửa Album ảnh'
      : 'Tạo Album ảnh mới';
    document.getElementById('af-album-id').value = album?.album_id || '';
    document.getElementById('af-name').value = album?.album_name || '';
    document.getElementById('af-date').value = cfg.formatDateForInput(album?.trip_date) || new Date().toISOString().slice(0, 10);
    document.getElementById('af-pin').value = album?.pin_code
      ? String(album.pin_code).padStart(4, '0')
      : generateUniquePin();
    document.getElementById('af-folder-id').value = album?.drive_folder_id || '';
    document.getElementById('af-cover-id').value = album?.cover_photo_id || '';
    document.getElementById('af-cover-preview').src = cfg.getDriveImageUrl(album?.cover_photo_id, 'w600', 'album');

    const toggle = document.getElementById('af-active-toggle');
    if (toggle) {
      toggle.setAttribute('aria-checked', String(album ? isAlbumActive(album) : true));
    }

    document.getElementById('album-modal')?.classList.remove('hidden');
  }

  function bindAlbumFormEvents() {
    document.getElementById('btn-new-album')?.addEventListener('click', () => openAlbumModal(null));

    document.getElementById('btn-random-pin')?.addEventListener('click', () => {
      const pin = generateUniquePin();
      document.getElementById('af-pin').value = pin;
      cfg.showToast(`Đã tạo PIN ngẫu nhiên không trùng: ${pin}`, 'info', 2500);
    });

    document.getElementById('af-active-toggle')?.addEventListener('click', (e) => {
      const current = e.currentTarget.getAttribute('aria-checked') === 'true';
      e.currentTarget.setAttribute('aria-checked', String(!current));
    });

    document.getElementById('af-cover-id')?.addEventListener('input', (e) => {
      document.getElementById('af-cover-preview').src = cfg.getDriveImageUrl(e.target.value, 'w600', 'album');
    });

    // Quick Create Folder on Google Drive
    document.getElementById('btn-create-drive-folder')?.addEventListener('click', async (e) => {
      const albumName = document.getElementById('af-name').value.trim();
      if (!albumName) {
        cfg.showToast('Vui lòng nhập Tên Album trước khi tạo thư mục trên Drive.', 'error');
        document.getElementById('af-name').focus();
        return;
      }

      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Đang tạo thư mục...';
      try {
        const res = await api.createAlbumFolder(albumName);
        const folderId = res?.drive_folder_id || res?.folder_id || res?.folderId || res?.id || (typeof res === 'string' ? res : '');
        if (!folderId) throw new Error('Không nhận được ID thư mục Drive.');
        document.getElementById('af-folder-id').value = folderId;
        cfg.showToast('Đã tạo thư mục Drive mới và tự động điền Folder ID!', 'success');
      } catch (err) {
        cfg.showToast(err.message || 'Không thể tạo thư mục trên Drive.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Tạo nhanh thư mục trên Drive';
      }
    });

    // Cover photo upload with Canvas compression
    document.getElementById('af-cover-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      cfg.showToast('Đang nén và upload ảnh bìa Album...', 'info', 3000);
      try {
        const { fileId, previewUrl } = await compressAndUploadToDrive(file, 'ALBUM');
        document.getElementById('af-cover-id').value = fileId;
        document.getElementById('af-cover-preview').src = previewUrl;
        cfg.showToast('Đã upload ảnh bìa Album thành công!', 'success');
      } catch (err) {
        cfg.showToast(err.message || 'Upload ảnh bìa thất bại.', 'error');
      } finally {
        e.target.value = '';
      }
    });

    // Submit Album Form
    document.getElementById('album-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = document.getElementById('af-pin').value.trim();
      if (!/^\d{4}$/.test(pin)) {
        cfg.showToast('Mã PIN bắt buộc phải gồm đúng 4 chữ số (0000–9999).', 'error');
        return;
      }

      const btn = document.getElementById('af-save-btn');
      btn.disabled = true;
      btn.textContent = 'Đang lưu...';

      const albumId = document.getElementById('af-album-id').value.trim();
      const existingAlb = state.albums.find((a) => String(a.album_id) === albumId);
      const payload = {
        album_id: albumId,
        album_name: document.getElementById('af-name').value.trim(),
        trip_date: document.getElementById('af-date').value,
        pin_code: pin,
        drive_folder_id: cfg.extractDriveFileId(document.getElementById('af-folder-id').value),
        cover_photo_id: cfg.extractDriveFileId(document.getElementById('af-cover-id').value),
        is_active: document.getElementById('af-active-toggle').getAttribute('aria-checked') === 'true',
        created_at: existingAlb?.created_at || new Date().toISOString(),
      };

      try {
        await api.saveAlbum(payload);
        document.getElementById('album-modal')?.classList.add('hidden');
        cfg.showToast('Đã lưu Album thành công!', 'success');
        await loadAdminData();
      } catch (err) {
        cfg.showToast(err.message || 'Lưu Album thất bại.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Lưu Album';
      }
    });
  }

  /* =========================================================================
     TAB 5: WEBSITE CONFIG
     ========================================================================= */
  function populateConfigTab() {
    const c = state.config || {};
    document.getElementById('cfg-site-title').value = c.site_title || '';
    document.getElementById('cfg-zalo-phone').value = cfg.normalizeVNPhone(c.zalo_phone);
    document.getElementById('cfg-zalo-oa').value = c.zalo_oa_link || '';
    document.getElementById('cfg-footer-about').value = c.footer_about || '';
    document.getElementById('cfg-hero-id').value = c.hero_banner_id || '';
    document.getElementById('cfg-hero-preview').src = cfg.getDriveImageUrl(c.hero_banner_id, 'w600', 'hero');
  }

  function bindConfigFormEvents() {
    document.getElementById('cfg-hero-id')?.addEventListener('input', (e) => {
      document.getElementById('cfg-hero-preview').src = cfg.getDriveImageUrl(e.target.value, 'w600', 'hero');
    });

    document.getElementById('cfg-hero-file')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const statusEl = document.getElementById('cfg-hero-upload-status');
      if (statusEl) statusEl.textContent = 'Đang nén & upload...';
      try {
        const { fileId, previewUrl } = await compressAndUploadToDrive(file, 'SYSTEM');
        document.getElementById('cfg-hero-id').value = fileId;
        document.getElementById('cfg-hero-preview').src = previewUrl;
        if (statusEl) statusEl.textContent = 'Upload thành công!';
        cfg.showToast('Đã upload Hero Banner lên Drive!', 'success');
      } catch (err) {
        if (statusEl) statusEl.textContent = 'Lỗi upload';
        cfg.showToast(err.message || 'Upload Hero Banner thất bại.', 'error');
      } finally {
        e.target.value = '';
      }
    });

    document.getElementById('admin-config-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const newPass = document.getElementById('cfg-new-pass').value;
      const confirmPass = document.getElementById('cfg-confirm-pass').value;

      if (newPass && newPass !== confirmPass) {
        cfg.showToast('Mật khẩu xác nhận không khớp!', 'error');
        return;
      }

      const btn = document.getElementById('cfg-save-btn');
      btn.disabled = true;
      btn.textContent = 'Đang lưu cấu hình...';

      const zaloPhoneNorm = cfg.normalizeVNPhone(document.getElementById('cfg-zalo-phone').value);
      const payload = {
        site_title: document.getElementById('cfg-site-title').value.trim(),
        zalo_phone: zaloPhoneNorm ? `'${zaloPhoneNorm}` : '',
        zalo_oa_link: document.getElementById('cfg-zalo-oa').value.trim(),
        footer_about: document.getElementById('cfg-footer-about').value.trim(),
        hero_banner_id: cfg.extractDriveFileId(document.getElementById('cfg-hero-id').value),
      };

      if (newPass) {
        payload.new_admin_password = newPass;
      }

      try {
        await api.updateConfig(payload);
        document.getElementById('cfg-new-pass').value = '';
        document.getElementById('cfg-confirm-pass').value = '';
        cfg.showToast('Đã lưu cấu hình Website thành công!', 'success');
        await loadAdminData();
      } catch (err) {
        cfg.showToast(err.message || 'Lưu cấu hình thất bại.', 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Lưu cấu hình Website';
      }
    });
  }

  /* =========================================================================
     TAB 6: WEBSITE ANALYTICS (CLOUDFLARE D1 /api/stats)
     ========================================================================= */
  function bindAnalyticsEvents() {
    document.querySelectorAll('#analytics-range-pills [data-analytics-days]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const days = Number(btn.dataset.analyticsDays) || 14;
        state.analyticsDays = days;
        document.querySelectorAll('#analytics-range-pills [data-analytics-days]').forEach((b) => {
          const active = Number(b.dataset.analyticsDays) === days;
          b.className = active
            ? 'px-3 py-1.5 rounded-lg bg-[#2a4d14] text-white'
            : 'px-3 py-1.5 rounded-lg bg-white border border-neutral-200 text-neutral-600 hover:border-[#2a4d14]';
        });
        loadAnalyticsData();
      });
    });
  }

  function resolvePagesApiUrl(endpoint) {
    if (typeof cfg.getPagesApiUrl === 'function') {
      return cfg.getPagesApiUrl(endpoint);
    }
    const clean = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const host = window.location.hostname || '';
    if (!host || host === 'localhost' || host === '127.0.0.1' || window.location.protocol === 'file:') {
      return `https://gowithsu.io.vn${clean}`;
    }
    return clean;
  }

  async function loadAnalyticsData() {
    const token = api.getAdminToken();
    if (!token) return;

    const loadingEl = document.getElementById('analytics-loading');
    const errorEl = document.getElementById('analytics-error');
    const errorTextEl = document.getElementById('analytics-error-text');
    const contentEl = document.getElementById('analytics-content');

    if (state.activeTab === 'analytics') {
      loadingEl?.classList.remove('hidden');
      errorEl?.classList.add('hidden');
    }

    try {
      const statsUrl = resolvePagesApiUrl(`/api/stats?days=${encodeURIComponent(state.analyticsDays)}`);
      const resp = await fetch(statsUrl, {
        method: 'GET',
        headers: {
          'X-Admin-Token': token,
        },
        cache: 'no-store',
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('Endpoint /api/stats chỉ hoạt động trên bản deploy Cloudflare Pages.');
      }

      const payload = await resp.json();
      if (!resp.ok || payload.status !== 'success') {
        throw new Error(payload.message || 'Không thể tải dữ liệu thống kê truy cập.');
      }

      state.analyticsData = payload.data;
      renderAnalyticsTab(payload.data);
      errorEl?.classList.add('hidden');
      contentEl?.classList.remove('hidden');
    } catch (err) {
      if (errorTextEl) {
        errorTextEl.textContent = err.message || 'Chưa kết nối được dữ liệu thống kê.';
      }
      errorEl?.classList.remove('hidden');
      contentEl?.classList.add('hidden');
    } finally {
      loadingEl?.classList.add('hidden');
    }
  }

  function renderAnalyticsTab(data) {
    if (!data) return;
    const s = data.summary || {};

    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(val);
    };

    const fmt = (n) => cfg.formatNumberVN(Number(n) || 0);

    setText('tab-count-views', fmt(s.todayViews));
    const mobBadge = document.getElementById('mob-count-views');
    if (mobBadge) {
      mobBadge.textContent = (s.todayViews || 0) > 99 ? '99+' : String(s.todayViews || 0);
      mobBadge.classList.toggle('hidden', !(s.todayViews > 0));
    }

    setText('stat-today-views', fmt(s.todayViews));
    setText('stat-today-visitors', `${fmt(s.todayVisitors)} khách riêng biệt`);
    setText('stat-7d-views', fmt(s.last7Views));
    setText('stat-7d-visitors', `${fmt(s.last7Visitors)} khách riêng biệt`);
    setText('stat-30d-views', fmt(s.last30Views));
    setText('stat-30d-visitors', `${fmt(s.last30Visitors)} khách riêng biệt`);
    setText('stat-total-views', fmt(s.totalViews));
    setText('stat-total-visitors', `${fmt(s.totalVisitors)} lượt khách`);

    setText('analytics-chart-subtitle', `${data.rangeDays || 14} ngày gần nhất`);

    // 1. Daily Bar Chart
    const chartEl = document.getElementById('analytics-daily-chart');
    const daily = Array.isArray(data.daily) ? data.daily : [];
    if (chartEl) {
      const maxViews = Math.max(1, ...daily.map((d) => d.views || 0));
      const compactLabels = daily.length > 16;

      chartEl.innerHTML = `
        <div class="w-full overflow-x-auto no-scrollbar">
          <div class="flex items-end gap-1.5 sm:gap-2 h-44 pt-5 pb-1 border-b border-neutral-200" style="min-width: ${Math.max(280, daily.length * 22)}px">
            ${daily
              .map((d, idx) => {
                const vPct = d.views > 0 ? Math.max(6, Math.round((d.views / maxViews) * 100)) : 2;
                const uPct = d.visitors > 0 ? Math.max(4, Math.round((d.visitors / maxViews) * 100)) : 0;
                const parts = String(d.day || '').split('-');
                const shortDate = parts.length === 3 ? `${parts[2]}/${parts[1]}` : d.day;
                const showDate = !compactLabels || idx === 0 || idx === daily.length - 1 || idx % 3 === 0;
                const titleTip = `${shortDate}: ${fmt(d.views)} lượt xem · ${fmt(d.visitors)} khách`;

                return `
                  <div class="flex-1 flex flex-col items-center justify-end h-full group min-w-[14px]" title="${cfg.escapeHtml(titleTip)}">
                    <span class="text-[9px] font-mono text-neutral-500 mb-1 ${d.views > 0 ? 'opacity-80 group-hover:opacity-100 group-hover:text-[#2a4d14] font-semibold' : 'opacity-0'}">
                      ${d.views > 0 ? d.views : ''}
                    </span>
                    <div class="w-full max-w-[26px] flex items-end justify-center gap-0.5 h-32">
                      <div
                        class="flex-1 rounded-t-sm transition-all ${d.views > 0 ? 'bg-[#2a4d14] group-hover:bg-[#1f3b0e]' : 'bg-neutral-200'}"
                        style="height: ${vPct}%"
                      ></div>
                      ${
                        uPct > 0
                          ? `<div class="w-1.5 sm:w-2 rounded-t-sm bg-[#111111]/85" style="height: ${uPct}%"></div>`
                          : ''
                      }
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
          <div class="flex items-center gap-1.5 sm:gap-2 pt-2" style="min-width: ${Math.max(280, daily.length * 22)}px">
            ${daily
              .map((d, idx) => {
                const parts = String(d.day || '').split('-');
                const shortDate = parts.length === 3 ? `${parts[2]}/${parts[1]}` : d.day;
                const showDate = !compactLabels || idx === 0 || idx === daily.length - 1 || idx % 3 === 0;
                return `<div class="flex-1 text-center text-[9px] font-mono text-neutral-400 truncate">${showDate ? shortDate : ''}</div>`;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    // 2. Breakdown by page
    const pageNames = {
      home: 'Trang chủ',
      'tour-detail': 'Chi tiết cung đường',
      gallery: 'Su Photo (Kho ảnh)',
    };
    const byPageEl = document.getElementById('analytics-by-page');
    if (byPageEl) {
      const rows = data.byPage || [];
      const totalPageViews = Math.max(1, rows.reduce((acc, r) => acc + (r.views || 0), 0));
      if (!rows.length) {
        byPageEl.innerHTML = '<p class="text-xs italic text-neutral-400">Chưa có dữ liệu truy cập trong 30 ngày qua.</p>';
      } else {
        byPageEl.innerHTML = rows
          .map((r) => {
            const pct = Math.round(((r.views || 0) / totalPageViews) * 100);
            return `
              <div class="space-y-1">
                <div class="flex items-center justify-between text-xs">
                  <span class="font-medium text-[#111111]">${cfg.escapeHtml(pageNames[r.page_key] || r.page_key)}</span>
                  <span class="font-mono text-neutral-600">${fmt(r.views)} <span class="text-neutral-400">(${pct}%)</span></span>
                </div>
                <div class="h-1.5 rounded-full bg-neutral-100 overflow-hidden">
                  <div class="h-full rounded-full bg-[#2a4d14]" style="width: ${pct}%"></div>
                </div>
              </div>
            `;
          })
          .join('');
      }
    }

    // 3. Top Tours
    const topToursEl = document.getElementById('analytics-top-tours');
    if (topToursEl) {
      const tours = data.topTours || [];
      if (!tours.length) {
        topToursEl.innerHTML = '<p class="text-xs italic text-neutral-400">Chưa có lượt xem trang chi tiết cung đường nào.</p>';
      } else {
        topToursEl.innerHTML = tours
          .map(
            (t, idx) => `
              <div class="flex items-center justify-between gap-3 py-1.5 border-b border-neutral-100 last:border-b-0 text-xs">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="w-5 h-5 rounded-full bg-[#f4f7f1] text-[#2a4d14] font-mono text-[10px] font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
                  <a href="${cfg.escapeHtml(t.path || '#')}" target="_blank" rel="noopener noreferrer" class="font-medium text-[#111111] hover:text-[#2a4d14] truncate">
                    ${cfg.escapeHtml(t.title)}
                  </a>
                </div>
                <span class="font-mono text-neutral-600 shrink-0">${fmt(t.views)} xem</span>
              </div>
            `
          )
          .join('');
      }
    }

    // 4. Devices
    const devicesEl = document.getElementById('analytics-devices');
    if (devicesEl) {
      const devs = data.devices || [];
      const devTotal = Math.max(1, devs.reduce((acc, d) => acc + (d.views || 0), 0));
      if (!devs.length) {
        devicesEl.innerHTML = '<p class="text-xs italic text-neutral-400">Chưa có dữ liệu thiết bị.</p>';
      } else {
        devicesEl.innerHTML = devs
          .map((d) => {
            const pct = Math.round(((d.views || 0) / devTotal) * 100);
            const label = d.device === 'mobile' ? 'Điện thoại (Mobile)' : 'Máy tính (Desktop)';
            return `
              <div class="space-y-1">
                <div class="flex items-center justify-between text-xs">
                  <span class="font-medium text-[#111111]">${label}</span>
                  <span class="font-mono text-neutral-600">${fmt(d.views)} (${pct}%)</span>
                </div>
                <div class="h-1.5 rounded-full bg-neutral-100 overflow-hidden">
                  <div class="h-full rounded-full bg-[#111111]" style="width: ${pct}%"></div>
                </div>
              </div>
            `;
          })
          .join('');
      }
    }

    // 5. Referrers
    const refEl = document.getElementById('analytics-referrers');
    if (refEl) {
      const refs = data.referrers || [];
      if (!refs.length) {
        refEl.innerHTML = '<p class="text-xs italic text-neutral-400">Chưa có dữ liệu nguồn truy cập.</p>';
      } else {
        refEl.innerHTML = refs
          .map(
            (r) => `
              <div class="flex items-center justify-between gap-3 py-1.5 border-b border-neutral-100 last:border-b-0 text-xs">
                <span class="font-medium text-[#111111] truncate">${cfg.escapeHtml(r.source)}</span>
                <span class="font-mono text-neutral-600 shrink-0">${fmt(r.views)} lượt</span>
              </div>
            `
          )
          .join('');
      }
    }
  }

  /* =========================================================================
     AI FACE INDEXING & PEOPLE CLUSTERING (ADMIN -> CLOUDFLARE D1 /api/faces)
     ========================================================================= */
  async function callFacesApi(body) {
    const token = api.getAdminToken();
    const apiUrl = resolvePagesApiUrl('/api/faces');
    let resp;
    try {
      resp = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': token || '',
        },
        body: JSON.stringify(body),
        cache: 'no-store',
      });
    } catch (netErr) {
      throw new Error(
        `Không thể kết nối API /api/faces (${netErr?.message || 'lỗi mạng'}).`
      );
    }
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error(`API /api/faces trả về dữ liệu không hợp lệ (HTTP ${resp.status}).`);
    }
    const payload = await resp.json();
    if (!resp.ok || payload.status !== 'success') {
      throw new Error(payload.message || `Lỗi dịch vụ khuôn mặt (HTTP ${resp.status}).`);
    }
    return payload.data;
  }

  async function loadFaceAdminSummary() {
    if (!api.getAdminToken()) return;
    try {
      const data = await callFacesApi({ action: 'getAdminSummary' });
      state.faceSummary = data || {};
      renderAlbumsTab();
    } catch (err) {
      // Silently ignore on local file:// preview
    }
  }

  function bindFaceScanEvents() {
    document.getElementById('fs-close-btn')?.addEventListener('click', () => {
      if (state.faceScan.isScanning) {
        state.faceScan.abortRequested = true;
        cfg.showToast('Đang dừng quét và lưu tiến độ đã xử lý...', 'info');
        return;
      }
      document.getElementById('face-scan-modal')?.classList.add('hidden');
    });

    document.getElementById('fs-start-btn')?.addEventListener('click', () => {
      runAlbumFaceScan(false);
    });

    document.getElementById('fs-rescan-btn')?.addEventListener('click', () => {
      if (!window.confirm('Xóa toàn bộ chỉ mục khuôn mặt cũ của album này và quét lại từ đầu?')) return;
      runAlbumFaceScan(true);
    });

    document.getElementById('fs-stop-btn')?.addEventListener('click', () => {
      state.faceScan.abortRequested = true;
      const statusEl = document.getElementById('fs-status-text');
      if (statusEl) statusEl.textContent = 'Đang dừng và lưu các ảnh đã quét...';
    });

    document.getElementById('fs-clear-select-btn')?.addEventListener('click', () => {
      state.faceScan.selectedIds.clear();
      updateFaceMergeBar();
      if (state.faceScan.album) {
        renderFaceScanPeopleGrid(state.faceScan.album.album_id, state.faceScan.people);
      }
    });

    document.getElementById('fs-merge-btn')?.addEventListener('click', handleMergeSelectedPeople);
  }

  function updateFaceMergeBar() {
    const bar = document.getElementById('fs-merge-bar');
    const countEl = document.getElementById('fs-selected-count');
    const mergeBtn = document.getElementById('fs-merge-btn');
    const n = state.faceScan.selectedIds.size;

    bar?.classList.toggle('hidden', n === 0);
    if (countEl) {
      countEl.textContent =
        n >= 2
          ? `Đã chọn ${n} khuôn mặt — sẵn sàng gộp thành 1 người`
          : `Đã chọn ${n} khuôn mặt (chọn thêm ít nhất 1 mặt nữa để gộp)`;
    }
    if (mergeBtn) {
      mergeBtn.disabled = n < 2 || state.faceScan.isScanning;
    }
  }

  async function handleMergeSelectedPeople() {
    const album = state.faceScan.album;
    const ids = Array.from(state.faceScan.selectedIds);
    if (!album || ids.length < 2) return;

    const btn = document.getElementById('fs-merge-btn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Đang gộp...';
    }

    try {
      const res = await callFacesApi({
        action: 'mergePeople',
        album_id: album.album_id,
        cluster_ids: ids,
      });

      state.faceScan.selectedIds.clear();
      state.faceScan.people = res.people || [];
      updateFaceMergeBar();
      renderFaceScanPeopleGrid(album.album_id, state.faceScan.people);

      const summaryEl = document.getElementById('fs-summary-text');
      const albumFs = state.faceSummary[String(album.album_id)];
      if (summaryEl && albumFs) {
        summaryEl.textContent = `Đã quét ${albumFs.scannedPhotos} ảnh · ${albumFs.totalFaces} khuôn mặt · ${state.faceScan.people.length} thành viên`;
      }
      await loadFaceAdminSummary();
      cfg.showToast(`Đã gộp ${res.merged_count || ids.length} khuôn mặt thành 1 thành viên!`, 'success', 3000);
    } catch (err) {
      cfg.showToast(err.message || 'Gộp khuôn mặt thất bại.', 'error');
    } finally {
      if (btn) {
        btn.textContent = 'Gộp thành 1 người';
        updateFaceMergeBar();
      }
    }
  }

  async function openFaceScanModal(album) {
    state.faceScan.album = album;
    state.faceScan.isScanning = false;
    state.faceScan.abortRequested = false;
    state.faceScan.people = [];
    state.faceScan.selectedIds.clear();
    updateFaceMergeBar();

    const modal = document.getElementById('face-scan-modal');
    const titleEl = document.getElementById('fs-album-title');
    const summaryEl = document.getElementById('fs-summary-text');
    const progBox = document.getElementById('fs-progress-box');
    const gridEl = document.getElementById('fs-people-grid');

    if (titleEl) titleEl.textContent = album.album_name || album.album_id;
    if (summaryEl) summaryEl.textContent = 'Đang tải thông tin khuôn mặt đã lưu...';
    progBox?.classList.add('hidden');
    if (gridEl) gridEl.innerHTML = '';
    setFaceScanBusy(false);

    modal?.classList.remove('hidden');

    try {
      const existing = await callFacesApi({
        action: 'getAdminAlbumData',
        album_id: album.album_id,
      });
      state.faceScan.people = existing.people || [];
      const scannedCount = (existing.scannedPhotoIds || []).length;
      const faceCount = (existing.faces || []).length;
      const peopleCount = state.faceScan.people.length;

      if (summaryEl) {
        summaryEl.textContent =
          scannedCount > 0
            ? `Đã quét ${scannedCount} ảnh · ${faceCount} khuôn mặt · ${peopleCount} thành viên`
            : 'Album này chưa được quét khuôn mặt. Bấm "Quét ảnh mới" để bắt đầu.';
      }
      renderFaceScanPeopleGrid(album.album_id, state.faceScan.people);
    } catch (err) {
      if (summaryEl) summaryEl.textContent = err.message || 'Không thể tải dữ liệu khuôn mặt.';
    }
  }

  function setFaceScanBusy(busy) {
    state.faceScan.isScanning = busy;
    const startBtn = document.getElementById('fs-start-btn');
    const rescanBtn = document.getElementById('fs-rescan-btn');
    const stopBtn = document.getElementById('fs-stop-btn');
    if (startBtn) startBtn.disabled = busy;
    if (rescanBtn) rescanBtn.disabled = busy;
    stopBtn?.classList.toggle('hidden', !busy);
  }

  function renderFaceScanPeopleGrid(albumId, people) {
    const grid = document.getElementById('fs-people-grid');
    const countEl = document.getElementById('fs-people-count');
    if (countEl) countEl.textContent = String((people || []).length);
    if (!grid) return;

    if (!people || !people.length) {
      grid.innerHTML =
        '<p class="col-span-full py-6 text-center text-xs italic text-neutral-400">Chưa có nhóm khuôn mặt nào.</p>';
      return;
    }

    grid.innerHTML = people
      .map((p) => {
        const selected = state.faceScan.selectedIds.has(p.cluster_id);
        return `
          <div class="relative p-3 rounded-xl border transition-all flex flex-col items-center gap-2 text-center ${
            selected
              ? 'bg-[#f4f7f1] border-[#2a4d14] ring-1 ring-[#2a4d14]'
              : 'bg-[#faf9f6] border-neutral-200 hover:border-[#2a4d14]/50'
          }">
            <!-- Remove stranger/noise cluster -->
            <button
              type="button"
              data-del-cluster="${cfg.escapeHtml(p.cluster_id)}"
              title="Ẩn/xóa khuôn mặt rác này khỏi thanh tìm kiếm"
              class="absolute top-1.5 right-1.5 w-5 h-5 rounded-full text-neutral-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition-colors"
              aria-label="Xóa nhóm khuôn mặt này"
            >
              <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>

            <!-- Selectable Circular Face Avatar -->
            <button
              type="button"
              data-select-cluster="${cfg.escapeHtml(p.cluster_id)}"
              title="Chạm để chọn gộp khuôn mặt này"
              class="relative focus:outline-none group"
            >
              <img
                src="${p.avatar_data || cfg.FALLBACK_IMAGES.album}"
                alt="${cfg.escapeHtml(p.label || p.cluster_id)}"
                class="w-16 h-16 rounded-full object-cover shadow-sm bg-neutral-200 transition-all ${
                  selected
                    ? 'border-2 border-[#2a4d14] scale-[1.03]'
                    : 'border-2 border-white group-hover:border-[#2a4d14]/60'
                }"
              />
              ${
                selected
                  ? '<span class="absolute -top-1 -left-1 w-5 h-5 rounded-full bg-[#2a4d14] text-white flex items-center justify-center shadow"><svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg></span>'
                  : ''
              }
              <span class="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-full bg-[#111111] text-white text-[9px] font-bold leading-none">
                ${p.photo_count || 0}
              </span>
            </button>

            <input
              type="text"
              value="${cfg.escapeHtml(p.label || '')}"
              data-rename-cluster="${cfg.escapeHtml(p.cluster_id)}"
              placeholder="Đặt tên..."
              class="w-full px-2 py-1 rounded-md border border-neutral-200 bg-white text-[11px] text-center text-[#111111] placeholder:text-neutral-400 focus:outline-none focus:border-[#2a4d14]"
            />
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-select-cluster]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.faceScan.isScanning) return;
        const cid = btn.dataset.selectCluster;
        if (state.faceScan.selectedIds.has(cid)) {
          state.faceScan.selectedIds.delete(cid);
        } else {
          state.faceScan.selectedIds.add(cid);
        }
        updateFaceMergeBar();
        renderFaceScanPeopleGrid(albumId, state.faceScan.people);
      });
    });

    grid.querySelectorAll('[data-del-cluster]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (state.faceScan.isScanning) return;
        const cid = btn.dataset.delCluster;
        if (!window.confirm('Ẩn khuôn mặt này khỏi danh sách thành viên? (Ảnh gốc không bị xóa)')) return;
        try {
          await callFacesApi({
            action: 'deletePerson',
            album_id: albumId,
            cluster_id: cid,
          });
          state.faceScan.selectedIds.delete(cid);
          state.faceScan.people = state.faceScan.people.filter((x) => x.cluster_id !== cid);
          updateFaceMergeBar();
          renderFaceScanPeopleGrid(albumId, state.faceScan.people);
          await loadFaceAdminSummary();
          cfg.showToast('Đã ẩn nhóm khuôn mặt này.', 'success', 2000);
        } catch (err) {
          cfg.showToast(err.message || 'Không thể xóa nhóm khuôn mặt.', 'error');
        }
      });
    });

    grid.querySelectorAll('[data-rename-cluster]').forEach((inp) => {
      let lastSaved = inp.value.trim();
      const saveName = async () => {
        const nextVal = inp.value.trim();
        if (nextVal === lastSaved) return;
        try {
          await callFacesApi({
            action: 'renamePerson',
            album_id: albumId,
            cluster_id: inp.dataset.renameCluster,
            label: nextVal,
          });
          lastSaved = nextVal;
          const person = state.faceScan.people.find((x) => x.cluster_id === inp.dataset.renameCluster);
          if (person) person.label = nextVal;
          cfg.showToast(nextVal ? `Đã lưu tên "${nextVal}"` : 'Đã xóa tên hiển thị', 'success', 1800);
        } catch (err) {
          cfg.showToast(err.message || 'Không thể lưu tên.', 'error');
        }
      };
      inp.addEventListener('blur', saveName);
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          inp.blur();
        }
      });
    });
  }

  async function loadImageCorsForScan(photoId, size = 'w1000') {
    const url = cfg.getDriveImageUrl(photoId, size, 'album');
    const resp = await fetch(url, { mode: 'cors' });
    if (!resp.ok) throw new Error('Không thể tải ảnh từ Drive');
    const blob = await resp.blob();
    const objUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Giải mã ảnh thất bại'));
        el.src = objUrl;
      });
      return { img, objUrl };
    } catch (err) {
      URL.revokeObjectURL(objUrl);
      throw err;
    }
  }

  async function runAlbumFaceScan(fullRescan = false) {
    const album = state.faceScan.album;
    const engine = window.SuFaceEngine;
    if (!album || state.faceScan.isScanning) return;
    if (!engine) {
      cfg.showToast('Không tìm thấy module AI nhận diện khuôn mặt.', 'error');
      return;
    }
    if (!album.drive_folder_id) {
      cfg.showToast('Album này chưa được gắn thư mục Google Drive.', 'error');
      return;
    }
    if (!isAlbumActive(album)) {
      cfg.showToast('Vui lòng bật hiển thị công khai (công tắc xanh) của Album trước khi quét khuôn mặt.', 'info', 4000);
      return;
    }

    const progBox = document.getElementById('fs-progress-box');
    const statusEl = document.getElementById('fs-status-text');
    const pctEl = document.getElementById('fs-percent-text');
    const barEl = document.getElementById('fs-progress-bar');
    const thumbEl = document.getElementById('fs-preview-thumb');
    const summaryEl = document.getElementById('fs-summary-text');

    const setProgress = (pct, text) => {
      if (pctEl) pctEl.textContent = `${Math.max(0, Math.min(100, Math.round(pct)))}%`;
      if (barEl) barEl.style.width = `${Math.max(0, Math.min(100, Math.round(pct)))}%`;
      if (statusEl) statusEl.textContent = text;
    };

    state.faceScan.abortRequested = false;
    setFaceScanBusy(true);
    progBox?.classList.remove('hidden');
    thumbEl?.classList.add('hidden');
    setProgress(2, 'Đang lấy danh sách ảnh từ Google Drive...');

    try {
      const pinStr = String(album.pin_code || '').trim().padStart(4, '0');
      if (!/^\d{4}$/.test(pinStr)) {
        throw new Error('Album cần có mã PIN 4 số hợp lệ để đọc danh sách ảnh Drive.');
      }

      // 1. Fetch photo list from existing GAS unlockAlbum API (skip video files for face AI)
      const unlocked = await api.unlockAlbum(album.album_id, pinStr);
      const rawPhotos = Array.isArray(unlocked?.photos) ? unlocked.photos : [];
      const photos = rawPhotos
        .filter((p) => {
          const mime = String(p.mimeType || p.mime_type || '').toLowerCase();
          const name = String(p.name || '');
          const isVid =
            String(p.mediaType || '').toLowerCase() === 'video' ||
            mime.startsWith('video/') ||
            /\.(mp4|mov|m4v|webm|avi|mkv|3gp)$/i.test(name);
          return !isVid;
        })
        .map((p) => ({
          id: cfg.extractDriveFileId(p.id || p.file_id || ''),
          name: p.name || '',
        }))
        .filter((p) => p.id);

      if (!photos.length) {
        throw new Error('Thư mục Google Drive của album chưa có ảnh nào.');
      }

      // 2. Optionally clear old index or load existing scanned set
      let existingData = { scannedPhotoIds: [], faces: [], people: [] };
      if (fullRescan) {
        setProgress(5, 'Đang xóa dữ liệu quét cũ...');
        await callFacesApi({ action: 'clearAlbumFaces', album_id: album.album_id });
      } else {
        existingData = await callFacesApi({
          action: 'getAdminAlbumData',
          album_id: album.album_id,
        });
      }

      const scannedSet = new Set(existingData.scannedPhotoIds || []);
      const todoPhotos = fullRescan ? photos : photos.filter((p) => !scannedSet.has(p.id));
      const allFaces = [...(existingData.faces || [])];
      const existingPeople = existingData.people || [];

      // 3. Load browser AI models once
      if (todoPhotos.length > 0) {
        await engine.ensureModelsLoaded((msg) => setProgress(10, msg));
      }

      // 4. Scan each pending photo & flush to D1 in batches of 8
      let batchScanned = [];
      let batchFaces = [];
      let newFacesCount = 0;

      const flushBatch = async () => {
        if (!batchScanned.length) return;
        await callFacesApi({
          action: 'saveScannedBatch',
          album_id: album.album_id,
          scanned: batchScanned,
          faces: batchFaces,
        });
        batchScanned = [];
        batchFaces = [];
      };

      for (let i = 0; i < todoPhotos.length; i++) {
        if (state.faceScan.abortRequested) break;
        const photo = todoPhotos[i];
        const pct = 12 + Math.round(((i + 0.5) / todoPhotos.length) * 76);
        setProgress(
          pct,
          `Đang quét ảnh ${i + 1} / ${todoPhotos.length} (${newFacesCount} khuôn mặt mới)...`
        );

        let loaded = null;
        try {
          loaded = await loadImageCorsForScan(photo.id, 'w1000');
          if (thumbEl) {
            thumbEl.src = loaded.objUrl;
            thumbEl.classList.remove('hidden');
          }

          const detected = await engine.detectFacesInImage(loaded.img, {
            maxEdge: 960,
            minConfidence: 0.45,
            minFacePx: 22,
            includeAvatars: true,
          });

          batchScanned.push({ photo_id: photo.id, face_count: detected.length });
          scannedSet.add(photo.id);

          detected.forEach((f) => {
            const record = {
              photo_id: photo.id,
              face_idx: f.face_idx,
              score: f.score,
              descriptor: f.descriptor,
              bbox: f.bbox,
              avatar_data: f.avatar_data,
            };
            batchFaces.push(record);
            allFaces.push(record);
            newFacesCount++;
          });

          if (batchScanned.length >= 8) {
            await flushBatch();
          }
        } catch (err) {
          console.warn(`Bỏ qua ảnh lỗi ${photo.id}:`, err);
        } finally {
          if (loaded?.objUrl) {
            URL.revokeObjectURL(loaded.objUrl);
          }
        }
      }

      await flushBatch();
      thumbEl?.classList.add('hidden');

      // 5. Cluster all faces into Google Photos-style people groups
      setProgress(92, 'Đang gom nhóm khuôn mặt từng thành viên...');
      const { assignments, people } = engine.clusterFaces(allFaces, existingPeople);

      // Ensure every cluster has a crisp circular avatar (for older faces loaded without avatar_data)
      for (const person of people) {
        if (!person.avatar_data && person.sample_photo_id && person.sample_bbox) {
          try {
            const rep = await loadImageCorsForScan(person.sample_photo_id, 'w600');
            try {
              person.avatar_data = engine.cropNormalizedBoxAvatar(rep.img, person.sample_bbox, 96);
            } finally {
              URL.revokeObjectURL(rep.objUrl);
            }
          } catch (err) {
            // Keep blank if sample fails
          }
        }
      }

      setProgress(97, 'Đang lưu danh sách thành viên lên Cloudflare D1...');
      await callFacesApi({
        action: 'saveClusters',
        album_id: album.album_id,
        assignments,
        people,
      });

      state.faceScan.people = people;
      setProgress(
        100,
        state.faceScan.abortRequested
          ? `Đã tạm dừng & lưu ${scannedSet.size}/${photos.length} ảnh (${people.length} người).`
          : `Hoàn tất! Đã quét ${scannedSet.size}/${photos.length} ảnh · ${allFaces.length} khuôn mặt · ${people.length} người.`
      );
      if (summaryEl) {
        summaryEl.textContent = `Đã quét ${scannedSet.size} / ${photos.length} ảnh · ${allFaces.length} khuôn mặt · ${people.length} thành viên`;
      }

      renderFaceScanPeopleGrid(album.album_id, people);
      await loadFaceAdminSummary();
      cfg.showToast(
        `Đã phân nhóm thành công ${people.length} thành viên trong album!`,
        'success',
        3600
      );
    } catch (err) {
      setProgress(0, err.message || 'Quét khuôn mặt thất bại.');
      cfg.showToast(err.message || 'Quét khuôn mặt thất bại.', 'error', 4000);
    } finally {
      setFaceScanBusy(false);
    }
  }

  /* =========================================================================
     TOUR REGISTRATIONS ROSTER MANAGEMENT (/api/registrations + EXCEL .CSV)
     ========================================================================= */
  async function callRegistrationsApi(body) {
    const token = api.getAdminToken();
    const url = resolvePagesApiUrl('/api/registrations');
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': token || '',
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    const ct = resp.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      throw new Error(`API /api/registrations chưa sẵn sàng (HTTP ${resp.status}).`);
    }
    const payload = await resp.json();
    if (!resp.ok || payload.status !== 'success') {
      throw new Error(payload.message || 'Lỗi tải danh sách đăng ký.');
    }
    return payload.data;
  }

  function switchCustomerSubTab(sub) {
    state.customerSubTab = sub === 'leads' ? 'leads' : 'registrations';
    document.querySelectorAll('[data-customer-subtab]').forEach((btn) => {
      const active = btn.dataset.customerSubtab === state.customerSubTab;
      btn.className = active
        ? 'px-3.5 py-2 rounded-lg bg-white text-[#2a4d14] shadow-sm transition-all'
        : 'px-3.5 py-2 rounded-lg text-neutral-600 hover:text-[#111111] transition-all';
    });
    document
      .getElementById('subpanel-registrations')
      ?.classList.toggle('hidden', state.customerSubTab !== 'registrations');
    document
      .getElementById('subpanel-leads')
      ?.classList.toggle('hidden', state.customerSubTab !== 'leads');
  }

  function bindRegistrationsEvents() {
    document.querySelectorAll('[data-customer-subtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchCustomerSubTab(btn.dataset.customerSubtab);
      });
    });

    document.getElementById('reg-schedule-filter')?.addEventListener('change', (e) => {
      state.regScheduleFilter = e.target.value;
      renderRegistrationsTab();
    });

    document.getElementById('reg-status-filter')?.addEventListener('change', (e) => {
      state.regStatusFilter = e.target.value;
      renderRegistrationsTab();
    });

    document.getElementById('btn-copy-filtered-reg-link')?.addEventListener('click', async () => {
      const schId = state.regScheduleFilter !== 'ALL' ? state.regScheduleFilter : '';
      await cfg.copyToClipboard(buildRegisterLink(schId));
      cfg.showToast(
        schId
          ? 'Đã copy link đăng ký cho đợt đang chọn!'
          : 'Đã copy link form đăng ký chung!',
        'success',
        3000
      );
    });

    document.getElementById('btn-export-regs-csv')?.addEventListener('click', exportRegistrationsCsv);
  }

  async function loadRegistrationsData() {
    if (!api.getAdminToken()) return;
    try {
      const rows = await callRegistrationsApi({ action: 'list' });
      state.registrations = Array.isArray(rows) ? rows : [];
      updateTabCounts();
      renderSchedulesTab();
      renderRegistrationsTab();
    } catch (err) {
      const container = document.getElementById('admin-registrations-list');
      if (container) {
        container.innerHTML = `<div class="p-8 text-center text-xs italic text-neutral-500">${cfg.escapeHtml(err.message || 'Chưa tải được danh sách đăng ký.')}</div>`;
      }
    }
  }

  function getFilteredRegistrations() {
    return state.registrations.filter((r) => {
      if (state.regScheduleFilter !== 'ALL' && String(r.schedule_id || '') !== state.regScheduleFilter) {
        return false;
      }
      if (state.regStatusFilter !== 'ALL' && String(r.status || 'NEW').toUpperCase() !== state.regStatusFilter) {
        return false;
      }
      return true;
    });
  }

  function renderRegistrationsTab() {
    const schSel = document.getElementById('reg-schedule-filter');
    const summaryEl = document.getElementById('reg-summary-pills');
    const container = document.getElementById('admin-registrations-list');
    if (!container) return;

    // Populate schedule dropdown from Schedules + any schedule_ids present in registrations
    if (schSel) {
      const tourMap = new Map(state.tours.map((t) => [String(t.tour_id), t.title]));
      const opts = ['<option value="ALL">Tất cả đợt khởi hành</option>'];
      const seen = new Set();

      state.schedules.forEach((s) => {
        const sid = String(s.schedule_id);
        seen.add(sid);
        const title = tourMap.get(String(s.tour_id)) || s.tour_id;
        opts.push(
          `<option value="${cfg.escapeHtml(sid)}">${cfg.escapeHtml(title)} (${cfg.formatDateVN(s.start_date)})</option>`
        );
      });

      state.registrations.forEach((r) => {
        const sid = String(r.schedule_id || '');
        if (sid && !seen.has(sid)) {
          seen.add(sid);
          opts.push(
            `<option value="${cfg.escapeHtml(sid)}">${cfg.escapeHtml(r.tour_title || sid)} (${cfg.escapeHtml(r.trip_dates || '')})</option>`
          );
        }
      });

      schSel.innerHTML = opts.join('');
      schSel.value = seen.has(state.regScheduleFilter) ? state.regScheduleFilter : 'ALL';
      if (schSel.value !== state.regScheduleFilter) {
        state.regScheduleFilter = 'ALL';
      }
    }

    const filtered = getFilteredRegistrations();
    const activeRows = filtered.filter((r) => String(r.status).toUpperCase() !== 'CANCELLED');
    const poleCount = activeRows.filter((r) => Number(r.need_pole) === 1).length;
    const bagCount = activeRows.filter((r) => Number(r.need_backpack) === 1).length;
    const medalCount = activeRows.filter((r) => Number(r.need_medal) === 1).length;

    if (summaryEl) {
      summaryEl.innerHTML = `
        <span class="px-2.5 py-1 rounded-md bg-[#f4f7f1] text-[#2a4d14] font-semibold">Tổng: ${activeRows.length} khách</span>
        <span class="px-2.5 py-1 rounded-md bg-neutral-100 text-[#111111] font-medium">Gậy: <strong>${poleCount}</strong></span>
        <span class="px-2.5 py-1 rounded-md bg-neutral-100 text-[#111111] font-medium">Balo: <strong>${bagCount}</strong></span>
        <span class="px-2.5 py-1 rounded-md bg-neutral-100 text-[#111111] font-medium">Huy chương: <strong>${medalCount}</strong></span>
      `;
    }

    if (!filtered.length) {
      container.innerHTML = `
        <div class="p-10 text-center space-y-2">
          <p class="text-sm font-bold text-[#111111]">Chưa có khách đăng ký ở mục này</p>
          <p class="text-xs italic text-neutral-500">Bấm "Copy link form ĐK" ở trên hoặc ở bảng Lịch khởi hành để gửi khách qua Zalo.</p>
        </div>
      `;
      return;
    }

    const renderExtrasBadges = (r) => {
      const items = [];
      if (Number(r.need_pole) === 1) {
        items.push('<span class="px-2 py-0.5 rounded bg-[#f4f7f1] text-[#2a4d14] text-[10px] font-semibold">Gậy</span>');
      }
      if (Number(r.need_backpack) === 1) {
        items.push('<span class="px-2 py-0.5 rounded bg-[#f4f7f1] text-[#2a4d14] text-[10px] font-semibold">Balo</span>');
      }
      if (Number(r.need_medal) === 1) {
        items.push(
          `<span class="px-2 py-0.5 rounded bg-[#111111] text-white text-[10px] font-semibold">Huy chương: ${cfg.escapeHtml(r.medal_name || r.full_name)}</span>`
        );
      }
      return items.length
        ? `<div class="flex flex-wrap gap-1 mt-1">${items.join('')}</div>`
        : '<span class="text-[11px] italic text-neutral-400">Không</span>';
    };

    const statusSelectClass = (st) => {
      if (st === 'NEW') return 'border-amber-300 bg-amber-50 text-amber-800';
      if (st === 'CONFIRMED') return 'border-[#2a4d14]/40 bg-[#f4f7f1] text-[#2a4d14]';
      if (st === 'COMPLETED') return 'border-neutral-300 bg-neutral-100 text-[#111111]';
      return 'border-red-200 bg-red-50 text-red-700';
    };

    const desktopRows = filtered
      .map((r) => {
        const phone = cfg.normalizeVNPhone(r.zalo_phone);
        const st = String(r.status || 'NEW').toUpperCase();
        return `
          <tr class="hover:bg-neutral-50/70 align-top">
            <td class="px-4 py-3.5">
              <div class="font-bold text-[#111111] text-sm">${cfg.escapeHtml(r.full_name)}</div>
              <div class="text-[11px] font-mono text-neutral-500">${cfg.escapeHtml(phone)} · ${cfg.escapeHtml(r.gender || '—')}</div>
              <div class="text-[11px] font-mono text-neutral-600 mt-0.5">CCCD: ${cfg.escapeHtml(r.cccd || '—')} · NS: ${cfg.formatDateVN(r.dob)}</div>
              <div class="text-[10px] font-mono text-neutral-400 mt-0.5">${cfg.escapeHtml(r.reg_code)}</div>
            </td>
            <td class="px-4 py-3.5 text-xs text-neutral-700">
              <div class="font-semibold text-[#111111]">${cfg.escapeHtml(r.tour_title || '—')}</div>
              <div class="text-[#2a4d14] font-medium">${cfg.escapeHtml(r.trip_dates || '—')}</div>
              ${r.pickup_point ? `<div class="text-neutral-500 mt-0.5">Đón: ${cfg.escapeHtml(r.pickup_point)}</div>` : ''}
            </td>
            <td class="px-4 py-3.5 text-xs text-neutral-600 max-w-[220px]">
              ${renderExtrasBadges(r)}
              ${r.diet_note ? `<div class="text-[11px] mt-1">Ăn: ${cfg.escapeHtml(r.diet_note)}</div>` : ''}
              ${r.emergency_contact ? `<div class="text-[11px] text-neutral-500">Khẩn cấp: ${cfg.escapeHtml(r.emergency_contact)}</div>` : ''}
              ${r.note ? `<div class="text-[11px] italic text-neutral-500">Note: ${cfg.escapeHtml(r.note)}</div>` : ''}
            </td>
            <td class="px-4 py-3.5">
              <select data-reg-status="${r.id}" class="px-2 py-1.5 rounded-lg border text-[11px] font-bold ${statusSelectClass(st)}">
                <option value="NEW" ${st === 'NEW' ? 'selected' : ''}>Mới ĐK</option>
                <option value="CONFIRMED" ${st === 'CONFIRMED' ? 'selected' : ''}>Đã xác nhận</option>
                <option value="COMPLETED" ${st === 'COMPLETED' ? 'selected' : ''}>Hoàn tất</option>
                <option value="CANCELLED" ${st === 'CANCELLED' ? 'selected' : ''}>Đã hủy</option>
              </select>
            </td>
            <td class="px-4 py-3.5 text-right whitespace-nowrap space-x-2">
              <a href="https://zalo.me/${encodeURIComponent(phone)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center px-3 py-1.5 rounded-lg bg-[#2a4d14] hover:bg-[#1f3b0e] text-white text-xs font-medium">
                Zalo
              </a>
              <button type="button" data-del-reg="${r.id}" class="text-xs font-bold text-red-600 hover:underline">Xóa</button>
            </td>
          </tr>
        `;
      })
      .join('');

    const mobileCards = filtered
      .map((r) => {
        const phone = cfg.normalizeVNPhone(r.zalo_phone);
        const st = String(r.status || 'NEW').toUpperCase();
        return `
          <div class="p-4 border-b border-neutral-100 last:border-b-0 space-y-2 text-xs">
            <div class="flex items-start justify-between gap-2">
              <div>
                <div class="font-bold text-[#111111] text-sm">${cfg.escapeHtml(r.full_name)}</div>
                <div class="font-mono text-neutral-500">${cfg.escapeHtml(phone)} · ${cfg.escapeHtml(r.gender || '—')} · NS: ${cfg.formatDateVN(r.dob)}</div>
                <div class="font-mono text-neutral-600">CCCD: ${cfg.escapeHtml(r.cccd || '—')}</div>
              </div>
              <span class="font-mono text-[10px] text-neutral-400 shrink-0">${cfg.escapeHtml(r.reg_code)}</span>
            </div>
            <div class="text-[#111111] font-medium">${cfg.escapeHtml(r.tour_title || '—')} · <span class="text-[#2a4d14]">${cfg.escapeHtml(r.trip_dates || '—')}</span></div>
            ${renderExtrasBadges(r)}
            ${r.pickup_point ? `<div class="text-neutral-600">Điểm đón: ${cfg.escapeHtml(r.pickup_point)}</div>` : ''}
            ${r.diet_note ? `<div class="text-neutral-600">Ăn uống: ${cfg.escapeHtml(r.diet_note)}</div>` : ''}
            ${r.emergency_contact ? `<div class="text-neutral-500">Khẩn cấp: ${cfg.escapeHtml(r.emergency_contact)}</div>` : ''}
            ${r.note ? `<div class="italic text-neutral-500">Ghi chú: ${cfg.escapeHtml(r.note)}</div>` : ''}
            <div class="pt-2 flex flex-wrap items-center gap-2">
              <select data-reg-status="${r.id}" class="px-2.5 py-1.5 rounded-lg border text-xs font-bold ${statusSelectClass(st)}">
                <option value="NEW" ${st === 'NEW' ? 'selected' : ''}>Mới ĐK</option>
                <option value="CONFIRMED" ${st === 'CONFIRMED' ? 'selected' : ''}>Đã xác nhận</option>
                <option value="COMPLETED" ${st === 'COMPLETED' ? 'selected' : ''}>Hoàn tất</option>
                <option value="CANCELLED" ${st === 'CANCELLED' ? 'selected' : ''}>Đã hủy</option>
              </select>
              <a href="https://zalo.me/${encodeURIComponent(phone)}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-[#2a4d14] text-white text-xs font-medium">Mở Zalo</a>
              <button type="button" data-del-reg="${r.id}" class="px-2 py-1.5 text-red-600 font-medium ml-auto">Xóa</button>
            </div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="hidden md:block overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-neutral-50 border-b border-neutral-200 text-xs font-semibold uppercase text-neutral-500">
              <th class="px-4 py-3">Thành viên &amp; CCCD</th>
              <th class="px-4 py-3">Đợt đi &amp; Điểm đón</th>
              <th class="px-4 py-3">Gậy / Balo / Huy chương</th>
              <th class="px-4 py-3">Trạng thái</th>
              <th class="px-4 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-neutral-100">${desktopRows}</tbody>
        </table>
      </div>
      <div class="md:hidden">${mobileCards}</div>
    `;

    container.querySelectorAll('[data-reg-status]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        const id = Number(sel.dataset.regStatus);
        const nextStatus = sel.value;
        try {
          await callRegistrationsApi({ action: 'updateStatus', id, status: nextStatus });
          const target = state.registrations.find((x) => Number(x.id) === id);
          if (target) target.status = nextStatus;
          renderSchedulesTab();
          renderRegistrationsTab();
          cfg.showToast('Đã cập nhật trạng thái đăng ký.', 'success', 2000);
        } catch (err) {
          cfg.showToast(err.message || 'Cập nhật thất bại.', 'error');
        }
      });
    });

    container.querySelectorAll('[data-del-reg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('Xóa thông tin đăng ký của khách này?')) return;
        const id = Number(btn.dataset.delReg);
        try {
          await callRegistrationsApi({ action: 'delete', id });
          state.registrations = state.registrations.filter((x) => Number(x.id) !== id);
          updateTabCounts();
          renderSchedulesTab();
          renderRegistrationsTab();
          cfg.showToast('Đã xóa đăng ký.', 'success');
        } catch (err) {
          cfg.showToast(err.message || 'Xóa thất bại.', 'error');
        }
      });
    });
  }

  function exportRegistrationsCsv() {
    const rows = getFilteredRegistrations();
    if (!rows.length) {
      cfg.showToast('Không có dữ liệu đăng ký để xuất file Excel.', 'info');
      return;
    }

    const csvCell = (val, forceText = false) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return forceText && s ? `=" ${s}"`.replace('=" ', '="') : `"${s}"`;
    };

    const headers = [
      'STT',
      'Mã đăng ký',
      'Cung đường',
      'Đợt khởi hành',
      'Họ và tên',
      'Số CCCD',
      'Ngày sinh',
      'Giới tính',
      'SĐT Zalo',
      'Điểm đón',
      'Chế độ ăn / Dị ứng',
      'Liên hệ khẩn cấp',
      'Gậy',
      'Balo',
      'Huy chương',
      'Tên khắc huy chương',
      'Ghi chú',
      'Trạng thái',
      'Thời gian ĐK',
    ];

    const lines = [headers.map((h) => csvCell(h)).join(',')];
    rows.forEach((r, idx) => {
      lines.push(
        [
          csvCell(idx + 1),
          csvCell(r.reg_code),
          csvCell(r.tour_title),
          csvCell(r.trip_dates),
          csvCell(r.full_name),
          csvCell(r.cccd, true),
          csvCell(cfg.formatDateVN(r.dob)),
          csvCell(r.gender),
          csvCell(cfg.normalizeVNPhone(r.zalo_phone), true),
          csvCell(r.pickup_point),
          csvCell(r.diet_note),
          csvCell(r.emergency_contact),
          csvCell(Number(r.need_pole) === 1 ? 'Có' : ''),
          csvCell(Number(r.need_backpack) === 1 ? 'Có' : ''),
          csvCell(Number(r.need_medal) === 1 ? 'Có' : ''),
          csvCell(Number(r.need_medal) === 1 ? r.medal_name || r.full_name : ''),
          csvCell(r.note),
          csvCell(r.status),
          csvCell(r.created_at),
        ].join(',')
      );
    });

    // UTF-8 BOM so Microsoft Excel displays Vietnamese cleanly
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const tag = state.regScheduleFilter !== 'ALL' ? state.regScheduleFilter : 'tat-ca';
    a.download = `gowithsu-danh-sach-doan-${tag}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    cfg.showToast(`Đã xuất danh sách ${rows.length} khách ra file Excel (.CSV)!`, 'success', 3200);
  }
})();

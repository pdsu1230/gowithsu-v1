/**
 * GoWithSu Independent Photo Gallery Logic (gallery.html)
 * Screen 1: Public Albums Grid with lock icon badges
 * Screen 2: 4-Digit PIN Modal (auto-advance, numeric keypad, paste support, unlockAlbum API)
 * Screen 3: Masonry Photo Grid, 5 Live Color Filters (CSS & Canvas), Favorites (localStorage),
 *           Lightbox with swipe & keyboard nav, Single Filtered/Original Download, Batch JSZip Download.
 */
(function () {
  'use strict';

  const cfg = window.GoWithSu;
  const api = window.GoWithSuAPI;

  const GALLERY_EDIT_PREFIX = 'gowithsu_edits_album_';

  const state = {
    config: {},
    albums: [],
    albumSearch: '',
    pendingAlbum: null,
    currentAlbum: null,
    currentPin: '',
    photos: [], // normalized array of { id, name }
    favorites: new Set(),
    faceIndex: {
      loaded: false,
      people: [], // [{ cluster_id, label, avatar_data, photo_count, photo_ids }]
      faces: [], // [{ photo_id, cluster_id, descriptor, score }]
    },
    faceFilter: {
      mode: 'none', // 'none' | 'person' | 'selfie'
      clusterId: '',
      photoIdSet: null, // Set<string>
      distanceMap: null, // Map<photo_id, distance>
      selfieDescriptor: null,
      selfieAvatar: '',
      threshold: 0.52,
    },
    photoEdits: {}, // photoId -> saved non-destructive Studio state
    editedPreviews: {}, // photoId -> ObjectURL of edited 600px JPEG preview
    hydrateToken: 0,
    editSaveTimer: null,
    viewMode: 'all', // 'all' | 'fav'
    activeFilterId: 'original',
    lightboxIndex: -1,
    isZipping: false,
  };

  let pinInputs = [];
  let touchStartX = 0;

  document.addEventListener('DOMContentLoaded', () => {
    const yearEl = document.getElementById('footer-year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    cfg.initMobileNav();
    cfg.trackPageView('gallery', 'Su Photo');
    pinInputs = Array.from(document.querySelectorAll('#pin-inputs-wrapper .pin-input'));
    bindEvents();
    loadGalleryInit();
  });

  async function loadGalleryInit() {
    try {
      const data = await api.getInitData(false);
      state.config = data.config || {};
      cfg.applySiteConfig(state.config);
      if (state.config.site_title) {
        document.title = `Kho ảnh chuyến đi — ${state.config.site_title}`;
      }

      // Filter active albums (if is_active column exists)
      state.albums = (data.albums || []).filter((alb) => {
        if (alb.is_active === undefined || alb.is_active === '') return true;
        return alb.is_active === true || String(alb.is_active).toUpperCase() === 'TRUE' || alb.is_active === 1;
      });

      renderAlbumsGrid();
    } catch (err) {
      console.error('Failed to load gallery albums:', err);
      cfg.showToast(err.message || 'Không thể tải danh sách Album.', 'error');
      const grid = document.getElementById('albums-grid');
      if (grid) {
        grid.innerHTML = `
          <div class="col-span-full bg-white rounded-2xl border border-red-200 p-8 text-center space-y-3">
            <p class="font-bold text-slate-800">Không thể tải Kho ảnh lúc này</p>
            <p class="text-sm text-slate-500">${cfg.escapeHtml(err.message || '')}</p>
            <button type="button" id="retry-albums-btn" class="px-5 py-2.5 rounded-lg bg-[#2a4d14] text-white text-sm font-medium">
              Thử lại
            </button>
          </div>
        `;
        document.getElementById('retry-albums-btn')?.addEventListener('click', () => {
          cfg.clearCachedInitData();
          loadGalleryInit();
        });
      }
    }
  }

  function bindEvents() {
    // Search albums
    document.getElementById('album-search-input')?.addEventListener('input', (e) => {
      state.albumSearch = e.target.value.trim();
      renderAlbumsGrid();
    });

    // PIN Modal controls
    document.getElementById('pin-modal-close')?.addEventListener('click', closePinModal);
    document.getElementById('pin-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'pin-modal') closePinModal();
    });

    // 4-Digit PIN auto-advance, backspace & paste
    pinInputs.forEach((input, idx) => {
      input.addEventListener('input', (e) => {
        const digits = e.target.value.replace(/\D/g, '');
        if (!digits) {
          e.target.value = '';
          e.target.classList.remove('has-value');
          return;
        }

        // Handle multi-digit autofill / fast paste into single box
        if (digits.length > 1) {
          fillPinDigits(digits);
          return;
        }

        e.target.value = digits[0];
        e.target.classList.add('has-value');
        clearPinError();

        if (idx < pinInputs.length - 1) {
          pinInputs[idx + 1].focus();
        } else {
          // Auto-submit when 4th digit entered
          submitPinUnlock();
        }
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !input.value && idx > 0) {
          pinInputs[idx - 1].value = '';
          pinInputs[idx - 1].classList.remove('has-value');
          pinInputs[idx - 1].focus();
        } else if (e.key === 'ArrowLeft' && idx > 0) {
          pinInputs[idx - 1].focus();
        } else if (e.key === 'ArrowRight' && idx < pinInputs.length - 1) {
          pinInputs[idx + 1].focus();
        }
      });

      input.addEventListener('paste', (e) => {
        e.preventDefault();
        const pasted = (e.clipboardData || window.clipboardData).getData('text');
        const digits = pasted.replace(/\D/g, '').slice(0, 4);
        if (digits) fillPinDigits(digits);
      });
    });

    document.getElementById('pin-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      submitPinUnlock();
    });

    // Viewer navigation & modes
    document.getElementById('back-to-albums-btn')?.addEventListener('click', () => {
      state.hydrateToken++;
      revokeAllEditedPreviews();
      resetFaceIndexState();
      document.getElementById('viewer-screen')?.classList.add('hidden');
      document.getElementById('albums-screen')?.classList.remove('hidden');
      state.currentAlbum = null;
      state.currentPin = '';
      state.photos = [];
      state.photoEdits = {};
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Face search & selfie match events
    document.getElementById('face-clear-filter-btn')?.addEventListener('click', clearFaceFilter);
    document.getElementById('face-selfie-input')?.addEventListener('change', handleSelfieSearchUpload);
    document.querySelectorAll('#face-selfie-sensitivity [data-face-thresh]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const thresh = Number(btn.dataset.faceThresh) || 0.52;
        state.faceFilter.threshold = thresh;
        applySelfieMatchThreshold();
      });
    });

    document.getElementById('view-all-btn')?.addEventListener('click', () => {
      state.viewMode = 'all';
      updateViewModeButtons();
      renderPhotosGrid();
    });

    document.getElementById('view-photo-btn')?.addEventListener('click', () => {
      state.viewMode = 'photo';
      updateViewModeButtons();
      renderPhotosGrid();
    });

    document.getElementById('view-video-btn')?.addEventListener('click', () => {
      state.viewMode = 'video';
      updateViewModeButtons();
      renderPhotosGrid();
    });

    document.getElementById('view-fav-btn')?.addEventListener('click', () => {
      state.viewMode = 'fav';
      updateViewModeButtons();
      renderPhotosGrid();
    });

    document.getElementById('download-zip-btn')?.addEventListener('click', handleBatchZipDownload);

    // Video Lightbox controls
    document.getElementById('vlb-close-btn')?.addEventListener('click', closeVideoLightbox);
    document.getElementById('vlb-prev-btn')?.addEventListener('click', () => stepVideoLightbox(-1));
    document.getElementById('vlb-next-btn')?.addEventListener('click', () => stepVideoLightbox(1));
    document.getElementById('vlb-fav-btn')?.addEventListener('click', () => {
      const visible = getVisiblePhotos();
      const item = visible[state.lightboxIndex];
      if (!item) return;
      toggleFavorite(item.id);
      updateVideoLightboxMeta();
    });

    // Lightbox / Su Photo Studio controls
    document.getElementById('lb-close-btn')?.addEventListener('click', closeLightbox);
    document.getElementById('lb-prev-btn')?.addEventListener('click', () => stepLightbox(-1));
    document.getElementById('lb-next-btn')?.addEventListener('click', () => stepLightbox(1));
    document.getElementById('lb-fav-btn')?.addEventListener('click', () => {
      const visible = getVisiblePhotos();
      const photo = visible[state.lightboxIndex];
      if (!photo) return;
      toggleFavorite(photo.id);
      updateStudioHeaderMeta();
    });
    const saveBtn = document.getElementById('lb-download-filtered-btn');
    const saveMenu = document.getElementById('studio-save-menu');
    saveBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const hidden = saveMenu?.classList.toggle('hidden');
      saveBtn.setAttribute('aria-expanded', String(!hidden));
    });
    document.getElementById('studio-export-social-btn')?.addEventListener('click', () => {
      saveMenu?.classList.add('hidden');
      saveBtn?.setAttribute('aria-expanded', 'false');
      handleStudioExport('social2048');
    });
    document.getElementById('studio-export-original-btn')?.addEventListener('click', () => {
      saveMenu?.classList.add('hidden');
      saveBtn?.setAttribute('aria-expanded', 'false');
      handleStudioExport('original');
    });
    document.addEventListener('click', (e) => {
      if (saveMenu && !saveMenu.classList.contains('hidden')) {
        if (!saveMenu.contains(e.target) && !saveBtn?.contains(e.target)) {
          saveMenu.classList.add('hidden');
          saveBtn?.setAttribute('aria-expanded', 'false');
        }
      }
    });

    initStudioControls();

    window.addEventListener('pagehide', () => {
      if (state.editSaveTimer) persistPhotoEditsNow();
    });

    document.addEventListener('keydown', (e) => {
      const pinModal = document.getElementById('pin-modal');
      if (pinModal && !pinModal.classList.contains('hidden') && e.key === 'Escape') {
        closePinModal();
        return;
      }
      const vlb = document.getElementById('video-lightbox');
      if (vlb && !vlb.classList.contains('hidden')) {
        if (e.key === 'Escape') closeVideoLightbox();
        if (e.key === 'ArrowLeft') stepVideoLightbox(-1);
        if (e.key === 'ArrowRight') stepVideoLightbox(1);
        return;
      }
      const lb = document.getElementById('gallery-lightbox');
      if (!lb || lb.classList.contains('hidden')) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') document.activeElement.blur();
        return;
      }
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') stepLightbox(-1);
      if (e.key === 'ArrowRight') stepLightbox(1);
    });
  }

  /* =========================================================================
     SCREEN 1: PUBLIC ALBUMS GRID
     ========================================================================= */
  function renderAlbumsGrid() {
    const grid = document.getElementById('albums-grid');
    const countLabel = document.getElementById('albums-count-label');
    if (!grid) return;

    const queryNorm = cfg.slugify(state.albumSearch);
    const filtered = state.albums.filter((alb) => {
      if (!queryNorm) return true;
      const hay = cfg.slugify(`${alb.album_name || ''} ${alb.trip_date || ''} ${cfg.formatDateVN(alb.trip_date)}`);
      return hay.includes(queryNorm);
    });

    if (countLabel) {
      countLabel.textContent = `${filtered.length} album công khai`;
    }

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="col-span-full bg-white rounded-2xl border border-slate-200/80 p-10 text-center space-y-2">
          <p class="font-bold text-slate-800">Không tìm thấy album phù hợp</p>
          <p class="text-sm text-slate-500">Hãy kiểm tra lại tên chuyến đi hoặc liên hệ trưởng đoàn qua Zalo nhé.</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = filtered
      .map((album) => {
        const coverUrl = cfg.getDriveImageUrl(album.cover_photo_id, 'w600', 'album');
        const dateStr = cfg.formatDateVN(album.trip_date);

        return `
          <article
            data-album-id="${cfg.escapeHtml(album.album_id)}"
            class="tour-card cursor-pointer bg-white rounded-xl border border-neutral-200 overflow-hidden flex flex-col group"
          >
            <div class="relative aspect-[16/10] overflow-hidden bg-[#111111]">
              <img
                src="${coverUrl}"
                alt="${cfg.escapeHtml(album.album_name)}"
                loading="lazy"
                onerror="this.onerror=null;this.src=window.GoWithSu.FALLBACK_IMAGES.album;"
                class="tour-card-img w-full h-full object-cover"
              />
              <div class="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"></div>

              <!-- Lock Badge -->
              <div class="absolute top-3 left-3">
                <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#111111]/80 text-white text-[11px] font-medium">
                  <svg class="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>
                  </svg>
                  Nhập mã 4 số để mở
                </span>
              </div>

              <div class="absolute bottom-3 left-4 right-4 text-white">
                <span class="text-xs italic text-neutral-200">${cfg.escapeHtml(dateStr)}</span>
              </div>
            </div>

            <div class="p-5 flex-1 flex flex-col justify-between gap-3">
              <h3 class="text-base font-bold text-[#111111] group-hover:text-[#2a4d14] transition-colors line-clamp-2 leading-snug">
                ${cfg.escapeHtml(album.album_name)}
              </h3>
              <div class="pt-3 border-t border-neutral-100 flex items-center justify-between text-xs font-medium text-[#2a4d14]">
                <span>Mở bằng mã PIN</span>
                <span>→</span>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('article[data-album-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const alb = state.albums.find((a) => String(a.album_id) === card.dataset.albumId);
        if (alb) openPinModal(alb);
      });
    });
  }

  /* =========================================================================
     SCREEN 2: 4-DIGIT PIN MODAL
     ========================================================================= */
  function openPinModal(album) {
    state.pendingAlbum = album;
    const modal = document.getElementById('pin-modal');
    const coverImg = document.getElementById('pin-modal-cover');
    const titleEl = document.getElementById('pin-modal-title');
    const dateEl = document.getElementById('pin-modal-date');

    if (coverImg) {
      coverImg.src = cfg.getDriveImageUrl(album.cover_photo_id, 'w600', 'album');
      coverImg.onerror = () => {
        coverImg.src = cfg.FALLBACK_IMAGES.album;
      };
    }
    if (titleEl) titleEl.textContent = album.album_name;
    if (dateEl) dateEl.textContent = `Ngày đi: ${cfg.formatDateVN(album.trip_date)}`;

    resetPinInputs();
    clearPinError();
    setPinLoading(false);

    modal?.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(() => pinInputs[0]?.focus(), 100);
  }

  function closePinModal() {
    document.getElementById('pin-modal')?.classList.add('hidden');
    document.body.style.overflow = '';
    state.pendingAlbum = null;
  }

  function fillPinDigits(digits) {
    clearPinError();
    for (let i = 0; i < pinInputs.length; i++) {
      const ch = digits[i] || '';
      pinInputs[i].value = ch;
      pinInputs[i].classList.toggle('has-value', Boolean(ch));
    }
    if (digits.length >= 4) {
      pinInputs[3].focus();
      submitPinUnlock();
    } else {
      pinInputs[digits.length]?.focus();
    }
  }

  function resetPinInputs() {
    pinInputs.forEach((inp) => {
      inp.value = '';
      inp.classList.remove('has-value', 'pin-error');
    });
  }

  function clearPinError() {
    const errEl = document.getElementById('pin-error-msg');
    if (errEl) {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
    pinInputs.forEach((inp) => inp.classList.remove('pin-error'));
  }

  function showPinError(msg) {
    const errEl = document.getElementById('pin-error-msg');
    const wrapper = document.getElementById('pin-inputs-wrapper');
    if (errEl) {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    }
    pinInputs.forEach((inp) => inp.classList.add('pin-error'));
    if (wrapper) {
      wrapper.classList.remove('animate-shake');
      void wrapper.offsetWidth; // trigger reflow
      wrapper.classList.add('animate-shake');
    }
  }

  function setPinLoading(isLoading) {
    const loader = document.getElementById('pin-loading');
    const submitBtn = document.getElementById('pin-submit-btn');
    if (loader) loader.classList.toggle('hidden', !isLoading);
    if (submitBtn) submitBtn.disabled = isLoading;
    pinInputs.forEach((inp) => {
      inp.disabled = isLoading;
    });
  }

  async function submitPinUnlock() {
    if (!state.pendingAlbum) return;
    const pinCode = pinInputs.map((i) => i.value.trim()).join('');
    if (!/^\d{4}$/.test(pinCode)) {
      showPinError('Vui lòng nhập đủ 4 chữ số của mã PIN.');
      return;
    }

    clearPinError();
    setPinLoading(true);

    try {
      const result = await api.unlockAlbum(state.pendingAlbum.album_id, pinCode);
      const rawPhotos = Array.isArray(result)
        ? result
        : Array.isArray(result?.photos)
          ? result.photos
          : Array.isArray(result?.files)
            ? result.files
            : [];

      const normalizedPhotos = rawPhotos
        .map((item, idx) => {
          if (typeof item === 'string') {
            const id = cfg.extractDriveFileId(item);
            return id ? { id, name: `photo-${idx + 1}.jpg`, mediaType: 'image', mimeType: '', size: 0 } : null;
          }
          const id = cfg.extractDriveFileId(item.id || item.file_id || item.fileId || '');
          if (!id) return null;
          const name = item.name || item.file_name || item.fileName || `photo-${idx + 1}.jpg`;
          const mimeType = String(item.mimeType || item.mime_type || '');
          const isVid =
            String(item.mediaType || '').toLowerCase() === 'video' ||
            mimeType.toLowerCase().startsWith('video/') ||
            /\.(mp4|mov|m4v|webm|avi|mkv|3gp)$/i.test(name);
          return {
            id,
            name,
            mimeType,
            size: Number(item.size) || 0,
            mediaType: isVid ? 'video' : 'image',
          };
        })
        .filter(Boolean);

      const unlockedAlbum = {
        ...state.pendingAlbum,
        ...(result?.album || {}),
      };

      closePinModal();
      openAlbumViewer(unlockedAlbum, normalizedPhotos, pinCode);
      cfg.showToast(`Đã mở khóa album "${unlockedAlbum.album_name}"!`, 'success');
    } catch (err) {
      showPinError(err.message || 'Mã PIN không chính xác. Vui lòng thử lại.');
      setPinLoading(false);
      setTimeout(() => {
        resetPinInputs();
        pinInputs[0]?.focus();
      }, 450);
    }
  }

  /* =========================================================================
     SCREEN 3: ALBUM VIEWER, FAVORITES & 5 LIVE COLOR FILTERS
     ========================================================================= */
  function getFavStorageKey(albumId) {
    return `${cfg.GALLERY_FAV_PREFIX}${albumId}`;
  }

  function loadFavorites(albumId) {
    state.favorites = new Set();
    try {
      const saved = JSON.parse(localStorage.getItem(getFavStorageKey(albumId)) || '[]');
      if (Array.isArray(saved)) {
        saved.forEach((id) => state.favorites.add(String(id)));
      }
    } catch (err) {
      // Ignore
    }
  }

  function saveFavorites() {
    if (!state.currentAlbum) return;
    try {
      localStorage.setItem(
        getFavStorageKey(state.currentAlbum.album_id),
        JSON.stringify(Array.from(state.favorites))
      );
    } catch (err) {
      // Ignore
    }
  }

  function toggleFavorite(photoId) {
    const key = String(photoId);
    if (state.favorites.has(key)) {
      state.favorites.delete(key);
    } else {
      state.favorites.add(key);
    }
    saveFavorites();
    updateCounters();
    renderPhotosGrid();
  }

  /* =========================================================================
     PER-PHOTO NON-DESTRUCTIVE EDIT DRAFTS (LOCALSTORAGE + GRID PREVIEWS)
     ========================================================================= */
  function getEditStorageKey(albumId) {
    return `${GALLERY_EDIT_PREFIX}${albumId}`;
  }

  function cloneStudioState(rawState) {
    const lib = getStudioLib();
    const base = lib ? lib.createDefaultState() : {};
    if (!rawState || typeof rawState !== 'object') return base;
    return {
      ...base,
      lookId: typeof rawState.lookId === 'string' ? rawState.lookId : base.lookId,
      lookStrength: typeof rawState.lookStrength === 'number' ? rawState.lookStrength : base.lookStrength,
      color: { ...base.color, ...(rawState.color || {}) },
      makeup: { ...base.makeup, ...(rawState.makeup || {}) },
      effect: { ...base.effect, ...(rawState.effect || {}) },
      crop: { ...base.crop, ...(rawState.crop || {}) },
      text: { ...base.text, ...(rawState.text || {}) },
    };
  }

  function loadPhotoEdits(albumId) {
    state.photoEdits = {};
    const lib = getStudioLib();
    try {
      const saved = JSON.parse(localStorage.getItem(getEditStorageKey(albumId)) || '{}');
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        Object.keys(saved).forEach((pid) => {
          const normalized = cloneStudioState(saved[pid]);
          normalized.crop.showGrid = false;
          if (!lib || lib.hasAnyEdit(normalized)) {
            state.photoEdits[String(pid)] = normalized;
          }
        });
      }
    } catch (err) {
      // Ignore malformed storage
    }
  }

  function persistPhotoEditsNow() {
    if (state.editSaveTimer) {
      clearTimeout(state.editSaveTimer);
      state.editSaveTimer = null;
    }
    if (!state.currentAlbum) return;
    try {
      const key = getEditStorageKey(state.currentAlbum.album_id);
      const keys = Object.keys(state.photoEdits);
      if (keys.length === 0) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, JSON.stringify(state.photoEdits));
      }
    } catch (err) {
      // Ignore quota errors
    }
  }

  function persistPhotoEditsDebounced() {
    if (state.editSaveTimer) clearTimeout(state.editSaveTimer);
    state.editSaveTimer = setTimeout(() => {
      state.editSaveTimer = null;
      persistPhotoEditsNow();
    }, 250);
  }

  function hasSavedEdit(photoId) {
    const saved = state.photoEdits[String(photoId)];
    if (!saved) return false;
    const lib = getStudioLib();
    return lib ? lib.hasAnyEdit(saved) : true;
  }

  function getSavedEdit(photoId) {
    const saved = state.photoEdits[String(photoId)];
    return saved ? cloneStudioState(saved) : null;
  }

  function revokeEditedPreview(photoId) {
    const pid = String(photoId);
    if (state.editedPreviews[pid]) {
      URL.revokeObjectURL(state.editedPreviews[pid]);
      delete state.editedPreviews[pid];
    }
  }

  function revokeAllEditedPreviews() {
    Object.keys(state.editedPreviews).forEach((pid) => {
      URL.revokeObjectURL(state.editedPreviews[pid]);
    });
    state.editedPreviews = {};
  }

  function isVideoItem(item) {
    if (!item) return false;
    return (
      item.mediaType === 'video' ||
      String(item.mimeType || '').toLowerCase().startsWith('video/') ||
      /\.(mp4|mov|m4v|webm|avi|mkv|3gp)$/i.test(item.name || '')
    );
  }

  function formatFileSize(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '';
    if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GB`;
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(n / 1024))} KB`;
  }

  function getDriveVideoPreviewUrl(fileId) {
    const id = cfg.extractDriveFileId(fileId);
    return `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`;
  }

  function getDriveVideoDownloadUrl(fileId) {
    const id = cfg.extractDriveFileId(fileId);
    return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`;
  }

  function updateViewerAlbumMeta() {
    const metaEl = document.getElementById('viewer-album-meta');
    if (!metaEl || !state.currentAlbum) return;
    const imgCount = state.photos.filter((p) => !isVideoItem(p)).length;
    const vidCount = state.photos.filter((p) => isVideoItem(p)).length;
    const editedCount = state.photos.filter((p) => !isVideoItem(p) && hasSavedEdit(p.id)).length;
    const parts = [`Ngày đi: ${cfg.formatDateVN(state.currentAlbum.trip_date)}`];
    if (imgCount > 0 || vidCount === 0) parts.push(`${imgCount} ảnh`);
    if (vidCount > 0) parts.push(`${vidCount} video`);
    if (editedCount > 0) {
      parts.push(`${editedCount} ảnh đã chỉnh`);
    }
    metaEl.textContent = parts.join(' • ');
  }

  function updateGridPhotoCardUI(photoId) {
    const pid = String(photoId);
    const escPid = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(pid) : pid.replace(/"/g, '\\"');
    const imgEl = document.querySelector(`#photos-grid img[data-photo-img-id="${escPid}"]`);
    if (imgEl) {
      const targetSrc = state.editedPreviews[pid] || cfg.getDriveImageUrl(pid, 'w600', 'album');
      if (imgEl.src !== targetSrc) {
        imgEl.src = targetSrc;
      }
    }
    const badgeEl = document.querySelector(`#photos-grid [data-photo-edited-badge="${escPid}"]`);
    if (badgeEl) {
      badgeEl.classList.toggle('hidden', !hasSavedEdit(pid));
    }
    updateViewerAlbumMeta();
  }

  function storePreviewBlobForPhoto(photoId, blob, albumIdSnapshot) {
    if (!blob) return;
    if (!state.currentAlbum || state.currentAlbum.album_id !== albumIdSnapshot) return;
    const pid = String(photoId);
    if (!hasSavedEdit(pid)) return;
    revokeEditedPreview(pid);
    state.editedPreviews[pid] = URL.createObjectURL(blob);
    updateGridPhotoCardUI(pid);
  }

  function captureCanvasSnapshotBlob(sourceCanvas, maxEdge = 600, quality = 0.84) {
    const w = sourceCanvas.width || 0;
    const h = sourceCanvas.height || 0;
    if (w < 2 || h < 2) return Promise.resolve(null);
    const scale = Math.min(1, maxEdge / Math.max(w, h));
    const snap = document.createElement('canvas');
    snap.width = Math.max(2, Math.round(w * scale));
    snap.height = Math.max(2, Math.round(h * scale));
    const ctx = snap.getContext('2d');
    ctx.drawImage(sourceCanvas, 0, 0, snap.width, snap.height);
    return new Promise((resolve) => {
      snap.toBlob((blob) => resolve(blob || null), 'image/jpeg', quality);
    });
  }

  function copyImageToOffscreenCanvas(sourceImg, maxEdge = 900) {
    const srcW = sourceImg.naturalWidth || sourceImg.width || 0;
    const srcH = sourceImg.naturalHeight || sourceImg.height || 0;
    if (srcW < 2 || srcH < 2) return null;
    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(srcW * scale));
    c.height = Math.max(2, Math.round(srcH * scale));
    c.getContext('2d').drawImage(sourceImg, 0, 0, c.width, c.height);
    return c;
  }

  function waitUntilStudioIdle() {
    return new Promise((resolve) => {
      const check = () => {
        if (!studio.isRendering && !studio.renderQueued) {
          resolve();
        } else {
          setTimeout(check, 60);
        }
      };
      check();
    });
  }

  function commitCurrentPhotoEdit(options = {}) {
    const { immediate = false, capturePreview = false } = options;
    const lib = getStudioLib();
    const pid = studio.currentPhotoId;
    if (!lib || !pid || !studio.state || !state.currentAlbum) return;

    const albumIdSnapshot = state.currentAlbum.album_id;
    const cloned = cloneStudioState(studio.state);
    cloned.crop.showGrid = false;
    const edited = lib.hasAnyEdit(cloned);

    if (edited) {
      state.photoEdits[pid] = cloned;
    } else {
      delete state.photoEdits[pid];
      revokeEditedPreview(pid);
    }

    if (immediate) {
      persistPhotoEditsNow();
    } else {
      persistPhotoEditsDebounced();
    }

    updateGridPhotoCardUI(pid);

    if (!capturePreview || !edited || studio.fallbackMode || !studio.sourceImg) return;

    const studioCanvas = document.getElementById('studio-canvas');
    const canSnapDirectly =
      studioCanvas &&
      studioCanvas.width > 1 &&
      studioCanvas.height > 1 &&
      !studio.compareOriginal &&
      !studio.state.crop.showGrid &&
      !studio.isAdjustingHorizon &&
      !studio.isRendering;

    if (canSnapDirectly) {
      // Fast synchronous downscale from live Studio canvas before switching/closing
      captureCanvasSnapshotBlob(studioCanvas, 600, 0.84).then((blob) => {
        storePreviewBlobForPhoto(pid, blob, albumIdSnapshot);
      });
      return;
    }

    // Clean offscreen render when Compare Original or Grid overlay was active
    const safeSrcCanvas = copyImageToOffscreenCanvas(studio.sourceImg, 900);
    const faceMaskSnapshot = getCurrentFaceMask();
    if (!safeSrcCanvas) return;

    (async () => {
      await waitUntilStudioIdle();
      if (!state.currentAlbum || state.currentAlbum.album_id !== albumIdSnapshot) return;
      if (!hasSavedEdit(pid)) return;
      try {
        const outCanvas = document.createElement('canvas');
        await lib.renderPipeline(safeSrcCanvas, cloned, outCanvas, {
          maxEdge: 600,
          compareOriginal: false,
          includeGrid: false,
          faceMask: faceMaskSnapshot,
        });
        const blob = await new Promise((resolve) => {
          outCanvas.toBlob((b) => resolve(b || null), 'image/jpeg', 0.84);
        });
        storePreviewBlobForPhoto(pid, blob, albumIdSnapshot);
      } catch (err) {
        // Non-critical preview generation failure
      }
    })();
  }

  async function hydrateSavedEditPreviews(albumId) {
    const lib = getStudioLib();
    if (!lib) return;
    const myToken = ++state.hydrateToken;
    const targets = state.photos.filter(
      (p) => hasSavedEdit(p.id) && !state.editedPreviews[String(p.id)]
    );
    if (targets.length === 0) return;

    for (const photo of targets) {
      if (myToken !== state.hydrateToken || !state.currentAlbum || state.currentAlbum.album_id !== albumId) {
        return;
      }

      // Pause politely whenever Studio Lightbox is open or ZIP is exporting so WebGL never collides
      while (state.lightboxIndex !== -1 || studio.isRendering || state.isZipping) {
        await new Promise((r) => setTimeout(r, 320));
        if (myToken !== state.hydrateToken || !state.currentAlbum || state.currentAlbum.album_id !== albumId) {
          return;
        }
      }

      const pid = String(photo.id);
      if (state.editedPreviews[pid] || !hasSavedEdit(pid)) continue;
      const savedState = getSavedEdit(pid);
      if (!savedState) continue;

      let tempObjUrl = '';
      try {
        const resp = await fetch(cfg.getDriveImageUrl(pid, 'w600', 'album'), { mode: 'cors' });
        if (!resp.ok) continue;
        const rawBlob = await resp.blob();
        if (myToken !== state.hydrateToken) return;

        tempObjUrl = URL.createObjectURL(rawBlob);
        const img = await new Promise((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Decode failed'));
          el.src = tempObjUrl;
        });

        while (state.lightboxIndex !== -1 || studio.isRendering || state.isZipping) {
          await new Promise((r) => setTimeout(r, 320));
          if (myToken !== state.hydrateToken) return;
        }

        let faceMask = studio.faceMasksByPhoto[pid] || null;
        if (!faceMask && lib.hasActiveMakeup(savedState.makeup)) {
          try {
            faceMask = await lib.detectFaceForMakeup(img);
            if (faceMask) studio.faceMasksByPhoto[pid] = faceMask;
          } catch (err) {
            faceMask = null;
          }
        }

        if (myToken !== state.hydrateToken || state.lightboxIndex !== -1) continue;

        const outCanvas = document.createElement('canvas');
        await lib.renderPipeline(img, savedState, outCanvas, {
          maxEdge: 600,
          compareOriginal: false,
          includeGrid: false,
          faceMask,
        });
        const previewBlob = await new Promise((resolve) => {
          outCanvas.toBlob((b) => resolve(b || null), 'image/jpeg', 0.84);
        });
        storePreviewBlobForPhoto(pid, previewBlob, albumId);
      } catch (err) {
        // Ignore single preview hydration error
      } finally {
        if (tempObjUrl) URL.revokeObjectURL(tempObjUrl);
      }
    }
  }

  function openAlbumViewer(album, photos, pinCode = '') {
    state.hydrateToken++;
    revokeAllEditedPreviews();
    resetFaceIndexState();
    state.currentAlbum = album;
    state.currentPin = pinCode;
    state.photos = photos;
    state.viewMode = 'all';
    state.activeFilterId = 'original';
    loadFavorites(album.album_id);
    loadPhotoEdits(album.album_id);

    document.getElementById('albums-screen')?.classList.add('hidden');
    document.getElementById('viewer-screen')?.classList.remove('hidden');

    const titleEl = document.getElementById('viewer-album-title');
    if (titleEl) titleEl.textContent = album.album_name;
    updateViewerAlbumMeta();

    updateViewModeButtons();
    updateCounters();
    renderPhotosGrid();
    hydrateSavedEditPreviews(album.album_id);
    loadAlbumFacesIndex(album.album_id, pinCode);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* =========================================================================
     GOOGLE PHOTOS-STYLE FACE SEARCH (PEOPLE STRIP + LOCAL SELFIE MATCH)
     ========================================================================= */
  function resetFaceIndexState() {
    state.faceIndex = { loaded: false, people: [], faces: [] };
    state.faceFilter = {
      mode: 'none',
      clusterId: '',
      photoIdSet: null,
      distanceMap: null,
      selfieDescriptor: null,
      selfieAvatar: '',
      threshold: 0.52,
    };
    document.getElementById('face-search-bar')?.classList.add('hidden');
    document.getElementById('face-selfie-status-bar')?.classList.add('hidden');
    document.getElementById('face-clear-filter-btn')?.classList.add('hidden');
    const strip = document.getElementById('face-people-strip');
    if (strip) strip.innerHTML = '';
  }

  async function loadAlbumFacesIndex(albumId, pinCode) {
    if (!albumId || !pinCode) return;
    try {
      const host = window.location.hostname || '';
      const facesUrl =
        typeof cfg.getPagesApiUrl === 'function'
          ? cfg.getPagesApiUrl('/api/faces')
          : !host || host === 'localhost' || host === '127.0.0.1' || window.location.protocol === 'file:'
            ? 'https://gowithsu.io.vn/api/faces'
            : '/api/faces';
      const resp = await fetch(facesUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'getAlbumFaces',
          album_id: albumId,
          pin_code: pinCode,
        }),
        cache: 'no-store',
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || !contentType.includes('application/json')) return;
      const payload = await resp.json();
      if (payload.status !== 'success' || !payload.data) return;
      if (!state.currentAlbum || state.currentAlbum.album_id !== albumId) return;

      state.faceIndex = {
        loaded: true,
        people: payload.data.people || [],
        faces: payload.data.faces || [],
      };
      renderFacePeopleStrip();
    } catch (err) {
      // Silently ignore when running locally or if album has no face index yet
    }
  }

  function renderFacePeopleStrip() {
    const bar = document.getElementById('face-search-bar');
    const strip = document.getElementById('face-people-strip');
    const totalEl = document.getElementById('face-people-total');
    const clearBtn = document.getElementById('face-clear-filter-btn');
    if (!bar || !strip) return;

    const people = state.faceIndex.people || [];
    if (!people.length) {
      bar.classList.add('hidden');
      return;
    }

    bar.classList.remove('hidden');
    if (totalEl) totalEl.textContent = `(${people.length} thành viên)`;
    clearBtn?.classList.toggle('hidden', state.faceFilter.mode === 'none');

    const isAllActive = state.faceFilter.mode === 'none';

    const allButtonHtml = `
      <button
        type="button"
        data-face-person="ALL"
        class="shrink-0 w-16 sm:w-[70px] flex flex-col items-center gap-1.5 group focus:outline-none"
      >
        <div class="w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center border transition-all ${
          isAllActive
            ? 'bg-[#2a4d14] text-white border-[#2a4d14] ring-2 ring-[#2a4d14] ring-offset-2'
            : 'bg-[#faf9f6] text-neutral-600 border-neutral-300 group-hover:border-[#2a4d14]'
        }">
          <svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/>
            <rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>
          </svg>
        </div>
        <span class="text-[10px] leading-tight truncate w-full text-center ${
          isAllActive ? 'font-bold text-[#2a4d14]' : 'text-neutral-600'
        }">Tất cả</span>
      </button>
    `;

    const peopleHtml = people
      .map((p) => {
        const active =
          state.faceFilter.mode === 'person' && state.faceFilter.clusterId === p.cluster_id;
        const caption = p.label || `${p.photo_count} ảnh`;
        return `
          <button
            type="button"
            data-face-person="${cfg.escapeHtml(p.cluster_id)}"
            title="${cfg.escapeHtml(p.label ? `${p.label} (${p.photo_count} ảnh)` : `${p.photo_count} ảnh`)}"
            class="shrink-0 w-16 sm:w-[70px] flex flex-col items-center gap-1.5 group focus:outline-none"
          >
            <div class="relative">
              <img
                src="${p.avatar_data || cfg.FALLBACK_IMAGES.album}"
                alt="${cfg.escapeHtml(caption)}"
                class="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover bg-neutral-200 transition-all ${
                  active
                    ? 'ring-2 ring-[#2a4d14] ring-offset-2 scale-[1.03]'
                    : 'border border-neutral-200 group-hover:ring-2 group-hover:ring-[#2a4d14]/40'
                }"
              />
              <span class="absolute -bottom-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full ${
                active ? 'bg-[#2a4d14] text-white' : 'bg-[#111111]/85 text-white'
              } text-[9px] font-bold flex items-center justify-center leading-none shadow-sm">
                ${p.photo_count}
              </span>
            </div>
            <span class="text-[10px] leading-tight truncate w-full text-center ${
              active ? 'font-bold text-[#2a4d14]' : 'text-neutral-600'
            }">${cfg.escapeHtml(caption)}</span>
          </button>
        `;
      })
      .join('');

    strip.innerHTML = allButtonHtml + peopleHtml;

    strip.querySelectorAll('[data-face-person]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.dataset.facePerson;
        if (cid === 'ALL' || (state.faceFilter.mode === 'person' && state.faceFilter.clusterId === cid)) {
          clearFaceFilter();
          return;
        }
        const person = people.find((x) => x.cluster_id === cid);
        if (!person) return;
        state.faceFilter = {
          ...state.faceFilter,
          mode: 'person',
          clusterId: cid,
          photoIdSet: new Set((person.photo_ids || []).map(String)),
          distanceMap: null,
        };
        document.getElementById('face-selfie-status-bar')?.classList.add('hidden');
        renderFacePeopleStrip();
        updateCounters();
        renderPhotosGrid();
      });
    });
  }

  function clearFaceFilter() {
    state.faceFilter.mode = 'none';
    state.faceFilter.clusterId = '';
    state.faceFilter.photoIdSet = null;
    state.faceFilter.distanceMap = null;
    document.getElementById('face-selfie-status-bar')?.classList.add('hidden');
    renderFacePeopleStrip();
    updateCounters();
    renderPhotosGrid();
  }

  function updateSelfieSensitivityButtons() {
    document.querySelectorAll('#face-selfie-sensitivity [data-face-thresh]').forEach((btn) => {
      const active = Math.abs(Number(btn.dataset.faceThresh) - state.faceFilter.threshold) < 0.005;
      btn.className = active
        ? 'px-2 py-1 rounded bg-[#2a4d14] text-white font-medium'
        : 'px-2 py-1 rounded border border-neutral-200 text-neutral-600 hover:border-[#2a4d14]';
    });
  }

  function applySelfieMatchThreshold() {
    const engine = window.SuFaceEngine;
    if (!engine || !state.faceFilter.selfieDescriptor) return;

    const matches = engine.matchDescriptorAgainstFaces(
      state.faceFilter.selfieDescriptor,
      state.faceIndex.faces,
      state.faceFilter.threshold
    );

    const idSet = new Set();
    const distMap = new Map();
    matches.forEach((m) => {
      const pid = String(m.photo_id);
      idSet.add(pid);
      distMap.set(pid, m.distance);
    });

    state.faceFilter.mode = 'selfie';
    state.faceFilter.clusterId = '';
    state.faceFilter.photoIdSet = idSet;
    state.faceFilter.distanceMap = distMap;

    const statusText = document.getElementById('face-selfie-status-text');
    const sensBox = document.getElementById('face-selfie-sensitivity');
    if (statusText) {
      statusText.textContent =
        matches.length > 0
          ? `Tìm thấy ${matches.length} ảnh khớp khuôn mặt của bạn (xếp theo độ giống giảm dần)`
          : 'Chưa thấy ảnh khớp ở mức này — bạn thử chuyển độ khớp sang "Rộng" nhé.';
    }
    if (sensBox) {
      sensBox.classList.remove('hidden');
      sensBox.classList.add('flex');
    }

    updateSelfieSensitivityButtons();
    renderFacePeopleStrip();
    updateCounters();
    renderPhotosGrid();
  }

  async function handleSelfieSearchUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const engine = window.SuFaceEngine;
    if (!engine) {
      cfg.showToast('Không thể khởi chạy bộ nhận diện khuôn mặt.', 'error');
      return;
    }

    const statusBar = document.getElementById('face-selfie-status-bar');
    const statusText = document.getElementById('face-selfie-status-text');
    const avatarEl = document.getElementById('face-selfie-avatar');
    const sensBox = document.getElementById('face-selfie-sensitivity');

    statusBar?.classList.remove('hidden');
    sensBox?.classList.add('hidden');
    avatarEl?.classList.add('hidden');
    if (statusText) statusText.textContent = 'Đang đọc ảnh của bạn...';

    const objUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Không thể đọc định dạng ảnh này.'));
        el.src = objUrl;
      });

      const primaryFace = await engine.detectPrimaryFaceInImage(img, (msg) => {
        if (statusText) statusText.textContent = msg;
      });

      if (!primaryFace) {
        if (statusText) {
          statusText.textContent = 'Không tìm thấy khuôn mặt rõ ràng trong ảnh vừa chọn. Hãy thử ảnh chính diện đủ sáng.';
        }
        cfg.showToast('Không nhận diện được khuôn mặt trong ảnh vừa chọn.', 'info', 3500);
        return;
      }

      state.faceFilter.selfieDescriptor = primaryFace.descriptor;
      state.faceFilter.selfieAvatar = primaryFace.avatar_data || '';
      state.faceFilter.threshold = 0.52;

      if (avatarEl && primaryFace.avatar_data) {
        avatarEl.src = primaryFace.avatar_data;
        avatarEl.classList.remove('hidden');
      }

      applySelfieMatchThreshold();
    } catch (err) {
      if (statusText) statusText.textContent = err.message || 'Lỗi khi phân tích ảnh.';
      cfg.showToast(err.message || 'Không thể phân tích ảnh khuôn mặt.', 'error');
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }

  function getActiveFilter() {
    return cfg.PHOTO_FILTERS[0];
  }

  function getFaceFilteredPhotos() {
    if (state.faceFilter.mode === 'none' || !state.faceFilter.photoIdSet) {
      return state.photos;
    }
    const matched = state.photos.filter((p) => state.faceFilter.photoIdSet.has(String(p.id)));
    if (state.faceFilter.mode === 'selfie' && state.faceFilter.distanceMap) {
      const dm = state.faceFilter.distanceMap;
      matched.sort((a, b) => (dm.get(String(a.id)) ?? 99) - (dm.get(String(b.id)) ?? 99));
    }
    return matched;
  }

  function getVisiblePhotos() {
    const base = getFaceFilteredPhotos();
    if (state.viewMode === 'fav') {
      return base.filter((p) => state.favorites.has(String(p.id)));
    }
    if (state.viewMode === 'photo') {
      return base.filter((p) => !isVideoItem(p));
    }
    if (state.viewMode === 'video') {
      return base.filter((p) => isVideoItem(p));
    }
    return base;
  }

  function updateCounters() {
    const allEl = document.getElementById('count-all-photos');
    const onlyPhotoEl = document.getElementById('count-only-photos');
    const videoEl = document.getElementById('count-videos');
    const favEl = document.getElementById('count-fav-photos');
    const photoBtn = document.getElementById('view-photo-btn');
    const videoBtn = document.getElementById('view-video-btn');
    const zipLabel = document.getElementById('download-zip-label');
    const zipBtn = document.getElementById('download-zip-btn');

    const scopedItems = getFaceFilteredPhotos();
    const isFaceFiltered = state.faceFilter.mode !== 'none';
    const total = scopedItems.length;
    const allVideosTotal = state.photos.filter((p) => isVideoItem(p)).length;
    const photoOnlyItems = scopedItems.filter((p) => !isVideoItem(p));
    const videoOnlyItems = scopedItems.filter((p) => isVideoItem(p));
    const favItems = scopedItems.filter((p) => state.favorites.has(String(p.id)));
    const favPhotoItems = favItems.filter((p) => !isVideoItem(p));

    if (allEl) allEl.textContent = String(total);
    if (onlyPhotoEl) onlyPhotoEl.textContent = String(photoOnlyItems.length);
    if (videoEl) videoEl.textContent = String(videoOnlyItems.length);
    if (favEl) favEl.textContent = String(favItems.length);

    // Show Ảnh / Video filter tabs automatically only when the album actually contains videos
    const showMediaTabs = allVideosTotal > 0;
    photoBtn?.classList.toggle('hidden', !showMediaTabs);
    videoBtn?.classList.toggle('hidden', !showMediaTabs);

    const zipTargetCount = favPhotoItems.length > 0 ? favPhotoItems.length : photoOnlyItems.length;

    if (zipLabel) {
      if (favPhotoItems.length > 0) {
        zipLabel.textContent = `Tải ${favPhotoItems.length} ảnh yêu thích (.ZIP)`;
      } else if (isFaceFiltered) {
        zipLabel.textContent = `Tải ${photoOnlyItems.length} ảnh đã lọc (.ZIP)`;
      } else {
        zipLabel.textContent = `Tải tất cả (${photoOnlyItems.length}) ảnh (.ZIP)`;
      }
    }
    if (zipBtn) {
      zipBtn.disabled = zipTargetCount === 0 || state.isZipping;
    }
  }

  function updateViewModeButtons() {
    const activeCls = 'px-3 py-1.5 rounded-md bg-white text-[#2a4d14] shadow-sm transition-all';
    const inactiveCls = 'px-3 py-1.5 rounded-md text-neutral-600 hover:text-[#111111] transition-all';

    const map = [
      { id: 'view-all-btn', mode: 'all', extra: '' },
      { id: 'view-photo-btn', mode: 'photo', extra: '' },
      { id: 'view-video-btn', mode: 'video', extra: ' inline-flex items-center gap-1' },
      { id: 'view-fav-btn', mode: 'fav', extra: ' inline-flex items-center gap-1' },
    ];
    map.forEach(({ id, mode, extra }) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      const wasHidden = btn.classList.contains('hidden');
      btn.className = `${wasHidden ? 'hidden ' : ''}${state.viewMode === mode ? activeCls : inactiveCls}${extra}`;
    });
  }

  function renderPhotosGrid() {
    const grid = document.getElementById('photos-grid');
    const emptyEl = document.getElementById('photos-empty-state');
    const emptyTitle = document.getElementById('photos-empty-title');
    const emptyDesc = document.getElementById('photos-empty-desc');
    if (!grid) return;

    const visible = getVisiblePhotos();
    const activeFilter = getActiveFilter();

    if (visible.length === 0) {
      grid.innerHTML = '';
      emptyEl?.classList.remove('hidden');
      if (state.viewMode === 'fav') {
        if (emptyTitle) emptyTitle.textContent = 'Bạn chưa thả tim ảnh nào';
        if (emptyDesc) emptyDesc.textContent = 'Bấm biểu tượng trái tim trên ảnh để chọn những khoảnh khắc yêu thích rồi tải về cùng lúc (.ZIP).';
      } else if (state.faceFilter.mode !== 'none') {
        if (emptyTitle) emptyTitle.textContent = 'Không có ảnh nào khớp khuôn mặt này';
        if (emptyDesc) emptyDesc.textContent = 'Hãy thử chọn độ khớp "Rộng" hoặc bấm "Bỏ lọc" để xem toàn bộ album.';
      } else {
        if (emptyTitle) emptyTitle.textContent = 'Thư mục Drive chưa có ảnh nào';
        if (emptyDesc) emptyDesc.textContent = 'Đội ngũ đang tải ảnh lên thư mục Google Drive của đoàn. Bạn vui lòng quay lại sau nhé!';
      }
      return;
    }

    emptyEl?.classList.add('hidden');

    grid.innerHTML = visible
      .map((photo, idx) => {
        const pid = String(photo.id);
        const isVid = isVideoItem(photo);
        const thumbUrl = !isVid && state.editedPreviews[pid]
          ? state.editedPreviews[pid]
          : cfg.getDriveImageUrl(photo.id, 'w600', 'album');
        const isFav = state.favorites.has(pid);
        const isEdited = !isVid && hasSavedEdit(pid);
        const sizeLabel = isVid ? formatFileSize(photo.size) : '';

        return `
          <div data-photo-card-id="${cfg.escapeHtml(pid)}" class="masonry-item group relative rounded-2xl overflow-hidden ${isVid ? 'bg-[#181816]' : 'bg-slate-200'} shadow-sm hover:shadow-xl transition-shadow">
            <img
              src="${thumbUrl}"
              alt="${cfg.escapeHtml(photo.name)}"
              loading="lazy"
              onerror="this.onerror=null;this.src=window.GoWithSu.FALLBACK_IMAGES.album;"
              data-open-idx="${idx}"
              data-photo-img-id="${cfg.escapeHtml(pid)}"
              class="photo-filter-target ${activeFilter.cssClass} w-full h-auto block ${isVid ? 'cursor-pointer min-h-[160px] object-cover opacity-90 group-hover:opacity-100 transition-opacity' : 'cursor-zoom-in'}"
            />

            ${
              isVid
                ? `
                  <!-- Centered Video Play Indicator -->
                  <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <span class="w-12 h-12 rounded-full bg-black/60 backdrop-blur-sm border border-white/40 text-white flex items-center justify-center shadow-lg group-hover:scale-110 group-hover:bg-[#2a4d14]/90 transition-all">
                      <svg class="w-5 h-5 translate-x-0.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M8 5.14v14l11-7-11-7z"/>
                      </svg>
                    </span>
                  </div>
                  <!-- Video Badge + File Size -->
                  <span class="pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/75 text-white text-[10px] font-semibold tracking-wide backdrop-blur-sm shadow-sm">
                    <svg class="w-2.5 h-2.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v14l11-7-11-7z"/></svg>
                    <span>VIDEO${sizeLabel ? ` · ${cfg.escapeHtml(sizeLabel)}` : ''}</span>
                  </span>
                `
                : `
                  <!-- Edited Draft Badge -->
                  <span
                    data-photo-edited-badge="${cfg.escapeHtml(pid)}"
                    class="${isEdited ? '' : 'hidden'} pointer-events-none absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#2a4d14]/90 text-white text-[10px] font-medium backdrop-blur-sm shadow-sm"
                  >
                    <svg class="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M12 3l1.9 5.2L19 10l-5.1 1.8L12 17l-1.9-5.2L5 10l5.1-1.8L12 3z"/>
                    </svg>
                    <span>Đã chỉnh</span>
                  </span>
                `
            }

            <!-- Overlay Controls -->
            <div class="absolute inset-x-0 top-0 p-2.5 flex items-center justify-between opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity bg-gradient-to-b from-black/50 to-transparent">
              <button
                type="button"
                data-fav-id="${cfg.escapeHtml(photo.id)}"
                aria-label="${isVid ? 'Yêu thích video' : 'Yêu thích ảnh'}"
                class="w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md transition-all active:scale-90 ${
                  isFav
                    ? 'bg-[#2a4d14] text-white shadow-md'
                    : 'bg-black/50 text-white hover:bg-[#2a4d14]'
                }"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"/>
                </svg>
              </button>

              <button
                type="button"
                data-dl-idx="${idx}"
                aria-label="${isVid ? 'Tải video gốc' : 'Tải ảnh này'}"
                class="w-9 h-9 rounded-full bg-black/50 hover:bg-[#2a4d14] text-white flex items-center justify-center backdrop-blur-md transition-all active:scale-90"
                title="${isVid ? `Tải video gốc${sizeLabel ? ` (${sizeLabel})` : ''}` : 'Tải ảnh về máy'}"
              >
                <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>
                </svg>
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('img[data-open-idx]').forEach((img) => {
      img.addEventListener('click', () => openLightbox(Number(img.dataset.openIdx)));
    });

    grid.querySelectorAll('button[data-fav-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFavorite(btn.dataset.favId);
      });
    });

    grid.querySelectorAll('button[data-dl-idx]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const photo = visible[Number(btn.dataset.dlIdx)];
        if (photo) downloadSinglePhoto(photo);
      });
    });
  }

  /* =========================================================================
     SU PHOTO STUDIO (HACHI STUDIO FEATURES INSIDE PHOTO MODAL)
     ========================================================================= */
  const studio = {
    activeTab: 'looks',
    lookGroup: 'Tất cả',
    effectGroup: 'Tất cả',
    effectSearch: '',
    lookThumbsByPhoto: {},
    faceMasksByPhoto: {},
    faceDetecting: false,
    currentPhotoId: '',
    thumbGenToken: 0,
    isAdjustingHorizon: false,
    state: null,
    sourceImg: null,
    sourceObjectUrl: '',
    fullResImg: null,
    fullResObjectUrl: '',
    compareOriginal: false,
    renderQueued: false,
    isRendering: false,
    renderAgain: false,
    loadToken: 0,
    fallbackMode: false,
    dragging: null,
  };

  function getEffectIconSvg(key) {
    const paths = {
      off: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
      layers: '<path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>',
      cloud: '<path d="M17.5 19H9a7 7 0 116.7-9h1.8a4.5 4.5 0 010 9z"/>',
      zoom: '<path d="M13 5h6v6"/><path d="M19 5L5 19"/>',
      aperture: '<circle cx="12" cy="12" r="9"/><path d="M14.3 8l5.7 9.9M9.7 8h11.5M7.4 12l5.7-9.9M9.7 16L4 6.1M14.3 16H2.8M16.6 12l-5.7 9.9"/>',
      film: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16M17 4v16M2 9h5M2 15h5M17 9h5M17 15h5"/>',
      camera: '<path d="M3 9a2 2 0 012-2h2l2-3h6l2 3h2a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/><circle cx="12" cy="13" r="3"/>',
      history: '<path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.7 2.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
      flask: '<path d="M10 2v6L4.5 19A2 2 0 006.3 22h11.4a2 2 0 001.8-3L14 8V2"/><path d="M8.5 2h7"/>',
      sparkle: '<path d="M12 3l1.9 5.2L19 10l-5.1 1.8L12 17l-1.9-5.2L5 10l5.1-1.8L12 3z"/>',
      moon: '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>',
      stamp: '<path d="M5 20h14M6 16h12v-2a2 2 0 00-2-2H8a2 2 0 00-2 2v2zM10 12V7a2 2 0 114 0v5"/>',
      brush: '<path d="M9.5 14.5L3 21M18 3a2.8 2.8 0 014 4L12 17l-4-4L18 3z"/>',
      pen: '<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/>',
      contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 000-18z" fill="currentColor"/>',
      grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
      palette: '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="10" r="1" fill="currentColor"/><circle cx="12" cy="15" r="1" fill="currentColor"/>',
      hex: '<path d="M12 2l8.5 5v10L12 22l-8.5-5V7L12 2z"/>',
      swirl: '<path d="M12 12a2 2 0 10-2-2 4 4 0 004 4 6 6 0 006-6 8 8 0 00-8-8"/>',
      eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
      wand: '<path d="M15 4V2M15 16v-2M8 9h2M20 9h2M3 21l9-9"/>',
      heart: '<path d="M4.3 6.3a4.5 4.5 0 000 6.4L12 20.4l7.7-7.7a4.5 4.5 0 00-6.4-6.4L12 7.6l-1.3-1.3a4.5 4.5 0 00-6.4 0z"/>',
    };
    const d = paths[key] || paths.sparkle;
    return `<svg class="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  }

  function getColorIconSvg(key) {
    const map = {
      exposure: 'sun',
      contrast: 'contrast',
      shadows: 'moon',
      highlights: 'sparkle',
      saturation: 'palette',
      warmth: 'sun',
      tint: 'brush',
      fade: 'film',
      sharpness: 'aperture',
      vignette: 'eye',
    };
    return getEffectIconSvg(map[key] || 'sparkle');
  }

  function updateStudioTabDots() {
    if (!studio.state) return;
    const s = studio.state;
    const setDot = (id, active) => {
      document.getElementById(id)?.classList.toggle('hidden', !active);
    };
    const lib = getStudioLib();
    setDot('dot-tab-looks', s.lookId !== 'original' && s.lookStrength > 0);
    setDot('dot-tab-color', Object.values(s.color).some((v) => Number(v) !== 0));
    setDot('dot-tab-makeup', lib ? lib.hasActiveMakeup(s.makeup) : false);
    setDot('dot-tab-effects', (s.effect.id !== 'none' && s.effect.amount > 0) || s.effect.denoise > 0 || s.effect.unsharp > 0);
    setDot('dot-tab-crop', s.crop.ratioId !== 'free' || s.crop.zoom > 1 || s.crop.mirror || (s.crop.rotate90 || 0) !== 0 || (s.crop.straighten || 0) !== 0);
    setDot('dot-tab-text', Boolean(s.text.content && s.text.content.trim()));
  }

  function getCurrentPhotoLookThumbs() {
    if (!studio.currentPhotoId) return {};
    if (!studio.lookThumbsByPhoto[studio.currentPhotoId]) {
      studio.lookThumbsByPhoto[studio.currentPhotoId] = {};
    }
    return studio.lookThumbsByPhoto[studio.currentPhotoId];
  }

  async function generateLookThumbnailsForPhoto(photoId, sourceImg) {
    const lib = getStudioLib();
    if (!lib || !photoId || !sourceImg) return;

    const myGenToken = ++studio.thumbGenToken;
    if (!studio.lookThumbsByPhoto[photoId]) {
      studio.lookThumbsByPhoto[photoId] = {};
    }
    const bucket = studio.lookThumbsByPhoto[photoId];
    const thumbSource = lib.createThumbSourceCanvas(sourceImg);

    // Prioritize looks in the currently active category first
    const orderedLooks =
      studio.lookGroup === 'Tất cả'
        ? lib.LOOKS
        : [
            ...lib.LOOKS.filter((l) => l.id === 'original' || l.group === studio.lookGroup),
            ...lib.LOOKS.filter((l) => l.id !== 'original' && l.group !== studio.lookGroup),
          ];

    for (const item of orderedLooks) {
      if (myGenToken !== studio.thumbGenToken || studio.currentPhotoId !== photoId) return;
      if (bucket[item.id]) {
        const existingEl = document.querySelector(`img[data-look-thumb="${item.id}"]`);
        if (existingEl && existingEl.src !== bucket[item.id]) {
          existingEl.src = bucket[item.id];
          existingEl.classList.remove('opacity-0');
        }
        continue;
      }
      try {
        const dataUrl = await lib.renderLookThumbnail(item.id, thumbSource);
        if (myGenToken !== studio.thumbGenToken || studio.currentPhotoId !== photoId) return;
        bucket[item.id] = dataUrl;
        const imgEl = document.querySelector(`img[data-look-thumb="${item.id}"]`);
        if (imgEl) {
          imgEl.src = dataUrl;
          imgEl.classList.remove('opacity-0');
        }
      } catch (err) {
        // Ignore single thumbnail error
      }
      await new Promise((r) => setTimeout(r, 2));
    }
  }

  function getStudioLib() {
    return window.SuPhotoStudio;
  }

  function mapGridFilterToLookId(gridFilterId) {
    const map = {
      original: 'original',
      warm: 'film01',
      vintage: 'archive',
      vibrant: 'lut-ektar-100',
      bw: 'lut-tri-x-400',
    };
    return map[gridFilterId] || 'original';
  }

  function initStudioControls() {
    const lib = getStudioLib();
    if (!lib) return;
    studio.state = lib.createDefaultState();

    // 5 Tool Tabs
    document.querySelectorAll('#studio-tabs [data-studio-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchStudioTab(btn.dataset.studioTab));
    });

    // Compare Original (click toggle)
    const compareBtn = document.getElementById('studio-compare-btn');
    if (compareBtn) {
      compareBtn.addEventListener('click', () => {
        studio.compareOriginal = !studio.compareOriginal;
        updateCompareUI();
        scheduleStudioRender();
      });
    }

    // Top-bar quick Grid 3x3 toggle
    document.getElementById('studio-top-grid-btn')?.addEventListener('click', () => {
      studio.state.crop.showGrid = !studio.state.crop.showGrid;
      syncCropUI();
      scheduleStudioRender();
    });

    // Effect Search
    document.getElementById('studio-effect-search')?.addEventListener('input', (e) => {
      studio.effectSearch = e.target.value.trim();
      renderEffectsPanel();
    });

    // Reset all edits
    document.getElementById('studio-reset-btn')?.addEventListener('click', () => {
      studio.state = lib.createDefaultState();
      studio.compareOriginal = false;
      updateCompareUI();
      syncAllStudioInputs();
      commitCurrentPhotoEdit({ immediate: true, capturePreview: false });
      scheduleStudioRender();
      cfg.showToast('Đã đặt lại toàn bộ chỉnh sửa về ảnh gốc.', 'info', 2200);
    });

    // TAB 1: Look strength
    const lookStrengthInput = document.getElementById('studio-look-strength');
    lookStrengthInput?.addEventListener('input', (e) => {
      studio.state.lookStrength = Number(e.target.value);
      const valEl = document.getElementById('studio-look-strength-val');
      if (valEl) valEl.textContent = `${studio.state.lookStrength}%`;
      updateStudioTabDots();
      scheduleStudioRender();
    });

    // TAB 2: Auto-Color & 10 Sliders
    document.getElementById('studio-auto-color-btn')?.addEventListener('click', () => {
      if (!studio.sourceImg) {
        cfg.showToast('Ảnh chưa nạp xong để cân màu tự động.', 'info');
        return;
      }
      try {
        const autoAdj = lib.analyzeImageAutoColor(studio.sourceImg);
        studio.state.color = { ...studio.state.color, ...autoAdj };
        syncColorSlidersUI();
        scheduleStudioRender();
        cfg.showToast('Đã cân bằng sáng và màu tự động!', 'success', 2400);
      } catch (err) {
        cfg.showToast(err.message || 'Không thể cân màu tự động ảnh này.', 'error');
      }
    });

    document.getElementById('studio-reset-color-btn')?.addEventListener('click', () => {
      studio.state.color = lib.createDefaultState().color;
      syncColorSlidersUI();
      scheduleStudioRender();
    });

    buildColorSlidersDOM();
    buildMakeupUI();

    // TAB 3: Makeup events
    document.getElementById('makeup-detect-btn')?.addEventListener('click', () => {
      runFaceDetection(true);
    });

    document.getElementById('makeup-preset-natural')?.addEventListener('click', async () => {
      if (!getCurrentFaceMask()) await runFaceDetection(false);
      Object.assign(studio.state.makeup, {
        enabled: true,
        smooth: 28,
        blemish: 22,
        brighten: 10,
        eyes: 18,
        lipstick: 18,
        blush: 14,
        slim: 8,
      });
      syncMakeupUI();
      scheduleStudioRender();
    });

    document.getElementById('makeup-preset-glow')?.addEventListener('click', async () => {
      if (!getCurrentFaceMask()) await runFaceDetection(false);
      Object.assign(studio.state.makeup, {
        enabled: true,
        smooth: 45,
        blemish: 38,
        brighten: 18,
        eyes: 30,
        lipstick: 34,
        blush: 24,
        slim: 14,
      });
      syncMakeupUI();
      scheduleStudioRender();
    });

    document.getElementById('makeup-reset-btn')?.addEventListener('click', () => {
      studio.state.makeup = lib.createDefaultState().makeup;
      syncMakeupUI();
      scheduleStudioRender();
    });

    // TAB 3: glfx Effects sliders
    const bindEffSlider = (id, valId, key, suffix = '%') => {
      const inp = document.getElementById(id);
      inp?.addEventListener('input', (e) => {
        studio.state.effect[key] = Number(e.target.value);
        const valEl = document.getElementById(valId);
        if (valEl) valEl.textContent = `${studio.state.effect[key]}${suffix}`;
        updateStudioTabDots();
        scheduleStudioRender();
      });
    };
    bindEffSlider('eff-amount', 'eff-amount-val', 'amount');
    bindEffSlider('eff-scale', 'eff-scale-val', 'scale');
    bindEffSlider('eff-denoise', 'eff-denoise-val', 'denoise');
    bindEffSlider('eff-unsharp', 'eff-unsharp-val', 'unsharp');

    // TAB 5: Crop, Rotate 90° & Horizon Leveling controls
    document.getElementById('crop-rotate-left-btn')?.addEventListener('click', () => {
      studio.state.crop.rotate90 = ((studio.state.crop.rotate90 || 0) + 270) % 360;
      studio.state.crop.offsetX = 0;
      studio.state.crop.offsetY = 0;
      syncCropUI();
      scheduleStudioRender();
    });

    document.getElementById('crop-rotate-right-btn')?.addEventListener('click', () => {
      studio.state.crop.rotate90 = ((studio.state.crop.rotate90 || 0) + 90) % 360;
      studio.state.crop.offsetX = 0;
      studio.state.crop.offsetY = 0;
      syncCropUI();
      scheduleStudioRender();
    });

    const straightenInp = document.getElementById('crop-straighten');
    straightenInp?.addEventListener('input', (e) => {
      studio.state.crop.straighten = Number(e.target.value);
      studio.isAdjustingHorizon = true;
      const v = document.getElementById('crop-straighten-val');
      if (v) v.textContent = `${studio.state.crop.straighten.toFixed(1)}°`;
      updateStudioTabDots();
      scheduleStudioRender();
    });
    const endHorizonAdjust = () => {
      if (!studio.isAdjustingHorizon) return;
      studio.isAdjustingHorizon = false;
      scheduleStudioRender();
    };
    straightenInp?.addEventListener('change', endHorizonAdjust);
    straightenInp?.addEventListener('pointerup', endHorizonAdjust);

    document.getElementById('crop-straighten-zero-btn')?.addEventListener('click', () => {
      studio.state.crop.straighten = 0;
      studio.isAdjustingHorizon = false;
      syncCropUI();
      scheduleStudioRender();
    });

    document.getElementById('crop-zoom')?.addEventListener('input', (e) => {
      studio.state.crop.zoom = Number(e.target.value);
      const valEl = document.getElementById('crop-zoom-val');
      if (valEl) valEl.textContent = `${studio.state.crop.zoom.toFixed(2)}x`;
      updateStudioTabDots();
      scheduleStudioRender();
    });

    document.getElementById('crop-mirror-btn')?.addEventListener('click', () => {
      studio.state.crop.mirror = !studio.state.crop.mirror;
      syncCropUI();
      scheduleStudioRender();
    });

    document.getElementById('crop-grid-btn')?.addEventListener('click', () => {
      studio.state.crop.showGrid = !studio.state.crop.showGrid;
      syncCropUI();
      scheduleStudioRender();
    });

    document.getElementById('crop-reset-btn')?.addEventListener('click', () => {
      studio.state.crop = lib.createDefaultState().crop;
      syncCropUI();
      scheduleStudioRender();
    });

    // TAB 5: Text overlay controls
    document.getElementById('studio-text-input')?.addEventListener('input', (e) => {
      studio.state.text.content = e.target.value;
      updateStudioTabDots();
      scheduleStudioRender();
    });

    document.querySelectorAll('#studio-text-styles [data-tstyle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studio.state.text.style = btn.dataset.tstyle;
        syncTextUI();
        scheduleStudioRender();
      });
    });

    document.querySelectorAll('#studio-text-aligns [data-talign]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studio.state.text.align = btn.dataset.talign;
        syncTextUI();
        scheduleStudioRender();
      });
    });

    document.getElementById('studio-text-size')?.addEventListener('input', (e) => {
      studio.state.text.size = Number(e.target.value);
      const v = document.getElementById('text-size-val');
      if (v) v.textContent = `${studio.state.text.size}%`;
      scheduleStudioRender();
    });

    document.getElementById('studio-text-opacity')?.addEventListener('input', (e) => {
      studio.state.text.opacity = Number(e.target.value);
      const v = document.getElementById('text-opacity-val');
      if (v) v.textContent = `${studio.state.text.opacity}%`;
      scheduleStudioRender();
    });

    document.getElementById('studio-text-custom-color')?.addEventListener('input', (e) => {
      studio.state.text.color = e.target.value;
      renderTextFontsAndColors();
      scheduleStudioRender();
    });

    // Canvas Interactive Pointer Dragging (Move Text / Effect Center / Pan Crop)
    const canvas = document.getElementById('studio-canvas');
    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => {
        if (!studio.sourceImg) return;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

        const activeEff = lib.EFFECT_PRESETS.find((x) => x.id === studio.state.effect.id);
        if (studio.activeTab === 'text' && studio.state.text.content.trim()) {
          studio.dragging = { mode: 'text', startX: e.clientX, startY: e.clientY, origX: studio.state.text.x, origY: studio.state.text.y, rect };
          canvas.setPointerCapture(e.pointerId);
        } else if (studio.activeTab === 'effects' && activeEff?.hasCenter) {
          studio.state.effect.x = normX;
          studio.state.effect.y = normY;
          studio.dragging = { mode: 'effect', rect };
          canvas.setPointerCapture(e.pointerId);
          scheduleStudioRender();
        } else if (studio.state.crop.zoom > 1 || studio.state.crop.ratioId !== 'free') {
          studio.dragging = {
            mode: 'crop',
            startX: e.clientX,
            startY: e.clientY,
            origOffX: studio.state.crop.offsetX,
            origOffY: studio.state.crop.offsetY,
            rect,
          };
          canvas.setPointerCapture(e.pointerId);
        }
      });

      canvas.addEventListener('pointermove', (e) => {
        if (!studio.dragging) return;
        const d = studio.dragging;
        if (d.mode === 'text') {
          const dx = (e.clientX - d.startX) / d.rect.width;
          const dy = (e.clientY - d.startY) / d.rect.height;
          studio.state.text.x = Math.max(0.05, Math.min(0.95, d.origX + dx));
          studio.state.text.y = Math.max(0.05, Math.min(0.95, d.origY + dy));
          scheduleStudioRender();
        } else if (d.mode === 'effect') {
          studio.state.effect.x = Math.max(0, Math.min(1, (e.clientX - d.rect.left) / d.rect.width));
          studio.state.effect.y = Math.max(0, Math.min(1, (e.clientY - d.rect.top) / d.rect.height));
          scheduleStudioRender();
        } else if (d.mode === 'crop') {
          const dx = (e.clientX - d.startX) / d.rect.width;
          const dy = (e.clientY - d.startY) / d.rect.height;
          const sign = studio.state.crop.mirror ? 1 : -1;
          studio.state.crop.offsetX = d.origOffX + sign * dx * (1 / studio.state.crop.zoom);
          studio.state.crop.offsetY = d.origOffY - dy * (1 / studio.state.crop.zoom);
          scheduleStudioRender();
        }
      });

      const stopDrag = () => {
        studio.dragging = null;
      };
      canvas.addEventListener('pointerup', stopDrag);
      canvas.addEventListener('pointercancel', stopDrag);
    }

    renderLooksPanel();
    renderEffectsPanel();
    renderCropRatios();
    renderTextFontsAndColors();
  }

  function switchStudioTab(tab) {
    studio.activeTab = tab;
    document.querySelectorAll('#studio-tabs [data-studio-tab]').forEach((btn) => {
      const active = btn.dataset.studioTab === tab;
      btn.className = `studio-tab-btn relative py-2 flex flex-col items-center justify-center gap-0.5 border-b-2 transition-colors ${
        active
          ? 'border-[#2a4d14] text-[#2a4d14] font-semibold'
          : 'border-transparent text-neutral-500 hover:text-[#111111]'
      }`;
    });
    document.querySelectorAll('.studio-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== `studio-panel-${tab}`);
    });
    if (tab === 'makeup' && studio.sourceImg && !getCurrentFaceMask() && !studio.faceDetecting) {
      runFaceDetection(false);
    }
  }

  function getCurrentFaceMask() {
    if (!studio.currentPhotoId) return null;
    return studio.faceMasksByPhoto[studio.currentPhotoId] || null;
  }

  function setMakeupStatus(text, loading = false) {
    const el = document.getElementById('makeup-status-text');
    const btn = document.getElementById('makeup-detect-btn');
    if (el) el.textContent = text;
    if (btn) {
      btn.disabled = loading;
      btn.textContent = loading ? 'Đang quét...' : 'Quét mặt';
    }
  }

  async function runFaceDetection(force = false) {
    const lib = getStudioLib();
    if (!lib || !studio.sourceImg || !studio.currentPhotoId) return;
    const pid = studio.currentPhotoId;
    if (!force && studio.faceMasksByPhoto[pid]) {
      setMakeupStatus('Đã nhận diện khuôn mặt. Kéo thanh trượt để làm đẹp tự nhiên.', false);
      return;
    }
    if (studio.faceDetecting) return;

    studio.faceDetecting = true;
    setMakeupStatus('Đang tải mô hình nhận diện khuôn mặt (AI)...', true);
    try {
      const mask = await lib.detectFaceForMakeup(studio.sourceImg);
      if (studio.currentPhotoId !== pid) return;
      if (!mask) {
        studio.faceMasksByPhoto[pid] = null;
        setMakeupStatus('Chưa phát hiện khuôn mặt rõ ràng trong ảnh này. Hãy thử ảnh chân dung đủ sáng.', false);
        return;
      }
      studio.faceMasksByPhoto[pid] = mask;
      setMakeupStatus('Đã nhận diện khuôn mặt (da, mắt, môi, má). Kéo thanh trượt bên dưới để chỉnh!', false);
      scheduleStudioRender();
    } catch (err) {
      if (studio.currentPhotoId === pid) {
        setMakeupStatus('Không thể tải mô hình Makeup. Kiểm tra kết nối mạng và bấm Quét mặt lại.', false);
      }
    } finally {
      studio.faceDetecting = false;
      const btn = document.getElementById('makeup-detect-btn');
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Quét mặt';
      }
    }
  }

  function buildMakeupUI() {
    const lib = getStudioLib();
    const slidersEl = document.getElementById('studio-makeup-sliders');
    const lipsEl = document.getElementById('makeup-lip-colors');
    if (!lib) return;

    if (slidersEl) {
      slidersEl.innerHTML = lib.MAKEUP_CONTROLS.map(
        (ctrl) => `
        <div class="space-y-1">
          <div class="flex items-center justify-between text-[11px]">
            <span class="inline-flex items-center gap-1.5 text-neutral-700 font-medium">
              <span class="text-[#2a4d14]">${getEffectIconSvg(ctrl.icon)}</span>
              ${cfg.escapeHtml(ctrl.label)}
            </span>
            <span id="mval-${ctrl.key}" class="font-mono text-neutral-500">0</span>
          </div>
          <input
            id="minp-${ctrl.key}"
            type="range"
            min="${ctrl.min}"
            max="${ctrl.max}"
            step="${ctrl.step}"
            value="0"
            class="w-full accent-[#2a4d14]"
          />
        </div>
      `
      ).join('');

      lib.MAKEUP_CONTROLS.forEach((ctrl) => {
        document.getElementById(`minp-${ctrl.key}`)?.addEventListener('input', (e) => {
          const val = Number(e.target.value);
          studio.state.makeup[ctrl.key] = val;
          const v = document.getElementById(`mval-${ctrl.key}`);
          if (v) v.textContent = String(val);
          if (!getCurrentFaceMask() && !studio.faceDetecting && val > 0) {
            runFaceDetection(false);
          }
          updateStudioTabDots();
          scheduleStudioRender();
        });
      });
    }

    if (lipsEl) {
      renderMakeupLipColors();
    }
  }

  function renderMakeupLipColors() {
    const lib = getStudioLib();
    const lipsEl = document.getElementById('makeup-lip-colors');
    if (!lib || !lipsEl || !studio.state) return;

    lipsEl.innerHTML = lib.LIP_COLORS.map((c) => {
      const active = c.id === studio.state.makeup.lipColor;
      return `
        <button
          type="button"
          data-lip-color="${cfg.escapeHtml(c.id)}"
          title="${cfg.escapeHtml(c.label)}"
          style="background-color: ${c.id}"
          class="w-7 h-7 rounded-full border-2 transition-transform ${
            active ? 'border-[#2a4d14] scale-110 ring-2 ring-[#2a4d14]/30' : 'border-neutral-300'
          }"
        ></button>
      `;
    }).join('');

    lipsEl.querySelectorAll('[data-lip-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studio.state.makeup.lipColor = btn.dataset.lipColor;
        if ((studio.state.makeup.lipstick || 0) === 0) {
          studio.state.makeup.lipstick = 25;
          syncMakeupUI();
        } else {
          renderMakeupLipColors();
        }
        if (!getCurrentFaceMask() && !studio.faceDetecting) {
          runFaceDetection(false);
        }
        scheduleStudioRender();
      });
    });
  }

  function syncMakeupUI() {
    const lib = getStudioLib();
    if (!lib || !studio.state) return;
    lib.MAKEUP_CONTROLS.forEach((ctrl) => {
      const val = studio.state.makeup[ctrl.key] ?? 0;
      const inp = document.getElementById(`minp-${ctrl.key}`);
      const valEl = document.getElementById(`mval-${ctrl.key}`);
      if (inp) inp.value = String(val);
      if (valEl) valEl.textContent = String(val);
    });
    renderMakeupLipColors();
    updateStudioTabDots();
  }

  function updateCompareUI() {
    const btn = document.getElementById('studio-compare-btn');
    const badge = document.getElementById('studio-compare-badge');
    if (btn) {
      btn.className = studio.compareOriginal
        ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#2a4d14] bg-[#2a4d14] text-white text-[11px] sm:text-xs font-medium transition-colors'
        : 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:border-[#2a4d14] text-[#111111] text-[11px] sm:text-xs font-medium transition-colors';
    }
    badge?.classList.toggle('hidden', !studio.compareOriginal);
  }

  function renderLooksPanel() {
    const lib = getStudioLib();
    if (!lib || !studio.state) return;

    const grpEl = document.getElementById('studio-look-groups');
    if (grpEl) {
      grpEl.innerHTML = lib.LOOK_GROUPS.map((g) => {
        const active = g === studio.lookGroup;
        return `<button type="button" data-lgroup="${cfg.escapeHtml(g)}" class="shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-[11px] transition-colors ${
          active
            ? 'bg-[#2a4d14] text-white font-medium'
            : 'bg-white border border-neutral-200 text-neutral-700 hover:border-[#2a4d14] hover:text-[#2a4d14]'
        }">${cfg.escapeHtml(g)}</button>`;
      }).join('');
      grpEl.querySelectorAll('[data-lgroup]').forEach((btn) => {
        btn.addEventListener('click', () => {
          studio.lookGroup = btn.dataset.lgroup;
          renderLooksPanel();
          if (studio.currentPhotoId && studio.sourceImg) {
            generateLookThumbnailsForPhoto(studio.currentPhotoId, studio.sourceImg);
          }
        });
      });
    }

    const list =
      studio.lookGroup === 'Tất cả'
        ? lib.LOOKS
        : lib.LOOKS.filter((l) => l.id === 'original' || l.group === studio.lookGroup);

    const grid = document.getElementById('studio-looks-grid');
    const currentThumbs = getCurrentPhotoLookThumbs();
    if (grid) {
      grid.innerHTML = list
        .map((item) => {
          const active = item.id === studio.state.lookId;
          const isLut = Boolean(item.lut);
          const thumbSrc = currentThumbs[item.id] || '';
          return `
            <button
              type="button"
              data-look-id="${cfg.escapeHtml(item.id)}"
              class="w-[86px] shrink-0 lg:w-auto group rounded-lg overflow-hidden text-left border bg-white transition-all ${
                active
                  ? 'border-[#2a4d14] ring-1 ring-[#2a4d14]'
                  : 'border-neutral-200 hover:border-[#2a4d14]'
              }"
            >
              <div class="relative aspect-[4/3] bg-neutral-200 overflow-hidden">
                <img
                  data-look-thumb="${cfg.escapeHtml(item.id)}"
                  src="${thumbSrc}"
                  alt="${cfg.escapeHtml(item.name)}"
                  class="w-full h-full object-cover transition-opacity duration-300 ${thumbSrc ? '' : 'opacity-0'}"
                />
                ${
                  isLut
                    ? '<span class="absolute top-1 left-1 px-1 py-0.5 rounded bg-black/70 text-white text-[8px] font-mono tracking-wider leading-none">LUT</span>'
                    : ''
                }
                ${
                  active
                    ? '<span class="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#2a4d14] text-white flex items-center justify-center"><svg class="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg></span>'
                    : ''
                }
              </div>
              <div class="px-1.5 py-1.5">
                <span class="block text-[11px] leading-tight truncate ${active ? 'font-bold text-[#2a4d14]' : 'font-medium text-[#111111]'}">${cfg.escapeHtml(item.name)}</span>
              </div>
            </button>
          `;
        })
        .join('');

      grid.querySelectorAll('[data-look-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          studio.state.lookId = btn.dataset.lookId;
          studio.compareOriginal = false;
          updateCompareUI();
          renderLooksPanel();
          updateStudioTabDots();
          scheduleStudioRender();
        });
      });
    }

    const activeLook = lib.LOOKS.find((l) => l.id === studio.state.lookId);
    const noteEl = document.getElementById('studio-look-note');
    if (noteEl) noteEl.textContent = activeLook ? `${activeLook.name} — ${activeLook.note}` : '';
  }

  function buildColorSlidersDOM() {
    const lib = getStudioLib();
    const container = document.getElementById('studio-color-sliders');
    if (!lib || !container) return;

    container.innerHTML = lib.COLOR_CONTROLS.map(
      (ctrl) => `
      <div class="space-y-1">
        <div class="flex items-center justify-between text-[11px]">
          <span class="inline-flex items-center gap-1.5 text-neutral-700 font-medium">
            <span class="text-[#2a4d14]">${getColorIconSvg(ctrl.key)}</span>
            ${cfg.escapeHtml(ctrl.label)}
          </span>
          <span id="cval-${ctrl.key}" class="font-mono text-neutral-500">0</span>
        </div>
        <input
          id="cinp-${ctrl.key}"
          type="range"
          min="${ctrl.min}"
          max="${ctrl.max}"
          step="${ctrl.step}"
          value="0"
          class="w-full accent-[#2a4d14]"
        />
      </div>
    `
    ).join('');

    lib.COLOR_CONTROLS.forEach((ctrl) => {
      document.getElementById(`cinp-${ctrl.key}`)?.addEventListener('input', (e) => {
        const val = Number(e.target.value);
        studio.state.color[ctrl.key] = val;
        const valEl = document.getElementById(`cval-${ctrl.key}`);
        if (valEl) valEl.textContent = ctrl.key === 'exposure' ? val.toFixed(2) : String(val);
        updateStudioTabDots();
        scheduleStudioRender();
      });
    });
  }

  function syncColorSlidersUI() {
    const lib = getStudioLib();
    if (!lib || !studio.state) return;
    lib.COLOR_CONTROLS.forEach((ctrl) => {
      const val = studio.state.color[ctrl.key] ?? 0;
      const inp = document.getElementById(`cinp-${ctrl.key}`);
      const valEl = document.getElementById(`cval-${ctrl.key}`);
      if (inp) inp.value = String(val);
      if (valEl) valEl.textContent = ctrl.key === 'exposure' ? Number(val).toFixed(2) : String(val);
    });
    updateStudioTabDots();
  }

  function renderEffectsPanel() {
    const lib = getStudioLib();
    if (!lib || !studio.state) return;

    const grpEl = document.getElementById('studio-effect-groups');
    if (grpEl) {
      grpEl.innerHTML = lib.EFFECT_GROUPS.map((g) => {
        const active = g === studio.effectGroup;
        return `<button type="button" data-egroup="${cfg.escapeHtml(g)}" class="shrink-0 whitespace-nowrap px-2.5 py-1 rounded-md text-[11px] transition-colors ${
          active
            ? 'bg-[#2a4d14] text-white font-medium'
            : 'bg-white border border-neutral-200 text-neutral-700 hover:border-[#2a4d14] hover:text-[#2a4d14]'
        }">${cfg.escapeHtml(g)}</button>`;
      }).join('');
      grpEl.querySelectorAll('[data-egroup]').forEach((btn) => {
        btn.addEventListener('click', () => {
          studio.effectGroup = btn.dataset.egroup;
          renderEffectsPanel();
        });
      });
    }

    const activeEff = lib.EFFECT_PRESETS.find((e) => e.id === studio.state.effect.id);
    const slidersBox = document.getElementById('eff-sliders-box');
    const scaleWrap = document.getElementById('eff-scale-wrap');
    const effNameEl = document.getElementById('eff-active-name');
    if (slidersBox) slidersBox.classList.toggle('hidden', !activeEff || activeEff.id === 'none');
    if (scaleWrap) scaleWrap.classList.toggle('hidden', !activeEff?.spatial);
    if (effNameEl && activeEff) effNameEl.textContent = activeEff.name;

    const qNorm = cfg.slugify(studio.effectSearch);
    const list = lib.EFFECT_PRESETS.filter((e) => {
      if (e.id === 'none') return true;
      const inGroup = studio.effectGroup === 'Tất cả' || e.group === studio.effectGroup;
      if (!inGroup) return false;
      if (!qNorm) return true;
      return cfg.slugify(`${e.name} ${e.hint || ''} ${e.group}`).includes(qNorm);
    });

    const grid = document.getElementById('studio-effects-grid');
    if (grid) {
      grid.innerHTML = list
        .map((eff) => {
          const active = eff.id === studio.state.effect.id;
          return `
            <button
              type="button"
              data-eff-id="${cfg.escapeHtml(eff.id)}"
              class="p-2.5 rounded-lg text-left border transition-colors space-y-1 ${
                active
                  ? 'border-[#2a4d14] bg-[#f4f7f1] text-[#111111]'
                  : 'border-neutral-200 bg-white text-[#111111] hover:border-[#2a4d14]'
              }"
            >
              <div class="flex items-center gap-1.5 ${active ? 'text-[#2a4d14]' : 'text-neutral-700'}">
                ${getEffectIconSvg(eff.icon)}
                <span class="text-[11px] font-bold truncate">${cfg.escapeHtml(eff.name)}</span>
              </div>
              <span class="block text-[10px] italic text-neutral-500 line-clamp-1">${cfg.escapeHtml(eff.hint || '')}</span>
            </button>
          `;
        })
        .join('');

      grid.querySelectorAll('[data-eff-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          studio.state.effect.id = btn.dataset.effId;
          studio.compareOriginal = false;
          updateCompareUI();
          renderEffectsPanel();
          updateStudioTabDots();
          scheduleStudioRender();
        });
      });
    }
  }

  function renderCropRatios() {
    const lib = getStudioLib();
    const grid = document.getElementById('studio-ratios-grid');
    if (!lib || !grid || !studio.state) return;

    const boxDims = {
      free: 'w-5 h-4 border-dashed',
      '3:4': 'w-3.5 h-5',
      '1:1': 'w-4 h-4',
      '4:3': 'w-5 h-3.5',
      '9:16': 'w-3 h-5',
      '16:9': 'w-5 h-3',
    };

    grid.innerHTML = lib.ASPECT_RATIOS.map((r) => {
      const active = r.id === studio.state.crop.ratioId;
      return `
        <button
          type="button"
          data-ratio-id="${cfg.escapeHtml(r.id)}"
          class="py-2.5 px-2 rounded-lg text-xs border transition-colors flex flex-col items-center justify-center gap-1.5 ${
            active
              ? 'border-[#2a4d14] bg-[#2a4d14] text-white font-semibold'
              : 'border-neutral-200 bg-white text-[#111111] hover:border-[#2a4d14]'
          }"
        >
          <span class="block rounded-[2px] border-[1.5px] ${boxDims[r.id] || 'w-4 h-4'} ${active ? 'border-white' : 'border-neutral-500'}"></span>
          <span>${cfg.escapeHtml(r.label)}</span>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('[data-ratio-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        studio.state.crop.ratioId = btn.dataset.ratioId;
        studio.state.crop.offsetX = 0;
        studio.state.crop.offsetY = 0;
        renderCropRatios();
        updateStudioTabDots();
        scheduleStudioRender();
      });
    });
  }

  function syncCropUI() {
    if (!studio.state) return;
    renderCropRatios();
    const zoomInp = document.getElementById('crop-zoom');
    const zoomVal = document.getElementById('crop-zoom-val');
    if (zoomInp) zoomInp.value = String(studio.state.crop.zoom);
    if (zoomVal) zoomVal.textContent = `${studio.state.crop.zoom.toFixed(2)}x`;

    const strInp = document.getElementById('crop-straighten');
    const strVal = document.getElementById('crop-straighten-val');
    if (strInp) strInp.value = String(studio.state.crop.straighten || 0);
    if (strVal) strVal.textContent = `${Number(studio.state.crop.straighten || 0).toFixed(1)}°`;

    const setToggleBtn = (id, active, isIconOnly = false) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (isIconOnly) {
        el.className = active
          ? 'p-1.5 rounded-lg border border-[#2a4d14] bg-[#2a4d14] text-white transition-colors'
          : 'p-1.5 rounded-lg border border-neutral-200 bg-white hover:border-[#2a4d14] text-[#111111] transition-colors';
      } else {
        el.className = active
          ? 'flex-1 py-2 px-3 rounded-lg border border-[#2a4d14] bg-[#2a4d14] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors'
          : 'flex-1 py-2 px-3 rounded-lg bg-white border border-neutral-300 hover:border-[#2a4d14] text-[#111111] text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors';
      }
    };

    setToggleBtn('crop-mirror-btn', studio.state.crop.mirror, false);
    setToggleBtn('crop-grid-btn', studio.state.crop.showGrid, false);
    setToggleBtn('studio-top-grid-btn', studio.state.crop.showGrid, true);
    updateStudioTabDots();
  }

  function renderTextFontsAndColors() {
    const lib = getStudioLib();
    if (!lib || !studio.state) return;

    const fontsGrid = document.getElementById('studio-fonts-grid');
    if (fontsGrid) {
      fontsGrid.innerHTML = lib.TEXT_FONTS.map((f) => {
        const active = f.id === studio.state.text.font;
        return `
          <button
            type="button"
            data-tfont="${cfg.escapeHtml(f.id)}"
            style="font-family: ${f.family}"
            class="py-2 px-2 rounded-lg text-xs border transition-colors ${
              active
                ? 'border-[#2a4d14] bg-[#f4f7f1] text-[#2a4d14] font-semibold'
                : 'border-neutral-200 bg-white text-[#111111] hover:border-[#2a4d14]'
            }"
          >
            ${cfg.escapeHtml(f.label)}
          </button>
        `;
      }).join('');
      fontsGrid.querySelectorAll('[data-tfont]').forEach((btn) => {
        btn.addEventListener('click', () => {
          studio.state.text.font = btn.dataset.tfont;
          renderTextFontsAndColors();
          scheduleStudioRender();
        });
      });
    }

    const colorsRow = document.getElementById('studio-text-colors');
    if (colorsRow) {
      colorsRow.innerHTML = lib.TEXT_COLORS.map((c) => {
        const active = c.id === studio.state.text.color;
        return `
          <button
            type="button"
            data-tcolor="${cfg.escapeHtml(c.id)}"
            title="${cfg.escapeHtml(c.label)}"
            style="background-color: ${c.id}"
            class="w-7 h-7 rounded-full border-2 transition-transform ${
              active ? 'border-[#2a4d14] scale-110 ring-2 ring-[#2a4d14]/30' : 'border-neutral-300'
            }"
          ></button>
        `;
      }).join('');
      colorsRow.querySelectorAll('[data-tcolor]').forEach((btn) => {
        btn.addEventListener('click', () => {
          studio.state.text.color = btn.dataset.tcolor;
          const customInp = document.getElementById('studio-text-custom-color');
          if (customInp) customInp.value = btn.dataset.tcolor;
          renderTextFontsAndColors();
          scheduleStudioRender();
        });
      });
    }
  }

  function syncTextUI() {
    if (!studio.state) return;
    const t = studio.state.text;
    const txtInp = document.getElementById('studio-text-input');
    if (txtInp) txtInp.value = t.content;
    const sizeInp = document.getElementById('studio-text-size');
    const sizeVal = document.getElementById('text-size-val');
    if (sizeInp) sizeInp.value = String(t.size);
    if (sizeVal) sizeVal.textContent = `${t.size}%`;
    const opInp = document.getElementById('studio-text-opacity');
    const opVal = document.getElementById('text-opacity-val');
    if (opInp) opInp.value = String(t.opacity);
    if (opVal) opVal.textContent = `${t.opacity}%`;

    document.querySelectorAll('#studio-text-styles [data-tstyle]').forEach((btn) => {
      const active = btn.dataset.tstyle === t.style;
      btn.className = `flex-1 py-1.5 rounded-lg text-[11px] transition-colors ${
        active ? 'bg-[#2a4d14] text-white font-medium' : 'bg-white border border-neutral-300 text-neutral-700'
      }`;
    });
    document.querySelectorAll('#studio-text-aligns [data-talign]').forEach((btn) => {
      const active = btn.dataset.talign === t.align;
      btn.className = `flex-1 py-1.5 rounded-lg flex items-center justify-center transition-colors ${
        active ? 'bg-[#2a4d14] text-white' : 'bg-white border border-neutral-300 text-neutral-700'
      }`;
    });
    renderTextFontsAndColors();
    updateStudioTabDots();
  }

  function syncAllStudioInputs() {
    if (!studio.state) return;
    const ls = document.getElementById('studio-look-strength');
    const lsv = document.getElementById('studio-look-strength-val');
    if (ls) ls.value = String(studio.state.lookStrength);
    if (lsv) lsv.textContent = `${studio.state.lookStrength}%`;

    ['amount', 'scale', 'denoise', 'unsharp'].forEach((k) => {
      const inp = document.getElementById(`eff-${k}`);
      const valEl = document.getElementById(`eff-${k}-val`);
      if (inp) inp.value = String(studio.state.effect[k]);
      if (valEl) valEl.textContent = `${studio.state.effect[k]}%`;
    });

    renderLooksPanel();
    syncColorSlidersUI();
    syncMakeupUI();
    renderEffectsPanel();
    syncCropUI();
    syncTextUI();
  }

  function scheduleStudioRender() {
    if (!studio.sourceImg || studio.fallbackMode) return;
    commitCurrentPhotoEdit({ immediate: false, capturePreview: false });
    if (studio.isRendering) {
      studio.renderAgain = true;
      return;
    }
    if (studio.renderQueued) return;
    studio.renderQueued = true;
    requestAnimationFrame(async () => {
      studio.renderQueued = false;
      studio.isRendering = true;
      try {
        const canvas = document.getElementById('studio-canvas');
        const lib = getStudioLib();
        if (canvas && lib && studio.sourceImg) {
          await lib.renderPipeline(studio.sourceImg, studio.state, canvas, {
            maxEdge: 900,
            compareOriginal: studio.compareOriginal,
            includeGrid: true,
            forceHorizonGuide: studio.isAdjustingHorizon,
            faceMask: getCurrentFaceMask(),
          });
        }
      } catch (err) {
        console.warn('Studio render failed:', err);
      } finally {
        studio.isRendering = false;
        if (studio.renderAgain) {
          studio.renderAgain = false;
          scheduleStudioRender();
        }
      }
    });
  }

  function restoreStudioStateForPhoto(photo) {
    const lib = getStudioLib();
    if (!lib) return;
    const saved = photo ? getSavedEdit(photo.id) : null;
    studio.state = saved || lib.createDefaultState();
    studio.compareOriginal = false;
    updateCompareUI();
    syncAllStudioInputs();
  }

  function openVideoLightbox(index) {
    const visible = getVisiblePhotos();
    const item = visible[index];
    if (!item || !isVideoItem(item)) return;

    state.lightboxIndex = index;
    const vlb = document.getElementById('video-lightbox');
    const iframe = document.getElementById('vlb-iframe');
    if (!vlb || !iframe) return;

    iframe.src = getDriveVideoPreviewUrl(item.id);
    updateVideoLightboxMeta();
    vlb.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeVideoLightbox() {
    const vlb = document.getElementById('video-lightbox');
    const iframe = document.getElementById('vlb-iframe');
    if (iframe) iframe.src = ''; // Stop playback & audio immediately
    vlb?.classList.add('hidden');
    document.body.style.overflow = '';
    state.lightboxIndex = -1;
  }

  function updateVideoLightboxMeta() {
    const visible = getVisiblePhotos();
    const item = visible[state.lightboxIndex];
    if (!item) return;

    const counterEl = document.getElementById('vlb-counter');
    const nameEl = document.getElementById('vlb-filename');
    const dlBtn = document.getElementById('vlb-download-btn');
    const dlLabel = document.getElementById('vlb-download-label');
    const favIcon = document.getElementById('vlb-fav-icon');
    const favBtn = document.getElementById('vlb-fav-btn');

    const sizeStr = formatFileSize(item.size);
    if (counterEl) counterEl.textContent = `${state.lightboxIndex + 1} / ${visible.length}`;
    if (nameEl) nameEl.textContent = sizeStr ? `${item.name} (${sizeStr})` : item.name;
    if (dlBtn) dlBtn.href = getDriveVideoDownloadUrl(item.id);
    if (dlLabel) dlLabel.textContent = sizeStr ? `Tải (${sizeStr})` : 'Tải video';

    const isFav = state.favorites.has(String(item.id));
    if (favIcon && favBtn) {
      favIcon.setAttribute('fill', isFav ? 'currentColor' : 'none');
      favBtn.className = isFav
        ? 'p-1.5 rounded-lg border border-[#2a4d14] bg-[#2a4d14] text-white transition-colors'
        : 'p-1.5 rounded-lg border border-neutral-200 bg-white hover:border-[#2a4d14] text-[#111111] transition-colors';
    }
  }

  function stepVideoLightbox(delta) {
    const visible = getVisiblePhotos();
    if (visible.length <= 1) return;
    const nextIdx = (state.lightboxIndex + delta + visible.length) % visible.length;
    const nextItem = visible[nextIdx];
    if (isVideoItem(nextItem)) {
      openVideoLightbox(nextIdx);
    } else {
      closeVideoLightbox();
      openLightbox(nextIdx);
    }
  }

  function openLightbox(index) {
    const visible = getVisiblePhotos();
    const photo = visible[index];
    if (!photo) return;
    if (isVideoItem(photo)) {
      openVideoLightbox(index);
      return;
    }

    state.lightboxIndex = index;
    restoreStudioStateForPhoto(photo);

    const lb = document.getElementById('gallery-lightbox');
    if (!lb) return;
    lb.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    loadPhotoIntoStudio();
  }

  function closeLightbox() {
    // Save current edits & capture live preview thumbnail before clearing Studio buffers
    commitCurrentPhotoEdit({ immediate: true, capturePreview: true });

    document.getElementById('gallery-lightbox')?.classList.add('hidden');
    document.getElementById('studio-save-menu')?.classList.add('hidden');
    document.body.style.overflow = '';
    state.lightboxIndex = -1;
    studio.loadToken++;
    studio.thumbGenToken++;
    studio.currentPhotoId = '';
    if (studio.sourceObjectUrl) {
      URL.revokeObjectURL(studio.sourceObjectUrl);
      studio.sourceObjectUrl = '';
    }
    if (studio.fullResObjectUrl) {
      URL.revokeObjectURL(studio.fullResObjectUrl);
      studio.fullResObjectUrl = '';
    }
    studio.sourceImg = null;
    studio.fullResImg = null;
  }

  function stepLightbox(delta) {
    const visible = getVisiblePhotos();
    if (visible.length <= 1) return;
    // Preserve current photo's edits & refresh its album preview before moving to next/prev item
    commitCurrentPhotoEdit({ immediate: true, capturePreview: true });

    const nextIdx = (state.lightboxIndex + delta + visible.length) % visible.length;
    const nextItem = visible[nextIdx];
    if (isVideoItem(nextItem)) {
      closeLightbox();
      openVideoLightbox(nextIdx);
      return;
    }
    state.lightboxIndex = nextIdx;
    restoreStudioStateForPhoto(nextItem);
    loadPhotoIntoStudio();
  }

  function updateStudioHeaderMeta() {
    const visible = getVisiblePhotos();
    const photo = visible[state.lightboxIndex];
    if (!photo) return;

    const counterEl = document.getElementById('lb-counter');
    const nameEl = document.getElementById('lb-filename');
    const favIcon = document.getElementById('lb-fav-icon');
    const favBtn = document.getElementById('lb-fav-btn');
    const origLink = document.getElementById('lb-download-original-link');

    if (counterEl) counterEl.textContent = `${state.lightboxIndex + 1} / ${visible.length}`;
    if (nameEl) nameEl.textContent = photo.name;
    if (origLink) origLink.href = cfg.getDriveImageUrl(photo.id, 's0', 'album');

    const isFav = state.favorites.has(String(photo.id));
    if (favIcon && favBtn) {
      favIcon.setAttribute('fill', isFav ? 'currentColor' : 'none');
      favBtn.className = isFav
        ? 'p-1.5 rounded-lg border border-[#2a4d14] bg-[#2a4d14] text-white transition-colors'
        : 'p-1.5 rounded-lg border border-neutral-200 bg-white hover:border-[#2a4d14] text-[#111111] transition-colors';
    }
  }

  async function loadPhotoIntoStudio() {
    const visible = getVisiblePhotos();
    if (!visible.length) {
      closeLightbox();
      return;
    }
    if (state.lightboxIndex >= visible.length) {
      state.lightboxIndex = visible.length - 1;
    }

    const photo = visible[state.lightboxIndex];
    studio.currentPhotoId = String(photo.id);
    updateStudioHeaderMeta();
    renderLooksPanel();

    const myToken = ++studio.loadToken;
    const loadingEl = document.getElementById('studio-loading');
    const canvasEl = document.getElementById('studio-canvas');
    const fallbackImgEl = document.getElementById('lb-image');

    loadingEl?.classList.remove('hidden');
    studio.fallbackMode = false;
    fallbackImgEl?.classList.add('hidden');
    canvasEl?.classList.remove('hidden');

    if (studio.sourceObjectUrl) {
      URL.revokeObjectURL(studio.sourceObjectUrl);
      studio.sourceObjectUrl = '';
    }
    if (studio.fullResObjectUrl) {
      URL.revokeObjectURL(studio.fullResObjectUrl);
      studio.fullResObjectUrl = '';
    }
    studio.sourceImg = null;
    studio.fullResImg = null;

    const photoUrl = cfg.getDriveImageUrl(photo.id, 'w1600', 'album');
    try {
      const resp = await fetch(photoUrl, { mode: 'cors' });
      if (!resp.ok) throw new Error('CORS fetch failed');
      const blob = await resp.blob();
      if (myToken !== studio.loadToken) return;

      const objUrl = URL.createObjectURL(blob);
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = objUrl;
      });

      if (myToken !== studio.loadToken) {
        URL.revokeObjectURL(objUrl);
        return;
      }

      studio.sourceObjectUrl = objUrl;
      studio.sourceImg = img;
      loadingEl?.classList.add('hidden');
      setMakeupStatus(
        getCurrentFaceMask()
          ? 'Đã nhận diện khuôn mặt. Kéo thanh trượt bên dưới để làm đẹp!'
          : 'Nhấn Quét mặt để làm mịn da, xóa mụn, mắt sáng & son môi.',
        false
      );
      scheduleStudioRender();
      generateLookThumbnailsForPhoto(String(photo.id), img);
      const studioLib = getStudioLib();
      const needsFaceForSavedMakeup =
        studioLib && studio.state && studioLib.hasActiveMakeup(studio.state.makeup);
      if ((studio.activeTab === 'makeup' || needsFaceForSavedMakeup) && !getCurrentFaceMask()) {
        runFaceDetection(false);
      }
    } catch (err) {
      if (myToken !== studio.loadToken) return;
      console.warn('Studio CORS load fallback:', err);
      studio.fallbackMode = true;
      loadingEl?.classList.add('hidden');
      canvasEl?.classList.add('hidden');
      if (fallbackImgEl) {
        fallbackImgEl.src = photoUrl;
        fallbackImgEl.alt = photo.name;
        fallbackImgEl.classList.remove('hidden');
      }
      cfg.showToast('Ảnh này đang hiển thị ở chế độ xem cơ bản do giới hạn tải chéo.', 'info', 3500);
    }
  }

  async function loadFullResForExport(photo) {
    if (studio.fullResImg) return studio.fullResImg;
    const origUrl = cfg.getDriveImageUrl(photo.id, 's0', 'album');
    try {
      const resp = await fetch(origUrl, { mode: 'cors' });
      if (!resp.ok) throw new Error('Failed to fetch original =s0');
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode original =s0'));
        el.src = objUrl;
      });
      studio.fullResObjectUrl = objUrl;
      studio.fullResImg = img;
      return img;
    } catch (err) {
      return studio.sourceImg;
    }
  }

  async function handleStudioExport(mode = 'social2048') {
    const visible = getVisiblePhotos();
    const photo = visible[state.lightboxIndex];
    if (!photo) return;

    const lib = getStudioLib();
    if (studio.fallbackMode || !studio.sourceImg || !lib) {
      downloadSinglePhoto(photo);
      return;
    }

    const btn = document.getElementById('lb-download-filtered-btn');
    const label = document.getElementById('lb-download-label');
    if (btn) btn.disabled = true;
    if (label) label.textContent = mode === 'original' ? 'Đang tải gốc...' : 'Đang xuất 2048px...';

    try {
      const base = (photo.name || `gowithsu-${photo.id}`).replace(/\.[^/.]+$/, '');
      const lookTag = studio.state.lookId !== 'original' ? `-${studio.state.lookId}` : '';

      // If Original mode and NO edits applied, download raw untouched original =s0 directly
      if (mode === 'original' && !lib.hasAnyEdit(studio.state)) {
        const origUrl = cfg.getDriveImageUrl(photo.id, 's0', 'album');
        const resp = await fetch(origUrl, { mode: 'cors' });
        if (!resp.ok) throw new Error('Không thể tải file gốc từ Google Drive.');
        const rawBlob = await resp.blob();
        const filename = `${base}-original.jpg`;
        const outcome = await saveImageForDevice(rawBlob, filename);
        if (outcome === 'downloaded') {
          cfg.showToast('Đã lưu ảnh Original (kích thước gốc)!', 'success', 3200);
        } else if (outcome === 'shared') {
          cfg.showToast('Chọn "Lưu hình ảnh" để lưu vào ứng dụng Ảnh!', 'success', 3200);
        }
        return;
      }

      // Fetch full-resolution =s0 so both Original and 2048px use full native detail
      const exportSource = await loadFullResForExport(photo);
      const { blob, width, height } = await lib.exportEditedBlob(exportSource, studio.state, {
        mode,
        quality: mode === 'original' ? 0.95 : 0.92,
        faceMask: getCurrentFaceMask(),
      });

      const sizeTag = mode === 'original' ? 'original' : 'mxh-2048px';
      const filename = `${base}${lookTag}-${sizeTag}.jpg`;
      const outcome = await saveImageForDevice(blob, filename);

      if (outcome === 'downloaded') {
        cfg.showToast(
          mode === 'original'
            ? `Đã lưu ảnh Original (${width}×${height}px)!`
            : `Đã lưu ảnh chuẩn MXH (${width}×${height}px)!`,
          'success',
          3400
        );
      } else if (outcome === 'shared') {
        cfg.showToast('Đã mở bảng lưu vào ứng dụng Ảnh!', 'success', 3000);
      }
    } catch (err) {
      cfg.showToast(err.message || 'Xuất ảnh thất bại.', 'error');
    } finally {
      if (btn) btn.disabled = false;
      if (label) label.textContent = 'Lưu';
    }
  }

  let pendingIosSave = null; // { blob, file, filename, previewUrl }

  function isIOSDevice() {
    const ua = navigator.userAgent || '';
    return /iP(hone|ad|od)/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function closeIosSaveModal() {
    document.getElementById('ios-save-modal')?.classList.add('hidden');
    if (pendingIosSave?.previewUrl) {
      URL.revokeObjectURL(pendingIosSave.previewUrl);
    }
    pendingIosSave = null;
  }

  function bindIosSaveModalEvents() {
    const modal = document.getElementById('ios-save-modal');
    if (!modal || modal.dataset.bound === 'true') return;
    modal.dataset.bound = 'true';

    document.getElementById('ios-save-close-btn')?.addEventListener('click', closeIosSaveModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeIosSaveModal();
    });

    document.getElementById('ios-save-share-btn')?.addEventListener('click', async () => {
      if (!pendingIosSave) return;
      const { file, blob, filename } = pendingIosSave;
      if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        try {
          await navigator.share({ files: [file], title: filename });
          closeIosSaveModal();
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      saveBlobFile(blob, filename);
      closeIosSaveModal();
      cfg.showToast('Đã tải ảnh vào ứng dụng Tệp (Downloads).', 'info', 3000);
    });

    document.getElementById('ios-save-files-btn')?.addEventListener('click', () => {
      if (!pendingIosSave) return;
      const { blob, filename } = pendingIosSave;
      saveBlobFile(blob, filename);
      closeIosSaveModal();
      cfg.showToast('Đã tải ảnh vào ứng dụng Tệp (Downloads).', 'success', 3000);
    });
  }

  function openIosSaveModal(blob, file, filename) {
    bindIosSaveModalEvents();
    if (pendingIosSave?.previewUrl) {
      URL.revokeObjectURL(pendingIosSave.previewUrl);
    }
    const previewUrl = URL.createObjectURL(blob);
    pendingIosSave = { blob, file, filename, previewUrl };

    const imgEl = document.getElementById('ios-save-preview');
    const nameEl = document.getElementById('ios-save-filename');
    const shareBtn = document.getElementById('ios-save-share-btn');
    if (imgEl) imgEl.src = previewUrl;
    if (nameEl) nameEl.textContent = filename;
    if (shareBtn) {
      const canShareFile =
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [file] }));
      shareBtn.classList.toggle('hidden', !canShareFile);
    }
    document.getElementById('ios-save-modal')?.classList.remove('hidden');
  }

  /**
   * Smart device-aware image saving:
   * - On iPhone/iPad (iOS): opens native iOS Share Sheet ("Lưu hình ảnh" -> Photos app),
   *   with an instant Ready-to-Save modal fallback if async export exceeded Safari's gesture timer.
   * - On Android / Desktop: downloads directly as a file.
   */
  async function saveImageForDevice(blob, filename) {
    if (!isIOSDevice()) {
      saveBlobFile(blob, filename);
      return 'downloaded';
    }

    const mime = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
    let file = null;
    try {
      file = new File([blob], filename, { type: mime });
    } catch (err) {
      file = null;
    }

    const canNativeShare =
      file &&
      typeof navigator.share === 'function' &&
      (!navigator.canShare || navigator.canShare({ files: [file] }));

    if (canNativeShare) {
      try {
        await navigator.share({ files: [file], title: filename });
        return 'shared';
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return 'cancelled';
        }
        // Safari expired transient user activation while fetching/rendering -> show 1-tap iOS Photos modal
        openIosSaveModal(blob, file, filename);
        return 'modal';
      }
    }

    // Older iOS without File share: still show long-press preview + Files fallback
    openIosSaveModal(blob, file, filename);
    return 'modal';
  }

  function saveBlobFile(blob, filename) {
    if (typeof window.saveAs === 'function') {
      window.saveAs(blob, filename);
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  /* =========================================================================
     SMART PHOTO DOWNLOAD (PER-PHOTO SAVED EDITS + ORIGINAL + BATCH JSZIP)
     ========================================================================= */
  function buildDownloadFilename(photo, savedEdit) {
    const base = (photo.name || `photo-${photo.id}`).replace(/\.[^/.]+$/, '');
    if (savedEdit) {
      const lookTag =
        savedEdit.lookId && savedEdit.lookId !== 'original'
          ? `-${savedEdit.lookId}`
          : '-edited';
      return `${base}${lookTag}.jpg`;
    }
    return `${base}.jpg`;
  }

  async function fetchImageForExport(photoId) {
    const urls = [
      cfg.getDriveImageUrl(photoId, 's0', 'album'),
      cfg.getDriveImageUrl(photoId, 'w1600', 'album'),
    ];
    let lastErr = null;
    for (const url of urls) {
      try {
        const resp = await fetch(url, { mode: 'cors' });
        if (!resp.ok) throw new Error('Fetch failed');
        const rawBlob = await resp.blob();
        const objectUrl = URL.createObjectURL(rawBlob);
        try {
          const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('Không thể giải mã hình ảnh.'));
            el.src = objectUrl;
          });
          return { img, objectUrl };
        } catch (decodeErr) {
          URL.revokeObjectURL(objectUrl);
          throw decodeErr;
        }
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Không thể tải dữ liệu ảnh.');
  }

  /**
   * Render photo with its saved non-destructive Studio recipe (if edited) or return raw original Blob
   */
  async function renderPhotoBlob(photo, savedEdit = null, options = {}) {
    const { mode = 'original', quality = 0.92 } = options;
    const lib = getStudioLib();

    if (!savedEdit || !lib || !lib.hasAnyEdit(savedEdit)) {
      const targetUrl = cfg.getDriveImageUrl(photo.id, 's0', 'album');
      const resp = await fetch(targetUrl, { mode: 'cors' });
      if (!resp.ok) throw new Error('Không thể tải dữ liệu ảnh gốc.');
      return resp.blob();
    }

    const pid = String(photo.id);
    const { img, objectUrl } = await fetchImageForExport(pid);
    try {
      let faceMask = studio.faceMasksByPhoto[pid] || null;
      if (!faceMask && lib.hasActiveMakeup(savedEdit.makeup)) {
        try {
          faceMask = await lib.detectFaceForMakeup(img);
          if (faceMask) studio.faceMasksByPhoto[pid] = faceMask;
        } catch (err) {
          faceMask = null;
        }
      }
      const { blob } = await lib.exportEditedBlob(img, savedEdit, {
        mode,
        quality,
        faceMask,
      });
      return blob;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function downloadSinglePhoto(photo) {
    if (isVideoItem(photo)) {
      const sizeStr = formatFileSize(photo.size);
      cfg.showToast(
        `Đang mở tải video gốc${sizeStr ? ` (${sizeStr})` : ''} từ Google Drive...`,
        'info',
        3000
      );
      window.open(getDriveVideoDownloadUrl(photo.id), '_blank', 'noopener,noreferrer');
      return;
    }

    const savedEdit = hasSavedEdit(photo.id) ? getSavedEdit(photo.id) : null;
    const filename = buildDownloadFilename(photo, savedEdit);
    cfg.showToast(
      savedEdit ? 'Đang xuất ảnh đã chỉnh màu...' : 'Đang chuẩn bị tải ảnh gốc...',
      'info',
      2500
    );

    try {
      const blob = await renderPhotoBlob(photo, savedEdit, { mode: 'original', quality: 0.94 });
      const outcome = await saveImageForDevice(blob, filename);
      if (outcome === 'downloaded') {
        cfg.showToast(
          savedEdit ? 'Đã tải ảnh đã chỉnh màu về máy!' : 'Đã tải ảnh về máy!',
          'success',
          2800
        );
      } else if (outcome === 'shared') {
        cfg.showToast('Chọn "Lưu hình ảnh" để lưu vào ứng dụng Ảnh!', 'success', 3000);
      }
    } catch (err) {
      console.warn('Direct/Canvas download blocked, opening original Drive URL:', err);
      cfg.showToast(
        'Trình duyệt giới hạn tải trực tiếp ảnh này — đang mở ảnh gốc trong tab mới để bạn lưu.',
        'info',
        4000
      );
      window.open(cfg.getDriveImageUrl(photo.id, 's0', 'album'), '_blank', 'noopener,noreferrer');
    }
  }

  async function handleBatchZipDownload() {
    if (state.isZipping || !state.photos.length) return;
    if (typeof window.JSZip === 'undefined' || typeof window.saveAs === 'undefined') {
      cfg.showToast('Thư viện nén ZIP đang tải, bạn vui lòng thử lại sau vài giây.', 'info');
      return;
    }

    const scopedPhotos = getFaceFilteredPhotos().filter((p) => !isVideoItem(p));
    const favPhotos = scopedPhotos.filter((p) => state.favorites.has(String(p.id)));
    const targets = favPhotos.length > 0 ? favPhotos : scopedPhotos;
    if (!targets.length) {
      cfg.showToast('Chức năng nén ZIP chỉ áp dụng cho ảnh (video tải riêng từng clip).', 'info', 3500);
      return;
    }

    if (favPhotos.length === 0 && targets.length > 30) {
      const proceed = window.confirm(
        `Bạn chưa chọn ảnh yêu thích nên hệ thống sẽ nén toàn bộ ${targets.length} ảnh. Quá trình có thể mất ít phút. Bạn có muốn tiếp tục không?`
      );
      if (!proceed) return;
    }

    state.isZipping = true;
    updateCounters();

    const modal = document.getElementById('zip-progress-modal');
    const progressText = document.getElementById('zip-progress-text');
    const progressBar = document.getElementById('zip-progress-bar');
    modal?.classList.remove('hidden');

    const zip = new window.JSZip();
    const usedNames = new Set();
    let successCount = 0;
    let editedSuccessCount = 0;
    let failCount = 0;

    try {
      for (let i = 0; i < targets.length; i++) {
        const photo = targets[i];
        const savedEdit = hasSavedEdit(photo.id) ? getSavedEdit(photo.id) : null;
        const pct = Math.round(((i + 0.5) / targets.length) * 85);
        if (progressText) {
          progressText.textContent = savedEdit
            ? `Đang áp chỉnh sửa ảnh ${i + 1} / ${targets.length}...`
            : `Đang tải ảnh gốc ${i + 1} / ${targets.length}...`;
        }
        if (progressBar) progressBar.style.width = `${pct}%`;

        try {
          const blob = await renderPhotoBlob(photo, savedEdit, { mode: 'original', quality: 0.92 });
          let fname = buildDownloadFilename(photo, savedEdit);
          if (usedNames.has(fname)) {
            const stem = fname.replace(/\.jpg$/i, '');
            fname = `${stem}-${i + 1}.jpg`;
          }
          usedNames.add(fname);
          zip.file(fname, blob);
          successCount++;
          if (savedEdit) editedSuccessCount++;
        } catch (err) {
          console.warn(`Failed to add photo ${photo.id} to ZIP:`, err);
          failCount++;
        }
      }

      if (successCount === 0) {
        throw new Error('Không thể tải dữ liệu ảnh để nén ZIP. Vui lòng thử tải từng ảnh.');
      }

      if (progressText) progressText.textContent = 'Đang nén file .ZIP...';
      if (progressBar) progressBar.style.width = '92%';

      const zipBlob = await zip.generateAsync({ type: 'blob' }, (meta) => {
        if (progressBar) {
          progressBar.style.width = `${92 + Math.round(meta.percent * 0.08)}%`;
        }
      });

      const albumSlug = cfg.slugify(state.currentAlbum?.album_name || 'gowithsu-album');
      const zipName = `${albumSlug}${editedSuccessCount > 0 ? '-edited' : '-original'}.zip`;
      window.saveAs(zipBlob, zipName);

      const editedNote = editedSuccessCount > 0 ? ` (gồm ${editedSuccessCount} ảnh đã chỉnh)` : '';
      cfg.showToast(
        failCount > 0
          ? `Đã tải file ZIP gồm ${successCount} ảnh${editedNote} (${failCount} ảnh bỏ qua do lỗi mạng).`
          : `Đã nén và tải xuống ${successCount} ảnh${editedNote} thành công!`,
        'success',
        4500
      );
    } catch (err) {
      cfg.showToast(err.message || 'Nén file ZIP thất bại.', 'error');
    } finally {
      state.isZipping = false;
      updateCounters();
      modal?.classList.add('hidden');
      if (progressBar) progressBar.style.width = '0%';
    }
  }
})();

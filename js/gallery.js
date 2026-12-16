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

  const state = {
    config: {},
    albums: [],
    albumSearch: '',
    pendingAlbum: null,
    currentAlbum: null,
    photos: [], // normalized array of { id, name }
    favorites: new Set(),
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
    pinInputs = Array.from(document.querySelectorAll('#pin-inputs-wrapper .pin-input'));
    bindEvents();
    renderFilterBars();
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
    document.getElementById('nav-zalo-btn')?.addEventListener('click', () => {
      cfg.openZaloConsultation({
        phone: state.config.zalo_phone,
        oaLink: state.config.zalo_oa_link,
        message: 'Chào admin, mình muốn hỏi mã PIN xem ảnh chuyến đi hoặc tư vấn tour sắp tới!',
      });
    });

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
      document.getElementById('viewer-screen')?.classList.add('hidden');
      document.getElementById('albums-screen')?.classList.remove('hidden');
      state.currentAlbum = null;
      state.photos = [];
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.getElementById('view-all-btn')?.addEventListener('click', () => {
      state.viewMode = 'all';
      updateViewModeButtons();
      renderPhotosGrid();
    });

    document.getElementById('view-fav-btn')?.addEventListener('click', () => {
      state.viewMode = 'fav';
      updateViewModeButtons();
      renderPhotosGrid();
    });

    document.getElementById('download-zip-btn')?.addEventListener('click', handleBatchZipDownload);

    // Lightbox controls
    document.getElementById('lb-close-btn')?.addEventListener('click', closeLightbox);
    document.getElementById('lb-prev-btn')?.addEventListener('click', () => stepLightbox(-1));
    document.getElementById('lb-next-btn')?.addEventListener('click', () => stepLightbox(1));
    document.getElementById('lb-fav-btn')?.addEventListener('click', () => {
      const visible = getVisiblePhotos();
      const photo = visible[state.lightboxIndex];
      if (!photo) return;
      toggleFavorite(photo.id);
      updateLightboxUI();
    });
    document.getElementById('lb-download-filtered-btn')?.addEventListener('click', () => {
      const visible = getVisiblePhotos();
      const photo = visible[state.lightboxIndex];
      if (!photo) return;
      downloadSinglePhoto(photo);
    });

    const lbStage = document.getElementById('lb-stage');
    if (lbStage) {
      lbStage.addEventListener('click', (e) => {
        if (e.target === lbStage) closeLightbox();
      });
      lbStage.addEventListener(
        'touchstart',
        (e) => {
          touchStartX = e.changedTouches[0].screenX;
        },
        { passive: true }
      );
      lbStage.addEventListener(
        'touchend',
        (e) => {
          const diff = e.changedTouches[0].screenX - touchStartX;
          if (Math.abs(diff) > 50) {
            stepLightbox(diff > 0 ? -1 : 1);
          }
        },
        { passive: true }
      );
    }

    document.addEventListener('keydown', (e) => {
      const pinModal = document.getElementById('pin-modal');
      if (pinModal && !pinModal.classList.contains('hidden') && e.key === 'Escape') {
        closePinModal();
        return;
      }
      const lb = document.getElementById('gallery-lightbox');
      if (!lb || lb.classList.contains('hidden')) return;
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
            return id ? { id, name: `photo-${idx + 1}.jpg` } : null;
          }
          const id = cfg.extractDriveFileId(item.id || item.file_id || item.fileId || '');
          if (!id) return null;
          return {
            id,
            name: item.name || item.file_name || item.fileName || `photo-${idx + 1}.jpg`,
          };
        })
        .filter(Boolean);

      const unlockedAlbum = {
        ...state.pendingAlbum,
        ...(result?.album || {}),
      };

      closePinModal();
      openAlbumViewer(unlockedAlbum, normalizedPhotos);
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

  function openAlbumViewer(album, photos) {
    state.currentAlbum = album;
    state.photos = photos;
    state.viewMode = 'all';
    state.activeFilterId = 'original';
    loadFavorites(album.album_id);

    document.getElementById('albums-screen')?.classList.add('hidden');
    document.getElementById('viewer-screen')?.classList.remove('hidden');

    const titleEl = document.getElementById('viewer-album-title');
    const metaEl = document.getElementById('viewer-album-meta');
    if (titleEl) titleEl.textContent = album.album_name;
    if (metaEl) {
      metaEl.textContent = `Ngày đi: ${cfg.formatDateVN(album.trip_date)} • ${photos.length} ảnh`;
    }

    updateViewModeButtons();
    updateCounters();
    renderFilterBars();
    renderPhotosGrid();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function getActiveFilter() {
    return cfg.PHOTO_FILTERS.find((f) => f.id === state.activeFilterId) || cfg.PHOTO_FILTERS[0];
  }

  function getVisiblePhotos() {
    if (state.viewMode === 'fav') {
      return state.photos.filter((p) => state.favorites.has(String(p.id)));
    }
    return state.photos;
  }

  function updateCounters() {
    const allEl = document.getElementById('count-all-photos');
    const favEl = document.getElementById('count-fav-photos');
    const zipLabel = document.getElementById('download-zip-label');
    const zipBtn = document.getElementById('download-zip-btn');

    const total = state.photos.length;
    const favCount = state.photos.filter((p) => state.favorites.has(String(p.id))).length;

    if (allEl) allEl.textContent = String(total);
    if (favEl) favEl.textContent = String(favCount);

    if (zipLabel) {
      zipLabel.textContent =
        favCount > 0
          ? `Tải ${favCount} ảnh yêu thích (.ZIP)`
          : `Tải tất cả (${total}) ảnh (.ZIP)`;
    }
    if (zipBtn) {
      zipBtn.disabled = total === 0 || state.isZipping;
    }
  }

  function updateViewModeButtons() {
    const allBtn = document.getElementById('view-all-btn');
    const favBtn = document.getElementById('view-fav-btn');
    if (!allBtn || !favBtn) return;

    if (state.viewMode === 'all') {
      allBtn.className = 'px-3 py-1.5 rounded-md bg-white text-[#2a4d14] shadow-sm transition-all';
      favBtn.className = 'px-3 py-1.5 rounded-md text-neutral-600 hover:text-[#111111] transition-all inline-flex items-center gap-1';
    } else {
      favBtn.className = 'px-3 py-1.5 rounded-md bg-white text-[#2a4d14] shadow-sm transition-all inline-flex items-center gap-1';
      allBtn.className = 'px-3 py-1.5 rounded-md text-neutral-600 hover:text-[#111111] transition-all';
    }
  }

  function renderFilterBars() {
    const mainBar = document.getElementById('color-filter-bar');
    const lbBar = document.getElementById('lb-filter-bar');

    const buildPills = (darkTheme) =>
      cfg.PHOTO_FILTERS.map((f) => {
        const active = f.id === state.activeFilterId;
        const cls = darkTheme
          ? active
            ? 'bg-[#2a4d14] text-white'
            : 'bg-white/10 text-neutral-200 hover:bg-white/20'
          : active
            ? 'bg-[#2a4d14] text-white'
            : 'bg-white text-neutral-700 border border-neutral-200 hover:border-[#2a4d14] hover:text-[#2a4d14]';

        return `
          <button
            type="button"
            data-filter-id="${f.id}"
            class="px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${cls}"
          >
            ${cfg.escapeHtml(f.label)}
          </button>
        `;
      }).join('');

    if (mainBar) {
      mainBar.innerHTML = buildPills(false);
      mainBar.querySelectorAll('button[data-filter-id]').forEach((btn) => {
        btn.addEventListener('click', () => setActiveFilter(btn.dataset.filterId));
      });
    }

    if (lbBar) {
      lbBar.innerHTML = buildPills(true);
      lbBar.querySelectorAll('button[data-filter-id]').forEach((btn) => {
        btn.addEventListener('click', () => setActiveFilter(btn.dataset.filterId));
      });
    }
  }

  function setActiveFilter(filterId) {
    state.activeFilterId = filterId;
    renderFilterBars();
    const filter = getActiveFilter();

    document.querySelectorAll('.photo-filter-target').forEach((img) => {
      cfg.PHOTO_FILTERS.forEach((f) => img.classList.remove(f.cssClass));
      img.classList.add(filter.cssClass);
    });

    const lbDownloadLabel = document.getElementById('lb-download-label');
    if (lbDownloadLabel) {
      lbDownloadLabel.textContent =
        filter.id === 'original' ? 'Tải ảnh gốc' : `Tải màu ${filter.label}`;
    }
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
      } else {
        if (emptyTitle) emptyTitle.textContent = 'Thư mục Drive chưa có ảnh nào';
        if (emptyDesc) emptyDesc.textContent = 'Đội ngũ đang tải ảnh lên thư mục Google Drive của đoàn. Bạn vui lòng quay lại sau nhé!';
      }
      return;
    }

    emptyEl?.classList.add('hidden');

    grid.innerHTML = visible
      .map((photo, idx) => {
        const thumbUrl = cfg.getDriveImageUrl(photo.id, 'w600', 'album');
        const isFav = state.favorites.has(String(photo.id));

        return `
          <div class="masonry-item group relative rounded-2xl overflow-hidden bg-slate-200 shadow-sm hover:shadow-xl transition-shadow">
            <img
              src="${thumbUrl}"
              alt="${cfg.escapeHtml(photo.name)}"
              loading="lazy"
              data-open-idx="${idx}"
              class="photo-filter-target ${activeFilter.cssClass} w-full h-auto block cursor-zoom-in"
            />

            <!-- Overlay Controls -->
            <div class="absolute inset-x-0 top-0 p-2.5 flex items-center justify-between opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity bg-gradient-to-b from-black/50 to-transparent">
              <button
                type="button"
                data-fav-id="${cfg.escapeHtml(photo.id)}"
                aria-label="Yêu thích ảnh"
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
                aria-label="Tải ảnh này"
                class="w-9 h-9 rounded-full bg-black/50 hover:bg-[#2a4d14] text-white flex items-center justify-center backdrop-blur-md transition-all active:scale-90"
                title="Tải ảnh về máy"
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
     LIGHTBOX VIEWER
     ========================================================================= */
  function openLightbox(index) {
    state.lightboxIndex = index;
    const lb = document.getElementById('gallery-lightbox');
    if (!lb) return;
    updateLightboxUI();
    lb.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    document.getElementById('gallery-lightbox')?.classList.add('hidden');
    document.body.style.overflow = '';
    state.lightboxIndex = -1;
  }

  function stepLightbox(delta) {
    const visible = getVisiblePhotos();
    if (visible.length <= 1) return;
    state.lightboxIndex = (state.lightboxIndex + delta + visible.length) % visible.length;
    updateLightboxUI();
  }

  function updateLightboxUI() {
    const visible = getVisiblePhotos();
    if (!visible.length) {
      closeLightbox();
      return;
    }
    if (state.lightboxIndex >= visible.length) {
      state.lightboxIndex = visible.length - 1;
    }

    const photo = visible[state.lightboxIndex];
    const filter = getActiveFilter();
    const imgEl = document.getElementById('lb-image');
    const counterEl = document.getElementById('lb-counter');
    const nameEl = document.getElementById('lb-filename');
    const favIcon = document.getElementById('lb-fav-icon');
    const favBtn = document.getElementById('lb-fav-btn');
    const origLink = document.getElementById('lb-download-original-link');
    const dlLabel = document.getElementById('lb-download-label');

    if (imgEl) {
      imgEl.src = cfg.getDriveImageUrl(photo.id, 'w1600', 'album');
      imgEl.alt = photo.name;
      cfg.PHOTO_FILTERS.forEach((f) => imgEl.classList.remove(f.cssClass));
      imgEl.classList.add(filter.cssClass);
    }

    if (counterEl) counterEl.textContent = `${state.lightboxIndex + 1} / ${visible.length}`;
    if (nameEl) nameEl.textContent = photo.name;
    if (origLink) origLink.href = cfg.getDriveImageUrl(photo.id, 's0', 'album');
    if (dlLabel) {
      dlLabel.textContent = filter.id === 'original' ? 'Tải ảnh gốc' : `Tải màu ${filter.label}`;
    }

    const isFav = state.favorites.has(String(photo.id));
    if (favIcon && favBtn) {
      favIcon.setAttribute('fill', isFav ? 'currentColor' : 'none');
      favBtn.classList.toggle('bg-[#2a4d14]', isFav);
      favBtn.classList.toggle('bg-white/10', !isFav);
    }
  }

  /* =========================================================================
     SMART PHOTO DOWNLOAD (CANVAS COLOR FILTER EXPORT + BATCH JSZIP)
     ========================================================================= */
  function buildDownloadFilename(photo, filter) {
    const base = (photo.name || `photo-${photo.id}`).replace(/\.[^/.]+$/, '');
    const suffix = filter.id === 'original' ? '' : `-${filter.id}`;
    return `${base}${suffix}.jpg`;
  }

  /**
   * Render photo with selected filter onto an offscreen <canvas> and return JPEG Blob
   */
  async function renderPhotoBlob(photo, filter) {
    const targetUrl =
      filter.id === 'original'
        ? cfg.getDriveImageUrl(photo.id, 's0', 'album')
        : cfg.getDriveImageUrl(photo.id, 'w1600', 'album');

    // For original filter, try direct fetch first to preserve full resolution
    if (filter.id === 'original') {
      const resp = await fetch(targetUrl, { mode: 'cors' });
      if (!resp.ok) throw new Error('Không thể tải dữ liệu ảnh gốc.');
      return resp.blob();
    }

    // For color-filtered photo, fetch as blob -> ImageBitmap/HTMLImageElement -> Canvas with ctx.filter
    const resp = await fetch(targetUrl, { mode: 'cors' });
    if (!resp.ok) throw new Error('Không thể tải ảnh để áp bộ lọc màu.');
    const rawBlob = await resp.blob();
    const objectUrl = URL.createObjectURL(rawBlob);

    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Không thể giải mã hình ảnh.'));
        el.src = objectUrl;
      });

      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      ctx.filter = filter.canvasFilter;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      return await new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Xuất ảnh thất bại.'))),
          'image/jpeg',
          0.92
        );
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function downloadSinglePhoto(photo) {
    const filter = getActiveFilter();
    const filename = buildDownloadFilename(photo, filter);
    cfg.showToast(`Đang chuẩn bị tải ảnh (${filter.label})...`, 'info', 2500);

    try {
      const blob = await renderPhotoBlob(photo, filter);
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
      cfg.showToast('Đã tải ảnh về máy!', 'success', 2800);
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

    const favPhotos = state.photos.filter((p) => state.favorites.has(String(p.id)));
    const targets = favPhotos.length > 0 ? favPhotos : state.photos;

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

    const filter = getActiveFilter();
    const zip = new window.JSZip();
    let successCount = 0;
    let failCount = 0;

    try {
      for (let i = 0; i < targets.length; i++) {
        const photo = targets[i];
        const pct = Math.round(((i + 0.5) / targets.length) * 85);
        if (progressText) {
          progressText.textContent = `Đang xử lý ảnh ${i + 1} / ${targets.length} (${filter.label})...`;
        }
        if (progressBar) progressBar.style.width = `${pct}%`;

        try {
          const blob = await renderPhotoBlob(photo, filter);
          const fname = buildDownloadFilename(photo, filter);
          zip.file(fname, blob);
          successCount++;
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
      const zipName = `${albumSlug}-${filter.id}.zip`;
      window.saveAs(zipBlob, zipName);

      cfg.showToast(
        failCount > 0
          ? `Đã tải file ZIP gồm ${successCount} ảnh (${failCount} ảnh bỏ qua do lỗi mạng).`
          : `Đã nén và tải xuống ${successCount} ảnh thành công!`,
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

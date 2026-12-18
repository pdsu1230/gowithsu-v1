/**
 * GoWithSu Tour Detail Logic (tour-detail.html)
 * Loads tour by ?slug=... from cached initData, renders gallery + lightbox,
 * specs, itinerary_json (highlights, days accordion, included, interactive checklist),
 * tour-specific schedules, Zalo CTA with prefill, and createLead form.
 */
(function () {
  'use strict';

  const cfg = window.GoWithSu;
  const api = window.GoWithSuAPI;

  const state = {
    config: {},
    tour: null,
    schedules: [],
    galleryPhotos: [], // array of { thumb, full }
    activePhotoIndex: 0,
    allDaysExpanded: false,
  };

  document.addEventListener('DOMContentLoaded', () => {
    const yearEl = document.getElementById('footer-year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    cfg.initMobileNav();
    bindStaticEvents();
    loadTourDetail();
  });

  function getSlugParam() {
    const params = new URLSearchParams(window.location.search);
    return (params.get('slug') || params.get('id') || '').trim();
  }

  async function loadTourDetail() {
    const loadingEl = document.getElementById('detail-loading');
    const notFoundEl = document.getElementById('detail-not-found');
    const contentEl = document.getElementById('detail-content');

    try {
      const data = await api.getInitData(false);
      state.config = data.config || {};
      cfg.applySiteConfig(state.config);

      const slug = getSlugParam();
      const tours = data.tours || [];
      const found =
        tours.find((t) => String(t.slug || '').toLowerCase() === slug.toLowerCase()) ||
        tours.find((t) => String(t.tour_id || '').toLowerCase() === slug.toLowerCase());

      if (!found) {
        loadingEl?.classList.add('hidden');
        notFoundEl?.classList.remove('hidden');
        return;
      }

      state.tour = found;
      cfg.trackPageView('tour-detail', found.title || found.slug || '');
      state.schedules = (data.schedules || []).filter(
        (s) =>
          String(s.tour_id) === String(found.tour_id) &&
          String(s.status).toUpperCase() === 'OPEN'
      );

      renderTour();
      loadingEl?.classList.add('hidden');
      contentEl?.classList.remove('hidden');
    } catch (err) {
      console.error('Failed to load tour detail:', err);
      cfg.showToast(err.message || 'Không thể tải thông tin cung đường.', 'error');
      loadingEl?.classList.add('hidden');
      notFoundEl?.classList.remove('hidden');
    }
  }

  function renderTour() {
    const tour = state.tour;
    document.title = `${tour.title} — ${state.config.site_title || 'GO WITH SU'}`;

    const breadcrumbEl = document.getElementById('breadcrumb-title');
    if (breadcrumbEl) breadcrumbEl.textContent = tour.title;

    const titleEl = document.getElementById('tour-title');
    if (titleEl) titleEl.textContent = tour.title;

    const catEl = document.getElementById('tour-category-badge');
    if (catEl) catEl.textContent = tour.category || 'Trekking';

    // Build photo list: thumbnail + gallery_ids (deduplicated)
    const ids = [];
    const thumbId = cfg.extractDriveFileId(tour.thumbnail_id);
    if (thumbId) ids.push(thumbId);
    cfg.parseGalleryIds(tour.gallery_ids).forEach((gid) => {
      if (gid && !ids.includes(gid)) ids.push(gid);
    });

    if (ids.length === 0) {
      state.galleryPhotos = [
        {
          thumb: cfg.FALLBACK_IMAGES.tour,
          full: cfg.FALLBACK_IMAGES.hero,
        },
      ];
    } else {
      state.galleryPhotos = ids.map((id) => ({
        thumb: cfg.getDriveImageUrl(id, 'w600', 'tour'),
        full: cfg.getDriveImageUrl(id, 'w1600', 'hero'),
      }));
    }

    renderGallery();

    // Technical Specs Bar
    const elevEl = document.getElementById('spec-elevation');
    const distEl = document.getElementById('spec-distance');
    const durEl = document.getElementById('spec-duration');
    const diffEl = document.getElementById('spec-difficulty');

    if (elevEl) elevEl.textContent = tour.elevation_m ? `${cfg.formatNumberVN(tour.elevation_m)} m` : '—';
    if (distEl) distEl.textContent = tour.distance_km ? `${cfg.formatNumberVN(tour.distance_km)} km` : '—';
    if (durEl) durEl.textContent = tour.duration || '—';

    const level = Math.max(1, Math.min(5, Number(tour.difficulty) || 1));
    if (diffEl) {
      diffEl.innerHTML = `
        <div class="flex items-center gap-1.5 flex-wrap">
          ${cfg.renderMountainIcons(level, 'w-4 h-4')}
          <span class="text-xs font-semibold text-[#111111]">${level}/5 (${cfg.DIFFICULTY_LABELS[level]})</span>
        </div>
      `;
    }

    // Parse itinerary_json
    const itinerary = cfg.parseItineraryJson(tour.itinerary_json);
    renderHighlights(itinerary.highlights);
    renderItineraryDays(itinerary.days);
    renderIncluded(itinerary.included);
    renderChecklist(itinerary.checklist);
    renderTourSchedules();
  }

  function renderGallery() {
    const mainImg = document.getElementById('tour-main-photo');
    const thumbsEl = document.getElementById('tour-thumbnails');
    const countLabel = document.getElementById('gallery-count-label');

    const active = state.galleryPhotos[state.activePhotoIndex] || state.galleryPhotos[0];
    if (mainImg && active) {
      mainImg.src = active.full;
      mainImg.alt = state.tour?.title || 'Ảnh cung đường';
      mainImg.onerror = () => {
        mainImg.src = cfg.FALLBACK_IMAGES.hero;
      };
    }

    if (countLabel) {
      countLabel.textContent =
        state.galleryPhotos.length > 1
          ? `Xem ${state.galleryPhotos.length} ảnh`
          : 'Xem ảnh lớn';
    }

    if (thumbsEl) {
      if (state.galleryPhotos.length <= 1) {
        thumbsEl.classList.add('hidden');
      } else {
        thumbsEl.classList.remove('hidden');
        thumbsEl.innerHTML = state.galleryPhotos
          .map((photo, idx) => {
            const isActive = idx === state.activePhotoIndex;
            return `
              <button
                type="button"
                data-photo-idx="${idx}"
                class="relative w-full sm:w-24 md:w-28 aspect-[4/3] rounded-lg overflow-hidden shrink-0 border-2 transition-all ${
                  isActive
                    ? 'border-[#2a4d14]'
                    : 'border-transparent opacity-70 hover:opacity-100'
                }"
              >
                <img
                  src="${photo.thumb}"
                  alt="Ảnh ${idx + 1}"
                  loading="lazy"
                  onerror="this.onerror=null;this.src=window.GoWithSu.FALLBACK_IMAGES.tour;"
                  class="w-full h-full object-cover"
                />
              </button>
            `;
          })
          .join('');

        thumbsEl.querySelectorAll('button[data-photo-idx]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.activePhotoIndex = Number(btn.dataset.photoIdx);
            renderGallery();
          });
        });
      }
    }
  }

  function renderHighlights(highlights) {
    const section = document.getElementById('highlights-section');
    const list = document.getElementById('highlights-list');
    if (!section || !list) return;

    if (!highlights.length) {
      section.classList.add('hidden');
      return;
    }

    list.innerHTML = highlights
      .map(
        (item) => `
        <li class="flex items-start gap-2.5 p-3 rounded-lg bg-[#f4f7f1] border border-neutral-200/70 text-sm text-[#111111]">
          <svg class="w-4 h-4 text-[#2a4d14] shrink-0 mt-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/>
          </svg>
          <span>${cfg.escapeHtml(item)}</span>
        </li>
      `
      )
      .join('');
  }

  function renderItineraryDays(days) {
    const container = document.getElementById('itinerary-accordion');
    if (!container) return;

    if (!days.length) {
      container.innerHTML = `<p class="text-sm text-slate-500">Lịch trình chi tiết đang được cập nhật. Nhấn Chat Zalo để nhận bản lịch trình mới nhất.</p>`;
      return;
    }

    container.innerHTML = days
      .map((item, idx) => {
        const dayLabel = item.day || `Ngày ${idx + 1}`;
        const title = item.title || '';
        const desc = item.desc || item.description || '';
        const openByDefault = idx === 0;

        return `
          <div class="accordion-item rounded-lg border border-neutral-200 overflow-hidden bg-[#faf9f6]" data-open="${openByDefault}">
            <button
              type="button"
              class="accordion-trigger w-full px-4 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[#f4f7f1]/70 transition-colors"
            >
              <div class="flex items-center gap-3 min-w-0">
                <span class="px-2.5 py-0.5 rounded bg-[#2a4d14] text-white text-xs font-medium shrink-0">
                  ${cfg.escapeHtml(dayLabel)}
                </span>
                <span class="font-bold text-[#111111] text-sm sm:text-base truncate">
                  ${cfg.escapeHtml(title)}
                </span>
              </div>
              <svg class="accordion-chevron w-4 h-4 text-neutral-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/>
              </svg>
            </button>
            <div class="accordion-body px-4 pb-4 pt-3 text-sm text-neutral-700 leading-relaxed whitespace-pre-line border-t border-neutral-200 bg-white ${
              openByDefault ? '' : 'hidden'
            }">
              ${cfg.escapeHtml(desc)}
            </div>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('.accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        const body = item.querySelector('.accordion-body');
        const isOpen = item.dataset.open === 'true';
        item.dataset.open = String(!isOpen);
        body.classList.toggle('hidden', isOpen);
      });
    });
  }

  function renderIncluded(included) {
    const list = document.getElementById('included-list');
    if (!list) return;

    if (!included.length) {
      list.innerHTML = '<li class="text-slate-500">Liên hệ Zalo để nhận chi tiết dịch vụ đi kèm.</li>';
      return;
    }

    list.innerHTML = included
      .map(
        (item) => `
        <li class="flex items-start gap-2.5">
          <svg class="w-4 h-4 text-[#2a4d14] shrink-0 mt-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/>
          </svg>
          <span>${cfg.escapeHtml(item)}</span>
        </li>
      `
      )
      .join('');
  }

  function renderChecklist(checklist) {
    const list = document.getElementById('checklist-list');
    const progressEl = document.getElementById('checklist-progress');
    if (!list) return;

    if (!checklist.length) {
      list.innerHTML = '<li class="text-slate-500">Team sẽ gửi danh sách đồ dùng chi tiết trước ngày khởi hành.</li>';
      return;
    }

    const storageKey = `gowithsu_checklist_${state.tour.slug || state.tour.tour_id}`;
    let checkedIndexes = [];
    try {
      checkedIndexes = JSON.parse(localStorage.getItem(storageKey) || '[]');
    } catch (err) {
      checkedIndexes = [];
    }

    const updateProgress = () => {
      if (progressEl) {
        progressEl.textContent = `${checkedIndexes.length}/${checklist.length} món`;
      }
    };

    list.innerHTML = checklist
      .map((item, idx) => {
        const isChecked = checkedIndexes.includes(idx);
        return `
          <li class="checklist-item">
            <label class="flex items-start gap-2.5 cursor-pointer select-none group">
              <input
                type="checkbox"
                data-check-idx="${idx}"
                ${isChecked ? 'checked' : ''}
                class="mt-1 w-4 h-4 rounded border-neutral-300 text-[#2a4d14] accent-[#2a4d14]"
              />
              <span class="group-hover:text-slate-900 transition-colors">${cfg.escapeHtml(item)}</span>
            </label>
          </li>
        `;
      })
      .join('');

    updateProgress();

    list.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const idx = Number(cb.dataset.checkIdx);
        if (cb.checked && !checkedIndexes.includes(idx)) {
          checkedIndexes.push(idx);
        } else if (!cb.checked) {
          checkedIndexes = checkedIndexes.filter((x) => x !== idx);
        }
        try {
          localStorage.setItem(storageKey, JSON.stringify(checkedIndexes));
        } catch (err) {
          // Ignore
        }
        updateProgress();
      });
    });
  }

  function renderTourSchedules() {
    const container = document.getElementById('tour-schedules-list');
    if (!container) return;

    const sorted = [...state.schedules].sort(
      (a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime()
    );

    if (sorted.length === 0) {
      container.innerHTML = `
        <div class="rounded-lg bg-[#faf9f6] border border-neutral-200 p-5 text-sm text-neutral-600 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>Hiện chưa có đợt ghép đoàn mở sẵn. Bạn có thể hỏi lịch mới nhất hoặc đặt lịch riêng cho nhóm.</span>
          <button type="button" id="ask-custom-schedule-btn" class="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-[#2a4d14] hover:underline underline-offset-4">
            <span>Hỏi lịch mới nhất</span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
      `;
      document.getElementById('ask-custom-schedule-btn')?.addEventListener('click', () => {
        openTourZalo();
      });
      return;
    }

    container.innerHTML = sorted
      .map((sch) => {
        const startStr = cfg.formatDateVN(sch.start_date);
        const endStr = cfg.formatDateVN(sch.end_date);
        const slotsText = sch.slots_status || 'Đang nhận khách';
        const isFull = /hết|đủ/i.test(slotsText);
        const msg = `Chào admin, mình muốn hỏi lịch khởi hành tour ${state.tour.title} đợt ${startStr} - ${endStr}!`;

        return `
          <div class="rounded-lg border border-neutral-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[#2a4d14] transition-colors">
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-bold text-[#111111] text-sm sm:text-base">
                  ${cfg.escapeHtml(startStr)} → ${cfg.escapeHtml(endStr)}
                </span>
                <span class="px-2.5 py-0.5 rounded text-xs font-medium ${
                  isFull ? 'bg-neutral-100 text-neutral-500' : 'bg-[#f4f7f1] text-[#2a4d14]'
                }">
                  ${cfg.escapeHtml(slotsText)}
                </span>
              </div>
              ${sch.note ? `<p class="text-xs italic text-neutral-500">${cfg.escapeHtml(sch.note)}</p>` : ''}
            </div>
            <button
              type="button"
              data-sch-msg="${cfg.escapeHtml(msg)}"
              class="shrink-0 inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#2a4d14] hover:text-[#1f3b0e] hover:underline underline-offset-4 transition-colors"
            >
              <span>Hỏi đợt này</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('button[data-sch-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cfg.openZaloConsultation({
          phone: state.config.zalo_phone,
          oaLink: state.config.zalo_oa_link,
          message: btn.dataset.schMsg,
        });
      });
    });
  }

  function openTourZalo() {
    const message =
      state.tour?.zalo_prefill ||
      `Chào admin, mình muốn nhận lịch trình chi tiết và tư vấn tour ${state.tour?.title || ''}!`;
    cfg.openZaloConsultation({
      phone: state.config.zalo_phone,
      oaLink: state.config.zalo_oa_link,
      message,
    });
  }

  function openLightbox(index) {
    state.activePhotoIndex = index;
    const modal = document.getElementById('tour-lightbox');
    if (!modal) return;
    updateLightboxView();
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    const modal = document.getElementById('tour-lightbox');
    if (!modal) return;
    modal.classList.add('hidden');
    document.body.style.overflow = '';
  }

  function updateLightboxView() {
    const img = document.getElementById('lightbox-img');
    const counter = document.getElementById('lightbox-counter');
    const total = state.galleryPhotos.length;
    if (!total) return;

    const current = state.galleryPhotos[state.activePhotoIndex];
    if (img && current) {
      img.src = current.full;
      img.onerror = () => {
        img.src = cfg.FALLBACK_IMAGES.hero;
      };
    }
    if (counter) {
      counter.textContent = `${state.activePhotoIndex + 1} / ${total}`;
    }

    const prevBtn = document.getElementById('lightbox-prev');
    const nextBtn = document.getElementById('lightbox-next');
    if (prevBtn) prevBtn.classList.toggle('hidden', total <= 1);
    if (nextBtn) nextBtn.classList.toggle('hidden', total <= 1);
  }

  function stepLightbox(delta) {
    const total = state.galleryPhotos.length;
    if (total <= 1) return;
    state.activePhotoIndex = (state.activePhotoIndex + delta + total) % total;
    updateLightboxView();
    renderGallery();
  }

  function bindStaticEvents() {
    ['sidebar-zalo-btn', 'mobile-zalo-btn'].forEach((id) => {
      document.getElementById(id)?.addEventListener('click', openTourZalo);
    });

    document.getElementById('mobile-scroll-form-btn')?.addEventListener('click', () => {
      document.getElementById('detail-lead-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => document.getElementById('dl-name')?.focus(), 450);
    });

    // Toggle all accordion days
    document.getElementById('toggle-all-days-btn')?.addEventListener('click', (e) => {
      state.allDaysExpanded = !state.allDaysExpanded;
      e.target.textContent = state.allDaysExpanded ? 'Thu gọn tất cả' : 'Mở tất cả';
      document.querySelectorAll('#itinerary-accordion .accordion-item').forEach((item) => {
        item.dataset.open = String(state.allDaysExpanded);
        item.querySelector('.accordion-body')?.classList.toggle('hidden', !state.allDaysExpanded);
      });
    });

    // Lightbox triggers
    document.getElementById('hero-photo-trigger')?.addEventListener('click', () => {
      openLightbox(state.activePhotoIndex);
    });
    document.getElementById('open-gallery-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openLightbox(state.activePhotoIndex);
    });
    document.getElementById('lightbox-close')?.addEventListener('click', closeLightbox);
    document.getElementById('lightbox-prev')?.addEventListener('click', () => stepLightbox(-1));
    document.getElementById('lightbox-next')?.addEventListener('click', () => stepLightbox(1));
    document.getElementById('tour-lightbox')?.addEventListener('click', (e) => {
      if (e.target.id === 'tour-lightbox') closeLightbox();
    });

    document.addEventListener('keydown', (e) => {
      const modal = document.getElementById('tour-lightbox');
      if (!modal || modal.classList.contains('hidden')) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') stepLightbox(-1);
      if (e.key === 'ArrowRight') stepLightbox(1);
    });

    // Lead form submit
    document.getElementById('detail-lead-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.target;
      const submitBtn = document.getElementById('detail-lead-submit');

      const customer_name = form.customer_name.value.trim();
      const zalo_phone = cfg.normalizeVNPhone(form.zalo_phone.value.trim());
      const pax_count = Number(form.pax_count.value) || 1;
      const note = form.note.value.trim();

      if (!customer_name || zalo_phone.length < 9) {
        cfg.showToast('Vui lòng nhập họ tên và số điện thoại Zalo hợp lệ.', 'error');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.innerHTML = `
        <svg class="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
        </svg>
        <span>Đang gửi...</span>
      `;

      try {
        await api.createLead({
          tour_id: state.tour?.tour_id || 'GENERAL',
          schedule_id: '',
          customer_name,
          zalo_phone,
          pax_estimate: pax_count,
          note,
        });
        form.reset();
        cfg.showToast(
          'Đăng ký tư vấn thành công! Đội ngũ sẽ sớm liên hệ qua Zalo của bạn.',
          'success',
          5000
        );
      } catch (err) {
        cfg.showToast(err.message || 'Gửi yêu cầu thất bại. Vui lòng thử bấm Chat Zalo trực tiếp.', 'error');
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<span>Gửi yêu cầu tư vấn</span>';
      }
    });
  }
})();

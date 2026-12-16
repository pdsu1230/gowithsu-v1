/**
 * GoWithSu Homepage Logic (index.html)
 * Handles initData caching, hero search, category/difficulty filters,
 * tour cards rendering, open schedules table, Zalo funnel & quick lead form.
 */
(function () {
  'use strict';

  const cfg = window.GoWithSu;
  const api = window.GoWithSuAPI;

  const state = {
    config: {},
    tours: [],
    schedules: [],
    selectedCategory: 'Tất cả',
    selectedDifficulty: 0, // 0 = All
    searchQuery: '',
  };

  document.addEventListener('DOMContentLoaded', () => {
    const yearEl = document.getElementById('footer-year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    // Read optional ?category=... from URL (e.g. from mobile nav on other pages)
    const params = new URLSearchParams(window.location.search);
    const catParam = (params.get('category') || '').trim();
    if (catParam) {
      const matched = cfg.CATEGORIES.find(
        (c) => c.toLowerCase() === catParam.toLowerCase()
      );
      if (matched) {
        state.selectedCategory = matched;
        const heroSel = document.getElementById('hero-category-select');
        if (heroSel) heroSel.value = matched;
      }
    }

    cfg.initMobileNav();
    renderFilterControls();
    syncMobileBottomNav();
    bindEvents();
    loadHomeData();
  });

  async function loadHomeData() {
    try {
      const data = await api.getInitData(false);
      state.config = data.config || {};
      state.tours = (data.tours || []).filter(
        (t) => !t.status || String(t.status).toUpperCase() === 'ACTIVE'
      );
      state.schedules = (data.schedules || []).filter(
        (s) => String(s.status).toUpperCase() === 'OPEN'
      );

      cfg.applySiteConfig(state.config);
      if (state.config.site_title) {
        document.title = `${state.config.site_title} — Khám Phá Cung Đường Thiên Nhiên`;
      }

      // Hero banner image
      const heroImg = document.getElementById('hero-banner-img');
      if (heroImg) {
        const heroUrl = cfg.getDriveImageUrl(state.config.hero_banner_id, 'w1600', 'hero');
        heroImg.src = heroUrl;
        heroImg.onerror = () => {
          heroImg.src = cfg.FALLBACK_IMAGES.hero;
        };
      }

      // Update stats
      const toursCountEl = document.getElementById('stat-tours-count');
      const schedulesCountEl = document.getElementById('stat-schedules-count');
      if (toursCountEl) toursCountEl.textContent = String(state.tours.length);
      if (schedulesCountEl) schedulesCountEl.textContent = String(state.schedules.length);

      populateLeadTourDropdown();
      renderTours();
      renderSchedules();
    } catch (err) {
      console.error('Failed to load initData:', err);
      cfg.showToast(err.message || 'Không thể tải dữ liệu từ máy chủ.', 'error');
      const toursGrid = document.getElementById('tours-grid');
      if (toursGrid) {
        toursGrid.innerHTML = `
          <div class="col-span-full bg-white rounded-2xl border border-red-200 p-8 text-center space-y-3">
            <p class="text-slate-800 font-bold">Chưa thể tải danh sách cung đường lúc này</p>
            <p class="text-sm text-slate-500">${cfg.escapeHtml(err.message || 'Vui lòng kiểm tra kết nối mạng và thử lại.')}</p>
            <button type="button" id="retry-load-btn" class="px-5 py-2.5 rounded-lg bg-[#2a4d14] text-white text-sm font-medium hover:bg-[#1f3b0e]">
              Tải lại trang
            </button>
          </div>
        `;
        const retryBtn = document.getElementById('retry-load-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', () => {
            cfg.clearCachedInitData();
            loadHomeData();
          });
        }
      }
    }
  }

  function bindEvents() {
    // Navbar & Banner Zalo CTAs
    ['nav-zalo-btn', 'cta-zalo-btn'].forEach((id) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('click', () => {
        cfg.openZaloConsultation({
          phone: state.config.zalo_phone,
          oaLink: state.config.zalo_oa_link,
          message: `Chào ${state.config.site_title || 'admin'}, mình muốn được tư vấn cung đường trekking & lịch khởi hành sắp tới!`,
        });
      });
    });

    // Hero Search Form
    const searchForm = document.getElementById('hero-search-form');
    const searchInput = document.getElementById('hero-search-input');
    const categorySelect = document.getElementById('hero-category-select');

    if (searchForm) {
      searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        state.searchQuery = (searchInput?.value || '').trim();
        state.selectedCategory = categorySelect?.value || 'Tất cả';
        renderFilterControls();
        syncMobileBottomNav();
        renderTours();
        document.getElementById('tours')?.scrollIntoView({ behavior: 'smooth' });
      });
    }

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value.trim();
        renderTours();
      });
    }

    const clearBtn = document.getElementById('clear-filters-btn');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        state.selectedCategory = 'Tất cả';
        state.selectedDifficulty = 0;
        state.searchQuery = '';
        if (searchInput) searchInput.value = '';
        if (categorySelect) categorySelect.value = 'Tất cả';
        renderFilterControls();
        syncMobileBottomNav();
        renderTours();
      });
    }

    // Mobile Bottom Navigation (Trang chủ / Trekking / Hiking / Phượt)
    document.querySelectorAll('#mobile-bottom-nav [data-mobile-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetCat = btn.dataset.mobileNav || 'Tất cả';
        state.selectedCategory = targetCat;
        state.selectedDifficulty = 0;
        if (targetCat === 'Tất cả') {
          state.searchQuery = '';
          if (searchInput) searchInput.value = '';
        }
        if (categorySelect) categorySelect.value = targetCat;
        renderFilterControls();
        syncMobileBottomNav();
        renderTours();

        if (targetCat === 'Tất cả') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          document.getElementById('tours')?.scrollIntoView({ behavior: 'smooth' });
        }
      });
    });

    // Home Quick Lead Form
    const leadForm = document.getElementById('home-lead-form');
    if (leadForm) {
      leadForm.addEventListener('submit', handleLeadSubmit);
    }
  }

  function syncMobileBottomNav() {
    document.querySelectorAll('#mobile-bottom-nav [data-mobile-nav]').forEach((btn) => {
      const isActive = btn.dataset.mobileNav === state.selectedCategory;
      btn.setAttribute('data-active', String(isActive));
    });
  }

  function renderFilterControls() {
    const catBar = document.getElementById('category-filter-bar');
    if (catBar) {
      catBar.innerHTML = cfg.CATEGORIES.map((cat) => {
        const active = state.selectedCategory === cat;
        return `
          <button
            type="button"
            data-category="${cfg.escapeHtml(cat)}"
            class="px-4 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              active
                ? 'bg-[#2a4d14] text-white'
                : 'bg-white text-neutral-700 border border-neutral-200 hover:border-[#2a4d14] hover:text-[#2a4d14]'
            }"
          >
            ${cfg.escapeHtml(cat)}
          </button>
        `;
      }).join('');

      catBar.querySelectorAll('button[data-category]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.selectedCategory = btn.dataset.category;
          const heroSel = document.getElementById('hero-category-select');
          if (heroSel) heroSel.value = state.selectedCategory;
          renderFilterControls();
          renderTours();
        });
      });
    }

    const diffBar = document.getElementById('difficulty-filter-bar');
    if (diffBar) {
      const levels = [
        { val: 0, label: 'Tất cả' },
        { val: 1, label: '1' },
        { val: 2, label: '2' },
        { val: 3, label: '3' },
        { val: 4, label: '4' },
        { val: 5, label: '5' },
      ];
      diffBar.innerHTML = levels
        .map((item) => {
          const active = state.selectedDifficulty === item.val;
          return `
            <button
              type="button"
              data-difficulty="${item.val}"
              title="${item.val === 0 ? 'Tất cả độ khó' : `Độ khó cấp ${item.val} — ${cfg.DIFFICULTY_LABELS[item.val]}`}"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#111111] text-white'
                  : 'bg-white text-neutral-600 border border-neutral-200 hover:border-[#111111] hover:text-[#111111]'
              }"
            >
              ${item.val > 0 ? '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M12 4L2 20h20L12 4z"/></svg>' : ''}
              <span>${item.label}</span>
            </button>
          `;
        })
        .join('');

      diffBar.querySelectorAll('button[data-difficulty]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.selectedDifficulty = Number(btn.dataset.difficulty);
          renderFilterControls();
          renderTours();
        });
      });
    }
  }

  function getFilteredTours() {
    const queryNorm = cfg.slugify(state.searchQuery);
    return state.tours.filter((tour) => {
      if (
        state.selectedCategory !== 'Tất cả' &&
        String(tour.category || '').toLowerCase() !== state.selectedCategory.toLowerCase()
      ) {
        return false;
      }
      if (state.selectedDifficulty > 0 && Number(tour.difficulty) !== state.selectedDifficulty) {
        return false;
      }
      if (queryNorm) {
        const haystack = cfg.slugify(
          `${tour.title || ''} ${tour.category || ''} ${tour.slug || ''}`
        );
        if (!haystack.includes(queryNorm)) return false;
      }
      return true;
    });
  }

  function renderTours() {
    const grid = document.getElementById('tours-grid');
    const summaryEl = document.getElementById('tours-result-summary');
    const activeSearchBar = document.getElementById('active-search-bar');
    const activeSearchTerm = document.getElementById('active-search-term');

    if (activeSearchBar && activeSearchTerm) {
      if (state.searchQuery || state.selectedCategory !== 'Tất cả' || state.selectedDifficulty > 0) {
        const parts = [];
        if (state.searchQuery) parts.push(`"${state.searchQuery}"`);
        if (state.selectedCategory !== 'Tất cả') parts.push(state.selectedCategory);
        if (state.selectedDifficulty > 0) parts.push(`Độ khó ${state.selectedDifficulty}/5`);
        activeSearchTerm.textContent = parts.join(' • ');
        activeSearchBar.classList.remove('hidden');
      } else {
        activeSearchBar.classList.add('hidden');
      }
    }

    const filtered = getFilteredTours();
    if (summaryEl) {
      summaryEl.textContent = `Hiển thị ${filtered.length} / ${state.tours.length} cung đường`;
    }

    if (!grid) return;

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div class="col-span-full bg-white rounded-2xl border border-slate-200/80 p-10 text-center space-y-3">
          <div class="w-14 h-14 mx-auto rounded-xl bg-[#f4f7f1] text-[#2a4d14] flex items-center justify-center">
            <svg class="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8">
              <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z"/>
            </svg>
          </div>
          <h3 class="text-lg font-bold text-slate-800">Chưa tìm thấy cung đường phù hợp</h3>
          <p class="text-sm text-slate-500 max-w-md mx-auto">
            Bạn hãy thử đổi bộ lọc thể loại, cấp độ thể lực hoặc nhắn trực tiếp Zalo để đội ngũ tư vấn cung đường riêng cho nhóm nhé.
          </p>
          <button type="button" id="empty-reset-btn" class="px-5 py-2.5 rounded-lg bg-[#2a4d14] text-white text-sm font-medium hover:bg-[#1f3b0e]">
            Xem tất cả cung đường
          </button>
        </div>
      `;
      const resetBtn = document.getElementById('empty-reset-btn');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          document.getElementById('clear-filters-btn')?.click();
        });
      }
      return;
    }

    grid.innerHTML = filtered
      .map((tour) => {
        const thumbUrl = cfg.getDriveImageUrl(tour.thumbnail_id, 'w600', 'tour');
        const detailHref = `tour-detail.html?slug=${encodeURIComponent(tour.slug || tour.tour_id)}`;
        const difficulty = Math.max(1, Math.min(5, Number(tour.difficulty) || 1));
        const prefill =
          tour.zalo_prefill ||
          `Chào admin, mình muốn nhận tư vấn chi tiết cung đường ${tour.title}!`;

        return `
          <article class="tour-card bg-white rounded-xl border border-neutral-200 overflow-hidden flex flex-col">
            <a href="${detailHref}" class="relative block aspect-[16/10] overflow-hidden bg-neutral-100">
              <img
                src="${thumbUrl}"
                alt="${cfg.escapeHtml(tour.title)}"
                loading="lazy"
                onerror="this.onerror=null;this.src=window.GoWithSu.FALLBACK_IMAGES.tour;"
                class="tour-card-img w-full h-full object-cover"
              />
              <span class="absolute top-3 left-3 px-2.5 py-0.5 rounded bg-[#111111]/80 text-[11px] font-medium text-white">
                ${cfg.escapeHtml(tour.category || 'Trekking')}
              </span>
            </a>

            <div class="p-5 flex-1 flex flex-col">
              <div class="flex items-center justify-between gap-2 text-xs text-neutral-500 mb-2">
                <span class="italic">Độ khó ${difficulty}/5</span>
                ${cfg.renderMountainIcons(difficulty, 'w-3.5 h-3.5')}
              </div>

              <a href="${detailHref}" class="group">
                <h3 class="text-base sm:text-lg font-bold text-[#111111] group-hover:text-[#2a4d14] transition-colors line-clamp-2 leading-snug">
                  ${cfg.escapeHtml(tour.title)}
                </h3>
              </a>

              <!-- Minimalist Inline Technical Specs -->
              <div class="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-500">
                <span>${tour.elevation_m ? `${cfg.formatNumberVN(tour.elevation_m)}m` : '—'}</span>
                <span class="text-neutral-300">·</span>
                <span>${tour.distance_km ? `${cfg.formatNumberVN(tour.distance_km)}km` : '—'}</span>
                <span class="text-neutral-300">·</span>
                <span>${cfg.escapeHtml(tour.duration || '—')}</span>
              </div>

              <!-- Actions (No prices displayed!) -->
              <div class="mt-5 pt-4 border-t border-neutral-100 flex items-center gap-2 mt-auto">
                <a
                  href="${detailHref}"
                  class="flex-1 inline-flex items-center justify-center px-3 py-2 rounded-lg border border-neutral-300 hover:border-[#111111] text-[#111111] text-xs sm:text-sm font-medium transition-colors"
                >
                  Xem chi tiết
                </a>
                <button
                  type="button"
                  data-zalo-prefill="${cfg.escapeHtml(prefill)}"
                  class="flex-1 inline-flex items-center justify-center px-3 py-2 rounded-lg bg-[#2a4d14] hover:bg-[#1f3b0e] text-white text-xs sm:text-sm font-medium transition-colors"
                >
                  Tư vấn Zalo
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    // Bind Zalo buttons on tour cards
    grid.querySelectorAll('button[data-zalo-prefill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cfg.openZaloConsultation({
          phone: state.config.zalo_phone,
          oaLink: state.config.zalo_oa_link,
          message: btn.dataset.zaloPrefill,
        });
      });
    });
  }

  function renderSchedules() {
    const container = document.getElementById('schedules-container');
    if (!container) return;

    const tourMap = new Map();
    state.tours.forEach((t) => {
      tourMap.set(String(t.tour_id), t);
    });

    const sorted = [...state.schedules].sort(
      (a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime()
    );

    if (sorted.length === 0) {
      container.innerHTML = `
        <div class="p-10 text-center space-y-2">
          <p class="font-bold text-slate-800">Hiện chưa có lịch khởi hành mở đăng ký</p>
          <p class="text-sm text-slate-500">Nhắn Zalo cho đội ngũ để cập nhật lịch mới nhất hoặc thiết kế lịch đi riêng cho nhóm bạn.</p>
        </div>
      `;
      return;
    }

    const desktopRows = sorted
      .map((sch) => {
        const tour = tourMap.get(String(sch.tour_id));
        const tourTitle = tour ? tour.title : sch.tour_name || sch.tour_id;
        const detailHref = tour
          ? `tour-detail.html?slug=${encodeURIComponent(tour.slug || tour.tour_id)}`
          : '#tours';
        const startStr = cfg.formatDateVN(sch.start_date);
        const endStr = cfg.formatDateVN(sch.end_date);
        const slotsText = sch.slots_status || 'Đang nhận khách';
        const isFull = /hết|đủ/i.test(slotsText);
        const msg = `Chào admin, mình muốn hỏi lịch khởi hành tour ${tourTitle} (ngày ${startStr} - ${endStr})!`;

        return `
          <tr class="hover:bg-[#f4f7f1]/60 transition-colors">
            <td class="px-6 py-4">
              <a href="${detailHref}" class="font-bold text-[#111111] hover:text-[#2a4d14] transition-colors">
                ${cfg.escapeHtml(tourTitle)}
              </a>
              ${
                tour?.category
                  ? `<span class="ml-2 inline-block px-2 py-0.5 rounded bg-[#f4f7f1] text-[#2a4d14] text-[11px] font-medium">${cfg.escapeHtml(tour.category)}</span>`
                  : ''
              }
            </td>
            <td class="px-6 py-4 whitespace-nowrap text-sm text-neutral-700">
              ${cfg.escapeHtml(startStr)} <span class="text-neutral-400 mx-1">→</span> ${cfg.escapeHtml(endStr)}
            </td>
            <td class="px-6 py-4 whitespace-nowrap">
              <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium ${
                isFull
                  ? 'bg-neutral-100 text-neutral-500'
                  : 'bg-[#f4f7f1] text-[#2a4d14]'
              }">
                <span class="w-1.5 h-1.5 rounded-full ${isFull ? 'bg-neutral-400' : 'bg-[#2a4d14]'}"></span>
                ${cfg.escapeHtml(slotsText)}
              </span>
            </td>
            <td class="px-6 py-4 text-sm text-neutral-600 max-w-xs">
              ${cfg.escapeHtml(sch.note || '—')}
            </td>
            <td class="px-6 py-4 text-right whitespace-nowrap">
              <button
                type="button"
                data-schedule-msg="${cfg.escapeHtml(msg)}"
                class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2a4d14] hover:bg-[#1f3b0e] text-white text-xs font-medium transition-colors"
              >
                Hỏi lịch này qua Zalo
              </button>
            </td>
          </tr>
        `;
      })
      .join('');

    const mobileCards = sorted
      .map((sch) => {
        const tour = tourMap.get(String(sch.tour_id));
        const tourTitle = tour ? tour.title : sch.tour_name || sch.tour_id;
        const detailHref = tour
          ? `tour-detail.html?slug=${encodeURIComponent(tour.slug || tour.tour_id)}`
          : '#tours';
        const startStr = cfg.formatDateVN(sch.start_date);
        const endStr = cfg.formatDateVN(sch.end_date);
        const slotsText = sch.slots_status || 'Đang nhận khách';
        const isFull = /hết|đủ/i.test(slotsText);
        const msg = `Chào admin, mình muốn hỏi lịch khởi hành tour ${tourTitle} (ngày ${startStr} - ${endStr})!`;

        return `
          <div class="p-5 border-b border-neutral-100 last:border-b-0 space-y-3">
            <div class="flex items-start justify-between gap-3">
              <a href="${detailHref}" class="font-bold text-[#111111] hover:text-[#2a4d14] text-base leading-snug">
                ${cfg.escapeHtml(tourTitle)}
              </a>
              <span class="shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-medium ${
                isFull ? 'bg-neutral-100 text-neutral-500' : 'bg-[#f4f7f1] text-[#2a4d14]'
              }">
                ${cfg.escapeHtml(slotsText)}
              </span>
            </div>
            <div class="text-sm text-neutral-700">
              <span>${cfg.escapeHtml(startStr)} → ${cfg.escapeHtml(endStr)}</span>
            </div>
            ${sch.note ? `<p class="text-xs italic text-neutral-500">${cfg.escapeHtml(sch.note)}</p>` : ''}
            <button
              type="button"
              data-schedule-msg="${cfg.escapeHtml(msg)}"
              class="w-full py-2.5 rounded-lg bg-[#2a4d14] hover:bg-[#1f3b0e] text-white text-sm font-medium transition-colors"
            >
              Hỏi lịch này qua Zalo
            </button>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="hidden md:block overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-slate-50 border-b border-slate-200/80 text-xs font-bold uppercase tracking-wider text-slate-500">
              <th class="px-6 py-3.5">Cung đường</th>
              <th class="px-6 py-3.5">Ngày đi — Ngày về</th>
              <th class="px-6 py-3.5">Tình trạng chỗ</th>
              <th class="px-6 py-3.5">Ghi chú</th>
              <th class="px-6 py-3.5 text-right">Đăng ký tư vấn</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${desktopRows}
          </tbody>
        </table>
      </div>
      <div class="md:hidden">
        ${mobileCards}
      </div>
    `;

    container.querySelectorAll('button[data-schedule-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cfg.openZaloConsultation({
          phone: state.config.zalo_phone,
          oaLink: state.config.zalo_oa_link,
          message: btn.dataset.scheduleMsg,
        });
      });
    });
  }

  function populateLeadTourDropdown() {
    const select = document.getElementById('lead-tour');
    if (!select) return;
    const baseOpt = '<option value="GENERAL">Cần tư vấn chọn cung phù hợp</option>';
    const tourOpts = state.tours
      .map(
        (t) =>
          `<option value="${cfg.escapeHtml(t.tour_id)}">${cfg.escapeHtml(t.title)}</option>`
      )
      .join('');
    select.innerHTML = baseOpt + tourOpts;
  }

  async function handleLeadSubmit(e) {
    e.preventDefault();
    const form = e.target;
    const submitBtn = document.getElementById('home-lead-submit');

    const customer_name = form.customer_name.value.trim();
    const zalo_phone = cfg.normalizeVNPhone(form.zalo_phone.value.trim());
    const tour_id = form.tour_name.value || 'GENERAL';
    const pax_estimate = Number(form.pax_count.value) || 1;
    const note = form.note.value.trim();

    if (!customer_name || zalo_phone.length < 9) {
      cfg.showToast('Vui lòng nhập đầy đủ họ tên và số điện thoại Zalo hợp lệ.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = `
      <svg class="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
      </svg>
      <span>Đang gửi thông tin...</span>
    `;

    try {
      await api.createLead({
        tour_id,
        schedule_id: '',
        customer_name,
        zalo_phone,
        pax_estimate,
        note,
      });
      form.reset();
      cfg.showToast(
        'Đã ghi nhận thông tin! Đội ngũ sẽ nhắn Zalo tư vấn cho bạn trong thời gian sớm nhất.',
        'success',
        5000
      );
    } catch (err) {
      cfg.showToast(err.message || 'Không thể gửi yêu cầu. Bạn có thể bấm Chat Zalo trực tiếp.', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span>Gửi yêu cầu tư vấn</span>';
    }
  }
})();

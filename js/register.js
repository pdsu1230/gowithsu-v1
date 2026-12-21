/**
 * GoWithSu Quick Trekker Registration Page (register.html)
 * - Pre-fills Tour & Departure Schedule from ?sch= or ?tour= URL params
 * - Remembers returning trekker profile in localStorage (5-second repeat registration)
 * - Supports single & group registration (+ Thêm thành viên đi cùng)
 * - Extras: Gậy, Balo, Huy chương + Tên khắc trên huy chương
 * - Submits directly to Cloudflare D1 (/api/registrations) + 1-tap Zalo confirmation
 */
(function () {
  'use strict';

  const cfg = window.GoWithSu;
  const api = window.GoWithSuAPI;
  const SAVED_PROFILE_KEY = 'gowithsu_trekker_profile_v1';

  const state = {
    config: {},
    tours: [],
    schedules: [],
    selectedTourId: '',
    selectedScheduleId: '',
    lockedTrip: false,
    defaultPickupHint: '',
    members: [],
    lastSubmission: null,
  };

  function resolveRegistrationsUrl() {
    if (typeof cfg.getPagesApiUrl === 'function') {
      return cfg.getPagesApiUrl('/api/registrations');
    }
    const host = window.location.hostname || '';
    if (!host || host === 'localhost' || host === '127.0.0.1' || window.location.protocol === 'file:') {
      return 'https://gowithsu.io.vn/api/registrations';
    }
    return '/api/registrations';
  }

  function createEmptyMember(overrides = {}) {
    return {
      full_name: '',
      zalo_phone: '',
      cccd: '',
      dob: '',
      gender: 'Nam',
      pickup_point: state.defaultPickupHint || '',
      diet_note: '',
      emergency_contact: '',
      need_pole: false,
      need_backpack: false,
      need_medal: false,
      medal_name: '',
      note: '',
      ...overrides,
    };
  }

  function loadSavedProfile() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVED_PROFILE_KEY) || 'null');
      if (raw && typeof raw === 'object' && (raw.full_name || raw.zalo_phone)) {
        return raw;
      }
    } catch (err) {
      // Ignore
    }
    return null;
  }

  function saveTrekkerProfile(member) {
    if (!member) return;
    try {
      localStorage.setItem(
        SAVED_PROFILE_KEY,
        JSON.stringify({
          full_name: member.full_name || '',
          zalo_phone: member.zalo_phone || '',
          cccd: member.cccd || '',
          dob: member.dob || '',
          gender: member.gender || 'Nam',
          pickup_point: member.pickup_point || '',
          diet_note: member.diet_note || '',
          emergency_contact: member.emergency_contact || '',
        })
      );
    } catch (err) {
      // Ignore
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const yearEl = document.getElementById('footer-year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    const savedProfile = loadSavedProfile();
    if (savedProfile) {
      state.members = [createEmptyMember(savedProfile)];
      document.getElementById('saved-profile-banner')?.classList.remove('hidden');
    } else {
      state.members = [createEmptyMember()];
    }

    renderMembers();
    bindEvents();
    loadTripData();
  });

  async function loadTripData() {
    try {
      const data = await api.getInitData(false);
      state.config = data.config || {};
      state.tours = (data.tours || []).filter(
        (t) => !t.status || String(t.status).toUpperCase() === 'ACTIVE'
      );
      state.schedules = (data.schedules || []).filter(
        (s) => String(s.status || '').toUpperCase() !== 'HIDDEN'
      );

      cfg.applySiteConfig(state.config);
      if (state.config.site_title) {
        document.title = `Đăng ký hành trình — ${state.config.site_title}`;
      }

      populateTripSelectors();
      applyUrlPrefill();
    } catch (err) {
      cfg.showToast(err.message || 'Không thể tải danh sách cung đường.', 'error');
      populateTripSelectors();
    }
  }

  function populateTripSelectors() {
    const tourSel = document.getElementById('reg-tour-select');
    if (!tourSel) return;

    const opts = ['<option value="">-- Chọn cung đường --</option>'];
    state.tours.forEach((t) => {
      opts.push(
        `<option value="${cfg.escapeHtml(t.tour_id)}">${cfg.escapeHtml(t.title)} (${cfg.escapeHtml(t.duration || t.category || '')})</option>`
      );
    });
    opts.push('<option value="CUSTOM">Cung đường khác (theo trao đổi Zalo)</option>');
    tourSel.innerHTML = opts.join('');
    if (state.selectedTourId) {
      tourSel.value = state.selectedTourId;
    }
    populateScheduleSelectForTour(tourSel.value);
  }

  function populateScheduleSelectForTour(tourId) {
    const schSel = document.getElementById('reg-schedule-select');
    const customWrap = document.getElementById('custom-dates-wrap');
    if (!schSel) return;

    const matching = state.schedules
      .filter((s) => !tourId || tourId === 'CUSTOM' || String(s.tour_id) === String(tourId))
      .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());

    const opts = [];
    matching.forEach((s) => {
      const range = `${cfg.formatDateVN(s.start_date)} → ${cfg.formatDateVN(s.end_date)}`;
      const tour = state.tours.find((t) => String(t.tour_id) === String(s.tour_id));
      const label =
        !tourId || tourId === 'CUSTOM'
          ? `${tour?.title || s.tour_id} (${range})`
          : `${range}${s.slots_status ? ` · ${s.slots_status}` : ''}`;
      opts.push(`<option value="${cfg.escapeHtml(s.schedule_id)}">${cfg.escapeHtml(label)}</option>`);
    });
    opts.push('<option value="">Ngày khác (tự nhập bên dưới)</option>');
    schSel.innerHTML = opts.join('');

    if (state.selectedScheduleId && matching.some((s) => String(s.schedule_id) === String(state.selectedScheduleId))) {
      schSel.value = state.selectedScheduleId;
    } else if (matching.length > 0 && !state.selectedScheduleId) {
      schSel.value = matching[0].schedule_id;
      state.selectedScheduleId = matching[0].schedule_id;
    }

    customWrap?.classList.toggle('hidden', Boolean(schSel.value));
  }

  function applyUrlPrefill() {
    const params = new URLSearchParams(window.location.search);
    const schParam = (params.get('sch') || params.get('schedule') || '').trim();
    const tourParam = (params.get('tour') || params.get('slug') || '').trim();

    let matchedSch = null;
    let matchedTour = null;

    if (schParam) {
      matchedSch = state.schedules.find(
        (s) => String(s.schedule_id).toLowerCase() === schParam.toLowerCase()
      );
      if (matchedSch) {
        matchedTour = state.tours.find((t) => String(t.tour_id) === String(matchedSch.tour_id));
      }
    }

    if (!matchedTour && tourParam) {
      matchedTour = state.tours.find(
        (t) =>
          String(t.tour_id).toLowerCase() === tourParam.toLowerCase() ||
          String(t.slug || '').toLowerCase() === tourParam.toLowerCase()
      );
    }

    if (matchedTour) {
      state.selectedTourId = String(matchedTour.tour_id);
      const tourSel = document.getElementById('reg-tour-select');
      if (tourSel) tourSel.value = state.selectedTourId;
      populateScheduleSelectForTour(state.selectedTourId);
    }

    if (matchedSch) {
      state.selectedScheduleId = String(matchedSch.schedule_id);
      const schSel = document.getElementById('reg-schedule-select');
      if (schSel) schSel.value = state.selectedScheduleId;
      document.getElementById('custom-dates-wrap')?.classList.add('hidden');
      showLockedTripCard(matchedTour, matchedSch);
    }
  }

  function showLockedTripCard(tour, schedule) {
    const card = document.getElementById('locked-trip-card');
    const manualBox = document.getElementById('manual-trip-box');
    const titleEl = document.getElementById('locked-tour-title');
    const datesEl = document.getElementById('locked-trip-dates');
    const noteEl = document.getElementById('locked-trip-note');

    if (titleEl) titleEl.textContent = tour?.title || schedule?.tour_id || 'Hành trình GO WITH SU';
    if (datesEl && schedule) {
      const range = `${cfg.formatDateVN(schedule.start_date)} → ${cfg.formatDateVN(schedule.end_date)}`;
      datesEl.textContent = `Khởi hành: ${range}${schedule.slots_status ? ` · ${schedule.slots_status}` : ''}`;
    }
    if (noteEl) {
      if (schedule?.note) {
        noteEl.textContent = schedule.note;
        noteEl.classList.remove('hidden');
      } else {
        noteEl.classList.add('hidden');
      }
    }

    state.lockedTrip = true;
    card?.classList.remove('hidden');
    manualBox?.classList.add('hidden');
  }

  function bindEvents() {
    document.getElementById('btn-change-trip')?.addEventListener('click', () => {
      state.lockedTrip = false;
      document.getElementById('locked-trip-card')?.classList.add('hidden');
      document.getElementById('manual-trip-box')?.classList.remove('hidden');
    });

    document.getElementById('reg-tour-select')?.addEventListener('change', (e) => {
      state.selectedTourId = e.target.value;
      state.selectedScheduleId = '';
      populateScheduleSelectForTour(state.selectedTourId);
    });

    document.getElementById('reg-schedule-select')?.addEventListener('change', (e) => {
      state.selectedScheduleId = e.target.value;
      document.getElementById('custom-dates-wrap')?.classList.toggle('hidden', Boolean(e.target.value));
    });

    document.getElementById('btn-clear-saved-profile')?.addEventListener('click', () => {
      try {
        localStorage.removeItem(SAVED_PROFILE_KEY);
      } catch (err) {
        // Ignore
      }
      document.getElementById('saved-profile-banner')?.classList.add('hidden');
      state.members[0] = createEmptyMember();
      renderMembers();
      cfg.showToast('Đã xóa thông tin tự điền để nhập mới.', 'info', 2000);
    });

    document.getElementById('btn-add-member')?.addEventListener('click', () => {
      const firstPickup = state.members[0]?.pickup_point || '';
      state.members.push(createEmptyMember({ pickup_point: firstPickup }));
      renderMembers();
      const cards = document.querySelectorAll('#members-container [data-member-card]');
      cards[cards.length - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    document.getElementById('quick-register-form')?.addEventListener('submit', handleSubmitRegistration);

    document.getElementById('btn-confirm-zalo')?.addEventListener('click', () => {
      if (!state.lastSubmission) return;
      cfg.openZaloConsultation({
        phone: state.config.zalo_phone,
        oaLink: state.config.zalo_oa_link,
        message: state.lastSubmission.zaloSummary,
      });
    });

    document.getElementById('btn-register-another')?.addEventListener('click', () => {
      state.members = [createEmptyMember()];
      renderMembers();
      document.getElementById('register-success-screen')?.classList.add('hidden');
      document.getElementById('register-form-screen')?.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function renderMembers() {
    const container = document.getElementById('members-container');
    if (!container) return;

    container.innerHTML = state.members
      .map((m, idx) => {
        const isFirst = idx === 0;
        return `
          <section data-member-card="${idx}" class="bg-white rounded-xl border border-neutral-200 p-5 sm:p-6 space-y-4">
            <div class="flex items-center justify-between gap-3 pb-3 border-b border-neutral-100">
              <div class="flex items-center gap-2">
                <span class="w-6 h-6 rounded-full bg-[#2a4d14] text-white text-xs font-bold flex items-center justify-center">${idx + 1}</span>
                <h3 class="text-sm font-bold text-[#111111]">
                  ${isFirst ? 'Thông tin thành viên chính' : `Thành viên đi cùng #${idx + 1}`}
                </h3>
              </div>
              ${
                !isFirst
                  ? `<button type="button" data-remove-member="${idx}" class="text-xs font-medium text-red-600 hover:underline">Xóa</button>`
                  : ''
              }
            </div>

            <!-- Personal & Insurance Info -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label class="block text-xs font-semibold text-neutral-700 mb-1">Họ và tên (theo CCCD) *</label>
                <input
                  type="text"
                  required
                  data-m-idx="${idx}"
                  data-m-field="full_name"
                  value="${cfg.escapeHtml(m.full_name)}"
                  placeholder="Nguyễn Minh Anh"
                  class="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 text-sm focus:outline-none focus:border-[#2a4d14]"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-neutral-700 mb-1">Số điện thoại Zalo *</label>
                <input
                  type="tel"
                  required
                  data-m-idx="${idx}"
                  data-m-field="zalo_phone"
                  value="${cfg.escapeHtml(m.zalo_phone)}"
                  placeholder="09xx xxx xxx"
                  class="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 text-sm focus:outline-none focus:border-[#2a4d14]"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-neutral-700 mb-1">Số CCCD / CMND (mua bảo hiểm) *</label>
                <input
                  type="text"
                  inputmode="numeric"
                  required
                  data-m-idx="${idx}"
                  data-m-field="cccd"
                  value="${cfg.escapeHtml(m.cccd)}"
                  placeholder="001200012345"
                  class="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 text-sm font-mono focus:outline-none focus:border-[#2a4d14]"
                />
              </div>

              <div class="grid grid-cols-2 gap-2.5">
                <div>
                  <label class="block text-xs font-semibold text-neutral-700 mb-1">Ngày sinh *</label>
                  <input
                    type="date"
                    required
                    data-m-idx="${idx}"
                    data-m-field="dob"
                    value="${cfg.escapeHtml(m.dob)}"
                    class="w-full px-3 py-2.5 rounded-lg border border-neutral-300 text-sm focus:outline-none focus:border-[#2a4d14]"
                  />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-neutral-700 mb-1">Giới tính</label>
                  <select
                    data-m-idx="${idx}"
                    data-m-field="gender"
                    class="w-full px-3 py-2.5 rounded-lg border border-neutral-300 bg-white text-sm focus:outline-none focus:border-[#2a4d14]"
                  >
                    <option value="Nam" ${m.gender === 'Nam' ? 'selected' : ''}>Nam</option>
                    <option value="Nữ" ${m.gender === 'Nữ' ? 'selected' : ''}>Nữ</option>
                    <option value="Khác" ${m.gender === 'Khác' ? 'selected' : ''}>Khác</option>
                  </select>
                </div>
              </div>
            </div>

            <!-- Logistics & Emergency -->
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label class="block text-xs font-semibold text-neutral-700 mb-1">Điểm đón</label>
                <input
                  type="text"
                  data-m-idx="${idx}"
                  data-m-field="pickup_point"
                  value="${cfg.escapeHtml(m.pickup_point)}"
                  placeholder="VD: Hà Nội / Mỹ Đình"
                  class="w-full px-3.5 py-2 rounded-lg border border-neutral-300 text-sm focus:outline-none focus:border-[#2a4d14]"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-neutral-700 mb-1">Chế độ ăn / Dị ứng</label>
                <input
                  type="text"
                  data-m-idx="${idx}"
                  data-m-field="diet_note"
                  value="${cfg.escapeHtml(m.diet_note)}"
                  placeholder="Ăn thường / Ăn chay..."
                  class="w-full px-3.5 py-2 rounded-lg border border-neutral-300 text-sm focus:outline-none focus:border-[#2a4d14]"
                />
              </div>

              <div>
                <label class="block text-xs font-semibold text-neutral-700 mb-1">Liên hệ khẩn cấp</label>
                <input
                  type="text"
                  data-m-idx="${idx}"
                  data-m-field="emergency_contact"
                  value="${cfg.escapeHtml(m.emergency_contact)}"
                  placeholder="Tên người thân + SĐT"
                  class="w-full px-3.5 py-2 rounded-lg border border-neutral-300 text-sm focus:outline-none focus:border-[#2a4d14]"
                />
              </div>
            </div>

            <!-- Extras: Gậy, Balo, Huy chương + Tên khắc trên huy chương -->
            <div class="p-4 rounded-xl bg-[#faf9f6] border border-neutral-200 space-y-3">
              <span class="block text-xs font-bold text-[#111111]">Tùy chọn thêm</span>

              <div class="grid grid-cols-3 gap-2">
                <label class="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border cursor-pointer transition-colors text-xs sm:text-sm font-medium ${
                  m.need_pole
                    ? 'border-[#2a4d14] bg-[#f4f7f1] text-[#2a4d14]'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-[#2a4d14]'
                }">
                  <input
                    type="checkbox"
                    data-m-idx="${idx}"
                    data-m-check="need_pole"
                    ${m.need_pole ? 'checked' : ''}
                    class="w-4 h-4 accent-[#2a4d14]"
                  />
                  <span>Gậy</span>
                </label>

                <label class="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border cursor-pointer transition-colors text-xs sm:text-sm font-medium ${
                  m.need_backpack
                    ? 'border-[#2a4d14] bg-[#f4f7f1] text-[#2a4d14]'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-[#2a4d14]'
                }">
                  <input
                    type="checkbox"
                    data-m-idx="${idx}"
                    data-m-check="need_backpack"
                    ${m.need_backpack ? 'checked' : ''}
                    class="w-4 h-4 accent-[#2a4d14]"
                  />
                  <span>Balo</span>
                </label>

                <label class="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border cursor-pointer transition-colors text-xs sm:text-sm font-medium ${
                  m.need_medal
                    ? 'border-[#2a4d14] bg-[#f4f7f1] text-[#2a4d14]'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-[#2a4d14]'
                }">
                  <input
                    type="checkbox"
                    data-m-idx="${idx}"
                    data-m-check="need_medal"
                    ${m.need_medal ? 'checked' : ''}
                    class="w-4 h-4 accent-[#2a4d14]"
                  />
                  <span>Huy chương</span>
                </label>
              </div>

              <div data-medal-name-wrap="${idx}" class="${m.need_medal ? '' : 'hidden'} pt-1">
                <label class="block text-xs font-semibold text-[#2a4d14] mb-1">Tên khắc trên huy chương *</label>
                <input
                  type="text"
                  data-m-idx="${idx}"
                  data-m-field="medal_name"
                  ${m.need_medal ? 'required' : ''}
                  maxlength="60"
                  value="${cfg.escapeHtml(m.medal_name)}"
                  placeholder="VD: MINH ANH (hoặc nickname muốn khắc)"
                  class="w-full px-3.5 py-2.5 rounded-lg border border-[#2a4d14]/40 bg-white text-sm font-medium focus:outline-none focus:border-[#2a4d14]"
                />
              </div>
            </div>

            <!-- Optional Health/Extra Note -->
            <div>
              <label class="block text-xs font-semibold text-neutral-700 mb-1">Ghi chú thêm (tùy chọn)</label>
              <input
                type="text"
                data-m-idx="${idx}"
                data-m-field="note"
                value="${cfg.escapeHtml(m.note)}"
                placeholder="Lưu ý sức khỏe, yêu cầu lều chung hoặc ghi chú riêng..."
                class="w-full px-3.5 py-2 rounded-lg border border-neutral-300 text-sm focus:outline-none focus:border-[#2a4d14]"
              />
            </div>
          </section>
        `;
      })
      .join('');

    container.querySelectorAll('[data-m-field]').forEach((el) => {
      const eventName = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(eventName, (e) => {
        const idx = Number(el.dataset.mIdx);
        const field = el.dataset.mField;
        if (state.members[idx]) {
          state.members[idx][field] = e.target.value;
        }
      });
    });

    container.querySelectorAll('[data-m-check]').forEach((cb) => {
      cb.addEventListener('change', (e) => {
        const idx = Number(cb.dataset.mIdx);
        const field = cb.dataset.mCheck;
        if (!state.members[idx]) return;
        state.members[idx][field] = e.target.checked;
        if (field === 'need_medal' && e.target.checked && !state.members[idx].medal_name && state.members[idx].full_name) {
          state.members[idx].medal_name = state.members[idx].full_name;
        }
        renderMembers();
        if (field === 'need_medal' && e.target.checked) {
          const medalInput = container.querySelector(`[data-medal-name-wrap="${idx}"] input`);
          medalInput?.focus();
        }
      });
    });

    container.querySelectorAll('[data-remove-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.removeMember);
        if (idx > 0 && idx < state.members.length) {
          state.members.splice(idx, 1);
          renderMembers();
        }
      });
    });
  }

  function resolveSelectedTripMeta() {
    const tourSel = document.getElementById('reg-tour-select');
    const schSel = document.getElementById('reg-schedule-select');
    const customDates = document.getElementById('reg-custom-dates')?.value.trim() || '';

    const tourId = state.selectedTourId || tourSel?.value || '';
    const scheduleId = state.selectedScheduleId || schSel?.value || '';

    const tour = state.tours.find((t) => String(t.tour_id) === String(tourId));
    const schedule = state.schedules.find((s) => String(s.schedule_id) === String(scheduleId));

    const resolvedTour =
      tour || (schedule ? state.tours.find((t) => String(t.tour_id) === String(schedule.tour_id)) : null);

    const tourTitle = resolvedTour?.title || (tourId === 'CUSTOM' ? 'Theo trao đổi Zalo' : tourId || 'Hành trình GO WITH SU');
    const tripDates = schedule
      ? `${cfg.formatDateVN(schedule.start_date)} → ${cfg.formatDateVN(schedule.end_date)}`
      : customDates || 'Theo lịch trao đổi Zalo';

    return {
      tour_id: resolvedTour?.tour_id || tourId,
      schedule_id: schedule?.schedule_id || scheduleId,
      tour_title: tourTitle,
      trip_dates: tripDates,
    };
  }

  async function handleSubmitRegistration(e) {
    e.preventDefault();

    const trip = resolveSelectedTripMeta();
    if (!trip.tour_id && !state.lockedTrip) {
      cfg.showToast('Vui lòng chọn cung đường bạn muốn tham gia.', 'error');
      document.getElementById('reg-tour-select')?.focus();
      return;
    }

    const cleanedMembers = state.members.map((m) => ({
      ...m,
      full_name: (m.full_name || '').trim(),
      zalo_phone: cfg.normalizeVNPhone(m.zalo_phone) || (m.zalo_phone || '').trim(),
      cccd: (m.cccd || '').trim(),
      medal_name: m.need_medal ? (m.medal_name || m.full_name || '').trim() : '',
    }));

    for (let i = 0; i < cleanedMembers.length; i++) {
      const m = cleanedMembers[i];
      if (!m.full_name || !m.zalo_phone || !m.cccd || !m.dob) {
        cfg.showToast(`Vui lòng điền đủ Họ tên, SĐT Zalo, CCCD và Ngày sinh cho thành viên #${i + 1}.`, 'error');
        return;
      }
      if (m.need_medal && !m.medal_name) {
        cfg.showToast(`Vui lòng nhập tên khắc trên huy chương cho thành viên #${i + 1}.`, 'error');
        return;
      }
    }

    const submitBtn = document.getElementById('reg-submit-btn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang gửi thông tin đăng ký...';

    try {
      const resp = await fetch(resolveRegistrationsUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit',
          schedule_id: trip.schedule_id,
          tour_id: trip.tour_id,
          tour_title: trip.tour_title,
          trip_dates: trip.trip_dates,
          members: cleanedMembers,
        }),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('Hệ thống đăng ký chưa sẵn sàng. Vui lòng thử lại sau ít phút.');
      }
      const payload = await resp.json();
      if (!resp.ok || payload.status !== 'success') {
        throw new Error(payload.message || 'Gửi đăng ký thất bại.');
      }

      // Save Member #1 profile locally for 5-second repeat registration next trip
      saveTrekkerProfile(cleanedMembers[0]);

      const regCode = payload.data.reg_code;
      const memberLines = cleanedMembers.map((m, i) => {
        const extras = [];
        if (m.need_pole) extras.push('Gậy');
        if (m.need_backpack) extras.push('Balo');
        if (m.need_medal) extras.push(`Huy chương (${m.medal_name})`);
        return `${i + 1}. ${m.full_name} - ${m.zalo_phone}${extras.length ? ` [${extras.join(', ')}]` : ''}`;
      });

      const zaloSummary = [
        `Chào GO WITH SU, mình vừa hoàn tất đăng ký hành trình!`,
        `- Mã đăng ký: ${regCode}`,
        `- Cung đường: ${trip.tour_title}`,
        `- Đợt đi: ${trip.trip_dates}`,
        `- Số lượng: ${cleanedMembers.length} người`,
        ...memberLines,
      ].join('\n');

      state.lastSubmission = { regCode, trip, members: cleanedMembers, zaloSummary };
      renderSuccessScreen();
      cfg.showToast('Đăng ký thành công!', 'success', 3200);
    } catch (err) {
      cfg.showToast(err.message || 'Không thể gửi đăng ký. Vui lòng thử lại.', 'error', 4200);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Hoàn tất đăng ký';
    }
  }

  function renderSuccessScreen() {
    const sub = state.lastSubmission;
    if (!sub) return;

    const codeEl = document.getElementById('success-reg-code');
    const tripEl = document.getElementById('success-trip-summary');
    const listEl = document.getElementById('success-members-summary');

    if (codeEl) codeEl.textContent = `Mã đăng ký: ${sub.regCode}`;
    if (tripEl) tripEl.textContent = `${sub.trip.tour_title} • ${sub.trip.trip_dates}`;

    if (listEl) {
      listEl.innerHTML = sub.members
        .map((m, idx) => {
          const extras = [];
          if (m.need_pole) extras.push('Gậy');
          if (m.need_backpack) extras.push('Balo');
          if (m.need_medal) extras.push(`Huy chương: "${m.medal_name}"`);
          return `
            <div class="pb-2.5 border-b border-neutral-200/70 last:border-b-0 last:pb-0 space-y-0.5">
              <div class="flex items-center justify-between gap-2">
                <span class="font-bold text-[#111111]">${idx + 1}. ${cfg.escapeHtml(m.full_name)}</span>
                <span class="font-mono text-neutral-600">${cfg.escapeHtml(m.zalo_phone)}</span>
              </div>
              <p class="text-neutral-600">CCCD: <span class="font-mono">${cfg.escapeHtml(m.cccd)}</span> · NS: ${cfg.formatDateVN(m.dob)} · ${cfg.escapeHtml(m.gender)}</p>
              ${m.pickup_point ? `<p class="text-neutral-500">Điểm đón: ${cfg.escapeHtml(m.pickup_point)}</p>` : ''}
              ${
                extras.length
                  ? `<p class="text-[#2a4d14] font-medium">Tùy chọn thêm: ${cfg.escapeHtml(extras.join(' · '))}</p>`
                  : '<p class="italic text-neutral-400">Không đăng ký Gậy / Balo / Huy chương</p>'
              }
            </div>
          `;
        })
        .join('');
    }

    document.getElementById('register-form-screen')?.classList.add('hidden');
    document.getElementById('register-success-screen')?.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
})();

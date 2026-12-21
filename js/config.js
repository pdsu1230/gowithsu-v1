/**
 * GoWithSu Trekking, Hiking & Adventure Tour Platform
 * Central configuration, Google Drive media URL helpers, localStorage Cache & UI utilities
 */
(function (global) {
  'use strict';

  const GAS_API_URL =
    'https://script.google.com/macros/s/AKfycby7eLEEPgPYZuQEuV9TOstibGHvbxa-kScgOBmSfx7BAsfngjQYekfASMuGWipKvJdY/exec';

  const CACHE_KEY = 'gowithsu_init_data_v1';
  const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
  const ADMIN_TOKEN_KEY = 'gowithsu_admin_token';
  const GALLERY_FAV_PREFIX = 'gowithsu_fav_album_';

  const CATEGORIES = ['Tất cả', 'Trekking', 'Hiking', 'Phượt'];

  const DIFFICULTY_LABELS = {
    1: 'Nhẹ nhàng',
    2: 'Cơ bản',
    3: 'Trung bình',
    4: 'Thử thách',
    5: 'Chinh phục đỉnh cao',
  };

  // 5 Live Photo Filters synchronized 1:1 between CSS and HTML5 Canvas
  const PHOTO_FILTERS = [
    {
      id: 'original',
      label: 'Gốc',
      cssClass: 'filter-original',
      canvasFilter: 'none',
    },
    {
      id: 'warm',
      label: 'Film ấm',
      cssClass: 'filter-warm',
      canvasFilter: 'sepia(0.22) contrast(1.06) saturate(1.18) brightness(1.03)',
    },
    {
      id: 'vintage',
      label: 'Vintage',
      cssClass: 'filter-vintage',
      canvasFilter: 'sepia(0.38) contrast(0.92) brightness(1.04) saturate(0.82)',
    },
    {
      id: 'vibrant',
      label: 'Rực rỡ',
      cssClass: 'filter-vibrant',
      canvasFilter: 'contrast(1.12) saturate(1.42) brightness(1.03)',
    },
    {
      id: 'bw',
      label: 'Đen trắng',
      cssClass: 'filter-bw',
      canvasFilter: 'grayscale(1) contrast(1.18) brightness(1.02)',
    },
  ];

  // Minimalist Moss Green (#2A4D14), Black & Paper White SVG fallbacks
  const FALLBACK_IMAGES = {
    hero:
      "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900'%3E%3Cdefs%3E%3ClinearGradient id='sky' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0%25' stop-color='%23111111'/%3E%3Cstop offset='55%25' stop-color='%231f3b0e'/%3E%3Cstop offset='100%25' stop-color='%232a4d14'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='1600' height='900' fill='url(%23sky)'/%3E%3Ccircle cx='1180' cy='230' r='110' fill='%23ffffff' opacity='0.09'/%3E%3Cpath d='M0 640 L260 410 L510 560 L820 310 L1140 530 L1380 370 L1600 520 L1600 900 L0 900 Z' fill='%23192f0b' opacity='0.75'/%3E%3Cpath d='M0 720 L340 520 L650 670 L960 440 L1270 640 L1600 490 L1600 900 L0 900 Z' fill='%23111111' opacity='0.82'/%3E%3Cpath d='M0 800 L420 650 L880 770 L1320 620 L1600 740 L1600 900 L0 900 Z' fill='%230a0a0a'/%3E%3C/svg%3E",
    tour:
      "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 560'%3E%3Crect width='800' height='560' fill='%232a4d14'/%3E%3Ccircle cx='610' cy='140' r='54' fill='%23ffffff' opacity='0.14'/%3E%3Cpath d='M0 430 L185 245 L350 375 L525 190 L705 360 L800 295 L800 560 L0 560 Z' fill='%231f3b0e'/%3E%3Cpath d='M0 480 L260 350 L490 455 L690 330 L800 410 L800 560 L0 560 Z' fill='%23111111'/%3E%3C/svg%3E",
    album:
      "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 560'%3E%3Crect width='800' height='560' fill='%2318181b'/%3E%3Cpath d='M0 420 L210 250 L410 390 L610 215 L800 350 L800 560 L0 560 Z' fill='%232a4d14' opacity='0.72'/%3E%3Ccircle cx='400' cy='210' r='50' fill='none' stroke='%23ffffff' stroke-opacity='0.28' stroke-width='3'/%3E%3Ccircle cx='400' cy='210' r='16' fill='%23ffffff' opacity='0.35'/%3E%3C/svg%3E",
  };

  /**
   * Extract Google Drive File ID from raw ID or Drive sharing URL
   */
  function extractDriveFileId(input) {
    if (!input || typeof input !== 'string') return '';
    const trimmed = input.trim();
    if (!trimmed) return '';

    // Already an external data URL or non-Drive http URL
    if (trimmed.startsWith('data:image/')) return trimmed;

    // Match lh3.googleusercontent.com/d/<ID>
    let match = trimmed.match(/googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
    if (match) return match[1];

    // Match drive.google.com/file/d/<ID> or /folders/<ID>
    match = trimmed.match(/drive\.google\.com\/(?:file\/d|folders)\/([a-zA-Z0-9_-]+)/);
    if (match) return match[1];

    // Match ?id=<ID>
    match = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (match) return match[1];

    // Otherwise assume raw Drive ID (strip trailing =w600 etc. if pasted)
    if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed.split('=')[0])) {
      return trimmed.split('=')[0];
    }

    return trimmed;
  }

  /**
   * Build high-speed Google Drive image URL per SPEC.md:
   * - 'w600'  -> Thumbnail / Grid
   * - 'w1600' -> Detail / Lightbox
   * - 's0'    -> Original Download
   */
  function getDriveImageUrl(fileIdOrUrl, size = 'w600', fallbackType = 'tour') {
    const id = extractDriveFileId(fileIdOrUrl);
    if (!id) {
      return FALLBACK_IMAGES[fallbackType] || FALLBACK_IMAGES.tour;
    }
    if (id.startsWith('data:image/') || /^https?:\/\//i.test(id)) {
      return id;
    }
    return `https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=${size}`;
  }

  /**
   * LocalStorage cache for getInitData (TTL 5 minutes)
   */
  function getCachedInitData() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.timestamp || !parsed.data) return null;
      if (Date.now() - parsed.timestamp > CACHE_TTL_MS) {
        return null;
      }
      return parsed.data;
    } catch (err) {
      return null;
    }
  }

  function setCachedInitData(data) {
    try {
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({
          timestamp: Date.now(),
          data,
        })
      );
    } catch (err) {
      // Ignore storage quota errors
    }
  }

  function clearCachedInitData() {
    try {
      localStorage.removeItem(CACHE_KEY);
    } catch (err) {
      // Ignore
    }
  }

  /**
   * Normalize Vietnamese phone number (Google Sheets strips leading 0 on numeric cells)
   */
  function normalizeVNPhone(phone) {
    if (phone === null || phone === undefined) return '';
    let digits = String(phone).replace(/[^\d+]/g, '');
    if (digits.startsWith('+84')) {
      digits = '0' + digits.slice(3);
    } else if (digits.startsWith('84') && digits.length === 11) {
      digits = '0' + digits.slice(2);
    } else if (/^[35789]\d{8}$/.test(digits)) {
      digits = '0' + digits;
    }
    return digits;
  }

  function getZaloUrl(phone, oaLink) {
    const normalized = normalizeVNPhone(phone);
    if (normalized) {
      return `https://zalo.me/${normalized}`;
    }
    if (oaLink && /^https?:\/\//i.test(String(oaLink).trim())) {
      return String(oaLink).trim();
    }
    return 'https://zalo.me/';
  }

  /**
   * Copy text to clipboard with fallback
   */
  async function copyToClipboard(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (err) {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (err) {
      return false;
    }
  }

  /**
   * Core Zalo Conversion Funnel: copy prefill message + toast + open Zalo
   */
  async function openZaloConsultation({ phone, oaLink, message }) {
    const url = getZaloUrl(phone, oaLink);
    const defaultMsg =
      message ||
      'Chào admin, mình muốn nhận tư vấn chi tiết lịch trình và ngày khởi hành tour sắp tới!';

    const copied = await copyToClipboard(defaultMsg);
    if (copied) {
      showToast(
        'Đã sao chép tin nhắn mẫu! Bạn chỉ cần nhấn Dán (Paste) vào khung chat Zalo nhé.',
        'success',
        4500
      );
    } else {
      showToast('Đang mở Zalo để kết nối với đội ngũ tư vấn...', 'info', 3000);
    }

    window.open(url, '_blank', 'noopener,noreferrer');
  }

  /**
   * Floating Toast Notification System
   */
  function showToast(message, type = 'success', duration = 3800) {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      document.body.appendChild(container);
    }

    const styles = {
      success: {
        bg: 'bg-[#2a4d14] text-white border border-[#1f3b0e]',
        icon: '<svg class="w-4 h-4 text-white shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>',
      },
      error: {
        bg: 'bg-[#111111] text-white border border-red-900',
        icon: '<svg class="w-4 h-4 text-red-300 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/></svg>',
      },
      info: {
        bg: 'bg-[#111111] text-white border border-neutral-800',
        icon: '<svg class="w-4 h-4 text-neutral-300 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M13 16h-1v-4h-1m1-4h.01M12 2a10 10 0 100 20 10 10 0 000-20z"/></svg>',
      },
    };

    const cfg = styles[type] || styles.info;
    const toast = document.createElement('div');
    toast.className = `toast-item flex items-start gap-3 px-4 py-3.5 rounded-2xl shadow-xl ${cfg.bg}`;
    toast.innerHTML = `
      ${cfg.icon}
      <p class="text-sm leading-snug font-medium flex-1">${escapeHtml(message)}</p>
      <button type="button" class="text-white/70 hover:text-white ml-1" aria-label="Đóng thông báo">
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
      </button>
    `;

    const dismiss = () => {
      if (toast.dataset.dismissed) return;
      toast.dataset.dismissed = '1';
      toast.classList.add('toast-exit');
      setTimeout(() => toast.remove(), 250);
    };

    toast.querySelector('button').addEventListener('click', dismiss);
    container.appendChild(toast);

    if (duration > 0) {
      setTimeout(dismiss, duration);
    }
  }

  /**
   * Escape HTML special characters
   */
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Format date in dd/MM/yyyy using Asia/Ho_Chi_Minh timezone
   */
  function formatDateVN(dateInput) {
    if (!dateInput) return 'Đang cập nhật';
    try {
      const str = String(dateInput).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        const [y, m, d] = str.split('-');
        return `${d}/${m}/${y}`;
      }
      const date = new Date(str);
      if (Number.isNaN(date.getTime())) return str;
      return new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(date);
    } catch (err) {
      return String(dateInput);
    }
  }

  /**
   * Format date as YYYY-MM-DD for HTML <input type="date">
   */
  function formatDateForInput(dateInput) {
    if (!dateInput) return '';
    try {
      const str = String(dateInput).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
      const date = new Date(str);
      if (Number.isNaN(date.getTime())) return '';
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(date);
      const y = parts.find((p) => p.type === 'year')?.value;
      const m = parts.find((p) => p.type === 'month')?.value;
      const d = parts.find((p) => p.type === 'day')?.value;
      return y && m && d ? `${y}-${m}-${d}` : '';
    } catch (err) {
      return '';
    }
  }

  function formatNumberVN(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return value || '—';
    return new Intl.NumberFormat('vi-VN').format(num);
  }

  /**
   * Render 1-5 mountain icons for tour difficulty (NOT user reviews)
   */
  function renderMountainIcons(level, sizeClass = 'w-4 h-4') {
    const clamped = Math.max(1, Math.min(5, Number(level) || 1));
    let html = `<span class="inline-flex items-center gap-0.5" title="Độ khó cấp ${clamped}/5 (${DIFFICULTY_LABELS[clamped]})">`;
    for (let i = 1; i <= 5; i++) {
      const active = i <= clamped;
      html += `<svg class="${sizeClass} ${active ? 'text-[#2a4d14]' : 'text-neutral-300'}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 4L2 20h20L12 4zm0 4.3L16.8 16h-2.5l-1.9-2.8L10.4 16H7.2L12 8.3z"/>
      </svg>`;
    }
    html += '</span>';
    return html;
  }

  /**
   * Parse itinerary_json safely (handles JSON string or object)
   */
  function parseItineraryJson(raw) {
    const empty = { highlights: [], days: [], included: [], checklist: [] };
    if (!raw) return empty;
    try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!parsed || typeof parsed !== 'object') return empty;
      return {
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
        days: Array.isArray(parsed.days) ? parsed.days : [],
        included: Array.isArray(parsed.included) ? parsed.included : [],
        checklist: Array.isArray(parsed.checklist) ? parsed.checklist : [],
      };
    } catch (err) {
      return empty;
    }
  }

  /**
   * Parse gallery_ids (comma-separated string, JSON array string, or array)
   */
  function parseGalleryIds(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.map((x) => extractDriveFileId(String(x))).filter(Boolean);
    }
    const str = String(raw).trim();
    if (!str) return [];
    if (str.startsWith('[')) {
      try {
        const arr = JSON.parse(str);
        if (Array.isArray(arr)) {
          return arr.map((x) => extractDriveFileId(String(x))).filter(Boolean);
        }
      } catch (err) {
        // Fallback to split
      }
    }
    return str
      .split(/[\n,;]+/)
      .map((item) => extractDriveFileId(item))
      .filter(Boolean);
  }

  /**
   * Vietnamese-friendly URL slugify
   */
  function slugify(text) {
    if (!text) return '';
    return String(text)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  /**
   * Apply global site branding (site_title, footer_about, Zalo links)
   */
  function applySiteConfig(config) {
    if (!config) return;
    const title = config.site_title || 'GO WITH SU';
    document.querySelectorAll('[data-site-title]').forEach((el) => {
      el.textContent = title;
    });
    if (config.footer_about) {
      document.querySelectorAll('[data-footer-about]').forEach((el) => {
        el.textContent = config.footer_about;
      });
    }
    const zaloUrl = getZaloUrl(config.zalo_phone, config.zalo_oa_link);
    const phoneDisplay = normalizeVNPhone(config.zalo_phone);
    document.querySelectorAll('[data-zalo-phone]').forEach((el) => {
      if (phoneDisplay) el.textContent = phoneDisplay;
    });
    document.querySelectorAll('[data-zalo-link]').forEach((el) => {
      el.setAttribute('href', zaloUrl);
    });
  }

  /**
   * Initialize responsive mobile navigation drawer
   */
  function initMobileNav() {
    const toggleBtn = document.getElementById('mobile-menu-btn');
    const mobileMenu = document.getElementById('mobile-menu');
    if (!toggleBtn || !mobileMenu) return;

    toggleBtn.addEventListener('click', () => {
      const isHidden = mobileMenu.classList.toggle('hidden');
      toggleBtn.setAttribute('aria-expanded', String(!isHidden));
    });

    mobileMenu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileMenu.classList.add('hidden');
        toggleBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  const PAGES_PROD_ORIGIN = 'https://gowithsu.io.vn';

  /**
   * Resolve Cloudflare Pages Function endpoint (uses production origin when opened from file:// or localhost)
   */
  function getPagesApiUrl(endpoint) {
    const clean = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const host = window.location.hostname || '';
    if (!host || host === 'localhost' || host === '127.0.0.1' || window.location.protocol === 'file:') {
      return `${PAGES_PROD_ORIGIN}${clean}`;
    }
    return clean;
  }

  /**
   * Lightweight, privacy-friendly page view tracker -> Cloudflare Pages Function (/api/visit)
   */
  function trackPageView(pageKey, label = '') {
    try {
      const host = window.location.hostname || '';
      if (!host || host === 'localhost' || host === '127.0.0.1' || window.location.protocol === 'file:') {
        return;
      }

      const path = `${window.location.pathname || '/'}${window.location.search || ''}`.slice(0, 180);
      const dedupKey = `gowithsu_pv_${pageKey}_${path}`;
      const lastTs = Number(sessionStorage.getItem(dedupKey) || 0);
      if (lastTs && Date.now() - lastTs < 3 * 60 * 1000) {
        return;
      }
      sessionStorage.setItem(dedupKey, String(Date.now()));

      let visitorId = '';
      try {
        visitorId = localStorage.getItem('gowithsu_vid_v1') || '';
        if (!visitorId) {
          visitorId =
            (window.crypto && typeof window.crypto.randomUUID === 'function'
              ? window.crypto.randomUUID()
              : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
          localStorage.setItem('gowithsu_vid_v1', visitorId);
        }
      } catch (err) {
        visitorId = '';
      }

      const device =
        window.innerWidth < 768 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || '')
          ? 'mobile'
          : 'desktop';

      fetch('/api/visit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          page_key: pageKey,
          path,
          label: String(label || '').slice(0, 120),
          visitor_id: visitorId,
          device,
          referrer: document.referrer || '',
        }),
        keepalive: true,
      }).catch(() => {});
    } catch (err) {
      // Never block or error page execution
    }
  }

  global.GoWithSu = {
    GAS_API_URL,
    CACHE_KEY,
    CACHE_TTL_MS,
    ADMIN_TOKEN_KEY,
    GALLERY_FAV_PREFIX,
    CATEGORIES,
    DIFFICULTY_LABELS,
    PHOTO_FILTERS,
    FALLBACK_IMAGES,
    extractDriveFileId,
    getDriveImageUrl,
    getCachedInitData,
    setCachedInitData,
    clearCachedInitData,
    normalizeVNPhone,
    getZaloUrl,
    copyToClipboard,
    openZaloConsultation,
    showToast,
    escapeHtml,
    formatDateVN,
    formatDateForInput,
    formatNumberVN,
    renderMountainIcons,
    parseItineraryJson,
    parseGalleryIds,
    slugify,
    applySiteConfig,
    initMobileNav,
    getPagesApiUrl,
    trackPageView,
  };
})(window);

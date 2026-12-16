/**
 * GoWithSu API Client Wrapper for Google Apps Script Web App
 * Mapped 1:1 with Code.gs (doGet / doPost)
 * Uses Content-Type: text/plain;charset=utf-8 on POST to avoid CORS preflight
 */
(function (global) {
  'use strict';

  const cfg = global.GoWithSu;

  function getAdminToken() {
    try {
      return sessionStorage.getItem(cfg.ADMIN_TOKEN_KEY) || '';
    } catch (err) {
      return '';
    }
  }

  function setAdminToken(token) {
    try {
      if (token) {
        sessionStorage.setItem(cfg.ADMIN_TOKEN_KEY, token);
      } else {
        sessionStorage.removeItem(cfg.ADMIN_TOKEN_KEY);
      }
    } catch (err) {
      // Ignore
    }
  }

  async function parseResponse(response) {
    const text = await response.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (err) {
      throw new Error('Phản hồi từ máy chủ không hợp lệ. Vui lòng thử lại.');
    }

    if (json.status === 'error' || json.success === false || json.error) {
      const msg = json.message || json.error || 'Đã xảy ra lỗi khi xử lý yêu cầu.';
      if (/phiên đăng nhập|hết hạn|unauthorized|invalid token/i.test(msg)) {
        setAdminToken('');
        window.dispatchEvent(new CustomEvent('admin:unauthorized', { detail: msg }));
      }
      throw new Error(msg);
    }

    return json.data !== undefined ? json.data : json;
  }

  /**
   * Perform GET request to Google Apps Script
   */
  async function apiGet(action, params = {}) {
    const url = new URL(cfg.GAS_API_URL);
    url.searchParams.set('action', action);
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        url.searchParams.set(key, String(val));
      }
    });

    const response = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
    });

    if (!response.ok) {
      throw new Error(`Lỗi kết nối máy chủ (${response.status})`);
    }
    return parseResponse(response);
  }

  /**
   * Perform POST request using text/plain to prevent CORS preflight (OPTIONS)
   */
  async function apiPost(action, payload = {}, options = {}) {
    const { requireAuth = false } = options;
    const body = {
      action,
      ...payload,
    };

    if (requireAuth) {
      const token = getAdminToken();
      if (!token) {
        window.dispatchEvent(new CustomEvent('admin:unauthorized'));
        throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      }
      body.token = token;
    }

    const response = await fetch(cfg.GAS_API_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new Error(`Lỗi kết nối máy chủ (${response.status})`);
    }
    return parseResponse(response);
  }

  /**
   * Public: Fetch initial data with 5-minute localStorage caching
   */
  async function getInitData(forceRefresh = false) {
    if (!forceRefresh) {
      const cached = cfg.getCachedInitData();
      if (cached) {
        return cached;
      }
    }

    const data = await apiGet('getInitData');
    const normalized = {
      config: data.config || {},
      tours: Array.isArray(data.tours) ? data.tours : [],
      schedules: Array.isArray(data.schedules) ? data.schedules : [],
      albums: Array.isArray(data.albums) ? data.albums : [],
    };
    cfg.setCachedInitData(normalized);
    return normalized;
  }

  /**
   * Public: Submit consultation lead -> Code.gs: createLead(payload.data)
   */
  async function createLead(leadData) {
    return apiPost('createLead', { data: leadData });
  }

  /**
   * Public: Unlock photo album -> Code.gs: unlockAlbum(payload.album_id, payload.pin_code)
   */
  async function unlockAlbum(album_id, pin_code) {
    return apiPost('unlockAlbum', { album_id, pin_code: String(pin_code) });
  }

  /**
   * Admin: Login -> Code.gs: adminLogin(payload.password)
   */
  async function adminLogin(password) {
    const data = await apiPost('adminLogin', { password });
    const token = data?.token || (typeof data === 'string' ? data : '');
    if (!token) {
      throw new Error('Không nhận được mã phiên đăng nhập từ máy chủ.');
    }
    setAdminToken(token);
    return data;
  }

  /**
   * Admin: Get all 5 sheets -> Code.gs: getAdminData()
   */
  async function getAdminData() {
    const data = await apiPost('getAdminData', {}, { requireAuth: true });
    return {
      config: data.config || {},
      tours: Array.isArray(data.tours) ? data.tours : [],
      schedules: Array.isArray(data.schedules) ? data.schedules : [],
      leads: Array.isArray(data.leads) ? data.leads : [],
      albums: Array.isArray(data.albums) ? data.albums : [],
    };
  }

  /**
   * Admin: Generic saveRecord(table, data) & deleteRecord(table, id)
   */
  async function saveRecord(table, data) {
    const res = await apiPost('saveRecord', { table, data }, { requireAuth: true });
    cfg.clearCachedInitData();
    return res;
  }

  async function deleteRecord(table, id) {
    const res = await apiPost('deleteRecord', { table, id }, { requireAuth: true });
    cfg.clearCachedInitData();
    return res;
  }

  // Convenience wrappers mapped directly to Code.gs tables
  const saveTour = (tourData) => saveRecord('Tours', tourData);
  const deleteTour = (tourId) => deleteRecord('Tours', tourId);

  const saveSchedule = (scheduleData) => saveRecord('Schedules', scheduleData);
  const deleteSchedule = (scheduleId) => deleteRecord('Schedules', scheduleId);

  const saveLead = (leadData) => saveRecord('Leads', leadData);
  const deleteLead = (leadId) => deleteRecord('Leads', leadId);

  const saveAlbum = (albumData) => saveRecord('Photo_Albums', albumData);
  const deleteAlbum = (albumId) => deleteRecord('Photo_Albums', albumId);

  const updateConfig = (configData) => saveRecord('Config', configData);

  /**
   * Admin: Create Drive folder -> Code.gs: createAlbumFolder(payload.folderName)
   */
  async function createAlbumFolder(folderName) {
    return apiPost('createAlbumFolder', { folderName }, { requireAuth: true });
  }

  /**
   * Admin: Upload compressed Base64 Data URL -> Code.gs: uploadImage(payload.folderType, payload.base64, payload.filename)
   * folderType: 'SYSTEM' | 'TOUR' | 'ALBUM'
   * base64: full Data URL ("data:image/jpeg;base64,...")
   */
  async function uploadImage({ folderType = 'TOUR', base64, filename }) {
    return apiPost(
      'uploadImage',
      { folderType, base64, filename },
      { requireAuth: true }
    );
  }

  global.GoWithSuAPI = {
    getAdminToken,
    setAdminToken,
    apiGet,
    apiPost,
    getInitData,
    createLead,
    unlockAlbum,
    adminLogin,
    getAdminData,
    saveRecord,
    deleteRecord,
    saveTour,
    deleteTour,
    saveSchedule,
    deleteSchedule,
    saveLead,
    deleteLead,
    saveAlbum,
    deleteAlbum,
    createAlbumFolder,
    updateConfig,
    uploadImage,
  };
})(window);

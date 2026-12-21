/**
 * Cloudflare Pages Function: POST /api/registrations
 * Handles quick trekker registration form submissions (single or group members)
 * and Admin roster management (list, status update, delete) backed by Cloudflare D1 (ANALYTICS_DB).
 */

const GAS_API_URL =
  'https://script.google.com/macros/s/AKfycby7eLEEPgPYZuQEuV9TOstibGHvbxa-kScgOBmSfx7BAsfngjQYekfASMuGWipKvJdY/exec';

const verifiedAdminCache = new Map();
const ADMIN_CACHE_TTL_MS = 10 * 60 * 1000;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Token, Authorization',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

function cleanStr(val, maxLen = 160) {
  return String(val || '')
    .trim()
    .slice(0, maxLen);
}

async function verifyAdminToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [expiryStr] = token.split('.');
  const expiry = Number(expiryStr);
  if (!Number.isFinite(expiry) || Date.now() > expiry) {
    verifiedAdminCache.delete(token);
    return false;
  }

  const cachedUntil = verifiedAdminCache.get(token);
  if (cachedUntil && Date.now() < cachedUntil) return true;

  try {
    const resp = await fetch(GAS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'verifyAdminToken', token }),
      redirect: 'follow',
    });
    if (!resp.ok) return false;
    const data = await resp.json();
    const isValid =
      data &&
      (data.status === 'success' || /Unknown POST action/i.test(String(data.message || '')));
    if (isValid) {
      verifiedAdminCache.set(token, Math.min(expiry, Date.now() + ADMIN_CACHE_TTL_MS));
    }
    return Boolean(isValid);
  } catch (err) {
    return false;
  }
}

function generateRegCode() {
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const mm = String(vnNow.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(vnNow.getUTCDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `REG-${mm}${dd}-${rand}`;
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env || !env.ANALYTICS_DB) {
    return json({ status: 'error', message: 'Chưa gắn cơ sở dữ liệu Cloudflare D1 (ANALYTICS_DB).' }, 503);
  }

  let body = {};
  try {
    body = await request.json();
  } catch (err) {
    return json({ status: 'error', message: 'Dữ liệu gửi lên không hợp lệ.' }, 400);
  }

  const db = env.ANALYTICS_DB;
  const action = String(body.action || 'submit').trim();

  // =========================================================================
  // 1. PUBLIC SUBMISSION: Single or Group Trekker Registration
  // =========================================================================
  if (action === 'submit') {
    const rawMembers = Array.isArray(body.members) ? body.members : [];
    if (!rawMembers.length) {
      return json({ status: 'error', message: 'Vui lòng nhập ít nhất 1 thành viên đăng ký.' }, 400);
    }
    if (rawMembers.length > 25) {
      return json({ status: 'error', message: 'Mỗi lần đăng ký tối đa 25 thành viên.' }, 400);
    }

    const scheduleId = cleanStr(body.schedule_id, 60);
    const tourId = cleanStr(body.tour_id, 60);
    const tourTitle = cleanStr(body.tour_title, 160);
    const tripDates = cleanStr(body.trip_dates, 80);

    const regCode = generateRegCode();
    const groupId = `${regCode}_${Date.now().toString(36)}`;
    const stmts = [];

    for (let i = 0; i < rawMembers.length; i++) {
      const m = rawMembers[i] || {};
      const fullName = cleanStr(m.full_name, 100);
      const zaloPhone = cleanStr(m.zalo_phone, 30);
      if (!fullName || !zaloPhone) {
        return json(
          {
            status: 'error',
            message: `Thành viên #${i + 1} cần điền đầy đủ Họ tên và Số điện thoại Zalo.`,
          },
          400
        );
      }

      const needMedal = m.need_medal ? 1 : 0;
      const medalName = needMedal ? cleanStr(m.medal_name, 60) : '';

      stmts.push(
        db
          .prepare(
            `INSERT INTO tour_registrations (
               reg_code, group_id, schedule_id, tour_id, tour_title, trip_dates,
               full_name, cccd, dob, gender, zalo_phone,
               pickup_point, diet_note, emergency_contact,
               need_pole, need_backpack, need_medal, medal_name,
               note, status, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', datetime('now'))`
          )
          .bind(
            regCode,
            groupId,
            scheduleId,
            tourId,
            tourTitle,
            tripDates,
            fullName,
            cleanStr(m.cccd, 32),
            cleanStr(m.dob, 20),
            cleanStr(m.gender, 20),
            zaloPhone,
            cleanStr(m.pickup_point, 120),
            cleanStr(m.diet_note, 120),
            cleanStr(m.emergency_contact, 120),
            m.need_pole ? 1 : 0,
            m.need_backpack ? 1 : 0,
            needMedal,
            medalName,
            cleanStr(m.note, 260)
          )
      );
    }

    try {
      await db.batch(stmts);
      return json({
        status: 'success',
        data: {
          reg_code: regCode,
          group_id: groupId,
          count: stmts.length,
        },
      });
    } catch (err) {
      return json({ status: 'error', message: 'Không thể lưu thông tin đăng ký. Vui lòng thử lại.' }, 500);
    }
  }

  // =========================================================================
  // 2. ADMIN ENDPOINTS (PROTECTED BY X-ADMIN-TOKEN)
  // =========================================================================
  const authHeader = request.headers.get('authorization') || '';
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const token = (request.headers.get('x-admin-token') || bearer || '').trim();

  const isAdmin = await verifyAdminToken(token);
  if (!isAdmin) {
    return json({ status: 'error', message: 'Phiên đăng nhập quản trị không hợp lệ.' }, 401);
  }

  try {
    if (action === 'list') {
      const res = await db
        .prepare(
          `SELECT id, reg_code, group_id, schedule_id, tour_id, tour_title, trip_dates,
                  full_name, cccd, dob, gender, zalo_phone,
                  pickup_point, diet_note, emergency_contact,
                  need_pole, need_backpack, need_medal, medal_name,
                  note, status, created_at
           FROM tour_registrations
           ORDER BY id DESC
           LIMIT 1000`
        )
        .all();

      return json({ status: 'success', data: res.results || [] });
    }

    if (action === 'updateStatus') {
      const id = Number(body.id);
      const allowed = new Set(['NEW', 'CONFIRMED', 'COMPLETED', 'CANCELLED']);
      const status = String(body.status || '').toUpperCase();
      if (!Number.isFinite(id) || !allowed.has(status)) {
        return json({ status: 'error', message: 'Trạng thái hoặc ID không hợp lệ.' }, 400);
      }
      await db.prepare(`UPDATE tour_registrations SET status = ? WHERE id = ?`).bind(status, id).run();
      return json({ status: 'success', data: { id, status } });
    }

    if (action === 'delete') {
      const id = Number(body.id);
      if (!Number.isFinite(id)) {
        return json({ status: 'error', message: 'ID không hợp lệ.' }, 400);
      }
      await db.prepare(`DELETE FROM tour_registrations WHERE id = ?`).bind(id).run();
      return json({ status: 'success', data: { deleted: true, id } });
    }

    return json({ status: 'error', message: 'Unknown registrations action: ' + action }, 400);
  } catch (err) {
    return json({ status: 'error', message: err?.message || 'Lỗi xử lý danh sách đăng ký.' }, 500);
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

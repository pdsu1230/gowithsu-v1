/**
 * Cloudflare Pages Function: GET /api/stats
 * Returns aggregated traffic analytics from Cloudflare D1 (ANALYTICS_DB) for Admin Dashboard.
 * Protected by the existing GO WITH SU Admin token verified against Google Apps Script.
 */

const GAS_API_URL =
  'https://script.google.com/macros/s/AKfycby7eLEEPgPYZuQEuV9TOstibGHvbxa-kScgOBmSfx7BAsfngjQYekfASMuGWipKvJdY/exec';

// Short-lived isolate memory cache for verified admin tokens (10 minutes)
const verifiedTokenCache = new Map();
const TOKEN_CACHE_TTL_MS = 10 * 60 * 1000;

function getVietnamDateStr(offsetDays = 0) {
  const vnNow = Date.now() + 7 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000;
  return new Date(vnNow).toISOString().slice(0, 10);
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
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

async function verifyAdminToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;

  const [expiryStr] = token.split('.');
  const expiry = Number(expiryStr);
  if (!Number.isFinite(expiry) || Date.now() > expiry) {
    verifiedTokenCache.delete(token);
    return false;
  }

  const cachedUntil = verifiedTokenCache.get(token);
  if (cachedUntil && Date.now() < cachedUntil) {
    return true;
  }

  try {
    const resp = await fetch(GAS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'verifyAdminToken', token }),
      redirect: 'follow',
    });
    if (!resp.ok) return false;
    const data = await resp.json();
    // Code.gs checks verifyToken(payload.token) BEFORE action dispatch:
    // invalid token -> "Phiên đăng nhập hết hạn hoặc không hợp lệ."
    // valid token   -> status === 'success' OR "Unknown POST action: verifyAdminToken"
    const isValid =
      data &&
      (data.status === 'success' ||
        /Unknown POST action/i.test(String(data.message || '')));

    if (isValid) {
      verifiedTokenCache.set(token, Math.min(expiry, Date.now() + TOKEN_CACHE_TTL_MS));
    }
    return Boolean(isValid);
  } catch (err) {
    return false;
  }
}

export async function onRequestGet(context) {
  const { request, env } = context;

  const authHeader = request.headers.get('authorization') || '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const token = (request.headers.get('x-admin-token') || bearerToken || '').trim();

  const ok = await verifyAdminToken(token);
  if (!ok) {
    return json({ status: 'error', message: 'Phiên đăng nhập quản trị không hợp lệ.' }, 401);
  }

  if (!env || !env.ANALYTICS_DB) {
    return json({ status: 'error', message: 'Chưa gắn cơ sở dữ liệu thống kê (ANALYTICS_DB).' }, 503);
  }

  const url = new URL(request.url);
  const rawDays = Number(url.searchParams.get('days') || 14);
  const days = Math.max(7, Math.min(90, Number.isFinite(rawDays) ? Math.round(rawDays) : 14));

  const today = getVietnamDateStr(0);
  const start7 = getVietnamDateStr(-6);
  const start30 = getVietnamDateStr(-29);
  const startSeries = getVietnamDateStr(-(days - 1));

  try {
    const db = env.ANALYTICS_DB;
    const [summaryRes, seriesRes, pagesRes, toursRes, devicesRes, referrersRes] = await db.batch([
      db
        .prepare(
          `SELECT
             COUNT(*) AS total_views,
             COUNT(DISTINCT visitor_hash) AS total_visitors,
             SUM(CASE WHEN day = ? THEN 1 ELSE 0 END) AS today_views,
             COUNT(DISTINCT CASE WHEN day = ? THEN visitor_hash END) AS today_visitors,
             SUM(CASE WHEN day >= ? THEN 1 ELSE 0 END) AS last7_views,
             COUNT(DISTINCT CASE WHEN day >= ? THEN visitor_hash END) AS last7_visitors,
             SUM(CASE WHEN day >= ? THEN 1 ELSE 0 END) AS last30_views,
             COUNT(DISTINCT CASE WHEN day >= ? THEN visitor_hash END) AS last30_visitors
           FROM page_views`
        )
        .bind(today, today, start7, start7, start30, start30),

      db
        .prepare(
          `SELECT day, COUNT(*) AS views, COUNT(DISTINCT visitor_hash) AS visitors
           FROM page_views
           WHERE day >= ?
           GROUP BY day
           ORDER BY day ASC`
        )
        .bind(startSeries),

      db
        .prepare(
          `SELECT page_key, COUNT(*) AS views, COUNT(DISTINCT visitor_hash) AS visitors
           FROM page_views
           WHERE day >= ?
           GROUP BY page_key
           ORDER BY views DESC`
        )
        .bind(start30),

      db
        .prepare(
          `SELECT
             CASE WHEN label != '' THEN label ELSE path END AS title,
             path,
             COUNT(*) AS views,
             COUNT(DISTINCT visitor_hash) AS visitors
           FROM page_views
           WHERE page_key = 'tour-detail' AND day >= ?
           GROUP BY path
           ORDER BY views DESC
           LIMIT 10`
        )
        .bind(start30),

      db
        .prepare(
          `SELECT device, COUNT(*) AS views
           FROM page_views
           WHERE day >= ?
           GROUP BY device
           ORDER BY views DESC`
        )
        .bind(start30),

      db
        .prepare(
          `SELECT
             CASE WHEN referrer_host != '' THEN referrer_host ELSE 'Trực tiếp' END AS source,
             COUNT(*) AS views
           FROM page_views
           WHERE day >= ?
           GROUP BY source
           ORDER BY views DESC
           LIMIT 6`
        )
        .bind(start30),
    ]);

    const s = (summaryRes.results && summaryRes.results[0]) || {};

    // Fill zero-visit days for a continuous chart series
    const seriesMap = new Map();
    (seriesRes.results || []).forEach((row) => {
      seriesMap.set(row.day, {
        day: row.day,
        views: Number(row.views) || 0,
        visitors: Number(row.visitors) || 0,
      });
    });

    const daily = [];
    for (let i = -(days - 1); i <= 0; i++) {
      const d = getVietnamDateStr(i);
      daily.push(seriesMap.get(d) || { day: d, views: 0, visitors: 0 });
    }

    return json({
      status: 'success',
      data: {
        today,
        rangeDays: days,
        summary: {
          todayViews: Number(s.today_views) || 0,
          todayVisitors: Number(s.today_visitors) || 0,
          last7Views: Number(s.last7_views) || 0,
          last7Visitors: Number(s.last7_visitors) || 0,
          last30Views: Number(s.last30_views) || 0,
          last30Visitors: Number(s.last30_visitors) || 0,
          totalViews: Number(s.total_views) || 0,
          totalVisitors: Number(s.total_visitors) || 0,
        },
        daily,
        byPage: (pagesRes.results || []).map((r) => ({
          page_key: r.page_key,
          views: Number(r.views) || 0,
          visitors: Number(r.visitors) || 0,
        })),
        topTours: (toursRes.results || []).map((r) => ({
          title: r.title,
          path: r.path,
          views: Number(r.views) || 0,
          visitors: Number(r.visitors) || 0,
        })),
        devices: (devicesRes.results || []).map((r) => ({
          device: r.device,
          views: Number(r.views) || 0,
        })),
        referrers: (referrersRes.results || []).map((r) => ({
          source: r.source,
          views: Number(r.views) || 0,
        })),
      },
    });
  } catch (err) {
    return json({ status: 'error', message: 'Không thể đọc dữ liệu thống kê.' }, 500);
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

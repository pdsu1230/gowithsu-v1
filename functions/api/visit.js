/**
 * Cloudflare Pages Function: POST /api/visit
 * Records lightweight, privacy-friendly page view events into Cloudflare D1 (ANALYTICS_DB).
 */

const BOT_UA_REGEX =
  /bot|crawl|spider|slurp|mediapartners|bingpreview|facebookexternalhit|lighthouse|headlesschrome|prerender|pingdom|uptimerobot|curl|wget|python-requests/i;

function getVietnamDateStr(date = new Date()) {
  const vnTime = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return vnTime.toISOString().slice(0, 10);
}

async function sha256Short(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const arr = Array.from(new Uint8Array(digest));
  return arr
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function sanitizeText(val, maxLen = 160) {
  return String(val || '')
    .trim()
    .slice(0, maxLen);
}

function extractReferrerHost(referrer, currentHost) {
  if (!referrer) return 'Trực tiếp';
  try {
    const u = new URL(referrer);
    const host = (u.hostname || '').replace(/^www\./i, '').toLowerCase();
    if (!host || host === String(currentHost || '').replace(/^www\./i, '').toLowerCase()) {
      return 'Nội bộ / Trực tiếp';
    }
    return host.slice(0, 80);
  } catch (err) {
    return 'Trực tiếp';
  }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env || !env.ANALYTICS_DB) {
    return json({ status: 'skipped', reason: 'ANALYTICS_DB not bound' }, 200);
  }

  const ua = request.headers.get('user-agent') || '';
  if (BOT_UA_REGEX.test(ua)) {
    return json({ status: 'ignored', reason: 'bot' }, 200);
  }

  let body = {};
  try {
    body = await request.json();
  } catch (err) {
    return json({ status: 'error', message: 'Invalid JSON payload' }, 400);
  }

  const allowedPages = new Set(['home', 'tour-detail', 'gallery']);
  const pageKey = allowedPages.has(body.page_key) ? body.page_key : 'home';
  const path = sanitizeText(body.path || '/', 180) || '/';
  const label = sanitizeText(body.label || '', 120);
  const clientVid = sanitizeText(body.visitor_id || '', 64);
  const device =
    body.device === 'mobile' || /mobile|android|iphone|ipad/i.test(ua) ? 'mobile' : 'desktop';

  const reqHost = new URL(request.url).hostname;
  const referrerHost = extractReferrerHost(body.referrer || request.headers.get('referer') || '', reqHost);

  const day = getVietnamDateStr();
  const ip = request.headers.get('cf-connecting-ip') || '0.0.0.0';
  const visitorSeed = clientVid ? `${day}|vid:${clientVid}` : `${day}|ip:${ip}|ua:${ua.slice(0, 80)}`;
  const visitorHash = await sha256Short(visitorSeed);

  try {
    await env.ANALYTICS_DB.prepare(
      `INSERT INTO page_views (day, page_key, path, label, visitor_hash, device, referrer_host)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(day, pageKey, path, label, visitorHash, device, referrerHost)
      .run();

    return json({ status: 'success' }, 200);
  } catch (err) {
    return json({ status: 'error', message: 'Failed to record visit' }, 500);
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204 });
}

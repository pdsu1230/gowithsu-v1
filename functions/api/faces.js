/**
 * Cloudflare Pages Function: POST /api/faces
 * Stores and serves per-album face recognition indexes (descriptors + Google Photos-style people clusters)
 * backed by Cloudflare D1 (ANALYTICS_DB).
 *
 * Security:
 * - Admin actions require a valid X-Admin-Token (verified against Google Apps Script).
 * - Public album face reads require the album's valid 4-digit PIN (verified against GAS unlockAlbum + cached).
 */

const GAS_API_URL =
  'https://script.google.com/macros/s/AKfycby7eLEEPgPYZuQEuV9TOstibGHvbxa-kScgOBmSfx7BAsfngjQYekfASMuGWipKvJdY/exec';

const verifiedAdminCache = new Map();
const verifiedPinCache = new Map();
const ADMIN_CACHE_TTL_MS = 10 * 60 * 1000;
const PIN_CACHE_TTL_MS = 15 * 60 * 1000;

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

async function verifyAlbumPin(albumId, pinCode) {
  const cleanAlbum = String(albumId || '').trim();
  const cleanPin = String(pinCode || '').trim().padStart(4, '0');
  if (!cleanAlbum || !/^\d{4}$/.test(cleanPin)) return false;

  const cacheKey = `${cleanAlbum}:${cleanPin}`;
  const cachedUntil = verifiedPinCache.get(cacheKey);
  if (cachedUntil && Date.now() < cachedUntil) return true;

  try {
    const resp = await fetch(GAS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'unlockAlbum',
        album_id: cleanAlbum,
        pin_code: cleanPin,
      }),
      redirect: 'follow',
    });
    if (!resp.ok) return false;
    const data = await resp.json();
    if (data && data.status === 'success') {
      verifiedPinCache.set(cacheKey, Date.now() + PIN_CACHE_TTL_MS);
      return true;
    }
    return false;
  } catch (err) {
    return false;
  }
}

async function runChunkedBatch(db, statements, chunkSize = 60) {
  for (let i = 0; i < statements.length; i += chunkSize) {
    const slice = statements.slice(i, i + chunkSize);
    if (slice.length > 0) {
      await db.batch(slice);
    }
  }
}

function roundDescriptor(desc) {
  if (!Array.isArray(desc) || desc.length !== 128) return null;
  return desc.map((n) => Math.round(Number(n) * 10000) / 10000);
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
  const action = String(body.action || '').trim();

  // =========================================================================
  // 1. PUBLIC ENDPOINT (PROTECTED BY ALBUM 4-DIGIT PIN)
  // =========================================================================
  if (action === 'getAlbumFaces') {
    const albumId = String(body.album_id || '').trim();
    const pinCode = String(body.pin_code || '').trim();
    if (!albumId || !pinCode) {
      return json({ status: 'error', message: 'Thiếu mã album hoặc mã PIN.' }, 400);
    }

    const pinOk = await verifyAlbumPin(albumId, pinCode);
    if (!pinOk) {
      return json({ status: 'error', message: 'Mã PIN không hợp lệ.' }, 403);
    }

    try {
      const [peopleRes, facesRes, scanRes] = await db.batch([
        db
          .prepare(
            `SELECT cluster_id, label, avatar_data, sample_photo_id, photo_count
             FROM album_people
             WHERE album_id = ?
             ORDER BY photo_count DESC, cluster_id ASC`
          )
          .bind(albumId),
        db
          .prepare(
            `SELECT photo_id, face_idx, cluster_id, descriptor_json, score
             FROM album_faces
             WHERE album_id = ?`
          )
          .bind(albumId),
        db
          .prepare(`SELECT COUNT(*) AS cnt FROM album_scanned_photos WHERE album_id = ?`)
          .bind(albumId),
      ]);

      const photoIdsByCluster = new Map();
      const faces = (facesRes.results || []).map((row) => {
        const cid = row.cluster_id || '';
        if (cid) {
          if (!photoIdsByCluster.has(cid)) photoIdsByCluster.set(cid, new Set());
          photoIdsByCluster.get(cid).add(row.photo_id);
        }
        let descriptor = [];
        try {
          descriptor = JSON.parse(row.descriptor_json || '[]');
        } catch (e) {
          descriptor = [];
        }
        return {
          photo_id: row.photo_id,
          cluster_id: cid,
          descriptor,
          score: Number(row.score) || 0,
        };
      });

      const people = (peopleRes.results || []).map((p) => ({
        cluster_id: p.cluster_id,
        label: p.label || '',
        avatar_data: p.avatar_data || '',
        sample_photo_id: p.sample_photo_id || '',
        photo_count: Number(p.photo_count) || 0,
        photo_ids: Array.from(photoIdsByCluster.get(p.cluster_id) || []),
      }));

      const scannedCount = Number(scanRes.results?.[0]?.cnt) || 0;

      return json({
        status: 'success',
        data: {
          album_id: albumId,
          scanned_count: scannedCount,
          people,
          faces,
        },
      });
    } catch (err) {
      return json({ status: 'error', message: 'Không thể tải dữ liệu khuôn mặt của album.' }, 500);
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
    if (action === 'getAdminSummary') {
      const [scanRows, faceRows, peopleRows] = await db.batch([
        db.prepare(`SELECT album_id, COUNT(*) AS scanned_photos FROM album_scanned_photos GROUP BY album_id`),
        db.prepare(`SELECT album_id, COUNT(*) AS total_faces FROM album_faces GROUP BY album_id`),
        db.prepare(`SELECT album_id, COUNT(*) AS people_count FROM album_people GROUP BY album_id`),
      ]);

      const summary = {};
      const ensure = (aid) => {
        if (!summary[aid]) summary[aid] = { scannedPhotos: 0, totalFaces: 0, peopleCount: 0 };
        return summary[aid];
      };
      (scanRows.results || []).forEach((r) => {
        ensure(r.album_id).scannedPhotos = Number(r.scanned_photos) || 0;
      });
      (faceRows.results || []).forEach((r) => {
        ensure(r.album_id).totalFaces = Number(r.total_faces) || 0;
      });
      (peopleRows.results || []).forEach((r) => {
        ensure(r.album_id).peopleCount = Number(r.people_count) || 0;
      });

      return json({ status: 'success', data: summary });
    }

    if (action === 'getAdminAlbumData') {
      const albumId = String(body.album_id || '').trim();
      if (!albumId) return json({ status: 'error', message: 'Thiếu album_id.' }, 400);

      const [scanRes, facesRes, peopleRes] = await db.batch([
        db.prepare(`SELECT photo_id, face_count FROM album_scanned_photos WHERE album_id = ?`).bind(albumId),
        db
          .prepare(
            `SELECT photo_id, face_idx, cluster_id, descriptor_json, bbox_json, score
             FROM album_faces WHERE album_id = ?`
          )
          .bind(albumId),
        db
          .prepare(
            `SELECT cluster_id, label, avatar_data, sample_photo_id, photo_count, centroid_json
             FROM album_people WHERE album_id = ? ORDER BY photo_count DESC, cluster_id ASC`
          )
          .bind(albumId),
      ]);

      const faces = (facesRes.results || []).map((r) => ({
        photo_id: r.photo_id,
        face_idx: Number(r.face_idx) || 0,
        cluster_id: r.cluster_id || '',
        descriptor: JSON.parse(r.descriptor_json || '[]'),
        bbox: JSON.parse(r.bbox_json || '{}'),
        score: Number(r.score) || 0,
      }));

      const people = (peopleRes.results || []).map((p) => ({
        cluster_id: p.cluster_id,
        label: p.label || '',
        avatar_data: p.avatar_data || '',
        sample_photo_id: p.sample_photo_id || '',
        photo_count: Number(p.photo_count) || 0,
        centroid: JSON.parse(p.centroid_json || '[]'),
      }));

      return json({
        status: 'success',
        data: {
          scannedPhotoIds: (scanRes.results || []).map((r) => r.photo_id),
          faces,
          people,
        },
      });
    }

    if (action === 'saveScannedBatch') {
      const albumId = String(body.album_id || '').trim();
      const scanned = Array.isArray(body.scanned) ? body.scanned : [];
      const faces = Array.isArray(body.faces) ? body.faces : [];
      if (!albumId) return json({ status: 'error', message: 'Thiếu album_id.' }, 400);

      const stmts = [];
      const photoIdsToReplace = new Set();

      scanned.forEach((item) => {
        const pid = String(item.photo_id || '').trim();
        if (!pid) return;
        photoIdsToReplace.add(pid);
        stmts.push(
          db
            .prepare(
              `INSERT OR REPLACE INTO album_scanned_photos (album_id, photo_id, face_count, scanned_at)
               VALUES (?, ?, ?, datetime('now'))`
            )
            .bind(albumId, pid, Number(item.face_count) || 0)
        );
      });

      photoIdsToReplace.forEach((pid) => {
        stmts.push(
          db.prepare(`DELETE FROM album_faces WHERE album_id = ? AND photo_id = ?`).bind(albumId, pid)
        );
      });

      faces.forEach((f) => {
        const pid = String(f.photo_id || '').trim();
        const rounded = roundDescriptor(f.descriptor);
        if (!pid || !rounded) return;
        stmts.push(
          db
            .prepare(
              `INSERT INTO album_faces (album_id, photo_id, face_idx, cluster_id, descriptor_json, bbox_json, score)
               VALUES (?, ?, ?, '', ?, ?, ?)`
            )
            .bind(
              albumId,
              pid,
              Number(f.face_idx) || 0,
              JSON.stringify(rounded),
              JSON.stringify(f.bbox || {}),
              Math.round((Number(f.score) || 0) * 1000) / 1000
            )
        );
      });

      await runChunkedBatch(db, stmts, 50);
      return json({ status: 'success', data: { savedPhotos: scanned.length, savedFaces: faces.length } });
    }

    if (action === 'saveClusters') {
      const albumId = String(body.album_id || '').trim();
      const assignments = Array.isArray(body.assignments) ? body.assignments : [];
      const people = Array.isArray(body.people) ? body.people : [];
      if (!albumId) return json({ status: 'error', message: 'Thiếu album_id.' }, 400);

      const stmts = [];
      assignments.forEach((a) => {
        const pid = String(a.photo_id || '').trim();
        const cid = String(a.cluster_id || '').trim();
        if (!pid) return;
        stmts.push(
          db
            .prepare(
              `UPDATE album_faces SET cluster_id = ? WHERE album_id = ? AND photo_id = ? AND face_idx = ?`
            )
            .bind(cid, albumId, pid, Number(a.face_idx) || 0)
        );
      });

      stmts.push(db.prepare(`DELETE FROM album_people WHERE album_id = ?`).bind(albumId));

      people.forEach((p) => {
        const cid = String(p.cluster_id || '').trim();
        if (!cid) return;
        const roundedCentroid = roundDescriptor(p.centroid) || [];
        const avatar = String(p.avatar_data || '').slice(0, 28000);
        stmts.push(
          db
            .prepare(
              `INSERT INTO album_people (album_id, cluster_id, label, avatar_data, sample_photo_id, photo_count, centroid_json, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`
            )
            .bind(
              albumId,
              cid,
              String(p.label || '').trim().slice(0, 60),
              avatar,
              String(p.sample_photo_id || '').trim(),
              Number(p.photo_count) || 0,
              JSON.stringify(roundedCentroid)
            )
        );
      });

      await runChunkedBatch(db, stmts, 50);
      return json({ status: 'success', data: { peopleCount: people.length } });
    }

    if (action === 'renamePerson') {
      const albumId = String(body.album_id || '').trim();
      const clusterId = String(body.cluster_id || '').trim();
      const label = String(body.label || '').trim().slice(0, 60);
      if (!albumId || !clusterId) return json({ status: 'error', message: 'Thiếu tham số.' }, 400);

      await db
        .prepare(
          `UPDATE album_people SET label = ?, updated_at = datetime('now') WHERE album_id = ? AND cluster_id = ?`
        )
        .bind(label, albumId, clusterId)
        .run();

      return json({ status: 'success', data: { cluster_id: clusterId, label } });
    }

    if (action === 'mergePeople') {
      const albumId = String(body.album_id || '').trim();
      const rawIds = Array.isArray(body.cluster_ids) ? body.cluster_ids : [];
      const uniqueIds = Array.from(
        new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean))
      );
      if (!albumId || uniqueIds.length < 2) {
        return json({ status: 'error', message: 'Vui lòng chọn ít nhất 2 khuôn mặt để gộp.' }, 400);
      }

      const placeholders = uniqueIds.map(() => '?').join(', ');
      const existingRows = await db
        .prepare(
          `SELECT cluster_id, label, avatar_data, sample_photo_id, photo_count
           FROM album_people
           WHERE album_id = ? AND cluster_id IN (${placeholders})
           ORDER BY photo_count DESC, cluster_id ASC`
        )
        .bind(albumId, ...uniqueIds)
        .all();

      const matched = existingRows.results || [];
      if (matched.length < 2) {
        return json({ status: 'error', message: 'Không tìm thấy đủ nhóm khuôn mặt cần gộp.' }, 404);
      }

      // Keep the largest cluster as primary target; inherit first non-empty custom label & avatar
      const target = matched[0];
      const targetId = target.cluster_id;
      const otherIds = matched.slice(1).map((m) => m.cluster_id);
      const customLabel =
        String(body.label || '').trim().slice(0, 60) ||
        (matched.find((m) => String(m.label || '').trim())?.label || '');
      const bestAvatar =
        target.avatar_data || matched.find((m) => m.avatar_data)?.avatar_data || '';

      const updateStmts = otherIds.map((oldId) =>
        db
          .prepare(`UPDATE album_faces SET cluster_id = ? WHERE album_id = ? AND cluster_id = ?`)
          .bind(targetId, albumId, oldId)
      );
      await runChunkedBatch(db, updateStmts, 50);

      // Recompute exact distinct photo count & average 128-d centroid for the merged person
      const mergedFacesRes = await db
        .prepare(`SELECT photo_id, descriptor_json FROM album_faces WHERE album_id = ? AND cluster_id = ?`)
        .bind(albumId, targetId)
        .all();

      const mergedFaces = mergedFacesRes.results || [];
      const distinctPhotos = new Set();
      const sumVec = new Float64Array(128);
      let vecCount = 0;

      for (const f of mergedFaces) {
        if (f.photo_id) distinctPhotos.add(f.photo_id);
        try {
          const d = JSON.parse(f.descriptor_json || '[]');
          if (Array.isArray(d) && d.length === 128) {
            for (let i = 0; i < 128; i++) sumVec[i] += Number(d[i]) || 0;
            vecCount++;
          }
        } catch (e) {
          // Ignore malformed vector
        }
      }

      const centroid =
        vecCount > 0
          ? Array.from(sumVec).map((v) => Math.round((v / vecCount) * 10000) / 10000)
          : [];

      const finishStmts = [
        db
          .prepare(
            `UPDATE album_people
             SET label = ?, avatar_data = ?, photo_count = ?, centroid_json = ?, updated_at = datetime('now')
             WHERE album_id = ? AND cluster_id = ?`
          )
          .bind(customLabel, bestAvatar, distinctPhotos.size, JSON.stringify(centroid), albumId, targetId),
        ...otherIds.map((oldId) =>
          db
            .prepare(`DELETE FROM album_people WHERE album_id = ? AND cluster_id = ?`)
            .bind(albumId, oldId)
        ),
      ];
      await runChunkedBatch(db, finishStmts, 50);

      const updatedPeopleRes = await db
        .prepare(
          `SELECT cluster_id, label, avatar_data, sample_photo_id, photo_count
           FROM album_people
           WHERE album_id = ?
           ORDER BY photo_count DESC, cluster_id ASC`
        )
        .bind(albumId)
        .all();

      return json({
        status: 'success',
        data: {
          merged_into: targetId,
          merged_count: matched.length,
          people: (updatedPeopleRes.results || []).map((p) => ({
            cluster_id: p.cluster_id,
            label: p.label || '',
            avatar_data: p.avatar_data || '',
            sample_photo_id: p.sample_photo_id || '',
            photo_count: Number(p.photo_count) || 0,
          })),
        },
      });
    }

    if (action === 'deletePerson') {
      const albumId = String(body.album_id || '').trim();
      const clusterId = String(body.cluster_id || '').trim();
      if (!albumId || !clusterId) return json({ status: 'error', message: 'Thiếu tham số.' }, 400);

      await db.batch([
        db
          .prepare(`UPDATE album_faces SET cluster_id = '' WHERE album_id = ? AND cluster_id = ?`)
          .bind(albumId, clusterId),
        db
          .prepare(`DELETE FROM album_people WHERE album_id = ? AND cluster_id = ?`)
          .bind(albumId, clusterId),
      ]);

      return json({ status: 'success', data: { deleted: true, cluster_id: clusterId } });
    }

    if (action === 'clearAlbumFaces') {
      const albumId = String(body.album_id || '').trim();
      if (!albumId) return json({ status: 'error', message: 'Thiếu album_id.' }, 400);

      await db.batch([
        db.prepare(`DELETE FROM album_scanned_photos WHERE album_id = ?`).bind(albumId),
        db.prepare(`DELETE FROM album_faces WHERE album_id = ?`).bind(albumId),
        db.prepare(`DELETE FROM album_people WHERE album_id = ?`).bind(albumId),
      ]);

      return json({ status: 'success', data: { cleared: true } });
    }

    return json({ status: 'error', message: 'Unknown faces action: ' + action }, 400);
  } catch (err) {
    return json({ status: 'error', message: err?.message || 'Lỗi xử lý dữ liệu khuôn mặt.' }, 500);
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

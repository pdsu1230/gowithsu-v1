/**
 * GoWithSu Face Recognition Engine (Browser-Side AI)
 * Powered by @vladmandic/face-api (SSD MobileNet v1 + 68-Point Landmarks + 128-d FaceNet)
 * - Runs 100% in the browser (Admin scans once -> saves lightweight vectors to Cloudflare D1)
 * - Customer selfie search runs 100% locally on the customer's device (never uploads selfie)
 */
(function (global) {
  'use strict';

  const FACE_API_SCRIPT_URL =
    'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1/dist/face-api.js';
  const FACE_API_MODEL_URL =
    'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1/model/';

  let scriptLoadPromise = null;
  let modelsLoadPromise = null;

  function loadFaceApiScript() {
    if (global.faceapi && global.faceapi.nets) {
      return Promise.resolve(global.faceapi);
    }
    if (scriptLoadPromise) return scriptLoadPromise;

    scriptLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = FACE_API_SCRIPT_URL;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.onload = () => {
        if (global.faceapi && global.faceapi.nets) {
          resolve(global.faceapi);
        } else {
          reject(new Error('Không thể khởi tạo thư viện AI nhận diện khuôn mặt.'));
        }
      };
      script.onerror = () => reject(new Error('Không thể tải thư viện AI từ CDN. Kiểm tra kết nối mạng.'));
      document.head.appendChild(script);
    }).catch((err) => {
      scriptLoadPromise = null;
      throw err;
    });

    return scriptLoadPromise;
  }

  async function ensureModelsLoaded(onProgress) {
    if (modelsLoadPromise) return modelsLoadPromise;

    modelsLoadPromise = (async () => {
      if (typeof onProgress === 'function') onProgress('Đang tải thư viện AI nhận diện khuôn mặt...');
      const faceapi = await loadFaceApiScript();

      if (typeof onProgress === 'function') onProgress('Đang nạp mô hình phát hiện khuôn mặt (1/3)...');
      if (!faceapi.nets.ssdMobilenetv1.isLoaded) {
        await faceapi.nets.ssdMobilenetv1.loadFromUri(FACE_API_MODEL_URL);
      }

      if (typeof onProgress === 'function') onProgress('Đang nạp mô hình căn chỉnh điểm mặt (2/3)...');
      if (!faceapi.nets.faceLandmark68Net.isLoaded) {
        await faceapi.nets.faceLandmark68Net.loadFromUri(FACE_API_MODEL_URL);
      }

      if (typeof onProgress === 'function') onProgress('Đang nạp mô hình trích xuất đặc trưng 128D (3/3)...');
      if (!faceapi.nets.faceRecognitionNet.isLoaded) {
        await faceapi.nets.faceRecognitionNet.loadFromUri(FACE_API_MODEL_URL);
      }

      return faceapi;
    })().catch((err) => {
      modelsLoadPromise = null;
      throw err;
    });

    return modelsLoadPromise;
  }

  /**
   * Crop a clean, Google Photos-style square padded portrait avatar (96x96 JPEG)
   */
  function cropFaceAvatar(sourceCanvas, box, size = 96) {
    try {
      const imgW = sourceCanvas.width;
      const imgH = sourceCanvas.height;
      const cx = box.x + box.width * 0.5;
      const cy = box.y + box.height * 0.44; // slight upward bias to include hair/forehead
      const baseSpan = Math.max(box.width, box.height) * 1.72;
      const side = Math.min(Math.max(baseSpan, 36), Math.min(imgW, imgH));

      let sx = Math.round(cx - side / 2);
      let sy = Math.round(cy - side / 2);
      sx = Math.max(0, Math.min(imgW - side, sx));
      sy = Math.max(0, Math.min(imgH - side, sy));
      const sw = Math.max(2, Math.min(side, imgW - sx));
      const sh = Math.max(2, Math.min(side, imgH - sy));

      const out = document.createElement('canvas');
      out.width = size;
      out.height = size;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#e5e7eb';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, size, size);
      return out.toDataURL('image/jpeg', 0.8);
    } catch (err) {
      return '';
    }
  }

  function cropNormalizedBoxAvatar(imgEl, bbox, size = 96) {
    const srcW = imgEl.naturalWidth || imgEl.width || 0;
    const srcH = imgEl.naturalHeight || imgEl.height || 0;
    if (!srcW || !srcH || !bbox || !bbox.w || !bbox.h) return '';

    const scale = Math.min(1, 960 / Math.max(srcW, srcH));
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(srcW * scale));
    c.height = Math.max(2, Math.round(srcH * scale));
    c.getContext('2d').drawImage(imgEl, 0, 0, c.width, c.height);

    return cropFaceAvatar(
      c,
      {
        x: bbox.x * c.width,
        y: bbox.y * c.height,
        width: bbox.w * c.width,
        height: bbox.h * c.height,
      },
      size
    );
  }

  /**
   * Detect all faces + 128-dim embeddings in an image element
   */
  async function detectFacesInImage(imgEl, options = {}) {
    const {
      maxEdge = 960,
      minConfidence = 0.45,
      minFacePx = 22,
      includeAvatars = true,
    } = options;

    const faceapi = await ensureModelsLoaded();
    const srcW = imgEl.naturalWidth || imgEl.width || 0;
    const srcH = imgEl.naturalHeight || imgEl.height || 0;
    if (srcW < 10 || srcH < 10) return [];

    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.round(srcW * scale));
    canvas.height = Math.max(2, Math.round(srcH * scale));
    canvas.getContext('2d').drawImage(imgEl, 0, 0, canvas.width, canvas.height);

    const detections = await faceapi
      .detectAllFaces(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence }))
      .withFaceLandmarks()
      .withFaceDescriptors();

    if (!detections || detections.length === 0) return [];

    const results = [];
    let faceIdx = 0;
    for (const det of detections) {
      const box = det.detection.box;
      if (box.width < minFacePx || box.height < minFacePx) continue;

      const descriptor = Array.from(det.descriptor).map(
        (v) => Math.round(v * 10000) / 10000
      );
      const bbox = {
        x: Math.round((box.x / canvas.width) * 10000) / 10000,
        y: Math.round((box.y / canvas.height) * 10000) / 10000,
        w: Math.round((box.width / canvas.width) * 10000) / 10000,
        h: Math.round((box.height / canvas.height) * 10000) / 10000,
      };
      results.push({
        face_idx: faceIdx++,
        score: Math.round(det.detection.score * 1000) / 1000,
        descriptor,
        bbox,
        avatar_data: includeAvatars ? cropFaceAvatar(canvas, box, 96) : '',
      });
    }

    return results;
  }

  /**
   * Detect the primary (largest & clearest) face in a user's uploaded selfie/portrait
   */
  async function detectPrimaryFaceInImage(imgEl, onProgress) {
    await ensureModelsLoaded(onProgress);
    const faces = await detectFacesInImage(imgEl, {
      maxEdge: 960,
      minConfidence: 0.4,
      minFacePx: 24,
      includeAvatars: true,
    });
    if (!faces.length) return null;

    faces.sort((a, b) => {
      const areaA = (a.bbox.w || 0) * (a.bbox.h || 0) * (a.score || 0.5);
      const areaB = (b.bbox.w || 0) * (b.bbox.h || 0) * (b.score || 0.5);
      return areaB - areaA;
    });

    return {
      ...faces[0],
      totalFacesInSelfie: faces.length,
    };
  }

  function euclideanDistance(a, b) {
    if (!a || !b || a.length !== 128 || b.length !== 128) return 999;
    let sum = 0;
    for (let i = 0; i < 128; i++) {
      const d = a[i] - b[i];
      sum += d * d;
    }
    return Math.sqrt(sum);
  }

  function computeCentroid(vectors) {
    if (!vectors.length) return [];
    const sum = new Float64Array(128);
    for (const v of vectors) {
      if (!v || v.length !== 128) continue;
      for (let i = 0; i < 128; i++) sum[i] += v[i];
    }
    const n = vectors.length;
    const out = new Array(128);
    for (let i = 0; i < 128; i++) {
      out[i] = Math.round((sum[i] / n) * 10000) / 10000;
    }
    return out;
  }

  function faceQuality(f) {
    const area = Math.max(0.0004, (f.bbox?.w || 0.05) * (f.bbox?.h || 0.05));
    return (Number(f.score) || 0.5) * Math.sqrt(area);
  }

  /**
   * 2-Pass Centroid Face Clustering with same-photo cannot-link constraint
   * Preserves custom admin labels & existing avatars across incremental scans.
   */
  function clusterFaces(allFaces, existingPeople = [], options = {}) {
    const { assignThreshold = 0.52, mergeThreshold = 0.48 } = options;
    const validFaces = (allFaces || []).filter(
      (f) => Array.isArray(f.descriptor) && f.descriptor.length === 128
    );

    if (!validFaces.length) {
      return { assignments: [], people: [] };
    }

    // Sort highest-quality faces first to seed clean centroids
    const sorted = [...validFaces].sort((a, b) => faceQuality(b) - faceQuality(a));

    const clusters = []; // { faces: [], photoSet: Set, centroid: number[] }

    // Pass 1: Hybrid centroid + nearest-exemplar assignment (cannot put 2 faces from the same photo into 1 person)
    for (const face of sorted) {
      let bestCluster = null;
      let bestDist = assignThreshold;

      for (const cl of clusters) {
        if (cl.photoSet.has(face.photo_id)) continue;
        const centroidDist = euclideanDistance(face.descriptor, cl.centroid);
        let minMemberDist = centroidDist;
        const sampleLimit = Math.min(cl.faces.length, 6);
        for (let k = 0; k < sampleLimit; k++) {
          const md = euclideanDistance(face.descriptor, cl.faces[k].descriptor);
          if (md < minMemberDist) minMemberDist = md;
        }
        const effectiveDist = Math.min(centroidDist, minMemberDist * 1.03);
        if (effectiveDist <= bestDist) {
          bestDist = effectiveDist;
          bestCluster = cl;
        }
      }

      if (bestCluster) {
        bestCluster.faces.push(face);
        bestCluster.photoSet.add(face.photo_id);
        bestCluster.centroid = computeCentroid(bestCluster.faces.map((x) => x.descriptor));
      } else {
        clusters.push({
          faces: [face],
          photoSet: new Set([face.photo_id]),
          centroid: face.descriptor.slice(),
        });
      }
    }

    // Pass 2: Merge closely related split clusters that don't share any photo
    let merged = true;
    while (merged) {
      merged = false;
      for (let i = 0; i < clusters.length; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          const a = clusters[i];
          const b = clusters[j];
          // Check cannot-link overlap
          let overlaps = false;
          for (const pid of b.photoSet) {
            if (a.photoSet.has(pid)) {
              overlaps = true;
              break;
            }
          }
          if (overlaps) continue;

          const dist = euclideanDistance(a.centroid, b.centroid);
          if (dist <= mergeThreshold) {
            a.faces.push(...b.faces);
            b.photoSet.forEach((pid) => a.photoSet.add(pid));
            a.centroid = computeCentroid(a.faces.map((x) => x.descriptor));
            clusters.splice(j, 1);
            merged = true;
            break;
          }
        }
        if (merged) break;
      }
    }

    // Sort clusters: most photos first, then highest representative quality
    clusters.sort((a, b) => {
      if (b.photoSet.size !== a.photoSet.size) return b.photoSet.size - a.photoSet.size;
      return faceQuality(b.faces[0]) - faceQuality(a.faces[0]);
    });

    // Map existing custom labels & cached avatars by centroid similarity
    const usedExisting = new Set();
    const assignments = [];
    const people = [];

    clusters.forEach((cl, idx) => {
      const clusterId = `P-${String(idx + 1).padStart(3, '0')}`;

      // Best face inside cluster for avatar
      const bestFace = [...cl.faces].sort((a, b) => {
        const hasAvA = a.avatar_data ? 1 : 0;
        const hasAvB = b.avatar_data ? 1 : 0;
        const qDiff = faceQuality(b) - faceQuality(a);
        if (Math.abs(qDiff) > 0.08) return qDiff;
        return hasAvB - hasAvA;
      })[0];

      // Match previous person cluster if any (preserve custom label & avatar if not newly cropped)
      let matchedPrev = null;
      let prevDist = 0.45;
      for (const prev of existingPeople || []) {
        if (usedExisting.has(prev.cluster_id)) continue;
        if (!Array.isArray(prev.centroid) || prev.centroid.length !== 128) continue;
        const d = euclideanDistance(cl.centroid, prev.centroid);
        if (d <= prevDist) {
          prevDist = d;
          matchedPrev = prev;
        }
      }
      if (matchedPrev) usedExisting.add(matchedPrev.cluster_id);

      const avatarData =
        bestFace.avatar_data ||
        cl.faces.find((x) => x.avatar_data)?.avatar_data ||
        matchedPrev?.avatar_data ||
        '';

      people.push({
        cluster_id: clusterId,
        label: matchedPrev?.label || '',
        avatar_data: avatarData,
        sample_photo_id: bestFace.photo_id,
        sample_bbox: bestFace.bbox,
        photo_count: cl.photoSet.size,
        centroid: cl.centroid,
      });

      cl.faces.forEach((f) => {
        assignments.push({
          photo_id: f.photo_id,
          face_idx: f.face_idx,
          cluster_id: clusterId,
        });
      });
    });

    return { assignments, people };
  }

  /**
   * Match a customer's selfie 128-dim descriptor against all album face descriptors locally
   */
  function matchDescriptorAgainstFaces(queryDescriptor, albumFaces, threshold = 0.52) {
    if (!Array.isArray(queryDescriptor) || queryDescriptor.length !== 128) return [];
    const bestByPhoto = new Map();

    for (const face of albumFaces || []) {
      if (!Array.isArray(face.descriptor) || face.descriptor.length !== 128) continue;
      const dist = euclideanDistance(queryDescriptor, face.descriptor);
      if (dist <= threshold) {
        const prev = bestByPhoto.get(face.photo_id);
        if (!prev || dist < prev.distance) {
          bestByPhoto.set(face.photo_id, {
            photo_id: face.photo_id,
            cluster_id: face.cluster_id || '',
            distance: dist,
          });
        }
      }
    }

    return Array.from(bestByPhoto.values()).sort((a, b) => a.distance - b.distance);
  }

  global.SuFaceEngine = {
    ensureModelsLoaded,
    detectFacesInImage,
    detectPrimaryFaceInImage,
    cropNormalizedBoxAvatar,
    euclideanDistance,
    clusterFaces,
    matchDescriptorAgainstFaces,
  };
})(window);

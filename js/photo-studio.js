/**
 * Su Photo Studio — WebGL Color Grading, 3D Film LUTs (NEAREST), MediaPipe Face Makeup,
 * Auto-Color, glfx.js GPU Effects, Rotate 90° & Horizon Leveling, Crop/Zoom/Mirror & Text Overlay
 * Inspired by Hachi Studio (hachitubg/hachitu) — adapted for GO WITH SU Static Web.
 */
(function (global) {
  'use strict';

  /* =========================================================================
     1. DATA PRESETS: 12 REAL 3D FILM LUTS + CURATED SRGB LOOKS
     ========================================================================= */
  function makeLook(
    id,
    name,
    group,
    note,
    exposure = 0,
    contrast = 1,
    saturation = 1,
    warmth = 0,
    tint = 0,
    fade = 0,
    lut = '',
    shadowTint = [0, 0, 0],
    highlightTint = [0, 0, 0]
  ) {
    return {
      id,
      name,
      group,
      note,
      exposure,
      contrast,
      saturation,
      warmth,
      tint,
      fade,
      lut,
      shadowTint,
      highlightTint,
    };
  }

  // 90+ Curated Looks, VSCO Classics, World-Famous Cinema LUTs & 12 Authentic 3D LUTs
  const LOOKS = [
    makeLook('original', 'Gốc', 'Tất cả', 'Giữ trọn sắc màu ban đầu.'),

    // 1. VSCO CLASSIC (16 iconic VSCO-inspired color grades with authentic split-toning)
    makeLook('vsco-a4', 'VSCO A4', 'VSCO', 'Analog ấm nhẹ, bóng xanh dịu kinh điển.', 0.04, 1.04, 0.9, 0.14, 0.02, 0.06, '', [-0.04, 0.02, 0.05], [0.06, 0.03, -0.04]),
    makeLook('vsco-a6', 'VSCO A6', 'VSCO', 'Sáng sạch, mềm mại, dễ dùng cho mọi ảnh.', 0.1, 0.96, 0.88, 0.08, 0.02, 0.07, '', [-0.02, 0.01, 0.04], [0.05, 0.03, -0.02]),
    makeLook('vsco-c1', 'VSCO C1', 'VSCO', 'Chromatic rực rỡ, bóng xanh ngọc, nắng ấm.', 0.06, 1.12, 1.18, 0.12, -0.02, 0.03, '', [-0.06, 0.05, 0.07], [0.08, 0.04, -0.05]),
    makeLook('vsco-c8', 'VSCO C8', 'VSCO', 'Sắc mùa hè rực rỡ, tương phản khỏe.', 0.05, 1.16, 1.26, 0.18, 0.04, 0.02, '', [-0.03, 0.02, 0.06], [0.09, 0.05, -0.06]),
    makeLook('vsco-e1', 'VSCO E1', 'VSCO', 'Essence cổ điển, vàng rơm và bóng trầm.', -0.02, 1.06, 0.84, 0.24, -0.02, 0.08, '', [0.03, 0.01, -0.04], [0.09, 0.06, -0.05]),
    makeLook('vsco-f2', 'VSCO F2', 'VSCO', 'Mellow film phai nhẹ, bóng xanh dương dịu.', 0.04, 0.94, 0.82, -0.04, 0.02, 0.1, '', [-0.04, 0.02, 0.08], [0.04, 0.02, -0.03]),
    makeLook('vsco-g3', 'VSCO G3', 'VSCO', 'Chân dung sáng trong, sắc da hồng hào.', 0.12, 0.98, 0.96, 0.1, 0.08, 0.04, '', [-0.02, 0.01, 0.03], [0.07, 0.02, 0.01]),
    makeLook('vsco-hb1', 'VSCO HB1', 'VSCO', 'Hypebeast lạnh tối giản, tông xanh thép.', 0.02, 1.16, 0.78, -0.24, -0.02, 0.04, '', [-0.07, 0.02, 0.09], [0.02, 0.03, 0.05]),
    makeLook('vsco-hb2', 'VSCO HB2', 'VSCO', 'Hypebeast tương phản mạnh, bóng xanh đậm.', -0.06, 1.28, 0.82, -0.22, -0.04, 0.03, '', [-0.08, 0.01, 0.11], [0.05, 0.02, -0.02]),
    makeLook('vsco-j5', 'VSCO J5', 'VSCO', 'Minimalist trầm ấm, tông đất nhẹ.', -0.02, 1.02, 0.76, 0.16, 0.02, 0.08, '', [0.03, 0.01, -0.03], [0.06, 0.03, -0.04]),
    makeLook('vsco-m3', 'VSCO M3', 'VSCO', 'Moody nâu rêu & bóng trầm hợp trekking.', -0.08, 1.12, 0.74, 0.14, -0.06, 0.09, '', [-0.03, 0.04, -0.03], [0.07, 0.04, -0.05]),
    makeLook('vsco-m5', 'VSCO M5', 'VSCO', 'Moody vintage vàng nâu cổ điển.', -0.06, 1.06, 0.7, 0.28, 0.02, 0.11, '', [0.04, 0.01, -0.05], [0.09, 0.05, -0.06]),
    makeLook('vsco-s2', 'VSCO S2', 'VSCO', 'Clean sáng trong, tươi tắn tự nhiên.', 0.14, 1.02, 1.06, 0.04, 0.02, 0.03, '', [-0.02, 0.01, 0.02], [0.04, 0.03, 0.0]),
    makeLook('vsco-t1', 'VSCO T1', 'VSCO', 'Moody fade sâu, phai đen chất indie.', -0.06, 0.9, 0.66, 0.1, 0.02, 0.17, '', [-0.02, 0.02, 0.04], [0.06, 0.03, -0.03]),
    makeLook('vsco-b1', 'VSCO B1', 'VSCO', 'Đen trắng cân bằng cổ điển VSCO.', 0.02, 1.14, 0, 0, 0, 0.04),
    makeLook('vsco-b5', 'VSCO B5', 'VSCO', 'Đen trắng giàu tương phản, bóng sâu.', -0.08, 1.44, 0, 0, 0, 0.05),

    // 2. WORLD-FAMOUS CINEMA LUTS (14 iconic Hollywood & global LUTs)
    makeLook('lut-teal-orange', 'Teal & Orange', 'Cinema LUT', '3D LUT tách gam xanh ngọc & cam điện ảnh.', -0.04, 1.18, 1.08, 0.12, -0.08, 0.02, 'assets/studio/luts/teal-orange.png'),
    makeLook('cinema-orange-teal-pro', 'Orange & Teal Pro', 'Cinema LUT', 'Hollywood blockbuster: bóng teal sâu, sáng cam rực.', -0.04, 1.22, 1.14, 0.08, -0.04, 0.02, '', [-0.14, 0.08, 0.13], [0.15, 0.05, -0.11]),
    makeLook('lut-bleach-bypass', 'Bleach Bypass', 'Cinema LUT', '3D LUT tiết chế màu, tương phản gắt.', -0.08, 1.32, 0.52, -0.04, 0, 0.03, 'assets/studio/luts/bleach-bypass.png'),
    makeLook('lut-crisp-winter', 'Crisp Winter', 'Cinema LUT', '3D LUT tông sương lạnh, sắc nét.', 0.04, 1.14, 0.88, -0.26, -0.02, 0.02, 'assets/studio/luts/crisp-winter.png'),
    makeLook('lut-late-sunset', 'Late Sunset', 'Cinema LUT', '3D LUT ánh chiều ấm và chiều sâu.', -0.06, 1.15, 1.1, 0.36, 0.08, 0.04, 'assets/studio/luts/late-sunset.png'),
    makeLook('cinema-dune', 'Dune Sand', 'Cinema LUT', 'Vàng cát sa mạc & bóng xanh trầm điện ảnh.', -0.06, 1.2, 0.78, 0.28, -0.04, 0.05, '', [-0.06, 0.01, 0.06], [0.14, 0.08, -0.08]),
    makeLook('cinema-cyberpunk', 'Cyberpunk Neon', 'Cinema LUT', 'Bóng tím xanh đêm, vùng sáng hồng neon.', -0.1, 1.26, 1.22, -0.18, 0.16, 0.03, '', [-0.09, -0.02, 0.16], [0.14, -0.04, 0.1]),
    makeLook('cinema-matrix', 'Matrix Emerald', 'Cinema LUT', 'Xanh lục sâu huyền bí kiểu The Matrix.', -0.08, 1.24, 0.84, -0.12, -0.24, 0.03, '', [-0.08, 0.09, -0.04], [-0.03, 0.08, -0.05]),
    makeLook('cinema-wes', 'Wes Pastel', 'Cinema LUT', 'Vàng bơ & hồng đào kiểu phim Wes Anderson.', 0.1, 0.96, 1.08, 0.18, 0.1, 0.06, '', [-0.04, 0.04, 0.06], [0.11, 0.06, -0.03]),
    makeLook('cinema-tokyo', 'Tokyo Night', 'Cinema LUT', 'Lam đêm thành phố & ánh đèn ấm.', -0.14, 1.22, 1.04, -0.22, 0.06, 0.03, '', [-0.1, 0.03, 0.15], [0.11, 0.04, -0.06]),
    makeLook('cinema-wong', 'HK 1994', 'Cinema LUT', 'Xanh ngọc & hổ phách kiểu Vương Gia Vệ.', -0.1, 1.22, 0.88, 0.14, -0.18, 0.06, '', [-0.08, 0.08, 0.03], [0.12, 0.07, -0.08]),
    makeLook('cinema-nordic', 'Nordic Moody', 'Cinema LUT', 'Xám lạnh Bắc Âu, sương núi trầm.', -0.04, 1.1, 0.62, -0.24, -0.04, 0.07, '', [-0.06, 0.02, 0.08], [0.02, 0.02, 0.03]),
    makeLook('cinema-academia', 'Dark Academia', 'Cinema LUT', 'Nâu gỗ trầm ấm kiểu phim châu Âu cổ.', -0.12, 1.18, 0.72, 0.22, 0.02, 0.08, '', [0.05, 0.01, -0.06], [0.08, 0.04, -0.06]),
    makeLook('cinema-golden', 'Golden Cinema', 'Cinema LUT', 'Nắng vàng điện ảnh, vùng tối xanh sâu.', -0.04, 1.2, 1.04, 0.26, 0.02, 0.03, '', [-0.08, 0.03, 0.09], [0.14, 0.08, -0.08]),

    // 3. FILM PRO (12 iconic analog film stocks — 6 real 3D LUTs + 6 calibrated analog stocks)
    makeLook('lut-portra-160', 'Portra 160', 'Film Pro', '3D LUT chân dung dịu, gam ấm tinh tế.', 0.05, 0.94, 0.92, 0.16, 0.03, 0.05, 'assets/studio/luts/portra-160.png'),
    makeLook('lut-portra-400', 'Portra 400', 'Film Pro', '3D LUT film đa dụng, màu da nhẹ nhàng.', 0.08, 0.96, 0.95, 0.2, 0.04, 0.06, 'assets/studio/luts/portra-400.png'),
    makeLook('film-portra-800', 'Portra 800', 'Film Pro', 'Ấm đậm, mượt vùng thiếu sáng.', 0.04, 1.04, 1.02, 0.28, 0.05, 0.07, '', [-0.02, 0.01, 0.03], [0.09, 0.04, -0.05]),
    makeLook('lut-ektar-100', 'Ektar 100', 'Film Pro', '3D LUT màu đậm, hợp cảnh vật và trekking.', 0.02, 1.16, 1.24, 0.14, 0.02, 0.02, 'assets/studio/luts/ektar-100.png'),
    makeLook('lut-kodachrome-64', 'Kodachrome 64', 'Film Pro', '3D LUT sắc slide cổ điển giàu tương phản.', -0.02, 1.22, 1.08, 0.18, -0.02, 0.03, 'assets/studio/luts/kodachrome-64.png'),
    makeLook('lut-agfa-vista', 'Agfa Vista', 'Film Pro', '3D LUT gam màu film đời thường rực nhẹ.', 0.04, 1.1, 1.12, 0.1, 0.06, 0.04, 'assets/studio/luts/agfa-vista.png'),
    makeLook('lut-fuji-400h', 'Fuji 400H', 'Film Pro', '3D LUT rừng xanh dịu và màu da sáng.', 0.1, 0.94, 0.92, -0.08, -0.06, 0.06, 'assets/studio/luts/fuji-400h.png'),
    makeLook('film-gold-200', 'Kodak Gold 200', 'Film Pro', 'Ánh nắng vàng mật ong cổ điển.', 0.06, 1.06, 1.08, 0.34, 0.02, 0.05, '', [-0.02, 0.02, 0.01], [0.11, 0.07, -0.07]),
    makeLook('film-colorplus', 'ColorPlus 200', 'Film Pro', 'Tông vàng hoài niệm bình dị.', 0.03, 1.02, 0.94, 0.29, -0.02, 0.08, '', [0.02, 0.01, -0.03], [0.08, 0.05, -0.06]),
    makeLook('film-superia-400', 'Fuji Superia', 'Film Pro', 'Xanh lá mát đặc trưng phim Nhật.', 0.04, 1.08, 1.02, -0.1, -0.14, 0.05, '', [-0.06, 0.06, 0.04], [0.03, 0.04, -0.02]),
    makeLook('film-velvia-50', 'Fuji Velvia 50', 'Film Pro', 'Slide phong cảnh rực rỡ, sâu màu.', -0.02, 1.24, 1.32, 0.08, -0.04, 0.01, '', [-0.04, 0.03, 0.05], [0.06, 0.03, -0.04]),
    makeLook('film-cinestill-800t', 'CineStill 800T', 'Film Pro', 'Tông đêm xanh điện ảnh đèn vàng.', -0.08, 1.16, 0.96, -0.34, 0.06, 0.04, '', [-0.11, 0.04, 0.14], [0.1, 0.02, -0.05]),

    // 4. PHONG CẢNH (Trekking / Mountain / Nature)
    makeLook('land-moss', 'Rừng Rêu', 'Phong cảnh', 'Xanh rừng sâu đậm chất GO WITH SU.', -0.06, 1.14, 0.9, -0.08, -0.12, 0.04, '', [-0.05, 0.06, -0.03], [0.04, 0.04, -0.03]),
    makeLook('land-alpine', 'Alpine Peak', 'Phong cảnh', 'Đỉnh núi trong trẻo, bầu trời xanh sâu.', 0.04, 1.18, 1.12, -0.16, -0.04, 0.02, '', [-0.06, 0.02, 0.08], [0.04, 0.03, 0.02]),
    makeLook('land-cloudsea', 'Biển Mây', 'Phong cảnh', 'Sáng dịu, bồng bềnh nắng sớm.', 0.14, 0.94, 0.92, 0.14, 0.02, 0.06, '', [-0.03, 0.02, 0.06], [0.09, 0.05, -0.03]),
    makeLook('land-meadow', 'Thảo Nguyên', 'Phong cảnh', 'Cỏ xanh tươi và ánh nắng trong.', 0.06, 1.08, 1.16, 0.1, -0.08, 0.02),
    makeLook('land-valley', 'Thung Lũng', 'Phong cảnh', 'Tông đất ẩm và sương mờ chiều.', -0.08, 1.12, 0.78, 0.18, -0.05, 0.08, '', [-0.03, 0.04, 0.0], [0.08, 0.04, -0.05]),
    makeLook('land-coast', 'Gió Biển', 'Phong cảnh', 'Gió biển và những gam xanh trong.', 0.02, 1.12, 1.08, -0.3, -0.1, 0.04, '', [-0.08, 0.05, 0.1], [0.03, 0.03, 0.0]),
    makeLook('land-desert', 'Đồi Cát', 'Phong cảnh', 'Nắng cát, tông vàng nâu trầm.', -0.06, 1.15, 0.66, 0.35, -0.08, 0.06),

    // 5. CHÂN DUNG (Portrait)
    makeLook('port-natural', 'Chân dung Dịu', 'Chân dung', 'Ấm nhẹ, làm mềm màu da.', 0.08, 0.93, 0.92, 0.12, 0.03, 0.02),
    makeLook('port-glow', 'Da Sáng', 'Chân dung', 'Sáng trong, hồng hào tự nhiên.', 0.14, 0.92, 0.94, 0.08, 0.1, 0.04),
    makeLook('port-peach', 'Sắc Đào', 'Chân dung', 'Sắc đào nhẹ như nắng sớm.', 0.18, 0.87, 0.8, 0.18, 0.12, 0.06),
    makeLook('port-rose', 'Hồng Sương', 'Chân dung', 'Hồng nhẹ, hợp chân dung ngoại cảnh.', 0.12, 0.9, 0.78, 0.02, 0.22, 0.06),
    makeLook('port-korean', 'Hàn Quốc', 'Chân dung', 'Sáng sạch, trong trẻo nhẹ nhàng.', 0.18, 0.88, 0.84, -0.08, 0.06, 0.07),
    makeLook('port-editorial', 'Chân dung Sách', 'Chân dung', 'Trầm thanh, sắc da hài hòa.', 0.02, 1.06, 0.82, 0.1, 0.02, 0.06),

    // 6. FILM CỔ ĐIỂN (Vintage / Retro)
    makeLook('film01', 'Film 01', 'Film cổ điển', 'Film ấm, bóng đổ mềm.', -0.03, 1.08, 0.82, 0.23, 0.04, 0.07),
    makeLook('film02', 'Kỷ Niệm', 'Film cổ điển', 'Màu bạc nhẹ như một ký ức.', 0.06, 0.88, 0.75, 0.05, 0.08, 0.11),
    makeLook('archive', 'Archive 70', 'Film cổ điển', 'Ảnh cũ tông vàng, vùng tối phai nhẹ.', -0.06, 0.9, 0.63, 0.32, 0.04, 0.13),
    makeLook('warm-negative', 'Warm Negative', 'Film cổ điển', 'Âm bản ấm, giữ màu da mềm.', 0.08, 0.95, 0.83, 0.2, 0.06, 0.06),
    makeLook('dusty-print', 'Dusty Print', 'Film cổ điển', 'Tông giấy cũ và màu trầm.', -0.08, 0.86, 0.56, 0.38, -0.04, 0.16),
    makeLook('nostalgia', 'Nostalgia', 'Film cổ điển', 'Vàng cũ, xanh rừng dịu.', -0.04, 1.02, 0.7, 0.32, -0.06, 0.1),
    makeLook('analog', 'Analog', 'Film cổ điển', 'Màu đậm và hơi ngả ấm.', -0.1, 1.2, 0.93, 0.17, 0.03, 0.04),
    makeLook('faded', 'Faded', 'Film cổ điển', 'Phai màu, nâng vùng tối.', 0.04, 0.82, 0.62, 0.12, 0.05, 0.16),

    // 7. NẮNG ẤM (Warm / Sunset)
    makeLook('golden', 'Golden Hour', 'Nắng ấm', 'Nắng vàng trên mọi khung hình.', 0.08, 1.05, 1.05, 0.42, 0.03, 0.03),
    makeLook('honey', 'Mật Ong', 'Nắng ấm', 'Mật ong ngọt và dịu mắt.', 0.12, 0.9, 0.86, 0.36, 0.02, 0.06),
    makeLook('sunset', 'Hoàng Hôn', 'Nắng ấm', 'Rực rỡ như chiều cuối ngày.', -0.02, 1.15, 1.18, 0.4, 0.13, 0.02),
    makeLook('terracotta', 'Đất Nung', 'Nắng ấm', 'Màu đất sâu và ấm áp.', -0.13, 1.18, 0.76, 0.33, 0.07, 0.04),
    makeLook('amber', 'Hổ Phách', 'Nắng ấm', 'Hổ phách và bóng tối mềm.', -0.06, 1.04, 0.82, 0.5, -0.04, 0.08),
    makeLook('ochre', 'Ochre', 'Nắng ấm', 'Gam đất vàng và xanh tiết chế.', -0.08, 1.12, 0.59, 0.42, -0.08, 0.06),

    // 8. TỰ NHIÊN & DỊU NHẸ
    makeLook('fresh', 'Fresh', 'Tự nhiên', 'Trong trẻo, sáng và đầy sức sống.', 0.08, 1.05, 1.12),
    makeLook('daylight', 'Daylight', 'Tự nhiên', 'Ánh sáng ban ngày nhẹ nhàng.', 0.12, 0.96, 1.02, 0.08),
    makeLook('clean', 'Clean', 'Tự nhiên', 'Gọn sắc, tương phản rõ.', 0.02, 1.14, 0.96),
    makeLook('breeze', 'Gió Mát', 'Tự nhiên', 'Một chút gió mát vùng cao.', 0.12, 0.95, 0.9, -0.12, 0, 0.03),
    makeLook('crisp-air', 'Trong Lành', 'Tự nhiên', 'Sạch màu, giữ nguyên bản sắc.', 0.06, 1.08, 1.04, -0.06, 0, 0.01),
    makeLook('milk', 'Kem Sữa', 'Dịu nhẹ', 'Màu kem và tương phản mềm.', 0.22, 0.78, 0.7, 0.08, 0, 0.09),
    makeLook('cloud', 'Mây Trắng', 'Dịu nhẹ', 'Sáng dịu, lạnh nhẹ nhàng.', 0.2, 0.82, 0.65, -0.2, 0.02, 0.08),
    makeLook('linen', 'Vải Lanh', 'Dịu nhẹ', 'Màu vải lanh trầm và thanh.', 0.07, 0.88, 0.57, 0.2, -0.04, 0.1),
    makeLook('pastel', 'Pastel Study', 'Dịu nhẹ', 'Những mảng màu dịu như tranh.', 0.17, 0.8, 0.68, 0.06, 0.15, 0.08),
    makeLook('minimal-feed', 'Minimal Feed', 'Dịu nhẹ', 'Ấm nhẹ, mềm màu cho ảnh feed.', 0.13, 0.89, 0.77, 0.16, 0.08, 0.06),

    // 9. FASHION & STREET
    makeLook('fashion-flash', 'Flash', 'Fashion', 'Sáng, tương phản mạnh và nổi bật.', 0.18, 1.32, 1.07, -0.04),
    makeLook('fashion-urban', 'Đường Phố', 'Fashion', 'Sắc nét, tiết chế cho góc phố.', -0.08, 1.34, 0.64, -0.16, 0, 0.02),
    makeLook('fashion-vogue', 'Editorial', 'Fashion', 'Lạnh sang, độ sâu tương phản cao.', -0.06, 1.26, 0.72, -0.12, 0.04, 0.03),
    makeLook('fashion-mocha', 'Mocha', 'Fashion', 'Nâu cà phê trầm ấm thời trang.', -0.05, 1.12, 0.68, 0.26, 0.04, 0.06),

    // 10. ĐEN TRẮNG (B&W Pro — 2 real 3D LUTs + 5 monochrome stocks)
    makeLook('lut-tmax-100', 'T-Max 100', 'Đen trắng', '3D LUT đen trắng film chuyển sắc dịu.', 0.02, 1.12, 0, 0, 0, 0.03, 'assets/studio/luts/tmax-100.png'),
    makeLook('lut-tri-x-400', 'Tri-X 400', 'Đen trắng', '3D LUT đen trắng giàu cá tính tương phản.', -0.05, 1.36, 0, 0, 0, 0.04, 'assets/studio/luts/tri-x-400.png'),
    makeLook('mono', 'Mono', 'Đen trắng', 'Đen trắng cân bằng kinh điển.', 0, 1.08, 0),
    makeLook('noir', 'Noir', 'Đen trắng', 'Tương phản mạnh, giàu cảm xúc.', -0.08, 1.5, 0),
    makeLook('silver', 'Silver Story', 'Đen trắng', 'Bạc mềm và hơi phai.', 0.05, 0.92, 0, 0, 0, 0.12),
    makeLook('charcoal', 'Nét Than', 'Đen trắng', 'Trầm sâu như nét than chì.', -0.2, 1.27, 0, 0, 0, 0.03),
    makeLook('sepia', 'Sepia', 'Đen trắng', 'Màu nâu của những tấm ảnh cũ.', 0.02, 0.98, 0, 0.6, 0.04, 0.08),
  ];

  const LOOK_GROUPS = [
    'Tất cả',
    'VSCO',
    'Cinema LUT',
    'Film Pro',
    'Phong cảnh',
    'Chân dung',
    'Film cổ điển',
    'Nắng ấm',
    'Tự nhiên',
    'Dịu nhẹ',
    'Fashion',
    'Đen trắng',
  ];

  const COLOR_CONTROLS = [
    { key: 'exposure', label: 'Phơi sáng', min: -2, max: 2, step: 0.05 },
    { key: 'contrast', label: 'Tương phản', min: -50, max: 50, step: 1 },
    { key: 'shadows', label: 'Vùng tối', min: -50, max: 50, step: 1 },
    { key: 'highlights', label: 'Vùng sáng', min: -50, max: 50, step: 1 },
    { key: 'saturation', label: 'Bão hòa', min: -100, max: 100, step: 1 },
    { key: 'warmth', label: 'Ấm / lạnh', min: -100, max: 100, step: 1 },
    { key: 'tint', label: 'Xanh / hồng', min: -100, max: 100, step: 1 },
    { key: 'fade', label: 'Phai màu film', min: 0, max: 50, step: 1 },
    { key: 'sharpness', label: 'Sắc nét', min: 0, max: 100, step: 1 },
    { key: 'vignette', label: 'Tối góc', min: 0, max: 100, step: 1 },
  ];

  const MAKEUP_CONTROLS = [
    { key: 'smooth', label: 'Da mặt mịn', icon: 'sparkle', min: 0, max: 100, step: 1 },
    { key: 'blemish', label: 'Xóa mụn / làm đều da', icon: 'wand', min: 0, max: 100, step: 1 },
    { key: 'brighten', label: 'Sáng da tự nhiên', icon: 'sun', min: 0, max: 100, step: 1 },
    { key: 'eyes', label: 'Mắt sáng rõ', icon: 'eye', min: 0, max: 100, step: 1 },
    { key: 'lipstick', label: 'Môi đỏ / Son môi', icon: 'heart', min: 0, max: 100, step: 1 },
    { key: 'blush', label: 'Má hồng nhẹ', icon: 'palette', min: 0, max: 100, step: 1 },
    { key: 'slim', label: 'Thon gọn khuôn mặt', icon: 'layers', min: 0, max: 100, step: 1 },
  ];

  const LIP_COLORS = [
    { id: '#b6414a', label: 'Đỏ cổ điển' },
    { id: '#9e3a32', label: 'Đỏ đất' },
    { id: '#d66570', label: 'Hồng san hô' },
    { id: '#d97559', label: 'Cam đào' },
  ];

  const EFFECT_PRESETS = [
    { id: 'none', name: 'Không hiệu ứng', group: 'Tất cả', icon: 'off', hint: 'Giữ nguyên màu ảnh hiện tại', hasCenter: false, spatial: false },
    { id: 'miniature', name: 'Tilt-shift', group: 'Phong cảnh', icon: 'layers', hint: 'Nét dải giữa kiểu mô hình tí hon', hasCenter: true, spatial: true },
    { id: 'dream', name: 'Mơ màng', group: 'Phong cảnh', icon: 'cloud', hint: 'Mềm ánh sáng, dịu tương phản', hasCenter: false, spatial: true },
    { id: 'zoom', name: 'Chuyển động', group: 'Phong cảnh', icon: 'zoom', hint: 'Zoom blur tỏa từ tâm chọn', hasCenter: true, spatial: false },
    { id: 'lens', name: 'Viền ống kính', group: 'Phong cảnh', icon: 'aperture', hint: 'Tối viền tự nhiên kiểu ống kính', hasCenter: false, spatial: true },
    { id: 'bokeh', name: 'Bokeh mờ', group: 'Phong cảnh', icon: 'aperture', hint: 'Mờ hậu cảnh lục giác Lens Blur', hasCenter: false, spatial: true },
    { id: 'grain', name: 'Hạt film', group: 'Hoài niệm', icon: 'film', hint: 'Hạt nhiễu đặc trưng máy film', hasCenter: false, spatial: false },
    { id: 'filmfade', name: 'Film bạc màu', group: 'Hoài niệm', icon: 'camera', hint: 'Nâng bóng tối, nén sáng, hạt nhẹ', hasCenter: false, spatial: false },
    { id: 'sepia', name: 'Ảnh xưa', group: 'Hoài niệm', icon: 'history', hint: 'Sắc nâu sepia ấm cổ điển', hasCenter: false, spatial: false },
    { id: 'sunset', name: 'Chiều muộn', group: 'Hoài niệm', icon: 'sun', hint: 'Ánh sepia nhẹ kèm viền tối', hasCenter: false, spatial: false },
    { id: 'crossprocess', name: 'Cross Process', group: 'Hoài niệm', icon: 'flask', hint: 'Đường cong RGB tráng film chéo', hasCenter: false, spatial: false },
    { id: 'bleach', name: 'Bleach Contrast', group: 'Hoài niệm', icon: 'film', hint: 'Giảm màu, tăng tương phản sâu', hasCenter: false, spatial: false },
    { id: 'vibrant', name: 'Rực rỡ tự nhiên', group: 'Ánh sáng', icon: 'sparkle', hint: 'Vibrance nhấn nhẹ màu nhạt', hasCenter: false, spatial: false },
    { id: 'noir', name: 'Noir sâu', group: 'Ánh sáng', icon: 'moon', hint: 'Đen trắng tương phản mạnh & viền tối', hasCenter: false, spatial: false },
    { id: 'highkey', name: 'High-key', group: 'Ánh sáng', icon: 'sun', hint: 'Sáng mềm phong cách studio', hasCenter: false, spatial: false },
    { id: 'lowkey', name: 'Low-key', group: 'Ánh sáng', icon: 'moon', hint: 'Giảm sáng, tăng chiều sâu bóng đổ', hasCenter: false, spatial: false },
    { id: 'cyanotype', name: 'In xanh Cyanotype', group: 'Nghệ thuật', icon: 'stamp', hint: 'Bản in đơn sắc xanh lam cổ', hasCenter: false, spatial: false },
    { id: 'coralprint', name: 'In hai màu Coral', group: 'Nghệ thuật', icon: 'brush', hint: 'Duotone nâu trầm và san hô', hasCenter: false, spatial: false },
    { id: 'goldprint', name: 'Bản in vàng', group: 'Nghệ thuật', icon: 'sparkle', hint: 'Đơn sắc ánh vàng trên bóng nâu', hasCenter: false, spatial: false },
    { id: 'edge', name: 'Khắc đường nét', group: 'Nghệ thuật', icon: 'pen', hint: 'Tách đường biên sắc sảo', hasCenter: false, spatial: false },
    { id: 'pencil', name: 'Phác thảo chì', group: 'Nghệ thuật', icon: 'pen', hint: 'Nét vẽ chì đơn sắc trên giấy', hasCenter: false, spatial: false },
    { id: 'negative', name: 'Âm bản', group: 'Nghệ thuật', icon: 'contrast', hint: 'Đảo sáng tối như cuộn film âm bản', hasCenter: false, spatial: false },
    { id: 'solarize', name: 'Solarize', group: 'Nghệ thuật', icon: 'contrast', hint: 'Đảo vùng sáng bằng đường cong tone', hasCenter: false, spatial: false },
    { id: 'ink', name: 'Nét mực', group: 'Chất chơi', icon: 'pen', hint: 'Nhấn viền đậm như tranh mực in', hasCenter: false, spatial: false },
    { id: 'mono', name: 'Báo cũ', group: 'Chất chơi', icon: 'grid', hint: 'Chấm in báo giấy đơn sắc', hasCenter: true, spatial: true },
    { id: 'comic', name: 'Comic Halftone', group: 'Chất chơi', icon: 'palette', hint: 'Chấm in halftone bốn màu CMYK', hasCenter: true, spatial: true },
    { id: 'pixel', name: 'Pixel tổ ong', group: 'Chất chơi', icon: 'hex', hint: 'Chia ảnh thành các ô lục giác', hasCenter: true, spatial: false },
    { id: 'popart', name: 'Pop Art', group: 'Chất chơi', icon: 'palette', hint: 'Màu bão hòa kết hợp nét mực', hasCenter: false, spatial: false },
    { id: 'swirl', name: 'Xoáy tâm', group: 'Biến dạng', icon: 'swirl', hint: 'Xoáy ảnh quanh điểm chọn', hasCenter: true, spatial: true },
    { id: 'bulge', name: 'Mắt cá', group: 'Biến dạng', icon: 'eye', hint: 'Phồng tròn kiểu ống kính mắt cá', hasCenter: true, spatial: true },
    { id: 'pinch', name: 'Hút tâm', group: 'Biến dạng', icon: 'eye', hint: 'Thu hút khung hình về tâm', hasCenter: true, spatial: true },
  ];

  const EFFECT_GROUPS = ['Tất cả', 'Phong cảnh', 'Hoài niệm', 'Ánh sáng', 'Nghệ thuật', 'Chất chơi', 'Biến dạng'];

  const ASPECT_RATIOS = [
    { id: 'free', label: 'Gốc', ratio: 0 },
    { id: '3:4', label: '3:4', ratio: 3 / 4 },
    { id: '1:1', label: '1:1', ratio: 1 },
    { id: '4:3', label: '4:3', ratio: 4 / 3 },
    { id: '9:16', label: '9:16', ratio: 9 / 16 },
    { id: '16:9', label: '16:9', ratio: 16 / 9 },
  ];

  // 8 Global Fonts (4 existing + 4 world-famous fonts with full Vietnamese support)
  const TEXT_FONTS = [
    { id: 'lora', label: 'Lora (Sách)', family: '"Lora", Georgia, serif', weight: 600 },
    { id: 'playfair', label: 'Playfair (Tạp chí)', family: '"Playfair Display", Georgia, serif', weight: 700 },
    { id: 'montserrat', label: 'Montserrat', family: '"Montserrat", sans-serif', weight: 700 },
    { id: 'inter', label: 'Inter (Tối giản)', family: '"Inter", sans-serif', weight: 600 },
    { id: 'condensed', label: 'Barlow Condensed', family: '"Barlow Condensed", sans-serif', weight: 700 },
    { id: 'script', label: 'Dancing Script', family: '"Dancing Script", cursive', weight: 700 },
    { id: 'pacifico', label: 'Pacifico (Du lịch)', family: '"Pacifico", cursive', weight: 400 },
    { id: 'mono', label: 'Roboto Mono', family: '"Roboto Mono", monospace', weight: 500 },
  ];

  const TEXT_COLORS = [
    { id: '#ffffff', label: 'Trắng tinh' },
    { id: '#f5efe6', label: 'Kem giấy' },
    { id: '#111111', label: 'Đen mực' },
    { id: '#52525b', label: 'Xám khói' },
    { id: '#2a4d14', label: 'Xanh rêu logo' },
    { id: '#14532d', label: 'Xanh rừng' },
    { id: '#84a98c', label: 'Xanh lá nhạt' },
    { id: '#facc15', label: 'Vàng nắng' },
    { id: '#d97706', label: 'Vàng hổ phách' },
    { id: '#ea580c', label: 'Cam đất' },
    { id: '#b91c1c', label: 'Đỏ son' },
    { id: '#f472b6', label: 'Hồng phấn' },
    { id: '#0284c7', label: 'Xanh trời' },
    { id: '#1e3a8a', label: 'Xanh đêm' },
  ];

  function createDefaultState() {
    return {
      lookId: 'original',
      lookStrength: 100,
      color: {
        exposure: 0,
        contrast: 0,
        shadows: 0,
        highlights: 0,
        saturation: 0,
        warmth: 0,
        tint: 0,
        fade: 0,
        sharpness: 0,
        vignette: 0,
      },
      makeup: {
        enabled: true,
        smooth: 0,
        blemish: 0,
        brighten: 0,
        eyes: 0,
        lipstick: 0,
        blush: 0,
        slim: 0,
        lipColor: '#b6414a',
        blushColor: '#d87b78',
      },
      effect: {
        id: 'none',
        amount: 65,
        scale: 50,
        x: 0.5,
        y: 0.5,
        denoise: 0,
        unsharp: 0,
        unsharpRadius: 35,
      },
      crop: {
        ratioId: 'free',
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
        rotate90: 0,     // 0 | 90 | 180 | 270
        straighten: 0,   // -45 .. +45 degrees (horizon level)
        mirror: false,
        showGrid: false,
      },
      text: {
        content: '',
        font: 'lora',
        style: 'plain',
        color: '#ffffff',
        size: 5,
        opacity: 100,
        align: 'center',
        x: 0.5,
        y: 0.86,
      },
    };
  }

  /* =========================================================================
     2. LUT LOADER (256x128 32-GRID HALD CLUT — FIXED FOR ZERO CORS FAILURE)
     ========================================================================= */
  const lutCache = new Map();

  function loadLut(path) {
    if (!path) return Promise.resolve(null);
    if (lutCache.has(path)) return lutCache.get(path);

    const p = (async () => {
      // Strategy 1: fetch same-origin PNG as Blob -> ObjectURL (cleanest WebGL upload on HTTP/HTTPS)
      try {
        const resp = await fetch(path);
        if (resp.ok) {
          const blob = await resp.blob();
          const objUrl = URL.createObjectURL(blob);
          const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('Decode LUT blob failed'));
            el.src = objUrl;
          });
          if (img.naturalWidth === 256 && img.naturalHeight === 128) {
            return { image: img, grid: 32 };
          }
        }
      } catch (err) {
        // Fallback to direct Image load below (e.g. local file:// preview)
      }

      // Strategy 2: direct Image without crossOrigin
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Không thể tải file màu LUT.'));
        el.src = path;
      });
      if (img.naturalWidth !== 256 || img.naturalHeight !== 128) {
        throw new Error('File LUT không đúng kích thước 256x128.');
      }
      return { image: img, grid: 32 };
    })().catch((err) => {
      lutCache.delete(path);
      throw err;
    });

    lutCache.set(path, p);
    return p;
  }

  /* =========================================================================
     3. MEDIAPIPE FACE LANDMARKER & 4-CHANNEL MAKEUP MASK (SKIN/LIPS/BLUSH/EYES)
     ========================================================================= */
  const OVAL = [
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148,
    176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
  ];
  const LEFT_EYE = [33, 160, 158, 133, 153, 144];
  const RIGHT_EYE = [362, 385, 387, 263, 373, 380];
  const LIPS = [61, 40, 37, 0, 267, 270, 291, 321, 314, 17, 84, 91];
  const INNER_LIPS = [78, 81, 13, 311, 308, 402, 14, 178];

  let faceLandmarkerEngine = null;
  let faceLandmarkerPromise = null;

  async function loadFaceLandmarker() {
    if (faceLandmarkerEngine) return faceLandmarkerEngine;
    if (!faceLandmarkerPromise) {
      faceLandmarkerPromise = (async () => {
        const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
        const vision = await import(`${base}/vision_bundle.mjs`);
        const files = await vision.FilesetResolver.forVisionTasks(`${base}/wasm`);
        const engine = await vision.FaceLandmarker.createFromOptions(files, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          numFaces: 1,
        });
        faceLandmarkerEngine = engine;
        return engine;
      })().catch((err) => {
        faceLandmarkerPromise = null;
        throw err;
      });
    }
    return faceLandmarkerPromise;
  }

  /**
   * Build RGBA Face Mask (matching top-down image coords):
   * R = Face skin (OVAL minus eyes & lips) -> Smooth, Blemish, Brighten
   * G = Lips (LIPS minus INNER_LIPS)       -> Lipstick
   * B = Cheeks soft radial gradient        -> Blush
   * A = Eyes (LEFT_EYE & RIGHT_EYE)        -> Bright Eyes (encoded as alpha = 0 for eyes? No, premultipliedAlpha:false so A=255 for eyes, A=10 elsewhere -> easier: store eyes in separate canvas or encode cleanly!)
   * Wait: WebGL RGB + Alpha where premultipliedAlpha=false lets us use full RGBA cleanly!
   * Even cleaner: paint R/G/B on canvas with alpha=255, and use an alpha-only pass or second mask?
   * Simplest & 100% WebGL-safe: use Canvas ImageData directly to set exact R (skin), G (lips), B (blush), A (eyes) pixels without premultiplication artifacts!
   */
  function buildFaceMaskFromPoints(points, sourceImg) {
    const srcW = sourceImg.naturalWidth || sourceImg.width;
    const srcH = sourceImg.naturalHeight || sourceImg.height;
    const scale = Math.min(1, 768 / Math.max(srcW, srcH));
    const w = Math.max(2, Math.round(srcW * scale));
    const h = Math.max(2, Math.round(srcH * scale));

    const drawPoly = (ctx, indices, color) => {
      ctx.beginPath();
      indices.forEach((idx, i) => {
        const pt = points[idx];
        if (!pt) return;
        if (i === 0) ctx.moveTo(pt.x * w, pt.y * h);
        else ctx.lineTo(pt.x * w, pt.y * h);
      });
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };

    // Canvas 1: RGB (Skin=R, Lips=G, Blush=B)
    const rgbCanvas = document.createElement('canvas');
    rgbCanvas.width = w;
    rgbCanvas.height = h;
    const rgbCtx = rgbCanvas.getContext('2d');
    rgbCtx.fillStyle = '#000000';
    rgbCtx.fillRect(0, 0, w, h);
    drawPoly(rgbCtx, OVAL, '#ff0000');
    drawPoly(rgbCtx, LEFT_EYE, '#000000');
    drawPoly(rgbCtx, RIGHT_EYE, '#000000');
    drawPoly(rgbCtx, LIPS, '#000000');
    drawPoly(rgbCtx, LIPS, '#00ff00');
    drawPoly(rgbCtx, INNER_LIPS, '#000000');

    const leftCheekEdge = points[132];
    const rightCheekEdge = points[361];
    if (!leftCheekEdge || !rightCheekEdge) {
      throw new Error('Không xác định được đường nét khuôn mặt.');
    }
    const radius = Math.max(0.02, Math.hypot(rightCheekEdge.x - leftCheekEdge.x, rightCheekEdge.y - leftCheekEdge.y) * 0.24);

    rgbCtx.globalCompositeOperation = 'lighter';
    for (const idx of [50, 280]) {
      const p = points[idx];
      if (!p) continue;
      const cx = p.x * w;
      const cy = p.y * h;
      const r = radius * w;
      const grad = rgbCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, 'rgba(0,0,255,0.92)');
      grad.addColorStop(1, 'rgba(0,0,255,0)');
      rgbCtx.fillStyle = grad;
      rgbCtx.beginPath();
      rgbCtx.ellipse(cx, cy, r, r * 0.62, 0, 0, Math.PI * 2);
      rgbCtx.fill();
    }

    // Canvas 2: Eyes mask (LEFT_EYE + RIGHT_EYE)
    const eyeCanvas = document.createElement('canvas');
    eyeCanvas.width = w;
    eyeCanvas.height = h;
    const eyeCtx = eyeCanvas.getContext('2d');
    eyeCtx.fillStyle = '#000000';
    eyeCtx.fillRect(0, 0, w, h);
    drawPoly(eyeCtx, LEFT_EYE, '#ffffff');
    drawPoly(eyeCtx, RIGHT_EYE, '#ffffff');

    // Merge into raw Uint8Array RGBA (exact non-premultiplied 4 channels: R=skin, G=lips, B=blush, A=eyes)
    const rgbData = rgbCtx.getImageData(0, 0, w, h).data;
    const eyeData = eyeCtx.getImageData(0, 0, w, h).data;
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h * 4; i += 4) {
      rgba[i] = rgbData[i];       // R = Skin
      rgba[i + 1] = rgbData[i + 1]; // G = Lips
      rgba[i + 2] = rgbData[i + 2]; // B = Blush
      rgba[i + 3] = eyeData[i];     // A = Eyes
    }

    return {
      rgba,
      width: w,
      height: h,
      cheeks: [leftCheekEdge.x, leftCheekEdge.y, rightCheekEdge.x, rightCheekEdge.y],
      radius,
    };
  }

  async function detectFaceForMakeup(sourceImg) {
    const engine = await loadFaceLandmarker();
    const srcW = sourceImg.naturalWidth || sourceImg.width;
    const srcH = sourceImg.naturalHeight || sourceImg.height;
    const scale = Math.min(1, 1024 / Math.max(srcW, srcH));
    const input = document.createElement('canvas');
    input.width = Math.max(2, Math.round(srcW * scale));
    input.height = Math.max(2, Math.round(srcH * scale));
    input.getContext('2d').drawImage(sourceImg, 0, 0, input.width, input.height);

    const res = engine.detect(input);
    const points = res?.faceLandmarks?.[0];
    if (!points) {
      return null;
    }
    return buildFaceMaskFromPoints(points, sourceImg);
  }

  function hexToRgbVec(hex) {
    const clean = String(hex || '#b6414a').replace('#', '');
    const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  /* =========================================================================
     4. LAZY GLFX.JS LOADER & EFFECT PIPELINE
     ========================================================================= */
  let glfxLoadPromise = null;
  let sharedFxCanvas = null;

  function ensureGlfxLoaded() {
    if (global.fx && typeof global.fx.canvas === 'function') {
      return Promise.resolve(global.fx);
    }
    if (glfxLoadPromise) return glfxLoadPromise;
    glfxLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'assets/studio/vendor/glfx.js';
      script.async = true;
      script.onload = () => {
        if (global.fx && typeof global.fx.canvas === 'function') {
          resolve(global.fx);
        } else {
          reject(new Error('Không thể khởi tạo thư viện hiệu ứng glfx.js.'));
        }
      };
      script.onerror = () => reject(new Error('Không thể tải thư viện glfx.js.'));
      document.head.appendChild(script);
    }).catch((err) => {
      glfxLoadPromise = null;
      throw err;
    });
    return glfxLoadPromise;
  }

  function hasActiveGlfx(eff) {
    return (
      (eff.id && eff.id !== 'none' && eff.amount > 0) ||
      eff.denoise > 0 ||
      eff.unsharp > 0
    );
  }

  function blendCurve(points, amount) {
    return points.map(([x, y]) => [x, x + (y - x) * amount]);
  }

  async function applyGlfxToCanvas(sourceCanvas, eff) {
    if (!hasActiveGlfx(eff)) return sourceCanvas;
    const fxLib = await ensureGlfxLoaded();
    if (!sharedFxCanvas) {
      sharedFxCanvas = fxLib.canvas();
    }
    const width = sourceCanvas.width;
    const height = sourceCanvas.height;
    const pixel = Math.max(width, height) / 720;
    const amount = Math.max(0, Math.min(1, eff.amount / 100));
    const scale = Math.max(0, Math.min(1, eff.scale / 100));
    const cx = eff.x * width;
    const cy = eff.y * height;

    const tex = sharedFxCanvas.texture(sourceCanvas);
    try {
      sharedFxCanvas.draw(tex);

      if (eff.denoise > 0) {
        const exp = Math.max(3, 55 - (eff.denoise / 100) * 52);
        sharedFxCanvas.denoise(exp);
      }

      if (eff.id && eff.id !== 'none' && amount > 0) {
        switch (eff.id) {
          case 'miniature':
            sharedFxCanvas.tiltShift(0, cy, width, cy, amount * (10 + scale * 30) * pixel, (80 + scale * 180) * pixel);
            break;
          case 'dream':
            sharedFxCanvas.triangleBlur(amount * (2 + scale * 14) * pixel).brightnessContrast(amount * 0.08, -amount * 0.12);
            break;
          case 'zoom':
            sharedFxCanvas.zoomBlur(cx, cy, amount * 0.35);
            break;
          case 'lens':
            sharedFxCanvas.vignette(0.35 + (1 - scale) * 0.35, amount * 0.7);
            break;
          case 'bokeh':
            sharedFxCanvas.lensBlur(amount * (1 + scale * 14) * pixel, 0, scale * Math.PI);
            break;
          case 'sepia':
            sharedFxCanvas.sepia(amount);
            break;
          case 'grain':
            sharedFxCanvas.noise(amount * 0.25);
            break;
          case 'sunset':
            sharedFxCanvas.sepia(amount * 0.55).vignette(0.4, amount * 0.5);
            break;
          case 'mono':
            sharedFxCanvas.dotScreen(cx, cy, 1.1, Math.max(1.5, (2 + scale * 6) * pixel));
            break;
          case 'ink':
            sharedFxCanvas.ink(amount * 0.5);
            break;
          case 'comic':
            sharedFxCanvas.colorHalftone(cx, cy, 0.4, Math.max(0.5, (1 + scale * 9) * pixel));
            break;
          case 'pixel':
            sharedFxCanvas.hexagonalPixelate(cx, cy, Math.max(0.5, (1 + amount * 24) * pixel));
            break;
          case 'swirl':
            sharedFxCanvas.swirl(cx, cy, Math.min(width, height) * (0.15 + scale * 0.6), amount * 5);
            break;
          case 'bulge':
            sharedFxCanvas.bulgePinch(cx, cy, Math.min(width, height) * (0.15 + scale * 0.6), amount * 0.8);
            break;
          case 'pinch':
            sharedFxCanvas.bulgePinch(cx, cy, Math.min(width, height) * (0.15 + scale * 0.6), -amount * 0.8);
            break;
          case 'edge':
            sharedFxCanvas.edgeWork((0.5 + amount * 8) * pixel);
            break;
          case 'negative':
            sharedFxCanvas.curves(blendCurve([[0, 1], [1, 0]], amount));
            break;
          case 'solarize':
            sharedFxCanvas.curves(blendCurve([[0, 0], [0.5, 1], [1, 0]], amount));
            break;
          case 'cyanotype':
            sharedFxCanvas
              .hueSaturation(0, -amount)
              .curves(
                blendCurve([[0, 0.04], [1, 0.8]], amount),
                blendCurve([[0, 0.13], [1, 0.91]], amount),
                blendCurve([[0, 0.33], [1, 1]], amount)
              );
            break;
          case 'coralprint':
            sharedFxCanvas
              .hueSaturation(0, -amount)
              .curves(
                blendCurve([[0, 0.18], [1, 1]], amount),
                blendCurve([[0, 0.06], [1, 0.6]], amount),
                blendCurve([[0, 0.04], [1, 0.45]], amount)
              );
            break;
          case 'goldprint':
            sharedFxCanvas
              .hueSaturation(0, -amount)
              .curves(
                blendCurve([[0, 0.16], [1, 1]], amount),
                blendCurve([[0, 0.08], [1, 0.85]], amount),
                blendCurve([[0, 0.02], [1, 0.4]], amount)
              );
            break;
          case 'vibrant':
            sharedFxCanvas.vibrance(amount * 0.85).brightnessContrast(0, amount * 0.12);
            break;
          case 'noir':
            sharedFxCanvas.hueSaturation(0, -amount).brightnessContrast(-amount * 0.03, amount * 0.45).vignette(0.4, amount * 0.5);
            break;
          case 'highkey':
            sharedFxCanvas.brightnessContrast(amount * 0.2, -amount * 0.12).vibrance(amount * 0.1);
            break;
          case 'lowkey':
            sharedFxCanvas.brightnessContrast(-amount * 0.26, amount * 0.25).vignette(0.4, amount * 0.45);
            break;
          case 'crossprocess':
            sharedFxCanvas.curves(
              blendCurve([[0, 0], [0.3, 0.2], [0.7, 0.83], [1, 1]], amount),
              blendCurve([[0, 0.03], [0.4, 0.36], [1, 1]], amount),
              blendCurve([[0, 0.14], [0.6, 0.55], [1, 0.91]], amount)
            );
            break;
          case 'bleach':
            sharedFxCanvas.hueSaturation(0, -amount * 0.75).brightnessContrast(amount * 0.02, amount * 0.5);
            break;
          case 'filmfade':
            sharedFxCanvas.curves(blendCurve([[0, 0.16], [0.5, 0.54], [1, 0.92]], amount)).noise(amount * 0.04);
            break;
          case 'popart':
            sharedFxCanvas.hueSaturation(amount * 0.15, amount * 0.9).ink(amount * 0.15);
            break;
          case 'pencil':
            sharedFxCanvas.edgeWork((0.5 + amount * 5) * pixel).hueSaturation(0, -amount);
            break;
        }
      }

      if (eff.unsharp > 0) {
        sharedFxCanvas.unsharpMask((0.5 + (eff.unsharpRadius / 100) * 5) * pixel, (eff.unsharp / 100) * 2);
      }

      sharedFxCanvas.update();
      return sharedFxCanvas;
    } finally {
      tex.destroy();
    }
  }

  /* =========================================================================
     5. WEBGL SHADER RENDERER (ROTATE + HORIZON + MAKEUP + 3D LUT + 10 SLIDERS)
     ========================================================================= */
  const VERT_SRC = `
    attribute vec2 position;
    varying vec2 uv;
    void main() {
      uv = vec2((position.x + 1.0) * 0.5, 1.0 - (position.y + 1.0) * 0.5);
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision highp float;
    varying vec2 uv;
    uniform sampler2D image;
    uniform sampler2D colorLut;
    uniform sampler2D faceMask;
    uniform vec3 lutInfo;
    uniform vec4 grade;
    uniform vec3 extra;
    uniform vec3 shadowTint;
    uniform vec3 highlightTint;
    uniform vec4 adjustment;
    uniform vec4 finish;
    uniform vec2 tone;
    uniform vec2 texel;
    uniform vec2 srcTexel;
    uniform vec2 cropScale;
    uniform vec2 cropOffset;
    uniform float mirror;
    uniform float rotRad;
    uniform float outAspect;
    uniform float srcAspect;
    uniform float bypass;

    // Makeup uniforms
    uniform vec4 beauty;     // x=smooth, y=brighten, z=lipstick, w=blush
    uniform vec2 beauty2;    // x=blemish, y=eyes
    uniform vec4 cheeks;     // xy=leftCheek, zw=rightCheek
    uniform vec2 reshape;    // x=slim, y=radius
    uniform vec3 lipColor;
    uniform vec3 blushColor;

    vec3 lutPoint(vec3 pt) {
      float index = pt.x + pt.y * lutInfo.x + pt.z * lutInfo.x * lutInfo.x;
      vec2 cell = vec2(mod(index, lutInfo.y), floor(index / lutInfo.y));
      return texture2D(colorLut, vec2((cell.x + 0.5) / lutInfo.y, (cell.y + 0.5) / lutInfo.z)).rgb;
    }

    vec3 applyLut(vec3 col) {
      vec3 pt = clamp(col, 0.0, 1.0) * (lutInfo.x - 1.0);
      vec3 lo = floor(pt);
      vec3 hi = min(lo + 1.0, vec3(lutInfo.x - 1.0));
      vec3 f = fract(pt);
      vec3 a = mix(lutPoint(vec3(lo.x, lo.y, lo.z)), lutPoint(vec3(hi.x, lo.y, lo.z)), f.x);
      vec3 b = mix(lutPoint(vec3(lo.x, hi.y, lo.z)), lutPoint(vec3(hi.x, hi.y, lo.z)), f.x);
      vec3 c = mix(lutPoint(vec3(lo.x, lo.y, hi.z)), lutPoint(vec3(hi.x, lo.y, hi.z)), f.x);
      vec3 d = mix(lutPoint(vec3(lo.x, hi.y, hi.z)), lutPoint(vec3(hi.x, hi.y, hi.z)), f.x);
      return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
    }

    void main() {
      // 1. Output UV -> Centered aspect-corrected space -> Rotate + Horizon -> Source UV
      vec2 q = uv - 0.5;
      q.x = mix(q.x, -q.x, mirror);
      // Scale to output aspect before rotation
      vec2 qAspect = vec2(q.x * outAspect, q.y);
      float ca = cos(rotRad);
      float sa = sin(rotRad);
      vec2 rAspect = vec2(qAspect.x * ca - qAspect.y * sa, qAspect.x * sa + qAspect.y * ca);
      // Map back to source UV space with cropScale & cropOffset
      vec2 p = vec2(rAspect.x / srcAspect, rAspect.y) * cropScale + 0.5 + cropOffset;

      // Face slim warp (only when not bypassing)
      if (bypass < 0.5 && reshape.x > 0.001) {
        vec2 left = cheeks.xy;
        vec2 right = cheeks.zw;
        vec2 axis = (right - left) / max(length(right - left), 0.001);
        float r = max(reshape.y, 0.001);
        float a = exp(-dot(p - left, p - left) / (r * r));
        float b = exp(-dot(p - right, p - right) / (r * r));
        p += axis * (b - a) * r * reshape.x * 0.18;
      }

      p = clamp(p, 0.0, 1.0);
      vec3 original = texture2D(image, p).rgb;

      if (bypass > 0.5) {
        gl_FragColor = vec4(original, 1.0);
        return;
      }

      vec3 base = original;

      // 2. Face Makeup (R=skin, G=lips, B=blush, A=eyes)
      vec4 mask = texture2D(faceMask, p);

      // 2a. Skin smooth (bilateral 8-tap)
      if (beauty.x > 0.001 && mask.r > 0.01) {
        vec3 sum = base;
        float weights = 1.0;
        for (int i = 0; i < 8; i++) {
          float ang = float(i) * 0.785398;
          vec3 nb = texture2D(image, clamp(p + vec2(cos(ang), sin(ang)) * srcTexel * 2.6, 0.0, 1.0)).rgb;
          vec3 diff = nb - base;
          float w = exp(-dot(diff, diff) * 34.0);
          sum += nb * w;
          weights += w;
        }
        base = mix(base, sum / weights, beauty.x * mask.r * 0.78);
      }

      // 2b. Blemish / acne removal (wider radius tolerant spot smoothing on skin)
      if (beauty2.x > 0.001 && mask.r > 0.01) {
        vec3 sumB = base;
        float wB = 1.0;
        for (int i = 0; i < 8; i++) {
          float ang = float(i) * 0.785398 + 0.39;
          vec3 nb1 = texture2D(image, clamp(p + vec2(cos(ang), sin(ang)) * srcTexel * 5.0, 0.0, 1.0)).rgb;
          vec3 diff1 = nb1 - base;
          // Suppress darker/reddish spot outliers more strongly while keeping sharp boundaries
          float w1 = exp(-dot(diff1, diff1) * 14.0);
          sumB += nb1 * w1;
          wB += w1;
        }
        vec3 smoothSkin = sumB / wB;
        float redness = max(0.0, base.r - max(base.g, base.b));
        float spotBoost = clamp(0.65 + redness * 2.2, 0.65, 1.0);
        base = mix(base, smoothSkin, beauty2.x * mask.r * spotBoost * 0.85);
      }

      // 2c. Skin brighten
      if (beauty.y > 0.001 && mask.r > 0.01) {
        base += vec3(beauty.y * mask.r * 0.10);
      }

      // 2d. Bright & crisp eyes (mask.a)
      if (beauty2.y > 0.001 && mask.a > 0.01) {
        vec3 eyeBlur = (
          texture2D(image, clamp(p + vec2(srcTexel.x, 0.0), 0.0, 1.0)).rgb +
          texture2D(image, clamp(p - vec2(srcTexel.x, 0.0), 0.0, 1.0)).rgb +
          texture2D(image, clamp(p + vec2(0.0, srcTexel.y), 0.0, 1.0)).rgb +
          texture2D(image, clamp(p - vec2(0.0, srcTexel.y), 0.0, 1.0)).rgb
        ) * 0.25;
        vec3 eyeLift = base + vec3(beauty2.y * 0.11) + (base - eyeBlur) * (beauty2.y * 0.9);
        base = mix(base, clamp(eyeLift, 0.0, 1.0), mask.a);
      }

      // 2e. Lipstick (mask.g)
      if (beauty.z > 0.001 && mask.g > 0.01) {
        float lumLip = dot(base, vec3(0.2126, 0.7152, 0.0722));
        base = mix(base, lipColor * (0.45 + lumLip * 0.75), beauty.z * mask.g * 0.72);
      }

      // 2f. Blush (mask.b * mask.r)
      if (beauty.w > 0.001 && mask.b > 0.01 && mask.r > 0.01) {
        base = mix(base, blushColor, beauty.w * mask.b * mask.r * 0.30);
      }

      // 3. Preset Look (with Split-Tone Shadow/Highlight) or 3D LUT
      vec3 c = base * exp2(grade.x);
      c = (c - 0.5) * grade.y + 0.5;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, grade.z);
      c += vec3(grade.w * 0.12 + extra.x * 0.04, -extra.x * 0.07, -grade.w * 0.12 + extra.x * 0.04);
      c += shadowTint * (1.0 - smoothstep(0.0, 0.6, l));
      c += highlightTint * smoothstep(0.35, 1.0, l);
      c = c * (1.0 - extra.y) + extra.y * 0.5;
      if (lutInfo.x > 1.0) {
        c = applyLut(base);
      }
      vec3 graded = mix(base, clamp(c, 0.0, 1.0), extra.z);

      // 4. Manual 10 Color Sliders
      graded *= exp2(adjustment.x);
      graded = (graded - 0.5) * (1.0 + adjustment.y) + 0.5;
      float gray = dot(graded, vec3(0.2126, 0.7152, 0.0722));
      graded = mix(vec3(gray), graded, 1.0 + adjustment.z);
      graded += vec3(adjustment.w * 0.12 + finish.x * 0.04, -finish.x * 0.07, -adjustment.w * 0.12 + finish.x * 0.04);
      graded = graded * (1.0 - finish.y) + finish.y * 0.5;

      // Shadows & Highlights
      float lum = dot(graded, vec3(0.2126, 0.7152, 0.0722));
      graded += vec3(tone.x * 0.25 * (1.0 - smoothstep(0.0, 0.55, lum)));
      graded += vec3(tone.y * 0.20 * smoothstep(0.45, 1.0, lum));

      // Quick Sharpness
      if (finish.z > 0.0) {
        vec3 blur = (
          texture2D(image, clamp(p + vec2(srcTexel.x, 0.0), 0.0, 1.0)).rgb +
          texture2D(image, clamp(p - vec2(srcTexel.x, 0.0), 0.0, 1.0)).rgb +
          texture2D(image, clamp(p + vec2(0.0, srcTexel.y), 0.0, 1.0)).rgb +
          texture2D(image, clamp(p - vec2(0.0, srcTexel.y), 0.0, 1.0)).rgb
        ) * 0.25;
        graded += (original - blur) * finish.z * 0.75;
      }

      // Vignette
      if (finish.w > 0.0) {
        float dist = distance(uv, vec2(0.5));
        float vig = smoothstep(0.32, 0.85, dist);
        graded *= 1.0 - vig * finish.w * 0.72;
      }

      gl_FragColor = vec4(clamp(graded, 0.0, 1.0), 1.0);
    }
  `;

  function createWebGLRenderer(canvas) {
    const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: false });
    if (!gl) return null;

    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(sh) || 'Shader compile error');
      }
      return sh;
    }

    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT_SRC));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG_SRC));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || 'Shader link error');
    }
    gl.useProgram(program);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    function createTex(filterMode = gl.LINEAR) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filterMode);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filterMode);
      return tex;
    }

    // TEXTURE0: Image
    gl.activeTexture(gl.TEXTURE0);
    const imageTex = createTex(gl.LINEAR);

    // TEXTURE1: 3D LUT (MUST use gl.NEAREST so 32-grid slices never bleed!)
    gl.activeTexture(gl.TEXTURE1);
    const lutTex = createTex(gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

    // TEXTURE2: Face Mask (RGBA: R=skin, G=lips, B=blush, A=eyes)
    gl.activeTexture(gl.TEXTURE2);
    const faceMaskTex = createTex(gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));

    gl.activeTexture(gl.TEXTURE0);

    const uniforms = {};
    [
      'image', 'colorLut', 'faceMask', 'lutInfo', 'grade', 'extra', 'shadowTint', 'highlightTint', 'adjustment', 'finish',
      'tone', 'texel', 'srcTexel', 'cropScale', 'cropOffset', 'mirror', 'rotRad',
      'outAspect', 'srcAspect', 'bypass',
      'beauty', 'beauty2', 'cheeks', 'reshape', 'lipColor', 'blushColor',
    ].forEach((name) => {
      uniforms[name] = gl.getUniformLocation(program, name);
    });

    gl.uniform1i(uniforms.image, 0);
    gl.uniform1i(uniforms.colorLut, 1);
    gl.uniform1i(uniforms.faceMask, 2);

    return {
      gl,
      program,
      imageTex,
      lutTex,
      faceMaskTex,
      uniforms,
      lastImage: null,
      lastLut: null,
      lastFaceMask: null,
    };
  }

  /**
   * Compute output dimensions & rotation-safe UV crop scale (zero black corners when rotating!)
   */
  function computeOutputMetrics(imgW, imgH, crop, options = {}) {
    const { maxEdge = 900, exactLongEdge = 0, nativeSize = false, gpuLimit = 8192 } = options;
    const aspectObj = ASPECT_RATIOS.find((a) => a.id === crop.ratioId) || ASPECT_RATIOS[0];

    const rot90 = ((Number(crop.rotate90) || 0) % 360 + 360) % 360;
    const swapped = rot90 === 90 || rot90 === 270;
    const effW = swapped ? imgH : imgW;
    const effH = swapped ? imgW : imgH;
    const effSrcRatio = effW / effH;
    const dstRatio = aspectObj.ratio > 0 ? aspectObj.ratio : effSrcRatio;

    let outW, outH;
    if (exactLongEdge > 0) {
      if (dstRatio >= 1) {
        outW = exactLongEdge;
        outH = Math.max(2, Math.round(exactLongEdge / dstRatio));
      } else {
        outH = exactLongEdge;
        outW = Math.max(2, Math.round(exactLongEdge * dstRatio));
      }
    } else if (nativeSize) {
      if (aspectObj.ratio === 0) {
        outW = effW;
        outH = effH;
      } else if (effSrcRatio > dstRatio) {
        outH = effH;
        outW = Math.max(2, Math.round(effH * dstRatio));
      } else {
        outW = effW;
        outH = Math.max(2, Math.round(effW / dstRatio));
      }
    } else {
      if (dstRatio >= 1) {
        outW = Math.min(maxEdge, Math.round(Math.max(effW, effH * dstRatio)));
        outH = Math.round(outW / dstRatio);
      } else {
        outH = Math.min(maxEdge, Math.round(Math.max(effH, effW / dstRatio)));
        outW = Math.round(outH * dstRatio);
      }
      if (Math.max(outW, outH) > maxEdge) {
        const k = maxEdge / Math.max(outW, outH);
        outW = Math.max(2, Math.round(outW * k));
        outH = Math.max(2, Math.round(outH * k));
      }
    }

    if (gpuLimit > 0 && Math.max(outW, outH) > gpuLimit) {
      const k = gpuLimit / Math.max(outW, outH);
      outW = Math.max(2, Math.round(outW * k));
      outH = Math.max(2, Math.round(outH * k));
    }

    // Total rotation angle (negative maps output pixel back into source space)
    const straightenDeg = Number(crop.straighten) || 0;
    const totalDeg = rot90 + straightenDeg;
    const rotRad = (-totalDeg * Math.PI) / 180;

    // Exact inscribed bounding-box scale so rotated output rectangle fits 100% inside source [0,1]x[0,1]
    const srcAspect = imgW / imgH;
    const outAspect = outW / outH;
    const c = Math.abs(Math.cos(rotRad));
    const s = Math.abs(Math.sin(rotRad));
    // Output half-extents in aspect space: hx = 0.5 * outAspect, hy = 0.5
    // After rotation, required half-extents in source UV space:
    const reqHalfU = (0.5 * outAspect * c + 0.5 * s) / srcAspect;
    const reqHalfV = 0.5 * outAspect * s + 0.5 * c;
    const fitScale = Math.min(0.5 / Math.max(reqHalfU, 1e-4), 0.5 / Math.max(reqHalfV, 1e-4));

    const zoom = Math.max(1, Math.min(3, crop.zoom || 1));
    const finalScale = fitScale / zoom;

    const maxOffX = Math.max(0, 0.5 - reqHalfU * finalScale);
    const maxOffY = Math.max(0, 0.5 - reqHalfV * finalScale);
    const offX = Math.max(-maxOffX, Math.min(maxOffX, crop.offsetX || 0));
    const offY = Math.max(-maxOffY, Math.min(maxOffY, crop.offsetY || 0));

    return {
      outW,
      outH,
      scaleX: finalScale,
      scaleY: finalScale,
      offX,
      offY,
      rotRad,
      outAspect,
      srcAspect,
    };
  }

  /* =========================================================================
     6. AUTO-COLOR ALGORITHM (EXACT PORT OF AUTO-COLOR.TS)
     ========================================================================= */
  function analyzeImageAutoColor(img) {
    const sampleSize = 240;
    const scale = Math.min(1, sampleSize / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
    const histogram = new Uint32Array(256);
    let count = 0;
    let satSum = 0;
    let neutral = 0;
    let red = 0;
    let green = 0;
    let blue = 0;

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const hi = Math.max(r, g, b);
      const lo = Math.min(r, g, b);
      const s = hi > 0 ? (hi - lo) / hi : 0;
      histogram[Math.round(l * 255)]++;
      count++;
      satSum += s;
      if (s < 0.18 && l > 0.12 && l < 0.9) {
        neutral++;
        red += r;
        green += g;
        blue += b;
      }
    }
    if (!count) throw new Error('Ảnh không đủ dữ liệu để cân màu tự động.');

    function percentile(f) {
      let sum = 0;
      for (let i = 0; i < 256; i++) {
        sum += histogram[i];
        if (sum >= Math.max(1, count * f)) return i / 255;
      }
      return 1;
    }

    const median = percentile(0.5);
    const high = percentile(0.95);
    const range = high - percentile(0.05);

    const adj = {
      exposure: Math.round(clamp(Math.log2(0.48 / Math.max(0.03, median)) * 0.55, -0.75, 0.85) * 20) / 20,
      contrast: range > 0.08 ? Math.round(clamp((0.65 / range - 1) * 25, -15, 25)) : 0,
      shadows: range > 0.2 ? Math.round(clamp((0.35 - median) * 100, 0, 22)) : 0,
      highlights: Math.round(clamp((0.9 - high) * 100, -18, 0)),
      saturation: Math.round(clamp((0.22 - satSum / count) * 45, -12, 12)),
      warmth: 0,
      tint: 0,
      fade: 0,
      sharpness: 12,
      vignette: 0,
    };

    const headroom = Math.max(0, Math.log2(0.9 / Math.max(0.03, high)));
    if (adj.exposure > 0) {
      adj.exposure = Math.floor(Math.min(adj.exposure, headroom) * 20) / 20;
    }

    if (neutral > Math.max(8, count * 0.025)) {
      adj.warmth = Math.round(clamp(((blue - red) / neutral) * 220, -28, 28));
      adj.tint = Math.round(clamp(((green - (red + blue) / 2) / neutral) * 240, -20, 20));
    }

    return adj;
  }

  /* =========================================================================
     7. TEXT OVERLAY & COMPOSITION GRID RENDERER
     ========================================================================= */
  function wrapLines(ctx, text, maxWidth) {
    const paragraphs = text.slice(0, 160).split('\n');
    const lines = [];
    for (const para of paragraphs) {
      const words = para.split(' ');
      let line = '';
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (ctx.measureText(candidate).width > maxWidth && line) {
          lines.push(line);
          line = word;
        } else {
          line = candidate;
        }
      }
      lines.push(line);
    }
    return lines.slice(0, 5);
  }

  function drawTextOverlay(ctx, width, height, textCfg) {
    if (!textCfg || !textCfg.content || !textCfg.content.trim()) return;
    ctx.save();
    const fontDef = TEXT_FONTS.find((f) => f.id === textCfg.font) || TEXT_FONTS[0];
    const size = Math.max(12, (width * (textCfg.size || 5)) / 100);
    const pad = size * 0.45;
    ctx.font = `${fontDef.weight} ${size}px ${fontDef.family}`;

    const maxWidth = width * 0.84 - pad * 2;
    const lines = wrapLines(ctx, textCfg.content.trim(), maxWidth);
    const blockW = Math.min(maxWidth, Math.max(...lines.map((l) => ctx.measureText(l).width)));
    const lineH = size * 1.32;
    const blockH = lineH * lines.length;
    const boxW = blockW + pad * 2;
    const boxH = blockH + pad * 2;

    const cx = Math.max(boxW / 2, Math.min(width - boxW / 2, (textCfg.x ?? 0.5) * width));
    const cy = Math.max(boxH / 2, Math.min(height - boxH / 2, (textCfg.y ?? 0.86) * height));

    ctx.globalAlpha = Math.max(0, Math.min(100, textCfg.opacity ?? 100)) / 100;

    if (textCfg.style === 'label') {
      ctx.fillStyle = textCfg.color === '#111111' ? 'rgba(255,255,255,0.92)' : 'rgba(17,17,17,0.82)';
      ctx.fillRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
    }

    ctx.fillStyle = textCfg.color || '#ffffff';
    ctx.textAlign = textCfg.align || 'center';
    ctx.textBaseline = 'middle';

    if (textCfg.style === 'plain') {
      ctx.shadowColor = 'rgba(0,0,0,0.58)';
      ctx.shadowBlur = size * 0.18;
    }

    const anchorX =
      textCfg.align === 'left'
        ? cx - blockW / 2
        : textCfg.align === 'right'
          ? cx + blockW / 2
          : cx;

    lines.forEach((line, idx) => {
      const y = cy - blockH / 2 + lineH * (idx + 0.5);
      if (textCfg.style === 'outline') {
        ctx.strokeStyle = textCfg.color === '#111111' ? '#ffffff' : '#111111';
        ctx.lineWidth = Math.max(1.5, size * 0.07);
        ctx.lineJoin = 'round';
        ctx.strokeText(line, anchorX, y, maxWidth);
      }
      ctx.fillText(line, anchorX, y, maxWidth);
    });
    ctx.restore();
  }

  function drawRuleOfThirds(ctx, width, height, emphasizeHorizon = false) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 2; i++) {
      const x = Math.round((width * i) / 3) + 0.5;
      const y = Math.round((height * i) / 3) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    if (emphasizeHorizon) {
      const midY = Math.round(height / 2) + 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* =========================================================================
     8. COMPLETE RENDER PIPELINE (PREVIEW, THUMBNAILS & HIGH-RES EXPORT)
     ========================================================================= */
  const webglCanvas = document.createElement('canvas');
  let glRenderer = null;
  let pipelineQueue = Promise.resolve();

  function renderPipeline(sourceImg, studioState, targetCanvas, options = {}) {
    const task = pipelineQueue.then(() =>
      renderPipelineImpl(sourceImg, studioState, targetCanvas, options)
    );
    pipelineQueue = task.catch(() => {});
    return task;
  }

  async function renderPipelineImpl(sourceImg, studioState, targetCanvas, options = {}) {
    const {
      maxEdge = 900,
      exactLongEdge = 0,
      nativeSize = false,
      compareOriginal = false,
      includeGrid = false,
      forceHorizonGuide = false,
      faceMask = null,
    } = options;

    if (!glRenderer) {
      try {
        glRenderer = createWebGLRenderer(webglCanvas);
      } catch (err) {
        console.warn('WebGL init failed:', err);
        glRenderer = null;
      }
    }

    const gpuLimit = glRenderer
      ? Math.min(8192, glRenderer.gl.getParameter(glRenderer.gl.MAX_TEXTURE_SIZE) || 4096)
      : 8192;

    const srcW = sourceImg.naturalWidth || sourceImg.width;
    const srcH = sourceImg.naturalHeight || sourceImg.height;
    const metrics = computeOutputMetrics(srcW, srcH, studioState.crop, {
      maxEdge,
      exactLongEdge,
      nativeSize,
      gpuLimit,
    });

    const { outW, outH, scaleX, scaleY, offX, offY, rotRad, outAspect, srcAspect } = metrics;

    const look = LOOKS.find((l) => l.id === studioState.lookId) || LOOKS[0];
    let lutTexData = null;
    if (!compareOriginal && look.lut) {
      try {
        lutTexData = await loadLut(look.lut);
      } catch (err) {
        console.warn('LUT load failed, using fallback sRGB recipe:', err);
        lutTexData = null;
      }
    }

    if (webglCanvas.width !== outW || webglCanvas.height !== outH) {
      webglCanvas.width = outW;
      webglCanvas.height = outH;
    }

    if (glRenderer) {
      const { gl, imageTex, lutTex, faceMaskTex, uniforms } = glRenderer;
      gl.viewport(0, 0, outW, outH);

      // Bind Image
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, imageTex);
      if (glRenderer.lastImage !== sourceImg) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceImg);
        glRenderer.lastImage = sourceImg;
      }

      // Bind 3D LUT (with safe taint guard)
      let lutActive = false;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, lutTex);
      if (lutTexData) {
        try {
          if (glRenderer.lastLut !== lutTexData.image) {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, lutTexData.image);
            glRenderer.lastLut = lutTexData.image;
          }
          lutActive = true;
        } catch (err) {
          console.warn('LUT texImage2D blocked, falling back to sRGB recipe:', err);
          lutActive = false;
        }
      }

      // Bind Face Mask
      const mk = studioState.makeup || {};
      const hasFace = Boolean(faceMask && mk.enabled !== false);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, faceMaskTex);
      if (hasFace && glRenderer.lastFaceMask !== faceMask) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, faceMask.width, faceMask.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, faceMask.rgba);
        glRenderer.lastFaceMask = faceMask;
      } else if (!hasFace && glRenderer.lastFaceMask !== null) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
        glRenderer.lastFaceMask = null;
      }

      const c = studioState.color;
      gl.uniform3f(
        uniforms.lutInfo,
        lutActive ? lutTexData.grid : 0,
        lutActive ? lutTexData.image.naturalWidth : 1,
        lutActive ? lutTexData.image.naturalHeight : 1
      );
      const st = look.shadowTint || [0, 0, 0];
      const ht = look.highlightTint || [0, 0, 0];
      gl.uniform4f(uniforms.grade, look.exposure, look.contrast, look.saturation, look.warmth);
      gl.uniform3f(uniforms.extra, look.tint, look.fade, (studioState.lookStrength ?? 100) / 100);
      gl.uniform3f(uniforms.shadowTint, st[0], st[1], st[2]);
      gl.uniform3f(uniforms.highlightTint, ht[0], ht[1], ht[2]);
      gl.uniform4f(uniforms.adjustment, c.exposure, c.contrast / 100, c.saturation / 100, c.warmth / 100);
      gl.uniform4f(uniforms.finish, c.tint / 100, c.fade / 100, c.sharpness / 100, c.vignette / 100);
      gl.uniform2f(uniforms.tone, c.shadows / 100, c.highlights / 100);
      gl.uniform2f(uniforms.texel, 1 / outW, 1 / outH);
      gl.uniform2f(uniforms.srcTexel, 1 / srcW, 1 / srcH);
      gl.uniform2f(uniforms.cropScale, scaleX, scaleY);
      gl.uniform2f(uniforms.cropOffset, offX, offY);
      gl.uniform1f(uniforms.mirror, studioState.crop.mirror ? 1 : 0);
      gl.uniform1f(uniforms.rotRad, rotRad);
      gl.uniform1f(uniforms.outAspect, outAspect);
      gl.uniform1f(uniforms.srcAspect, srcAspect);
      gl.uniform1f(uniforms.bypass, compareOriginal ? 1 : 0);

      // Makeup uniforms
      const lipVec = hexToRgbVec(mk.lipColor || '#b6414a');
      const blushVec = hexToRgbVec(mk.blushColor || '#d87b78');
      gl.uniform4f(
        uniforms.beauty,
        hasFace ? (mk.smooth || 0) / 100 : 0,
        hasFace ? (mk.brighten || 0) / 100 : 0,
        hasFace ? (mk.lipstick || 0) / 100 : 0,
        hasFace ? (mk.blush || 0) / 100 : 0
      );
      gl.uniform2f(
        uniforms.beauty2,
        hasFace ? (mk.blemish || 0) / 100 : 0,
        hasFace ? (mk.eyes || 0) / 100 : 0
      );
      gl.uniform4f(
        uniforms.cheeks,
        hasFace ? faceMask.cheeks[0] : 0.3,
        hasFace ? faceMask.cheeks[1] : 0.5,
        hasFace ? faceMask.cheeks[2] : 0.7,
        hasFace ? faceMask.cheeks[3] : 0.5
      );
      gl.uniform2f(
        uniforms.reshape,
        hasFace ? (mk.slim || 0) / 100 : 0,
        hasFace ? faceMask.radius : 0.1
      );
      gl.uniform3f(uniforms.lipColor, lipVec[0], lipVec[1], lipVec[2]);
      gl.uniform3f(uniforms.blushColor, blushVec[0], blushVec[1], blushVec[2]);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      const ctx2d = webglCanvas.getContext('2d');
      ctx2d.clearRect(0, 0, outW, outH);
      ctx2d.drawImage(sourceImg, 0, 0, outW, outH);
    }

    // Apply glfx.js GPU effects
    let compositedSource = webglCanvas;
    if (!compareOriginal && hasActiveGlfx(studioState.effect)) {
      try {
        compositedSource = await applyGlfxToCanvas(webglCanvas, studioState.effect);
      } catch (err) {
        console.warn('glfx effect error:', err);
      }
    }

    if (targetCanvas.width !== outW || targetCanvas.height !== outH) {
      targetCanvas.width = outW;
      targetCanvas.height = outH;
    }
    const outCtx = targetCanvas.getContext('2d');
    outCtx.clearRect(0, 0, outW, outH);
    outCtx.drawImage(compositedSource, 0, 0, outW, outH);

    if (!compareOriginal) {
      drawTextOverlay(outCtx, outW, outH, studioState.text);
    }
    if ((includeGrid && studioState.crop.showGrid) || forceHorizonGuide) {
      drawRuleOfThirds(outCtx, outW, outH, forceHorizonGuide);
    }

    return metrics;
  }

  /**
   * Render a crisp 128x96 preview JPEG data URL for a Look/LUT using the current photo
   */
  const thumbCanvas = document.createElement('canvas');
  let thumbRenderer = null;

  async function renderLookThumbnail(lookId, customSource) {
    const look = LOOKS.find((l) => l.id === lookId) || LOOKS[0];
    const src = customSource;
    if (!src) return '';
    const outW = 128;
    const outH = 96;

    if (thumbCanvas.width !== outW || thumbCanvas.height !== outH) {
      thumbCanvas.width = outW;
      thumbCanvas.height = outH;
    }

    if (!thumbRenderer) {
      try {
        thumbRenderer = createWebGLRenderer(thumbCanvas);
      } catch (err) {
        thumbRenderer = null;
      }
    }

    if (!thumbRenderer) {
      const ctx = thumbCanvas.getContext('2d');
      ctx.drawImage(src, 0, 0, outW, outH);
      return thumbCanvas.toDataURL('image/jpeg', 0.8);
    }

    let lutTexData = null;
    if (look.lut) {
      try {
        lutTexData = await loadLut(look.lut);
      } catch (err) {
        lutTexData = null;
      }
    }

    const srcW = src.naturalWidth || src.width || outW;
    const srcH = src.naturalHeight || src.height || outH;
    const srcAspect = srcW / srcH;
    const outAspect = outW / outH;
    const fitScale = Math.min(srcAspect / outAspect, 1);

    const { gl, imageTex, lutTex, uniforms } = thumbRenderer;
    gl.viewport(0, 0, outW, outH);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, imageTex);
    if (thumbRenderer.lastImage !== src) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      thumbRenderer.lastImage = src;
    }

    let lutActive = false;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, lutTex);
    if (lutTexData) {
      try {
        if (thumbRenderer.lastLut !== lutTexData.image) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, lutTexData.image);
          thumbRenderer.lastLut = lutTexData.image;
        }
        lutActive = true;
      } catch (err) {
        lutActive = false;
      }
    }

    gl.uniform3f(
      uniforms.lutInfo,
      lutActive ? lutTexData.grid : 0,
      lutActive ? lutTexData.image.naturalWidth : 1,
      lutActive ? lutTexData.image.naturalHeight : 1
    );
    const st = look.shadowTint || [0, 0, 0];
    const ht = look.highlightTint || [0, 0, 0];
    gl.uniform4f(uniforms.grade, look.exposure, look.contrast, look.saturation, look.warmth);
    gl.uniform3f(uniforms.extra, look.tint, look.fade, 1);
    gl.uniform3f(uniforms.shadowTint, st[0], st[1], st[2]);
    gl.uniform3f(uniforms.highlightTint, ht[0], ht[1], ht[2]);
    gl.uniform4f(uniforms.adjustment, 0, 0, 0, 0);
    gl.uniform4f(uniforms.finish, 0, 0, 0, 0);
    gl.uniform2f(uniforms.tone, 0, 0);
    gl.uniform2f(uniforms.texel, 1 / outW, 1 / outH);
    gl.uniform2f(uniforms.srcTexel, 1 / srcW, 1 / srcH);
    gl.uniform2f(uniforms.cropScale, fitScale, fitScale);
    gl.uniform2f(uniforms.cropOffset, 0, 0);
    gl.uniform1f(uniforms.mirror, 0);
    gl.uniform1f(uniforms.rotRad, 0);
    gl.uniform1f(uniforms.outAspect, outAspect);
    gl.uniform1f(uniforms.srcAspect, srcAspect);
    gl.uniform1f(uniforms.bypass, 0);
    gl.uniform4f(uniforms.beauty, 0, 0, 0, 0);
    gl.uniform2f(uniforms.beauty2, 0, 0);
    gl.uniform2f(uniforms.reshape, 0, 0.1);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return thumbCanvas.toDataURL('image/jpeg', 0.8);
  }

  function createThumbSourceCanvas(sourceImg) {
    const srcW = sourceImg.naturalWidth || sourceImg.width || 128;
    const srcH = sourceImg.naturalHeight || sourceImg.height || 96;
    const maxDim = 192;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(srcW * scale));
    c.height = Math.max(2, Math.round(srcH * scale));
    const ctx = c.getContext('2d');
    ctx.drawImage(sourceImg, 0, 0, c.width, c.height);
    return c;
  }

  function hasActiveMakeup(mk) {
    if (!mk || mk.enabled === false) return false;
    return (
      (mk.smooth || 0) > 0 ||
      (mk.blemish || 0) > 0 ||
      (mk.brighten || 0) > 0 ||
      (mk.eyes || 0) > 0 ||
      (mk.lipstick || 0) > 0 ||
      (mk.blush || 0) > 0 ||
      (mk.slim || 0) > 0
    );
  }

  function hasAnyEdit(s) {
    if (!s) return false;
    if (s.lookId !== 'original' && s.lookStrength > 0) return true;
    if (Object.values(s.color || {}).some((v) => Number(v) !== 0)) return true;
    if (hasActiveMakeup(s.makeup)) return true;
    if (hasActiveGlfx(s.effect || {})) return true;
    if (
      s.crop &&
      (s.crop.ratioId !== 'free' ||
        s.crop.zoom > 1 ||
        s.crop.mirror ||
        (s.crop.rotate90 || 0) !== 0 ||
        (s.crop.straighten || 0) !== 0)
    ) {
      return true;
    }
    if (s.text && s.text.content && s.text.content.trim()) return true;
    return false;
  }

  async function exportEditedBlob(sourceImg, studioState, options = {}) {
    const { mode = 'social2048', quality = 0.94, faceMask = null } = options;
    const exportCanvas = document.createElement('canvas');
    const metrics = await renderPipeline(sourceImg, studioState, exportCanvas, {
      exactLongEdge: mode === 'social2048' ? 2048 : 0,
      nativeSize: mode === 'original',
      compareOriginal: false,
      includeGrid: false,
      faceMask,
    });
    const blob = await new Promise((resolve, reject) => {
      exportCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Không thể xuất file ảnh JPEG.'))),
        'image/jpeg',
        quality
      );
    });
    return { blob, width: metrics.outW, height: metrics.outH };
  }

  global.SuPhotoStudio = {
    LOOKS,
    LOOK_GROUPS,
    COLOR_CONTROLS,
    MAKEUP_CONTROLS,
    LIP_COLORS,
    EFFECT_PRESETS,
    EFFECT_GROUPS,
    ASPECT_RATIOS,
    TEXT_FONTS,
    TEXT_COLORS,
    createDefaultState,
    analyzeImageAutoColor,
    detectFaceForMakeup,
    renderPipeline,
    renderLookThumbnail,
    createThumbSourceCanvas,
    hasActiveMakeup,
    hasAnyEdit,
    exportEditedBlob,
    computeOutputMetrics,
  };
})(window);

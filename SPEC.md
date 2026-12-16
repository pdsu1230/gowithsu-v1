# PROJECT SPECIFICATION: TREKKING, HIKING & ADVENTURE TOUR PLATFORM

## 1. TỔNG QUAN & KIẾN TRÚC HỆ THỐNG
Xây dựng website giới thiệu các tour Trekking, Leo núi, Hiking và Phượt trải nghiệm, kết hợp phễu chuyển đổi tư vấn qua Zalo và hệ thống Kho ảnh chuyến đi (Photo Gallery) độc lập bảo mật bằng mã PIN 4 số.

- **Frontend:** Static Web (HTML5, Tailwind CSS via CDN, Vanilla JavaScript ES6+), deploy trực tiếp lên **Render** (Static Site).
- **Backend API:** Google Apps Script Web App (`https://script.google.com/macros/s/AKfycby7eLEEPgPYZuQEuV9TOstibGHvbxa-kScgOBmSfx7BAsfngjQYekfASMuGWipKvJdY/exec` cấu hình tập trung tại `js/config.js`).
- **Database:** Google Sheets (5 tabs: `Tours`, `Schedules`, `Leads`, `Photo_Albums`, `Config`).
- **Media Storage:** Google Drive, hiển thị ảnh tốc độ cao qua định dạng URL:
  - Thumbnail thẻ tour / lưới ảnh: `https://lh3.googleusercontent.com/d/<FILE_ID>=w600`
  - Ảnh chi tiết / Lightbox: `https://lh3.googleusercontent.com/d/<FILE_ID>=w1600`
  - Ảnh gốc tải về: `https://lh3.googleusercontent.com/d/<FILE_ID>=s0`

---

## 2. QUY TẮC NGHIỆP VỤ CỐT LÕI (BẮT BUỘC TUÂN THỦ)
1. **Không quản lý giá tour:** Tuyệt đối KHÔNG hiển thị giá tiền, đơn vị VNĐ, đặt cọc hay thanh toán trên giao diện.
2. **Phễu chuyển đổi Zalo & Form tư vấn:**
   - Mọi nút hành động chính trên thẻ tour và trang chi tiết đều hướng tới **"Tư vấn qua Zalo"** (`https://zalo.me/<zalo_phone>`) kèm tính năng tự động copy tin nhắn mẫu (`zalo_prefill`) vào clipboard + thông báo toast cho khách dễ dán vào khung chat Zalo.
   - Kèm theo tùy chọn **"Để lại SĐT nhận tư vấn"** (gửi API `createLead` lưu vào Google Sheets để Admin liên hệ lại).
3. **Không có tính năng Review:** Không xây dựng khu vực đánh giá/bình luận sao.
4. **Module Kho ảnh (Photo Gallery) độc lập:**
   - Truy cập từ menu chính (`gallery.html`), hoàn toàn không gắn vào dữ liệu Tour.
   - Khách hàng nhìn thấy danh sách công khai các Album (`album_name`, `trip_date`, `cover_photo_id`) kèm biểu tượng ổ khóa.
   - Khi bấm vào một album bất kỳ -> Mở Modal yêu cầu nhập **Mã code 4 số** -> Gọi API `unlockAlbum` kiểm tra -> Đúng mã mới tải và hiển thị lưới ảnh bên trong.

---

## 3. CẤU TRÚC THƯ MỤC DỰ ÁN (FRONTEND)
```text
/
├── index.html          # Trang chủ: Hero banner, Bộ lọc cung đường, Danh sách Tour, Lịch khởi hành sắp tới
├── tour-detail.html    # Trang chi tiết tour: Thông số độ cao/cự ly/độ khó, Gallery ảnh, Lịch trình & Checklist, Nút Zalo + Form tư vấn
├── gallery.html        # [Phase 2] Trang Kho ảnh chuyến đi: Danh sách Album công khai, Modal nhập PIN 4 số, Trình xem ảnh + Bộ lọc màu + Tải ZIP
├── admin.html          # Trang quản trị: Đăng nhập mật khẩu, CRUD Tours, Schedules, Quản lý Leads, Quản lý Photo_Albums (tạo PIN 4 số), Cấu hình Config
├── css/
│   └── style.css       # Custom styles, hiệu ứng kính mờ, bộ lọc màu ảnh CSS (Film, Vintage, Vibrant, B&W)
└── js/
    ├── config.js       # Chứa hằng số GAS_API_URL, hàm helper format ảnh Drive, quản lý Cache localStorage
    ├── api.js          # Wrapper gọi fetch GET/POST tới Google Apps Script (xử lý CORS text/plain để tránh preflight)
    ├── main.js         # Logic trang chủ index.html
    ├── tour-detail.js  # Logic trang chi tiết tour-detail.html
    ├── gallery.js      # Logic trang kho ảnh gallery.html (Mở khóa PIN, Lightbox, Filter màu, Tải hàng loạt JSZip)
    └── admin.js        # Logic trang quản trị admin.html (Nén ảnh Canvas trước khi upload Base64, quản lý CRUD)

## 4. CHI TIẾT GIAO DIỆN & CHỨC NĂNG TỪNG TRANG

### A. Giao diện & Thẩm mỹ chung (UI/UX)
* **Phong cách:** Hiện đại, phóng khoáng, đậm chất thiên nhiên (Earth tones: Xanh rừng sâu `#14532d` / `#064e3b`, Cam đất `#ea580c` cho nút CTA nổi bật, Nền sáng sạch `#f8fafc`).
* **Tối ưu hiệu năng (Client Caching):** Dữ liệu từ `GET ?action=getInitData` được lưu vào `localStorage` kèm timestamp (TTL 5 phút) để chuyển trang tức thì không phải chờ cold-start của Google Apps Script.
* **Responsive:** Tối ưu hoàn hảo trên cả Mobile (thanh CTA cố định dưới đáy màn hình ở trang chi tiết tour) và Desktop.

### B. Trang chủ (`index.html`)
* **Navbar:** Logo + Tên thương hiệu (`site_title`), Menu: *Cung đường*, *Lịch khởi hành*, *Kho ảnh chuyến đi* (`gallery.html`), Nút *Tư vấn Zalo*.
* **Hero Section:** Ảnh nền (`hero_banner_id`), khẩu hiệu truyền cảm hứng leo núi/khám phá, thanh tìm kiếm nhanh theo tên cung đường hoặc thể loại.
* **Danh mục Tour (`Tours`):**
  * Bộ lọc ngang theo `category` (*Tất cả*, *Trekking*, *Hiking*, *Phượt xe máy*, *Biển đảo*) và `difficulty` (1 đến 5 sao/ngọn núi).
  * Thẻ Tour hiển thị: Ảnh `thumbnail_id`, Badge thể loại, Độ khó (1-5), Thông số `elevation_m` (độ cao), `distance_km` (cự ly), `duration` (thời lượng), Nút **"Xem chi tiết"** và nút **"Tư vấn Zalo"**.
* **Bảng Lịch khởi hành sắp tới (`Schedules`):** Hiển thị các đợt đi `OPEN`, liên kết tên Tour, ngày đi/về, trạng thái chỗ (`slots_status`), ghi chú và nút **"Hỏi lịch này qua Zalo"**.

### C. Trang Chi tiết Tour (`tour-detail.html?slug=...`)
* **Gallery & Header:** Header ảnh lớn + Thư viện ảnh thu nhỏ (`gallery_ids`) có thể bấm xem phóng to.
* **Thanh thông số kỹ thuật:** Hiển thị trực quan Độ cao đỉnh (`m`), Tổng quãng đường (`km`), Thời gian (`duration`), Cấp độ thể lực (`1-5`).
* **Nội dung chi tiết (giải mã từ `itinerary_json`):**
  * Điểm nhấn hành trình (`highlights`).
  * Lịch trình chi tiết từng ngày dạng Accordion (`days`).
  * Dịch vụ bao gồm (`included`) & Checklist đồ dùng cá nhân cần chuẩn bị (`checklist`).
* **Lịch khởi hành riêng:** Danh sách các đợt khởi hành (`Schedules`) thuộc tour đang xem.
* **Khu vực Chuyển đổi (Sidebar trên Desktop / Sticky Bar trên Mobile):**
  * Nút chính: **"Chat Zalo nhận lịch trình & báo giá"** (Mở link Zalo + copy tự động `zalo_prefill`).
  * Form phụ gọn nhẹ: Nhập Tên, SĐT Zalo, Số người dự kiến, Ghi chú -> Gửi `POST action=createLead`.

### D. Trang Kho ảnh Chuyến đi (`gallery.html`)
* **Màn hình 1 — Danh sách Album:**
  * Hiển thị lưới thẻ các Album từ `initData.albums`.
  * Mỗi thẻ gồm: Ảnh bìa (`cover_photo_id`), Tên album (`album_name`), Ngày đi (`trip_date`), Badge ổ khóa *"Nhập mã 4 số để mở"*.
* **Màn hình 2 — Popup Mở khóa PIN:**
  * 4 ô nhập số tự động nhảy con trỏ (hỗ trợ bàn phím số trên điện thoại và dán 4 số).
  * Gửi `POST { action: "unlockAlbum", album_id, pin_code }`. Hiển thị loading spinner khi GAS đang quét thư mục Drive.
* **Màn hình 3 — Trình xem & Tải ảnh bên trong Album:**
  * Lưới ảnh Masonry/Grid mượt mà (`=w600`).
  * **5 Bộ lọc màu trực tiếp (CSS & Canvas):** *Gốc (Original)*, *Film ấm (Warm Film)*, *Vintage*, *Rực rỡ (Vibrant)*, *Đen trắng (B&W)*.
  * **Chế độ Lightbox:** Xem ảnh lớn (`=w1600`), chuyển tiếp/lùi ảnh, áp dụng bộ lọc màu trực tiếp.
  * **Tải ảnh thông minh:**
    * Tải từng ảnh (xuất qua `<canvas>` để giữ nguyên hiệu ứng màu đang chọn hoặc tải ảnh gốc).
    * Chọn nhiều ảnh yêu thích (lưu trạng thái tim vào `localStorage`) và nén tải hàng loạt thành 1 file `.zip` bằng thư viện `JSZip` + `FileSaver.js` (CDN).

### E. Trang Quản trị (`admin.html`)
* **Xác thực:** Màn hình đăng nhập bằng mật khẩu (`POST action=adminLogin`), lưu `token` vào `sessionStorage`.
* **Giao diện 5 Tabs quản lý tương ứng với Google Sheets:**
  1. **Quản lý Tours:** Thêm/Sửa/Xóa tour, trình soạn thảo trực quan cho `itinerary_json` (thêm ngày, thêm checklist), upload ảnh `thumbnail` và `gallery` trực tiếp lên Drive (nén ảnh phía client xuống max-width `1600px`, JPEG `0.82` trước khi gửi Base64).
  2. **Quản lý Lịch khởi hành (`Schedules`):** Tạo đợt đi mới gắn với Tour, cập nhật trạng thái chỗ (`Còn X chỗ`, `Đã đủ khách`).
  3. **Khách cần tư vấn (`Leads`):** Danh sách khách để lại thông tin, nút bấm mở thẳng Zalo của khách (`https://zalo.me/<zalo_phone>`), đổi trạng thái (`NEW` -> `CONSULTING` -> `CLOSED`).
  4. **Quản lý Kho ảnh (`Photo_Albums`):**
     * Tạo Album mới: Nhập tên album, ngày đi, upload ảnh bìa.
     * Có nút **"Tạo nhanh thư mục trên Drive"** (gọi `createAlbumFolder` lấy tự động `drive_folder_id`) hoặc dán ID thư mục có sẵn.
     * Có nút **"Random PIN 4 số"** (tự sinh 4 số ngẫu nhiên từ `0000`–`9999` không trùng lặp) để Admin copy gửi cho khách.
     * Công tắc Bật/Tắt hiển thị album (`is_active`).
  5. **Cấu hình Website (`Config`):** Đổi tên web, SĐT Zalo, link Zalo OA, upload Hero Banner, đổi mật khẩu Admin.
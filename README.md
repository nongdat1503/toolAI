# Exam Helper Stealth (v12 - Session)

Tiện ích hỗ trợ tra cứu nhanh dữ liệu câu hỏi cục bộ (`data.js`) và hỏi đáp ngắn gọn qua Gemini API với cơ chế mã hóa API key bằng mật khẩu (`AES-GCM 256-bit` + `PBKDF2-SHA256`).

## 1. Cấu trúc thư mục
- `manifest.json`: Cấu hình tiện ích Chrome/Edge (Manifest V3).
- `background.js`: Service worker xử lý giải mã key theo phiên (`chrome.storage.session`) và gọi Gemini API.
- `content.js`: Giao diện nổi ẩn danh (`Alt + X`), tìm kiếm nhanh trong `data.js` và gửi câu hỏi.
- `data.js`: Kho dữ liệu câu hỏi/đáp án cục bộ.
- `README.md`: Tài liệu hướng dẫn sử dụng.

## 2. Tạo chuỗi mã hóa cho API Key (chỉ làm 1 lần)
1. Mở `chrome://extensions` (hoặc `edge://extensions`), bật **Developer mode**, bấm **Load unpacked** và chọn thư mục này.
2. Ở mục **Service worker** của tiện ích, bấm **Inspect** để mở DevTools Console.
3. Chạy lệnh sau (thay bằng danh sách key thật và mật khẩu của bạn):
   ```js
   await encryptKeysWithPassword(["KEY_1", "KEY_2", "KEY_3", "KEY_4"], "mat_khau_cua_ban")
   ```
4. Sao chép mảng chuỗi được in ra, dán vào biến `ENCRYPTED_KEYS` trong file `background.js`, lưu file và bấm **Reload** trên trang quản lý tiện ích.

## 3. Cài đặt và sử dụng trên máy khác
1. Tải gói mã nguồn về máy ( https://github.com/nongdat1503/toolAI ) và giải nén ra một thư mục cố định.
2. Mở `chrome://extensions` (hoặc `edge://extensions`), bật **Developer mode** ở góc trên bên phải.
3. Kéo thả thư mục vừa giải nén vào trang (hoặc bấm **Load unpacked** → chọn thư mục).
4. Mở trang web cần dùng, nhấn `Alt + X`, nhập **mật khẩu** của bạn rồi bấm `OK` hoặc `Enter`.

## 4. Phím tắt & thao tác
- `Alt + X`: Bật/tắt khung tra cứu.
- `Esc` hoặc chuyển sang cửa sổ khác: Tự động ẩn khung ngay lập tức.
- **Nhập mật khẩu:** Chỉ cần nhập **1 lần duy nhất** cho cả phiên trình duyệt (`chrome.storage.session` giữ trạng thái xuyên suốt khi service worker nghỉ và tự xóa sạch khi đóng trình duyệt).
- **Click vào đáp án:** Tự động sao chép nội dung đáp án vào clipboard.

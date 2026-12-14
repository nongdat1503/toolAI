# Exam Helper Stealth (Phiên bản V25)

Tiện ích mở rộng trình duyệt (Manifest V3) hỗ trợ tra cứu nhanh từ kho dữ liệu cục bộ (`data.js`) kết hợp trợ lý AI (Gemini) với cơ chế bảo vệ API Key bằng mã hóa **AES-GCM + PBKDF2** và lưu trữ phiên làm việc trong bộ nhớ tạm (`chrome.storage.session`).

---

## 1. Tính năng nổi bật

* **Bảo mật API Key theo phiên:** Hỗ trợ xoay vòng nhiều API Key đã mã hóa; chỉ cần nhập mật khẩu giải mã **1 lần duy nhất** cho mỗi phiên trình duyệt (tự động xóa sạch khỏi RAM khi đóng trình duyệt hoặc tắt phiên ẩn danh).
* **Tra cứu kép (Kho cục bộ + AI):** Ưu tiên tìm kiếm tức thì trong `QUESTION_BANK` (`data.js`); nếu không có sẵn hoặc khi gửi cụm nhiều câu hỏi, tự động chuyển sang AI để xử lý.
* **Chế độ quét 2 bước (`Alt + C`):** Dành riêng cho bài đọc điền từ (*cloze test*) hoặc bài đọc hiểu dài — quét ngữ cảnh ở bước 1 (`2B:1/2`) và quét danh sách câu hỏi/đáp án ở bước 2 (`2B:2/2`) để tự động ghép và gửi một lượt.
* **Xử lý nhiều câu hỏi cùng lúc:** Tự động nhận diện văn bản chứa nhiều câu hỏi đánh số (`1.`, `Câu 1:`, `(1)`, `[1]`, ...) và trả về đáp án tóm gọn nhất cho **từng câu trên từng dòng riêng biệt**.
* **Hoạt động ổn định trên web phức tạp:** Bắt phím tắt và thao tác quét chuột ở pha `capture: true`, hạn chế xung đột với script của trang và không bị đóng nhầm khung khi trang có nhiều `iframe`.
* **An toàn ngữ cảnh (`Context Invalidated`):** Tự động kiểm tra trạng thái kết nối của extension để tránh lỗi treo ngầm sau khi Reload tiện ích.

---

## 2. Cấu trúc thư mục

```text
exam-helper-stealth/
├── manifest.json     # Cấu hình tiện ích Manifest V3
├── background.js     # Service Worker xử lý giải mã key, xoay vòng key và gọi API
├── content.js        # Giao diện nổi tối giản, tìm kiếm cục bộ, xử lý 1 bước / 2 bước
├── data.js           # Kho dữ liệu câu hỏi & đáp án cục bộ (QUESTION_BANK)
└── README.md         # Tài liệu hướng dẫn cài đặt và sử dụng
```

---

## 3. Hướng dẫn cài đặt

1. Giải nén hoặc đặt toàn bộ các file trên vào cùng một thư mục trên máy tính.
2. Mở trình duyệt Chrome hoặc Microsoft Edge, truy cập `chrome://extensions` (hoặc `edge://extensions`).
3. Bật công tắc **Developer mode** (Chế độ dành cho nhà phát triển) ở góc trên.
4. Bấm **Load unpacked** (Tải tiện ích đã giải nén) và chọn thư mục chứa mã nguồn.
5. *(Tùy chọn - dùng trong chế độ ẩn danh)*: Bấm **Details** (Chi tiết) trên thẻ tiện ích → bật **Allow in Incognito** (hoặc **Allow in InPrivate** trên Edge).
6. Tải lại (`F5`) các trang web đang mở trước khi sử dụng.

---

## 4. Phím tắt & Thao tác sử dụng

| Phím tắt / Thao tác | Chức năng |
| :--- | :--- |
| **`Alt + X`** | Bật hoặc tắt khung tra cứu nhanh trên trang hiện tại. |
| **`Alt + C`** | Bật hoặc tắt **chế độ quét 2 bước** (`1B` $\leftrightarrow$ `2B:1/2`). |
| **`Esc`** | Đóng nhanh khung tra cứu và dọn vùng chọn văn bản. |
| **Bôi đen văn bản (Chế độ `1B`)** | Tự động tìm trong kho `data.js` hoặc gửi trực tiếp lên AI trong 1 bước. |
| **Bôi đen lần 1 & 2 (Chế độ `2B`)** | **Lần 1 (`2B:1/2`):** Lưu tạm đoạn văn/ngữ cảnh.<br>**Lần 2 (`2B:2/2`):** Ghép đoạn 1 + đoạn 2 và gửi xử lý một lượt. |
| **Click vào dòng đáp án** | Sao chép nhanh đáp án vào Clipboard. |
| **Thanh trượt góc phải header** | Điều chỉnh độ mờ của khung (`0.05` đến `0.50`). |
| **Nút `AI` / `OFF`** | Bật hoặc tắt tính năng tự động hỏi AI khi không thấy trong `data.js`. |

---

## 5. Lưu ý vận hành & Dọn dẹp

* **Cập nhật file `data.js` hoặc `content.js`:** Sau khi sửa file trong thư mục, hãy vào `chrome://extensions` bấm biểu tượng **Reload** trên tiện ích và nhấn `F5` tải lại tab trang web để áp dụng.
* **Cửa sổ ẩn danh:** Phiên ẩn danh có vùng nhớ `chrome.storage.session` tách biệt với cửa sổ thường nên cần nhập lại mật khẩu mở khóa 1 lần khi mở phiên ẩn danh mới.
* **Gỡ bỏ hoàn toàn:** Bấm **Remove** trên `chrome://extensions`, sau đó xóa thư mục mã nguồn cục bộ và file `.zip` đã tải về máy.

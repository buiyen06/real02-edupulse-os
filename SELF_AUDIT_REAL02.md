# EduPulse OS · Nhật ký kiểm định tạm thời

Ngày 23/12/2026 · M2 đang triển khai · Production BLOCKED. Chưa đạt cổng bàn giao M4.

## Worker live trong lúc chờ Supabase

[edupulse-os](https://edupulse-os.auraclinic-buiyen06.workers.dev/) · phiên bản 1616b0b1-79e3-4611-a901-ae8f1efdf99e. Cloudflare xác nhận triển khai 5 tài sản và lịch mỗi phút. Cron bỏ qua xử lý khi thiếu cấu hình Supabase.

Chrome live tại 390×844 và 1440×900 nhận HTTP 200 trên trang chờ, 0px tràn ngang, 0 ảnh hỏng, 0 lỗi console, không có ô đăng nhập. Trên mobile, GET /api/session trả HTTP 200 với ready=false. Dashboard, leads, payments, outbox, POST login và ingest/conversations trả 503, private, no-store. Đây chỉ là kiểm tra trạng thái chưa cấu hình.

Supabase CLI không xác nhận được hạn mức miễn phí. Chưa tạo project, chạy migration, nạp dữ liệu hay tạo tài khoản trên môi trường live. Chưa có TELEGRAM_TOKEN và TEST_CHAT_ID đã xác minh riêng cho EduPulse.

## Kết quả cục bộ

- Node 26, PostgreSQL nhúng PGlite 0.6.3. Chạy npm test, 12 kiểm thử đạt, 0 lỗi. Cấu trúc auth.users và auth.uid() cục bộ phục vụ thử chính sách SQL, chưa xác thực Supabase Auth. RLS kiểm tài khoản HCM, Sale HN1, Marketing và CEO. Kiểm tra cookie, CSRF trên Worker với upstream giả lập.
- Dữ liệu và đối chiếu số xem [báo cáo dữ liệu](PERFORMANCE_AND_DATA_AUDIT.md). Hai phiên PostgreSQL 17.12 độc lập kiểm tra chờ khóa, chống trùng và hoàn quá số dư. Xem [QA M2](QA_REMEDIATION_M2.md). Hai cửa sổ kiểm đúng biên và vượt một giây.
- Fallback tìm đủ P0, P1, P2. Thử phản hồi sai cấu trúc và chèn số ngoài schema, 429 và timeout bằng mock. Gemini thật chưa chạy. Kiểm thử hiện tại chưa phải đối soát độc lập mọi số trên Production.
- Thử từ chối hẹn trước duyệt và Marketing tự duyệt, 3 lịch trong khoảng 15–60 phút, Cron mô phỏng. Telegram thử 429, timeout, lease hết hạn sau claim, uncertain và xác nhận sent bằng mock. Chưa gửi tin ra ngoài.
- npm run ui chạy Chrome headless 390×844 và 1440×900, 4 vai trò, 0px tràn ngang, 0 ảnh hỏng, 0 lỗi console, 0 ô nhập dưới 16px, 0 nút thấp hơn 40px trong các trạng thái đã kiểm. Snapshot lấy từ SQL cục bộ, API bị chặn và trả fixture. Chưa kiểm đủ mọi trạng thái dữ liệu, thiết bị iOS hay mạng thật.

## Chưa đủ bằng chứng

Chưa kiểm thử nghiệp vụ và phân quyền trên Production, REST trực tiếp với JWT thật, Telegram thật, CR-01, CR-02 hay video. tests/e2e_security_and_cr.test.mjs kiểm V1 khi được cấu hình, hai mục CR đang TODO. Không gắn tag 2–4 khi chưa đạt điều kiện.

## Số dòng từ node scripts/check.mjs

| Tệp | Dòng |
|---|---:|
| src/worker.js | 22 |
| src/repositories/supabase.js | 22 |
| src/routes/api.js | 114 |
| src/services/analyst.js | 46 |
| src/services/content.js | 29 |
| src/services/telegram.js | 28 |
| src/utils/input.js | 23 |
| scripts/build.mjs | 13 |
| scripts/check.mjs | 24 |
| scripts/provision_sandbox.mjs | 42 |
| scripts/seed_realistic_data.mjs | 48 |
| tests/attribution-spec.test.mjs | 20 |
| tests/database.mjs | 23 |
| tests/e2e_security_and_cr.test.mjs | 71 |
| tests/http.test.mjs | 61 |
| tests/local.test.mjs | 89 |
| tests/native.mjs | 72 |
| tests/remediation.mjs | 103 |
| tests/resilience.test.mjs | 67 |
| tests/ui.mjs | 58 |
| public/app.js | 147 |
| public/components.js | 10 |
| public/index.html | 11 |
| public/mark.svg | 1 |
| public/ui.css | 50 |
| supabase/migrations/0001_schema.sql | 56 |
| supabase/migrations/0002_ingest.sql | 64 |
| supabase/migrations/0003_reports.sql | 71 |
| supabase/migrations/0004_sandbox.sql | 22 |
| supabase/migrations/0005_operations.sql | 78 |
| supabase/migrations/0006_clean.sql | 85 |
| supabase/migrations/0007_facts.sql | 64 |
| supabase/migrations/0008_ledger.sql | 63 |
| supabase/migrations/0009_workflow.sql | 68 |

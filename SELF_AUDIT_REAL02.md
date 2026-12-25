# EduPulse OS · Kiểm định sau sửa lỗi 25/12/2026

**NO-GO cho bàn giao cuối.** Bản 880ba37 triển khai trên [Worker](https://edupulse-os.auraclinic-buiyen06.workers.dev/), phiên bản b4c355e9-3df1-4d22-b443-219bde733eca nhận 100% lưu lượng. Không thay đổi các tag lịch sử. Báo cáo thay thế kết luận GO ngày 23/12.

## Đã kiểm tra

- Supabase szvhkojwjrdcqoflpwkx, 0013–0016. Trước và sau migration khớp dấu kiểm tra 1.517 đơn, 2.080 giao dịch, 6.300 Lead và 7.528.000.000 đồng ròng. [Số liệu và sáu kế hoạch SQL](PERFORMANCE_AND_DATA_AUDIT.md).
- npm test 19/19 theo Node test runner, gồm các nhóm cha. Typecheck, build, kiểm tra dòng, npm run ui trên Chrome với fixture 4 vai trò × 3 kích thước đạt. PostgreSQL 17.12 trên bản sao riêng xác nhận khóa đồng thời, chống trùng và hoàn quá số dư.
- Trên live, kiểm thử QA riêng thêm một Lead HN và một đơn chốt HCM1. Quản lý HCM bị chặn chốt Lead ngoài cơ sở, CEO bị chặn lùi ngày trước lúc lấy số. CEO chốt HN1 → HCM1 ngày thứ sáu. 101 đồng thử ghi 40/61, quản lý HCM đọc được đơn. Hoàn đủ 101 đồng. Giữ lại hai giao dịch QA và đơn để truy vết. Sau hoàn, phần credit ròng của đơn bằng 0.
- Marketing tạo nháp, kiểm định, bị chặn tự duyệt, sửa và kiểm lại đạt 100. CEO duyệt. Marketing lên lịch ba trang giả lập, khoảng cách 24 và 15 phút. Lúc đo trạng thái Scheduled. Không đăng thật lên Meta.
- Chrome live 390×844, 768×1024, 1440×900 sau sửa kiểm màn Lead, Học phí, Nội dung và Tổng quan CEO, không tràn ngang hoặc ô nhập dưới 16px. Bốn vai trò trên live đã được kiểm tra trước sửa, kiểm tra sau sửa qua E2E bên dưới.
- AI chạy Deterministic, trước khi thêm mẫu QA phát hiện P0 chiến dịch 3, P1 HN1 và P2 tuyến lộ trình gấp đôi trực diện. Chưa xác nhận Gemini thật. Telegram có bản ghi sent mã 7, 8, 9 trước sửa. Mô phỏng 429, timeout, hết lease và đối soát đạt. Không gửi thêm tin thủ công trong đợt này.

- E2E live tests/e2e_security_and_cr.test.mjs 7/7 theo Node, gồm nhóm cha. Worker, REST, 4 vai trò và so khớp báo cáo đều đạt. Dashboard 20 lượt p50 666,1 ms, p95 704,8 ms. Sau QA có 6.301 Lead, 1.518 đơn, 2.082 giao dịch, 1 đơn split, 1 bài và 3 lịch. Dấu kiểm tra 1.517 đơn và 2.080 giao dịch gốc khớp khi loại đơn QA.

## Còn thiếu

Cần quan sát lần chạy theo lịch lúc 20h Việt Nam với bằng chứng mới, xác nhận tin đến nhóm và hoàn tất kiểm tra Published, h24/h72 trên bài QA theo thời gian thực. Đã kiểm thử mô phỏng các mốc tương tác trong DB cách ly. Chưa có video và liên kết Drive Training. Không giao mật khẩu trong Git.

## Quay video 4–6 phút

1. CEO → Tổng quan → Chất lượng dữ liệu. Quay bảng trước và sau lệnh ingest đã chuẩn bị. F5, đối chiếu thêm 1 tạo, 1 gộp, 1 lỗi. Chạy lại cùng khóa tăng replay.
2. Mở bốn phiên riêng, quay CEO toàn hệ thống, quản lý HCM, Sale HN1 và Marketing. Che email, SĐT, khóa và mật khẩu.
3. CEO → AI Analyst → Tổng quan → Gửi báo cáo ngay một lần khi được phép, kiểm Đối soát và tin trong nhóm.
4. Marketing → Nội dung → Lưu nháp → Kiểm định bài viết. CEO duyệt. Marketing chọn lịch và quay ba giờ đăng.
5. CEO → Lead → chọn Lead HN1 vừa tạo và HCM1 → Xác nhận đăng ký. Học phí tự điền mã đơn. Thu 101 đồng thử, xem Hiệu suất Sale tăng 40/61, ghi −101 cùng mã đơn để hoàn.

## Đếm dòng bằng node scripts/check.mjs

| Tệp | Dòng |
|---|---:|
| src/worker.js | 22 |
| src/repositories/supabase.js | 22 |
| src/routes/api.js | 122 |
| src/services/analyst.js | 46 |
| src/services/content.js | 29 |
| src/services/telegram.js | 31 |
| src/utils/input.js | 23 |
| scripts/benchmark_cr02.mjs | 63 |
| scripts/build.mjs | 13 |
| scripts/check.mjs | 24 |
| scripts/measure_reports.mjs | 36 |
| scripts/provision_sandbox.mjs | 42 |
| scripts/report_plan.mjs | 16 |
| scripts/seed_realistic_data.mjs | 48 |
| tests/attribution-spec.test.mjs | 20 |
| tests/closing.test.mjs | 98 |
| tests/cr01.test.mjs | 136 |
| tests/database.mjs | 23 |
| tests/e2e_security_and_cr.test.mjs | 117 |
| tests/http.test.mjs | 67 |
| tests/local.test.mjs | 89 |
| tests/native.mjs | 81 |
| tests/remediation.mjs | 103 |
| tests/resilience.test.mjs | 69 |
| tests/ui.mjs | 75 |
| public/app.js | 169 |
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
| supabase/migrations/0010_cr01_attribution.sql | 187 |
| supabase/migrations/0011_cr02_perf.sql | 92 |
| supabase/migrations/0012_safeupdate_settings.sql | 52 |
| supabase/migrations/0013_secure_closing.sql | 105 |
| supabase/migrations/0014_credit_reporting.sql | 104 |
| supabase/migrations/0015_report_projection.sql | 106 |
| supabase/migrations/0016_delivery_evidence.sql | 45 |

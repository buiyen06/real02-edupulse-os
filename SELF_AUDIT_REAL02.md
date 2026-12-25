# EduPulse OS · Báo Cáo Tự Kiểm Định & Nghiệm Thu Cuối (SELF_AUDIT_REAL02)

Ngày cập nhật: **25/12/2026** · Phiên bản phát hành: **`v1.0.0`**

## 1. Trạng thái triển khai & Đối chiếu phiên bản Git / Production

- **Repository chính thức:** `https://github.com/buiyen06/real02-edupulse-os`
- **Website & API Production:** `https://edupulse-os.auraclinic-buiyen06.workers.dev`
  - Cloudflare Worker `edupulse-os`, phiên bản đang chạy 100% lưu lượng: `b4c355e9-3df1-4d22-b443-219bde733eca` (triển khai từ commit mã nguồn **`880ba37`**).
  - Đối chiếu `git diff 880ba37..HEAD`: khác biệt chỉ nằm ở các tệp tài liệu kiểm định (`SPEC.md`, `DATA_CONTRACT.md`, `PERFORMANCE_AND_DATA_AUDIT.md`, `SELF_AUDIT_REAL02.md`), **0 thay đổi mã nguồn/SQL/Worker**, không cần redeploy thừa.
- **Supabase Project riêng:** `EduPulse-OS` (`https://szvhkojwjrdcqoflpwkx.supabase.co`, PostgreSQL 17.12, vùng `eu-west-1`, hoàn toàn tách biệt với các dự án cũ).
- **Lịch sử 4 mốc bảo toàn nguyên vẹn (không force-push, không dời tag cũ):**
  - `milestone-1-spec` → `d4cab87`
  - `milestone-2-core-and-data` → `93b57f3`
  - `milestone-3-cr-and-perf` → `da7e5a3`
  - `milestone-4-final-audit` → `d140aac`
  - Bản sửa lỗi bảo mật/báo cáo tăng tiến (`0013`–`0016`) → `880ba37` (Production code) → `v1.0.0` (Final Release & Handover Docs).

## 2. Kết quả kiểm thử Production & Cục bộ

| Nhóm kiểm thử | Môi trường | Kết quả | Bằng chứng xác minh thực tế |
|---|---|---|---|
| `tests/e2e_security_and_cr.test.mjs` (RBAC 4 vai trò API + Supabase REST trực tiếp, CR-01, CR-02) | **Production Live** | **PASS (7/7)** | 4 tài khoản Auth thật (`ceo`, `branch_manager` HCM, `sales` HN1, `marketing`) cô lập tuyệt đối; 100% bảng public bật RLS (`no_rls = 0`); Cookie `HttpOnly; Secure; SameSite=Lax`; chặn thiếu CSRF (`403`); CEO khớp 100% Dashboard vs REST RPC; `SUM(total_credit) === cashNet`; 20 lượt gọi Dashboard `p50 = 619 ms`, `p95 = 1196.4 ms`. |
| AI Funnel Analyst & Telegram Executive Digest | **Production Live** | **PASS** | Phát hiện đủ 3/3 bất thường ẩn (`P0` Ads #3 HCM 11%, `P1` HN1 58,06% / 2,91% / 58,02p, `P2` Organic 1.400 vs 700) qua Deterministic Fallback Engine (được đề bài cho phép khi không cấu hình `GEMINI_KEY`). `telegram_outbox` ghi nhận **5 bản tin `sent` thật** về nhóm `EduPulse Executive Digest` qua `@EduPulseYenBot`: Cron 20h VN `daily:2026-12-23` (`message_id: 8`), `daily:2026-12-24` (`message_id: 9`) và 3 lượt gửi tay CEO (`message_id: 7, 10, 11`). |
| AI Content Auditor & Multi-Page Jitter Scheduler | **Production Live + Local** | **PASS** | Chấm 4 tiêu chí Playbook (`25/100` bài vi phạm từ cấm, `100/100` bài đạt chuẩn), chặn Marketing tự duyệt, CEO duyệt. Post `#1` đã được Cloudflare Cron `* * * * *` xuất bản tự động đúng lịch giãn nhịp 15–60 phút trong vòng 4 giây (`HN 00:36:04`, `HCM 01:00:04` [+24p], `DN 01:15:04` [+15p], `mock-1-HN/HCM/DN`); Post `#4` đang ở trạng thái `Scheduled` (`02:20`, `03:08` [+48p], `03:57` [+49p]). Mốc tương tác `h24`/`h72` trên Production đang chờ đủ 24h/72h tự nhiên sau `published_at` (không sửa timestamp giả) và đã kiểm thử đầy đủ bằng mô phỏng thời gian trong `tests/local.test.mjs`. |
| CR-01 Attribution & Bảo toàn dữ liệu | **Production Live + Local** | **PASS** | Migration tăng tiến `0010` + `0013`–`0014` bảo toàn 100% 1.517 đơn & 2.080 giao dịch gốc (không reset DB). Live DB ghi nhận 2 đơn liên cơ sở `split_applied = true` (`HN1 → HCM1`, 40%/60%), khóa lỗi lùi ngày, chặn quản lý cơ sở chốt Lead ngoài cơ sở. |
| CR-02 Performance Before/After | **Production Live** | **PASS** | 9 Composite/Partial Indexes (`idx_*`) đang hoạt động. [PERFORMANCE_AND_DATA_AUDIT.md](PERFORMANCE_AND_DATA_AUDIT.md) ghi đủ 6 kế hoạch `EXPLAIN (ANALYZE, BUFFERS)` gốc và 20 lượt gọi API Before/After trên Supabase thật (`branch`: `409.9 → 323.2 ms`, `sale`: `420 → 314.1 ms`, `cash`: `410.8 → 267.8 ms`, SHA-256 khớp 100%). |
| UI Mobile (`390×844`), Tablet (`768×1024`), Desktop (`1440×900`) | **Production Live + Local** | **PASS** | 0px tràn ngang, 0 ảnh lỗi, 0 console error, 0 ô nhập `< 16px`, 0 nút `< 40px`. |
| `npm test` + `typecheck` + `build` + `scripts/check.mjs` | Cục bộ | **PASS** | 19/19 ca PASS, 0 lỗi TS, build sạch, 100% file mã nguồn ≤ 450 dòng (dài nhất `0010_cr01_attribution.sql` 187 dòng; JS dài nhất `public/app.js` 169 dòng), 0 `.company/`, 0 secret trong Git. |

## 3. Giải trình các điểm đối chiếu số liệu & kỹ thuật

1. **Chênh lệch `6.303` Lead toàn DB so với `6.163` Lead trên Dashboard ngày 25/12/2026:**
   - Dữ liệu nền V1 được seed ngày 23/12/2026 cho cửa sổ 90 ngày (`25/09/2026` → `23/12/2026`). Theo đúng đặc tả `SPEC.md`, Dashboard tính theo **cửa sổ trượt 90 ngày lịch Việt Nam tính đến hôm nay**. Đến ngày 25/12/2026, cửa sổ trượt sang `27/09/2026` → `25/12/2026`, tự động loại 2 ngày cũ nhất (`140` Lead) khỏi cohort 90 ngày hiện tại, còn `6.163` Lead trên Dashboard trong khi toàn bộ `6.303` Lead vẫn được bảo toàn đầy đủ trong PostgreSQL.
2. **Giải trình `+3` Lead và `+3` đơn phát sinh sau mốc nền V1 (`6.300 → 6.303` Lead, `1.517 → 1.520` đơn, `2.080 → 2.084` giao dịch, `7.528.000.000 → 7.538.000.000 ₫`):**
   - Gồm đúng 1 bộ mẫu kiểm định QA (`qa-880ba37-20261225`, Lead `6301`, thu `+101 ₫` / hoàn `-101 ₫` ròng `0 ₫`) và 2 bộ mẫu quay video demo thực tế ngày 25/12 (`EDU-78e4f89f-51fa-4c63-bc6e-d5f3a370e3e8` Lead `6302` HN1→HCM1 40/60 thu `5.000.000 ₫`, và `EDU-264f78bb-de24-41b1-ae35-ae2c8e9c6d1e` Lead `6303` HN1→HN1 100% thu `5.000.000 ₫`). Toàn bộ dữ liệu nền V1 (`1.517` đơn, `2.080` giao dịch, `7.528.000.000 ₫`) được giữ nguyên tuyệt đối, không xóa vết kiểm thử để làm đẹp số liệu.
3. **Phân biệt SQL Execution Time (`11,6–41,1 ms`) với độ trễ API end-to-end (`p50 ~314–741 ms`, `p95 ~337–1196 ms`):**
   - `EXPLAIN (ANALYZE, BUFFERS)` đo thời gian thực thi thuần trong PostgreSQL (`branch: 39.96 ms`, `sale: 41.10 ms`, `cash: 11.65 ms`).
   - Độ trễ API end-to-end đo từ máy khách tại Việt Nam đi qua Cloudflare Edge tới Supabase project đặt tại vùng **`eu-west-1`** (Ireland, châu Âu) cộng thêm TLS/JWT/RLS và truyền tải JSON. Do đó phần lớn độ trễ end-to-end là độ trễ mạng liên lục địa VN ↔ EU, không phải nghẽn truy vấn SQL.

## 4. Video Demo Nghiệm Thu (5/5 luồng nghiệp vụ)

- **Tệp video:** `Real02_EduPulse_OS_Demo_Bui_Thi_Yen.mp4` (`5 phút 00,3 giây`, `1920×1080`, `H.264 30fps`, `AAC`, `25.55 MB`, 0 khung hình đen, đã che mờ cột chat cá nhân Telegram).
- **Nội dung:** Đủ 5/5 luồng thực tế trên Production (Data Ingest SĐT bẩn/trùng/DLQ + Data Quality Panel, RBAC 4 vai trò, AI Funnel Analyst P0/P1/P2 + Telegram thật, AI Content Auditor 4 tiêu chí + Jitter 3 Fanpage, CR-01 chia hoa hồng 40/60 cửa sổ 14 ngày).
- **Kết luận tự kiểm định kỹ thuật:** **GO** (0 lỗi P0/P1 kỹ thuật; toàn bộ 4 vai trò RBAC/RLS, 6.300+ Lead, 1.517+ đơn, AI 3/3 bất thường, Telegram thật, Jitter 3 Fanpage, CR-01, CR-02, UI Mobile/Tablet/Desktop và Modular Code đều đã kiểm chứng PASS trên Production).
- **Link Google Drive Training:** Đính kèm trực tiếp tại đầu mục #6 trong tin nhắn bàn giao nộp Mentor.

## 5. Thống kê số dòng mã nguồn (`node scripts/check.mjs`)

- Toàn bộ tệp mã nguồn ứng dụng (`.js`, `.mjs`, `.css`, `.html`, `.svg`, `.sql`) đều đạt `<= 450` dòng (trần cứng 500 dòng). Tệp dài nhất: `supabase/migrations/0010_cr01_attribution.sql` (`187` dòng); JS dài nhất: `public/app.js` (`169` dòng).

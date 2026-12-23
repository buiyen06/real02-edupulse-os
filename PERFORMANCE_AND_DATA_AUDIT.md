# Dữ liệu và hiệu năng · EduPulse OS (M2 & M3 CR-02)

## 1. Đối chiếu chất lượng làm sạch dữ liệu (6.300 Lead nền)

Seed 90 ngày trên PostgreSQL (PGlite 0.6.3), 3 cơ sở (HN, HCM, DN), 9 Sale, 6 chiến dịch Ads, không có dữ liệu khách hàng thật.
- Trước migration `0006`: Panel gộp 7.201 dòng.
- Sau migration `0006–0009`: tách riêng **6.661 hội thoại** (`6.300 tạo + 316 gộp + 45 cách ly dead-letter`) và **540 dòng chi phí Ads**.
- Trong 6.661 hội thoại có **910 dòng bẩn** (~13,66%: thiếu người nhận, SĐT viết lẫn trong text nhiều định dạng, trùng lặp 24h/7 ngày, hoặc dòng lỗi). **529 SĐT** trích xuất tự động từ text chat.
- Sau gộp trùng và cách ly: **6.300 Lead**, **3.437 có SĐT**, **1.996 hẹn học thử**, **1.517 đăng ký**, **2.080 giao dịch** (có **57 khoản hoàn**, trong đó **39 hoàn khác tháng** giờ Việt Nam), tổng thực thu **7.528.000.000 ₫**.

| Phát hiện AI từ SQL `fact_snapshot` | Giá trị đo thực tế |
|---|---|
| P0 · Chiến dịch Ads #3 (HCM) | 700 Lead, chi 85.900.500 ₫, tỷ lệ lấy số **11%** (< 15%) |
| P1 · Sale HN1 | Lấy số **57,86%** (> 45%), chốt/SĐT **2,99%** (< 8%), phản hồi **58,02 phút** (> 45p) |
| P2 · Tuyến bài Organic | **Lộ trình thực tế**: 1.400 Inbox vs **Trực diện**: 700 Inbox (gấp 2,0 lần) |

## 2. Bảo toàn dữ liệu qua Migration tăng tiến Mốc 3 (`0010_cr01_attribution.sql` & `0011_cr02_perf.sql`)

Không DROP bảng, không reset DB, không seed lại. Đối chiếu trước và sau khi áp dụng `0010` và `0011` trên cùng cơ sở dữ liệu V1:

| Chỉ tiêu | Trước M3 (`0001–0009`) | Sau M3 (`0010–0011`) | Chênh lệch |
|---|---:|---:|---:|
| Số Lead | 6.300 | 6.300 | 0 |
| Hồ sơ đăng ký (`enrollments`) | 1.517 | 1.517 | 0 |
| Giao dịch (`payments`) | 2.080 | 2.080 | 0 |
| Tổng thực thu (`SUM(amount)`) | 7.528.000.000 ₫ | 7.528.000.000 ₫ | 0 ₫ |
| Tổng `Tự chốt + Đồng khai thác` (9 Sale) | — | 7.528.000.000 ₫ | 0 ₫ |

## 3. Đo hiệu năng CR-02: Before vs After (`EXPLAIN (ANALYZE, BUFFERS)` & 20 lần gọi tuần tự)

### Kết quả đo cục bộ trên cùng DB (PGlite 0.6.3, 6.300 Lead / 1.517 đơn / 2.080 giao dịch, không reset)

Lệnh đo: `node scripts/benchmark_cr02.mjs`. Áp dụng Composite & Partial Indexes trong `supabase/migrations/0011_cr02_perf.sql` (`idx_payments_enrollment_at`, `idx_payments_at`, `idx_leads_branch_at`, `idx_leads_assignee_at`, `idx_leads_ads_branch_camp`, `idx_enrollments_closing_sale`, `idx_enrollments_lead_owner`, `idx_spend_day_campaign`, `idx_capture_history_lead_at`) kết hợp đẩy điều kiện thời gian vào `fact_snapshot()` và `ANALYZE`.

| Truy vấn / Báo cáo | EXPLAIN Exec Before | EXPLAIN Exec After | p50 Before → After | p95 Before → After | SHA-256 Hash (Before = After) |
|---|---:|---:|---:|---:|---|
| 1. Full-Funnel 90 ngày theo Cơ sở | 28,984 ms | **16,231 ms** (−44%) | 8,45 → 8,78 ms | 13,38 → **11,83 ms** | `2781bdceeeaa` (Khớp 100%) |
| 2. Bảng xếp hạng hiệu suất 9 Sale | 31,397 ms | **19,773 ms** (−37%) | 11,74 → **10,53 ms** | 19,78 → **18,88 ms** | `dbe025d10fa5` (Khớp 100%) |
| 3. Báo cáo Dòng tiền & Hoàn phí theo tháng | 32,855 ms | **13,046 ms** (−60%) | 7,81 → **7,19 ms** | 11,56 → **11,07 ms** | `464eb65d0b4c` (Khớp 100%) |
| 4. Toàn bộ RPC `fact_snapshot()` (Dashboard CEO) | — | — | **11.859,73 → 112,42 ms** (−99,05%, **105x**) | **14.209,52 → 129,73 ms** (−99,09%, **109x**) | `4f8358053dfd` (Khớp 100%) |

### Trạng thái đo trên Supabase Production Sandbox
- **BLOCKED:** Chưa có kết nối Supabase project riêng cho EduPulse OS (chờ đăng nhập plugin Supabase MCP / xác nhận hạn mức miễn phí). Sau khi áp dụng `0001–0010` trên Supabase Production và nạp dữ liệu V1, sẽ chạy lại đo Before → áp dụng `0011_cr02_perf.sql` → đo After trực tiếp trên Supabase và cập nhật bảng Production tại đây.

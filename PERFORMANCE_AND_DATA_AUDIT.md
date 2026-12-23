# Dữ liệu và hiệu năng · EduPulse OS (Production Supabase `szvhkojwjrdcqoflpwkx`)

## 1. Đối chiếu chất lượng làm sạch dữ liệu (Production V1)

Môi trường thật: Supabase `EduPulse-OS` (`szvhkojwjrdcqoflpwkx`, PostgreSQL 17.12, `eu-west-1`) + Cloudflare Worker `edupulse-os`.
- Seed 90 ngày một lần duy nhất: **6.661 hội thoại** (`6.300 tạo mới + 316 gộp trùng + 45 cách ly dead-letter`) và **540 dòng chi phí Ads** (6 chiến dịch × 90 ngày).
- **529 SĐT** bóc tự động từ nội dung chat bẩn; **910 dòng bẩn** (~13,66%).
- Kết quả nền trên Supabase thật: **6.300 Lead**, **3.437 có SĐT**, **1.996 hẹn học thử**, **1.517 đăng ký**, **2.080 giao dịch** (57 hoàn phí, 39 hoàn khác tháng giờ Việt Nam), tổng thực thu **7.528.000.000 ₫**.

| Phát hiện AI từ SQL `fact_snapshot` (Live) | Giá trị đo thực tế |
|---|---|
| P0 · Chiến dịch Ads #3 (HCM) | 700 Lead, chi 85.900.500 ₫, tỷ lệ lấy số **11%** (< 15%) |
| P1 · Sale HN1 | Lấy số **57,86%** (> 45%), chốt/SĐT **2,99%** (< 8%), phản hồi **58,02 phút** (> 45p) |
| P2 · Tuyến bài Organic | **Lộ trình thực tế**: 1.400 Inbox vs **Trực diện**: 700 Inbox (gấp 2,0 lần) |

## 2. Bảo toàn dữ liệu qua Migration tăng tiến Mốc 3 (`0010_cr01_attribution.sql` & `0011_cr02_perf.sql`)

Áp dụng tăng tiến trực tiếp trên Supabase `szvhkojwjrdcqoflpwkx` — **không DROP bảng, không reset DB, không seed lại**:

| Chỉ tiêu (truy vấn trực tiếp Supabase) | Trước M3 (`0001–0009`) | Sau `0010` (CR-01) | Sau `0011` (CR-02) | Chênh lệch |
|---|---:|---:|---:|---:|
| Số Lead (`leads`) | 6.300 | 6.300 | 6.300 | 0 |
| Hồ sơ đăng ký (`enrollments`) | 1.517 | 1.517 | 1.517 | 0 |
| Giao dịch (`payments`) | 2.080 | 2.080 | 2.080 | 0 |
| Tổng thực thu (`SUM(amount)`) | 7.528.000.000 ₫ | 7.528.000.000 ₫ | 7.528.000.000 ₫ | 0 ₫ |
| Tổng `Tự chốt + Đồng khai thác` (9 Sale) | — | 7.528.000.000 ₫ | 7.528.000.000 ₫ | 0 ₫ |

## 3. Đo hiệu năng CR-02 trên Supabase Production (`szvhkojwjrdcqoflpwkx`, Postgres 17.12)

### A. Kế hoạch thực thi `EXPLAIN (ANALYZE, BUFFERS)` Before vs After (trực tiếp trên Supabase)

Migration `0011_cr02_perf.sql` bổ sung 9 Composite & Partial Indexes (`idx_payments_enrollment_at`, `idx_payments_at`, `idx_leads_branch_at`, `idx_leads_assignee_at`, `idx_leads_ads_branch_camp`, `idx_enrollments_closing_sale`, `idx_enrollments_lead_owner`, `idx_spend_day_campaign`, `idx_capture_history_lead_at`), tối ưu đẩy điều kiện thời gian trong `fact_snapshot()` và chạy `ANALYZE`.

| Báo cáo nặng nhất | Planning Before → After | Execution Before → After | Mức cải thiện | Kế hoạch sau tối ưu |
|---|---:|---:|---:|---|
| 1. Full-Funnel 90 ngày theo Cơ sở | 21,026 ms → **4,592 ms** | 14,619 ms → **8,482 ms** | **−42,0%** | `Index Scan using idx_leads_branch_at on leads` |
| 2. Bảng xếp hạng hiệu suất 9 Sale | 55,042 ms → **1,750 ms** | 45,482 ms → **10,698 ms** | **−76,5%** | `Index Scan using idx_leads_branch_at on leads` |
| 3. Báo cáo Dòng tiền & Hoàn phí theo tháng | 19,576 ms → **1,986 ms** | 26,583 ms → **10,733 ms** | **−59,6%** | `Index Scan using idx_payments_at on payments` |

### B. Độ trễ API Production & RPC cục bộ (20 lần gọi tuần tự)

- **API Live Production (`GET https://edupulse-os.auraclinic-buiyen06.workers.dev/api/dashboard`, CEO, 20 lần tuần tự sau `0011`):** **p50 = 706,5 ms**, **p95 = 756,0 ms** (gồm vòng lặp mạng Cloudflare Edge → Supabase `eu-west-1` + JWT/RLS + tổng hợp toàn hệ thống).
- **Đối chiếu thuần SQL RPC `fact_snapshot()` cục bộ (`node scripts/benchmark_cr02.mjs`, không độ trễ mạng):** p50 giảm từ **11.859,73 ms → 112,42 ms** (**−99,05%, nhanh hơn 105x**), p95 giảm từ **14.209,52 ms → 129,73 ms**, SHA-256 hash Before = After (`4f8358053dfd`) khớp 100%.

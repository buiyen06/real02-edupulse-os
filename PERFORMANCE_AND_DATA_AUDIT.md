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

## Kiểm định lại ngày 25/12/2026

Số liệu lịch sử ngày 23/12 ở đầu tệp. Ngày 25/12, dashboard tính 90 ngày Việt Nam, còn 6.160 Lead và 7.484.000.000 ₫ thực thu. Toàn bộ lịch sử vẫn có 6.300 Lead, 1.517 đơn, 2.080 giao dịch và 7.528.000.000 ₫ trước và sau khi chạy 0013–0016. Đối chiếu MD5 của chuỗi băm từng dòng theo id trước/sau cho cùng kết quả. Đơn 88c22b6a874b766da0075cbdf1b1bafb và giao dịch eed37df11ece66771037e02970fedfb4. Đây là kiểm tra thay đổi dữ liệu, không phải chữ ký số.

### Phương pháp đo

POST Supabase REST /rest/v1/rpc/executive_report, hồ sơ CEO, cùng project, máy, ngày và tập bản ghi. 0014 lấy từng báo cáo từ toàn bộ fact_snapshot. 0015 lọc nhóm cần tính trước khi tổng hợp. Hai phiên bản giữ hợp đồng JSON giống nhau. Chạy node scripts/measure_reports.mjs trước và sau 0015. Mỗi phía bỏ một lượt khởi động mỗi báo cáo rồi gọi tuần tự 20 lượt, luân phiên thứ tự. Tính từ lúc gọi fetch đến khi đọc xong JSON. Nearest rank lấy vị trí 10 và 19. So SHA-256 với phần tương ứng trong Dashboard sau từng lần gọi. Không chạy lại migration cũ trên Production để tái tạo baseline. Chạy scripts/benchmark_cr02.mjs trong PGlite nếu cần so hai phiên bản cách ly.

| Báo cáo | API p50 trước → sau (ms) | API p95 trước → sau (ms) | SQL Execution trước → sau (ms) |
|---|---:|---:|---:|
| branch | 409.9 → 323.2 | 440.2 → 326.4 | 122.419 → 39.960 |
| sale | 420 → 314.1 | 458.8 → 337.5 | 119.861 → 41.100 |
| cash | 410.8 → 267.8 | 440.4 → 279.9 | 120.161 → 11.651 |

Trong lần đo này cả ba p95 đều giảm. Kết quả gồm độ trễ mạng nên không dùng để cam kết tốc độ cho mọi thời điểm. API Worker tổng hợp GET /api/dashboard là phép đo riêng. Số liệu này không tái dựng thời gian của phiên bản trước 0011.

### Mẫu đo gốc (ms)

- branch, SHA-256 khớp hai phía `096a6f329308c878e130eea0ee2d9da30bdc3fb3c18117efd1e374b735cbc586`
  - Trước 951.1, 366.1, 358.3, 423.9, 440.1, 416.6, 423.4, 409.4, 409.4, 403.4, 409.9, 409.5, 404.3, 440.2, 413.1, 408.8, 414.5, 415.4, 409.3, 432.7
  - Sau 285.3, 324.5, 326.9, 320.2, 325.4, 319.6, 325.6, 318.7, 326.4, 326.2, 324.6, 318.5, 315.9, 323.3, 319.8, 323.6, 321.2, 323.2, 318.6, 325.1
- sale, SHA-256 khớp hai phía `4612b19d3746223d4bf8ff1e65054719fbf58a32779ebcc89dd5f08f811e7c54`
  - Trước 439, 439.6, 368.2, 433.4, 458.8, 1020.7, 426.4, 408.8, 404.6, 408.4, 414.6, 409.7, 412.1, 418.8, 420.7, 431, 439.1, 420, 420.9, 408.9
  - Sau 326.1, 314.5, 323.5, 316.8, 329.1, 314.1, 318.3, 325.6, 306.5, 307.4, 557.8, 311.5, 313.5, 313, 307.8, 313.3, 313.3, 306.4, 326.8, 337.5
- cash, SHA-256 khớp hai phía `fc92268e31700a2de5e09d0c3d907cfafd36c28063be2f88c7fdeda0757e8b46`
  - Trước 422.3, 434.7, 384.7, 342.6, 440.4, 407.9, 410.8, 410, 418.3, 446.6, 426.7, 409.6, 411.7, 408, 418.4, 419.1, 412.1, 409.7, 409.3, 408.3
  - Sau 272.7, 270, 271, 287.2, 264.8, 268.8, 262.8, 265.7, 264.6, 274.5, 261.8, 262.7, 267.3, 279.9, 268.5, 264.6, 272.6, 267.8, 268.1, 264.9

### Bằng chứng kế hoạch truy vấn

Chạy node scripts/report_plan.mjs before branch, thay before bằng after và branch bằng sale hoặc cash. Chuyển SQL sinh ra cho Supabase CLI db query --read-only. Các kế hoạch dưới đây đo phần SQL tổng hợp được tách từ 0014/0015, cố định phạm vi CEO và loại phần cấu hình, thống kê biên nhận ở cả hai phía. Không đo chi phí kiểm tra phiên và PL/pgSQL trong các kế hoạch này. Đo sau khi các chỉ mục 0011 đã tồn tại, trên cùng bộ dữ liệu. Cả hai phía đều có thể dùng idx_payments_at và idx_leads_branch_at.

#### before / branch

```text
Aggregate  (cost=5625.81..5625.82 rows=1 width=32) (actual time=121.359..121.384 rows=1 loops=1)
  Buffers: shared hit=10505
  CTE snapshot
    ->  Result  (cost=5624.22..5624.25 rows=1 width=32) (actual time=121.239..121.275 rows=1 loops=1)
          Buffers: shared hit=10505
          CTE cash
            ->  Hash Join  (cost=307.95..418.68 rows=2071 width=55) (actual time=2.890..6.075 rows=2070 loops=1)
                  Hash Cond: (x.enrollment_id = e.id)
                  Buffers: shared hit=2202
                  ->  Index Scan using idx_payments_at on payments x  (cost=0.31..67.03 rows=2071 width=21) (actual time=0.039..1.143 rows=2070 loops=1)
                        Index Cond: ((at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)) AND (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                        Buffers: shared hit=2027
                  ->  Hash  (cost=288.68..288.68 rows=1517 width=18) (actual time=2.831..2.835 rows=1517 loops=1)
                        Buckets: 2048  Batches: 1  Memory Usage: 92kB
                        Buffers: shared hit=175
                        ->  Hash Join  (cost=75.13..288.68 rows=1517 width=18) (actual time=0.786..2.371 rows=1517 loops=1)
                              Hash Cond: (l.id = e.lead_id)
                              Buffers: shared hit=175
                              ->  Seq Scan on leads l  (cost=0.00..197.00 rows=6300 width=18) (actual time=0.013..0.568 rows=6300 loops=1)
                                    Buffers: shared hit=134
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=16) (actual time=0.585..0.586 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 98kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e  (cost=0.00..56.17 rows=1517 width=16) (actual time=0.026..0.244 rows=1517 loops=1)
                                          Buffers: shared hit=41
          CTE allocations
            ->  Subquery Scan on order_net  (cost=272.60..306.72 rows=758 width=110) (actual time=8.486..9.933 rows=1510 loops=1)
                  Buffers: shared hit=2078
                  ->  HashAggregate  (cost=272.60..295.35 rows=758 width=78) (actual time=8.482..9.056 rows=1510 loops=1)
                        Group Key: e_1.id
                        Filter: bool_or((x_1.at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                        Batches: 1  Memory Usage: 449kB
                        Rows Removed by Filter: 7
                        Buffers: shared hit=2078
                        ->  Hash Join  (cost=75.43..142.60 rows=2080 width=30) (actual time=0.911..2.958 rows=2080 loops=1)
                              Hash Cond: (x_1.enrollment_id = e_1.id)
                              Buffers: shared hit=2078
                              ->  Index Scan using idx_payments_at on payments x_1  (cost=0.29..61.99 rows=2080 width=21) (actual time=0.026..1.104 rows=2080 loops=1)
                                    Index Cond: (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))
                                    Buffers: shared hit=2037
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=14) (actual time=0.663..0.663 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 87kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e_1  (cost=0.00..56.17 rows=1517 width=14) (actual time=0.028..0.269 rows=1517 loops=1)
                                          Buffers: shared hit=41
          CTE cohort
            ->  HashAggregate  (cost=4386.00..4386.09 rows=6 width=176) (actual time=88.311..88.332 rows=23 loops=1)
                  Group Key: "*VALUES*".column1, "*VALUES*".column2
                  Batches: 1  Memory Usage: 32kB
                  Buffers: shared hit=6216
                  ->  Nested Loop  (cost=75.46..969.98 rows=36930 width=99) (actual time=0.646..18.987 rows=30739 loops=1)
                        Buffers: shared hit=6216
                        ->  Hash Left Join  (cost=75.45..384.11 rows=6155 width=64) (actual time=0.629..7.737 rows=6160 loops=1)
                              Hash Cond: (l_1.id = e_2.lead_id)
                              Buffers: shared hit=6216
                              ->  Index Scan using idx_leads_branch_at on leads l_1  (cost=0.31..292.81 rows=6155 width=67) (actual time=0.035..4.269 rows=6160 loops=1)
                                    Index Cond: ((at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)) AND (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                                    Buffers: shared hit=6175
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=13) (actual time=0.577..0.578 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 88kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e_2  (cost=0.00..56.17 rows=1517 width=13) (actual time=0.057..0.255 rows=1517 loops=1)
                                          Buffers: shared hit=41
                        ->  Memoize  (cost=0.01..0.09 rows=6 width=64) (actual time=0.000..0.001 rows=5 loops=6160)
                              Cache Key: l_1.branch, l_1.assignee_id, l_1.source, l_1.campaign_id, l_1.topic
                              Cache Mode: binary
                              Hits: 6112  Misses: 48  Evictions: 0  Overflows: 0  Memory Usage: 14kB
                              ->  Values Scan on "*VALUES*"  (cost=0.00..0.08 rows=6 width=64) (actual time=0.001..0.005 rows=5 loops=48)
                                    Filter: (column2 IS NOT NULL)
                                    Rows Removed by Filter: 1
          CTE finance
            ->  HashAggregate  (cost=345.46..345.52 rows=4 width=128) (actual time=16.843..16.852 rows=11 loops=1)
                  Group Key: "*VALUES*_1".column1, "*VALUES*_1".column2
                  Batches: 1  Memory Usage: 24kB
                  Buffers: shared hit=2209
                  ->  Nested Loop  (cost=1.43..269.10 rows=7636 width=80) (actual time=0.790..13.999 rows=7508 loops=1)
                        Buffers: shared hit=2209
                        ->  Append  (cost=1.43..97.29 rows=1909 width=64) (actual time=0.783..10.262 rows=1877 loops=1)
                              Buffers: shared hit=2209
                              ->  Subquery Scan on "*SELECT* 1"  (cost=1.43..27.34 rows=528 width=21) (actual time=0.782..2.533 rows=528 loops=1)
                                    Buffers: shared hit=7
                                    ->  Hash Join  (cost=1.43..22.06 rows=528 width=21) (actual time=0.781..2.465 rows=528 loops=1)
                                          Hash Cond: (s.campaign_id = c.id)
                                          Buffers: shared hit=7
                                          ->  Index Scan using spend_pkey on spend s  (cost=0.29..18.56 rows=528 width=10) (actual time=0.726..2.220 rows=528 loops=1)
                                                Index Cond: ((day >= (((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89)) AND (day <= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date))
                                                Buffers: shared hit=6
                                          ->  Hash  (cost=1.06..1.06 rows=6 width=5) (actual time=0.035..0.036 rows=6 loops=1)
                                                Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                                Buffers: shared hit=1
                                                ->  Seq Scan on campaigns c  (cost=0.00..1.06 rows=6 width=5) (actual time=0.029..0.030 rows=6 loops=1)
                                                      Buffers: shared hit=1
                              ->  Subquery Scan on "*SELECT* 2"  (cost=0.00..60.41 rows=1381 width=80) (actual time=2.894..7.506 rows=1349 loops=1)
                                    Buffers: shared hit=2202
                                    ->  CTE Scan on cash  (cost=0.00..46.60 rows=1381 width=80) (actual time=2.893..7.324 rows=1349 loops=1)
                                          Filter: (source = 'Ads'::text)
                                          Rows Removed by Filter: 721
                                          Buffers: shared hit=2202
                        ->  Values Scan on "*VALUES*_1"  (cost=0.00..0.05 rows=4 width=64) (actual time=0.000..0.001 rows=4 loops=1877)
          InitPlan 5
            ->  Aggregate  (cost=64.47..64.48 rows=1 width=32) (actual time=118.656..118.664 rows=1 loops=1)
                  Buffers: shared hit=10505
                  ->  Merge Left Join  (cost=61.34..61.67 rows=19 width=256) (actual time=117.758..117.821 rows=23 loops=1)
                        Merge Cond: ((cohort_1.kind = finance.kind) AND (cohort_1.key = finance.key))
                        Buffers: shared hit=10505
                        ->  Merge Left Join  (cost=61.22..61.41 rows=19 width=192) (actual time=117.721..117.763 rows=23 loops=1)
                              Merge Cond: ((cohort_1.kind = cohort.kind) AND (cohort_1.key = cohort.key))
                              Buffers: shared hit=10505
                              ->  Sort  (cost=61.02..61.07 rows=19 width=80) (actual time=117.630..117.638 rows=23 loops=1)
                                    Sort Key: cohort_1.kind, cohort_1.key
                                    Sort Method: quicksort  Memory: 25kB
                                    Buffers: shared hit=10505
                                    ->  Hash Right Join  (cost=58.66..60.62 rows=19 width=80) (actual time=117.546..117.569 rows=23 loops=1)
                                          Hash Cond: (allocations.closing_sale_id = cohort_1.key)
                                          Join Filter: (cohort_1.kind = 'sale'::text)
                                          Buffers: shared hit=10505
                                          ->  HashAggregate  (cost=56.75..57.77 rows=51 width=48) (actual time=12.248..12.256 rows=9 loops=1)
                                                Group Key: allocations.closing_sale_id
                                                Batches: 1  Memory Usage: 24kB
                                                Buffers: shared hit=2079
                                                ->  Hash Join  (cost=1.20..56.37 rows=51 width=96) (actual time=8.532..11.734 rows=1510 loops=1)
                                                      Hash Cond: (allocations.closing_sale_id = s_1.id)
                                                      Buffers: shared hit=2079
                                                      ->  Append  (cost=0.00..52.11 rows=1137 width=96) (actual time=8.493..11.222 rows=1510 loops=1)
                                                            Buffers: shared hit=2078
                                                            ->  CTE Scan on allocations  (cost=0.00..15.16 rows=379 width=96) (actual time=8.492..10.789 rows=1510 loops=1)
                                                                  Filter: (NOT split_applied)
                                                                  Buffers: shared hit=2078
                                                            ->  CTE Scan on allocations allocations_1  (cost=0.00..15.16 rows=379 width=96) (actual time=0.144..0.144 rows=0 loops=1)
                                                                  Filter: split_applied
                                                                  Rows Removed by Filter: 1510
                                                            ->  CTE Scan on allocations allocations_2  (cost=0.00..16.11 rows=379 width=96) (actual time=0.130..0.130 rows=0 loops=1)
                                                                  Filter: split_applied
                                                                  Rows Removed by Filter: 1510
                                                      ->  Hash  (cost=1.09..1.09 rows=9 width=4) (actual time=0.018..0.018 rows=9 loops=1)
                                                            Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                                            Buffers: shared hit=1
                                                            ->  Seq Scan on sales s_1  (cost=0.00..1.09 rows=9 width=4) (actual time=0.012..0.013 rows=9 loops=1)
                                                                  Buffers: shared hit=1
                                          ->  Hash  (cost=1.67..1.67 rows=19 width=64) (actual time=105.284..105.287 rows=23 loops=1)
                                                Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                                Buffers: shared hit=8426
                                                ->  HashAggregate  (cost=1.48..1.67 rows=19 width=64) (actual time=105.253..105.258 rows=23 loops=1)
                                                      Group Key: cohort_1.kind, cohort_1.key
                                                      Batches: 1  Memory Usage: 24kB
                                                      Buffers: shared hit=8426
                                                      ->  Append  (cost=0.00..1.39 rows=19 width=64) (actual time=88.315..105.230 rows=43 loops=1)
                                                            Buffers: shared hit=8426
                                                            ->  CTE Scan on cohort cohort_1  (cost=0.00..0.12 rows=6 width=64) (actual time=88.314..88.354 rows=23 loops=1)
                                                                  Buffers: shared hit=6216
                                                            ->  CTE Scan on finance finance_1  (cost=0.00..0.08 rows=4 width=64) (actual time=16.845..16.854 rows=11 loops=1)
                                                                  Buffers: shared hit=2209
                                                            ->  Seq Scan on sales s_2  (cost=0.00..1.09 rows=9 width=36) (actual time=0.013..0.014 rows=9 loops=1)
                                                                  Buffers: shared hit=1
                              ->  Sort  (cost=0.20..0.21 rows=6 width=176) (actual time=0.086..0.089 rows=23 loops=1)
                                    Sort Key: cohort.kind, cohort.key
                                    Sort Method: quicksort  Memory: 27kB
                                    ->  CTE Scan on cohort  (cost=0.00..0.12 rows=6 width=176) (actual time=0.002..0.010 rows=23 loops=1)
                        ->  Sort  (cost=0.12..0.13 rows=4 width=128) (actual time=0.033..0.035 rows=11 loops=1)
                              Sort Key: finance.kind, finance.key
                              Sort Method: quicksort  Memory: 25kB
                              ->  CTE Scan on finance  (cost=0.00..0.08 rows=4 width=128) (actual time=0.002..0.004 rows=11 loops=1)
          InitPlan 6
            ->  Aggregate  (cost=102.71..102.72 rows=1 width=32) (actual time=2.396..2.397 rows=1 loops=1)
                  ->  Sort  (cost=101.16..101.67 rows=207 width=160) (actual time=2.316..2.317 rows=12 loops=1)
                        Sort Key: (to_char((cash_1.day)::timestamp with time zone, 'YYYY-MM'::text)), cash_1.branch
                        Sort Method: quicksort  Memory: 25kB
                        ->  HashAggregate  (cost=88.02..93.19 rows=207 width=160) (actual time=2.277..2.285 rows=12 loops=1)
                              Group Key: cash_1.branch, to_char((cash_1.day)::timestamp with time zone, 'YYYY-MM'::text)
                              Batches: 1  Memory Usage: 40kB
                              ->  CTE Scan on cash cash_1  (cost=0.00..51.77 rows=2071 width=72) (actual time=0.119..1.406 rows=2070 loops=1)
  ->  Sort  (cost=1.54..1.55 rows=1 width=32) (actual time=121.317..121.318 rows=3 loops=1)
        Sort Key: ((item.value ->> 'key'::text))
        Sort Method: quicksort  Memory: 27kB
        Buffers: shared hit=10505
        ->  Nested Loop  (cost=0.01..1.53 rows=1 width=32) (actual time=121.285..121.303 rows=3 loops=1)
              Buffers: shared hit=10505
              ->  CTE Scan on snapshot  (cost=0.00..0.02 rows=1 width=32) (actual time=121.254..121.265 rows=1 loops=1)
                    Buffers: shared hit=10505
              ->  Function Scan on jsonb_array_elements item  (cost=0.01..1.50 rows=1 width=32) (actual time=0.028..0.033 rows=3 loops=1)
                    Filter: ((value ->> 'kind'::text) = 'branch'::text)
                    Rows Removed by Filter: 20
Planning:
  Buffers: shared hit=710
Planning Time: 7.518 ms
Execution Time: 122.419 ms
```

#### before / sale

```text
Aggregate  (cost=5625.81..5625.82 rows=1 width=32) (actual time=118.837..118.863 rows=1 loops=1)
  Buffers: shared hit=10505
  CTE snapshot
    ->  Result  (cost=5624.22..5624.25 rows=1 width=32) (actual time=118.644..118.671 rows=1 loops=1)
          Buffers: shared hit=10505
          CTE cash
            ->  Hash Join  (cost=307.95..418.68 rows=2071 width=55) (actual time=2.887..6.074 rows=2070 loops=1)
                  Hash Cond: (x.enrollment_id = e.id)
                  Buffers: shared hit=2202
                  ->  Index Scan using idx_payments_at on payments x  (cost=0.31..67.03 rows=2071 width=21) (actual time=0.037..1.141 rows=2070 loops=1)
                        Index Cond: ((at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)) AND (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                        Buffers: shared hit=2027
                  ->  Hash  (cost=288.68..288.68 rows=1517 width=18) (actual time=2.830..2.833 rows=1517 loops=1)
                        Buckets: 2048  Batches: 1  Memory Usage: 92kB
                        Buffers: shared hit=175
                        ->  Hash Join  (cost=75.13..288.68 rows=1517 width=18) (actual time=0.784..2.381 rows=1517 loops=1)
                              Hash Cond: (l.id = e.lead_id)
                              Buffers: shared hit=175
                              ->  Seq Scan on leads l  (cost=0.00..197.00 rows=6300 width=18) (actual time=0.011..0.556 rows=6300 loops=1)
                                    Buffers: shared hit=134
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=16) (actual time=0.578..0.579 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 98kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e  (cost=0.00..56.17 rows=1517 width=16) (actual time=0.025..0.247 rows=1517 loops=1)
                                          Buffers: shared hit=41
          CTE allocations
            ->  Subquery Scan on order_net  (cost=272.60..306.72 rows=758 width=110) (actual time=8.244..9.679 rows=1510 loops=1)
                  Buffers: shared hit=2078
                  ->  HashAggregate  (cost=272.60..295.35 rows=758 width=78) (actual time=8.239..8.825 rows=1510 loops=1)
                        Group Key: e_1.id
                        Filter: bool_or((x_1.at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                        Batches: 1  Memory Usage: 449kB
                        Rows Removed by Filter: 7
                        Buffers: shared hit=2078
                        ->  Hash Join  (cost=75.43..142.60 rows=2080 width=30) (actual time=0.706..2.736 rows=2080 loops=1)
                              Hash Cond: (x_1.enrollment_id = e_1.id)
                              Buffers: shared hit=2078
                              ->  Index Scan using idx_payments_at on payments x_1  (cost=0.29..61.99 rows=2080 width=21) (actual time=0.026..1.099 rows=2080 loops=1)
                                    Index Cond: (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))
                                    Buffers: shared hit=2037
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=14) (actual time=0.663..0.664 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 87kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e_1  (cost=0.00..56.17 rows=1517 width=14) (actual time=0.025..0.259 rows=1517 loops=1)
                                          Buffers: shared hit=41
          CTE cohort
            ->  HashAggregate  (cost=4386.00..4386.09 rows=6 width=176) (actual time=87.983..88.005 rows=23 loops=1)
                  Group Key: "*VALUES*".column1, "*VALUES*".column2
                  Batches: 1  Memory Usage: 32kB
                  Buffers: shared hit=6216
                  ->  Nested Loop  (cost=75.46..969.98 rows=36930 width=99) (actual time=0.638..18.951 rows=30739 loops=1)
                        Buffers: shared hit=6216
                        ->  Hash Left Join  (cost=75.45..384.11 rows=6155 width=64) (actual time=0.619..7.681 rows=6160 loops=1)
                              Hash Cond: (l_1.id = e_2.lead_id)
                              Buffers: shared hit=6216
                              ->  Index Scan using idx_leads_branch_at on leads l_1  (cost=0.31..292.81 rows=6155 width=67) (actual time=0.034..4.257 rows=6160 loops=1)
                                    Index Cond: ((at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)) AND (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                                    Buffers: shared hit=6175
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=13) (actual time=0.569..0.570 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 88kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e_2  (cost=0.00..56.17 rows=1517 width=13) (actual time=0.057..0.250 rows=1517 loops=1)
                                          Buffers: shared hit=41
                        ->  Memoize  (cost=0.01..0.09 rows=6 width=64) (actual time=0.000..0.001 rows=5 loops=6160)
                              Cache Key: l_1.branch, l_1.assignee_id, l_1.source, l_1.campaign_id, l_1.topic
                              Cache Mode: binary
                              Hits: 6112  Misses: 48  Evictions: 0  Overflows: 0  Memory Usage: 14kB
                              ->  Values Scan on "*VALUES*"  (cost=0.00..0.08 rows=6 width=64) (actual time=0.001..0.005 rows=5 loops=48)
                                    Filter: (column2 IS NOT NULL)
                                    Rows Removed by Filter: 1
          CTE finance
            ->  HashAggregate  (cost=345.46..345.52 rows=4 width=128) (actual time=14.890..14.898 rows=11 loops=1)
                  Group Key: "*VALUES*_1".column1, "*VALUES*_1".column2
                  Batches: 1  Memory Usage: 24kB
                  Buffers: shared hit=2209
                  ->  Nested Loop  (cost=1.43..269.10 rows=7636 width=80) (actual time=0.112..11.995 rows=7508 loops=1)
                        Buffers: shared hit=2209
                        ->  Append  (cost=1.43..97.29 rows=1909 width=64) (actual time=0.106..8.274 rows=1877 loops=1)
                              Buffers: shared hit=2209
                              ->  Subquery Scan on "*SELECT* 1"  (cost=1.43..27.34 rows=528 width=21) (actual time=0.105..0.521 rows=528 loops=1)
                                    Buffers: shared hit=7
                                    ->  Hash Join  (cost=1.43..22.06 rows=528 width=21) (actual time=0.104..0.454 rows=528 loops=1)
                                          Hash Cond: (s.campaign_id = c.id)
                                          Buffers: shared hit=7
                                          ->  Index Scan using spend_pkey on spend s  (cost=0.29..18.56 rows=528 width=10) (actual time=0.052..0.214 rows=528 loops=1)
                                                Index Cond: ((day >= (((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89)) AND (day <= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date))
                                                Buffers: shared hit=6
                                          ->  Hash  (cost=1.06..1.06 rows=6 width=5) (actual time=0.034..0.034 rows=6 loops=1)
                                                Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                                Buffers: shared hit=1
                                                ->  Seq Scan on campaigns c  (cost=0.00..1.06 rows=6 width=5) (actual time=0.028..0.029 rows=6 loops=1)
                                                      Buffers: shared hit=1
                              ->  Subquery Scan on "*SELECT* 2"  (cost=0.00..60.41 rows=1381 width=80) (actual time=2.891..7.521 rows=1349 loops=1)
                                    Buffers: shared hit=2202
                                    ->  CTE Scan on cash  (cost=0.00..46.60 rows=1381 width=80) (actual time=2.890..7.346 rows=1349 loops=1)
                                          Filter: (source = 'Ads'::text)
                                          Rows Removed by Filter: 721
                                          Buffers: shared hit=2202
                        ->  Values Scan on "*VALUES*_1"  (cost=0.00..0.05 rows=4 width=64) (actual time=0.000..0.001 rows=4 loops=1877)
          InitPlan 5
            ->  Aggregate  (cost=64.47..64.48 rows=1 width=32) (actual time=116.068..116.076 rows=1 loops=1)
                  Buffers: shared hit=10505
                  ->  Merge Left Join  (cost=61.34..61.67 rows=19 width=256) (actual time=115.197..115.258 rows=23 loops=1)
                        Merge Cond: ((cohort_1.kind = finance.kind) AND (cohort_1.key = finance.key))
                        Buffers: shared hit=10505
                        ->  Merge Left Join  (cost=61.22..61.41 rows=19 width=192) (actual time=115.168..115.208 rows=23 loops=1)
                              Merge Cond: ((cohort_1.kind = cohort.kind) AND (cohort_1.key = cohort.key))
                              Buffers: shared hit=10505
                              ->  Sort  (cost=61.02..61.07 rows=19 width=80) (actual time=115.087..115.095 rows=23 loops=1)
                                    Sort Key: cohort_1.kind, cohort_1.key
                                    Sort Method: quicksort  Memory: 25kB
                                    Buffers: shared hit=10505
                                    ->  Hash Right Join  (cost=58.66..60.62 rows=19 width=80) (actual time=115.010..115.032 rows=23 loops=1)
                                          Hash Cond: (allocations.closing_sale_id = cohort_1.key)
                                          Join Filter: (cohort_1.kind = 'sale'::text)
                                          Buffers: shared hit=10505
                                          ->  HashAggregate  (cost=56.75..57.77 rows=51 width=48) (actual time=12.000..12.008 rows=9 loops=1)
                                                Group Key: allocations.closing_sale_id
                                                Batches: 1  Memory Usage: 24kB
                                                Buffers: shared hit=2079
                                                ->  Hash Join  (cost=1.20..56.37 rows=51 width=96) (actual time=8.295..11.499 rows=1510 loops=1)
                                                      Hash Cond: (allocations.closing_sale_id = s_1.id)
                                                      Buffers: shared hit=2079
                                                      ->  Append  (cost=0.00..52.11 rows=1137 width=96) (actual time=8.250..10.981 rows=1510 loops=1)
                                                            Buffers: shared hit=2078
                                                            ->  CTE Scan on allocations  (cost=0.00..15.16 rows=379 width=96) (actual time=8.249..10.542 rows=1510 loops=1)
                                                                  Filter: (NOT split_applied)
                                                                  Buffers: shared hit=2078
                                                            ->  CTE Scan on allocations allocations_1  (cost=0.00..15.16 rows=379 width=96) (actual time=0.155..0.155 rows=0 loops=1)
                                                                  Filter: split_applied
                                                                  Rows Removed by Filter: 1510
                                                            ->  CTE Scan on allocations allocations_2  (cost=0.00..16.11 rows=379 width=96) (actual time=0.132..0.132 rows=0 loops=1)
                                                                  Filter: split_applied
                                                                  Rows Removed by Filter: 1510
                                                      ->  Hash  (cost=1.09..1.09 rows=9 width=4) (actual time=0.024..0.025 rows=9 loops=1)
                                                            Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                                            Buffers: shared hit=1
                                                            ->  Seq Scan on sales s_1  (cost=0.00..1.09 rows=9 width=4) (actual time=0.014..0.015 rows=9 loops=1)
                                                                  Buffers: shared hit=1
                                          ->  Hash  (cost=1.67..1.67 rows=19 width=64) (actual time=102.996..102.998 rows=23 loops=1)
                                                Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                                Buffers: shared hit=8426
                                                ->  HashAggregate  (cost=1.48..1.67 rows=19 width=64) (actual time=102.974..102.980 rows=23 loops=1)
                                                      Group Key: cohort_1.kind, cohort_1.key
                                                      Batches: 1  Memory Usage: 24kB
                                                      Buffers: shared hit=8426
                                                      ->  Append  (cost=0.00..1.39 rows=19 width=64) (actual time=87.987..102.952 rows=43 loops=1)
                                                            Buffers: shared hit=8426
                                                            ->  CTE Scan on cohort cohort_1  (cost=0.00..0.12 rows=6 width=64) (actual time=87.986..88.028 rows=23 loops=1)
                                                                  Buffers: shared hit=6216
                                                            ->  CTE Scan on finance finance_1  (cost=0.00..0.08 rows=4 width=64) (actual time=14.892..14.901 rows=11 loops=1)
                                                                  Buffers: shared hit=2209
                                                            ->  Seq Scan on sales s_2  (cost=0.00..1.09 rows=9 width=36) (actual time=0.013..0.014 rows=9 loops=1)
                                                                  Buffers: shared hit=1
                              ->  Sort  (cost=0.20..0.21 rows=6 width=176) (actual time=0.076..0.079 rows=23 loops=1)
                                    Sort Key: cohort.kind, cohort.key
                                    Sort Method: quicksort  Memory: 27kB
                                    ->  CTE Scan on cohort  (cost=0.00..0.12 rows=6 width=176) (actual time=0.002..0.009 rows=23 loops=1)
                        ->  Sort  (cost=0.12..0.13 rows=4 width=128) (actual time=0.026..0.027 rows=11 loops=1)
                              Sort Key: finance.kind, finance.key
                              Sort Method: quicksort  Memory: 25kB
                              ->  CTE Scan on finance  (cost=0.00..0.08 rows=4 width=128) (actual time=0.002..0.004 rows=11 loops=1)
          InitPlan 6
            ->  Aggregate  (cost=102.71..102.72 rows=1 width=32) (actual time=2.401..2.402 rows=1 loops=1)
                  ->  Sort  (cost=101.16..101.67 rows=207 width=160) (actual time=2.312..2.319 rows=12 loops=1)
                        Sort Key: (to_char((cash_1.day)::timestamp with time zone, 'YYYY-MM'::text)), cash_1.branch
                        Sort Method: quicksort  Memory: 25kB
                        ->  HashAggregate  (cost=88.02..93.19 rows=207 width=160) (actual time=2.261..2.269 rows=12 loops=1)
                              Group Key: cash_1.branch, to_char((cash_1.day)::timestamp with time zone, 'YYYY-MM'::text)
                              Batches: 1  Memory Usage: 40kB
                              ->  CTE Scan on cash cash_1  (cost=0.00..51.77 rows=2071 width=72) (actual time=0.103..1.394 rows=2070 loops=1)
  ->  Sort  (cost=1.54..1.55 rows=1 width=32) (actual time=118.734..118.735 rows=9 loops=1)
        Sort Key: ((item.value ->> 'key'::text))
        Sort Method: quicksort  Memory: 31kB
        Buffers: shared hit=10505
        ->  Nested Loop  (cost=0.01..1.53 rows=1 width=32) (actual time=118.703..118.712 rows=9 loops=1)
              Buffers: shared hit=10505
              ->  CTE Scan on snapshot  (cost=0.00..0.02 rows=1 width=32) (actual time=118.665..118.667 rows=1 loops=1)
                    Buffers: shared hit=10505
              ->  Function Scan on jsonb_array_elements item  (cost=0.01..1.50 rows=1 width=32) (actual time=0.035..0.039 rows=9 loops=1)
                    Filter: ((value ->> 'kind'::text) = 'sale'::text)
                    Rows Removed by Filter: 14
Planning:
  Buffers: shared hit=710
Planning Time: 5.432 ms
Execution Time: 119.861 ms
```

#### before / cash

```text
CTE Scan on snapshot  (cost=5624.25..5624.27 rows=1 width=32) (actual time=119.123..119.151 rows=1 loops=1)
  Buffers: shared hit=10505
  CTE snapshot
    ->  Result  (cost=5624.22..5624.25 rows=1 width=32) (actual time=119.107..119.134 rows=1 loops=1)
          Buffers: shared hit=10505
          CTE cash
            ->  Hash Join  (cost=307.95..418.68 rows=2071 width=55) (actual time=2.869..6.047 rows=2070 loops=1)
                  Hash Cond: (x.enrollment_id = e.id)
                  Buffers: shared hit=2202
                  ->  Index Scan using idx_payments_at on payments x  (cost=0.31..67.03 rows=2071 width=21) (actual time=0.043..1.145 rows=2070 loops=1)
                        Index Cond: ((at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)) AND (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                        Buffers: shared hit=2027
                  ->  Hash  (cost=288.68..288.68 rows=1517 width=18) (actual time=2.806..2.809 rows=1517 loops=1)
                        Buckets: 2048  Batches: 1  Memory Usage: 92kB
                        Buffers: shared hit=175
                        ->  Hash Join  (cost=75.13..288.68 rows=1517 width=18) (actual time=0.803..2.336 rows=1517 loops=1)
                              Hash Cond: (l.id = e.lead_id)
                              Buffers: shared hit=175
                              ->  Seq Scan on leads l  (cost=0.00..197.00 rows=6300 width=18) (actual time=0.013..0.567 rows=6300 loops=1)
                                    Buffers: shared hit=134
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=16) (actual time=0.582..0.583 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 98kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e  (cost=0.00..56.17 rows=1517 width=16) (actual time=0.026..0.252 rows=1517 loops=1)
                                          Buffers: shared hit=41
          CTE allocations
            ->  Subquery Scan on order_net  (cost=272.60..306.72 rows=758 width=110) (actual time=8.228..9.666 rows=1510 loops=1)
                  Buffers: shared hit=2078
                  ->  HashAggregate  (cost=272.60..295.35 rows=758 width=78) (actual time=8.223..8.821 rows=1510 loops=1)
                        Group Key: e_1.id
                        Filter: bool_or((x_1.at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                        Batches: 1  Memory Usage: 449kB
                        Rows Removed by Filter: 7
                        Buffers: shared hit=2078
                        ->  Hash Join  (cost=75.43..142.60 rows=2080 width=30) (actual time=0.735..2.752 rows=2080 loops=1)
                              Hash Cond: (x_1.enrollment_id = e_1.id)
                              Buffers: shared hit=2078
                              ->  Index Scan using idx_payments_at on payments x_1  (cost=0.29..61.99 rows=2080 width=21) (actual time=0.037..1.108 rows=2080 loops=1)
                                    Index Cond: (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))
                                    Buffers: shared hit=2037
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=14) (actual time=0.670..0.671 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 87kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e_1  (cost=0.00..56.17 rows=1517 width=14) (actual time=0.026..0.265 rows=1517 loops=1)
                                          Buffers: shared hit=41
          CTE cohort
            ->  HashAggregate  (cost=4386.00..4386.09 rows=6 width=176) (actual time=88.481..88.504 rows=23 loops=1)
                  Group Key: "*VALUES*".column1, "*VALUES*".column2
                  Batches: 1  Memory Usage: 32kB
                  Buffers: shared hit=6216
                  ->  Nested Loop  (cost=75.46..969.98 rows=36930 width=99) (actual time=0.653..19.044 rows=30739 loops=1)
                        Buffers: shared hit=6216
                        ->  Hash Left Join  (cost=75.45..384.11 rows=6155 width=64) (actual time=0.628..7.725 rows=6160 loops=1)
                              Hash Cond: (l_1.id = e_2.lead_id)
                              Buffers: shared hit=6216
                              ->  Index Scan using idx_leads_branch_at on leads l_1  (cost=0.31..292.81 rows=6155 width=67) (actual time=0.039..4.300 rows=6160 loops=1)
                                    Index Cond: ((at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)) AND (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                                    Buffers: shared hit=6175
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=13) (actual time=0.568..0.570 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 88kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e_2  (cost=0.00..56.17 rows=1517 width=13) (actual time=0.058..0.268 rows=1517 loops=1)
                                          Buffers: shared hit=41
                        ->  Memoize  (cost=0.01..0.09 rows=6 width=64) (actual time=0.000..0.001 rows=5 loops=6160)
                              Cache Key: l_1.branch, l_1.assignee_id, l_1.source, l_1.campaign_id, l_1.topic
                              Cache Mode: binary
                              Hits: 6112  Misses: 48  Evictions: 0  Overflows: 0  Memory Usage: 14kB
                              ->  Values Scan on "*VALUES*"  (cost=0.00..0.08 rows=6 width=64) (actual time=0.001..0.005 rows=5 loops=48)
                                    Filter: (column2 IS NOT NULL)
                                    Rows Removed by Filter: 1
          CTE finance
            ->  HashAggregate  (cost=345.46..345.52 rows=4 width=128) (actual time=14.870..14.879 rows=11 loops=1)
                  Group Key: "*VALUES*_1".column1, "*VALUES*_1".column2
                  Batches: 1  Memory Usage: 24kB
                  Buffers: shared hit=2209
                  ->  Nested Loop  (cost=1.43..269.10 rows=7636 width=80) (actual time=0.118..11.953 rows=7508 loops=1)
                        Buffers: shared hit=2209
                        ->  Append  (cost=1.43..97.29 rows=1909 width=64) (actual time=0.112..8.244 rows=1877 loops=1)
                              Buffers: shared hit=2209
                              ->  Subquery Scan on "*SELECT* 1"  (cost=1.43..27.34 rows=528 width=21) (actual time=0.111..0.509 rows=528 loops=1)
                                    Buffers: shared hit=7
                                    ->  Hash Join  (cost=1.43..22.06 rows=528 width=21) (actual time=0.110..0.442 rows=528 loops=1)
                                          Hash Cond: (s.campaign_id = c.id)
                                          Buffers: shared hit=7
                                          ->  Index Scan using spend_pkey on spend s  (cost=0.29..18.56 rows=528 width=10) (actual time=0.046..0.191 rows=528 loops=1)
                                                Index Cond: ((day >= (((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89)) AND (day <= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date))
                                                Buffers: shared hit=6
                                          ->  Hash  (cost=1.06..1.06 rows=6 width=5) (actual time=0.045..0.045 rows=6 loops=1)
                                                Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                                Buffers: shared hit=1
                                                ->  Seq Scan on campaigns c  (cost=0.00..1.06 rows=6 width=5) (actual time=0.038..0.039 rows=6 loops=1)
                                                      Buffers: shared hit=1
                              ->  Subquery Scan on "*SELECT* 2"  (cost=0.00..60.41 rows=1381 width=80) (actual time=2.874..7.512 rows=1349 loops=1)
                                    Buffers: shared hit=2202
                                    ->  CTE Scan on cash  (cost=0.00..46.60 rows=1381 width=80) (actual time=2.873..7.335 rows=1349 loops=1)
                                          Filter: (source = 'Ads'::text)
                                          Rows Removed by Filter: 721
                                          Buffers: shared hit=2202
                        ->  Values Scan on "*VALUES*_1"  (cost=0.00..0.05 rows=4 width=64) (actual time=0.000..0.001 rows=4 loops=1877)
          InitPlan 5
            ->  Aggregate  (cost=64.47..64.48 rows=1 width=32) (actual time=116.530..116.539 rows=1 loops=1)
                  Buffers: shared hit=10505
                  ->  Merge Left Join  (cost=61.34..61.67 rows=19 width=256) (actual time=115.666..115.727 rows=23 loops=1)
                        Merge Cond: ((cohort_1.kind = finance.kind) AND (cohort_1.key = finance.key))
                        Buffers: shared hit=10505
                        ->  Merge Left Join  (cost=61.22..61.41 rows=19 width=192) (actual time=115.625..115.666 rows=23 loops=1)
                              Merge Cond: ((cohort_1.kind = cohort.kind) AND (cohort_1.key = cohort.key))
                              Buffers: shared hit=10505
                              ->  Sort  (cost=61.02..61.07 rows=19 width=80) (actual time=115.553..115.561 rows=23 loops=1)
                                    Sort Key: cohort_1.kind, cohort_1.key
                                    Sort Method: quicksort  Memory: 25kB
                                    Buffers: shared hit=10505
                                    ->  Hash Right Join  (cost=58.66..60.62 rows=19 width=80) (actual time=115.478..115.502 rows=23 loops=1)
                                          Hash Cond: (allocations.closing_sale_id = cohort_1.key)
                                          Join Filter: (cohort_1.kind = 'sale'::text)
                                          Buffers: shared hit=10505
                                          ->  HashAggregate  (cost=56.75..57.77 rows=51 width=48) (actual time=11.989..11.999 rows=9 loops=1)
                                                Group Key: allocations.closing_sale_id
                                                Batches: 1  Memory Usage: 24kB
                                                Buffers: shared hit=2079
                                                ->  Hash Join  (cost=1.20..56.37 rows=51 width=96) (actual time=8.273..11.484 rows=1510 loops=1)
                                                      Hash Cond: (allocations.closing_sale_id = s_1.id)
                                                      Buffers: shared hit=2079
                                                      ->  Append  (cost=0.00..52.11 rows=1137 width=96) (actual time=8.232..10.966 rows=1510 loops=1)
                                                            Buffers: shared hit=2078
                                                            ->  CTE Scan on allocations  (cost=0.00..15.16 rows=379 width=96) (actual time=8.231..10.551 rows=1510 loops=1)
                                                                  Filter: (NOT split_applied)
                                                                  Buffers: shared hit=2078
                                                            ->  CTE Scan on allocations allocations_1  (cost=0.00..15.16 rows=379 width=96) (actual time=0.134..0.134 rows=0 loops=1)
                                                                  Filter: split_applied
                                                                  Rows Removed by Filter: 1510
                                                            ->  CTE Scan on allocations allocations_2  (cost=0.00..16.11 rows=379 width=96) (actual time=0.130..0.130 rows=0 loops=1)
                                                                  Filter: split_applied
                                                                  Rows Removed by Filter: 1510
                                                      ->  Hash  (cost=1.09..1.09 rows=9 width=4) (actual time=0.019..0.020 rows=9 loops=1)
                                                            Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                                            Buffers: shared hit=1
                                                            ->  Seq Scan on sales s_1  (cost=0.00..1.09 rows=9 width=4) (actual time=0.013..0.014 rows=9 loops=1)
                                                                  Buffers: shared hit=1
                                          ->  Hash  (cost=1.67..1.67 rows=19 width=64) (actual time=103.475..103.477 rows=23 loops=1)
                                                Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                                Buffers: shared hit=8426
                                                ->  HashAggregate  (cost=1.48..1.67 rows=19 width=64) (actual time=103.452..103.457 rows=23 loops=1)
                                                      Group Key: cohort_1.kind, cohort_1.key
                                                      Batches: 1  Memory Usage: 24kB
                                                      Buffers: shared hit=8426
                                                      ->  Append  (cost=0.00..1.39 rows=19 width=64) (actual time=88.484..103.429 rows=43 loops=1)
                                                            Buffers: shared hit=8426
                                                            ->  CTE Scan on cohort cohort_1  (cost=0.00..0.12 rows=6 width=64) (actual time=88.484..88.524 rows=23 loops=1)
                                                                  Buffers: shared hit=6216
                                                            ->  CTE Scan on finance finance_1  (cost=0.00..0.08 rows=4 width=64) (actual time=14.872..14.881 rows=11 loops=1)
                                                                  Buffers: shared hit=2209
                                                            ->  Seq Scan on sales s_2  (cost=0.00..1.09 rows=9 width=36) (actual time=0.014..0.015 rows=9 loops=1)
                                                                  Buffers: shared hit=1
                              ->  Sort  (cost=0.20..0.21 rows=6 width=176) (actual time=0.067..0.070 rows=23 loops=1)
                                    Sort Key: cohort.kind, cohort.key
                                    Sort Method: quicksort  Memory: 27kB
                                    ->  CTE Scan on cohort  (cost=0.00..0.12 rows=6 width=176) (actual time=0.002..0.010 rows=23 loops=1)
                        ->  Sort  (cost=0.12..0.13 rows=4 width=128) (actual time=0.038..0.039 rows=11 loops=1)
                              Sort Key: finance.kind, finance.key
                              Sort Method: quicksort  Memory: 25kB
                              ->  CTE Scan on finance  (cost=0.00..0.08 rows=4 width=128) (actual time=0.002..0.004 rows=11 loops=1)
          InitPlan 6
            ->  Aggregate  (cost=102.71..102.72 rows=1 width=32) (actual time=2.397..2.398 rows=1 loops=1)
                  ->  Sort  (cost=101.16..101.67 rows=207 width=160) (actual time=2.317..2.319 rows=12 loops=1)
                        Sort Key: (to_char((cash_1.day)::timestamp with time zone, 'YYYY-MM'::text)), cash_1.branch
                        Sort Method: quicksort  Memory: 25kB
                        ->  HashAggregate  (cost=88.02..93.19 rows=207 width=160) (actual time=2.281..2.289 rows=12 loops=1)
                              Group Key: cash_1.branch, to_char((cash_1.day)::timestamp with time zone, 'YYYY-MM'::text)
                              Batches: 1  Memory Usage: 40kB
                              ->  CTE Scan on cash cash_1  (cost=0.00..51.77 rows=2071 width=72) (actual time=0.118..1.400 rows=2070 loops=1)
Planning:
  Buffers: shared hit=710
Planning Time: 5.492 ms
Execution Time: 120.161 ms
```

#### after / branch

```text
Aggregate  (cost=1816.48..1816.49 rows=1 width=32) (actual time=39.057..39.077 rows=1 loops=1)
  Buffers: shared hit=8426
  CTE snapshot
    ->  Result  (cost=1814.90..1814.93 rows=1 width=32) (actual time=38.973..38.992 rows=1 loops=1)
          Buffers: shared hit=8426
          CTE cash
            ->  Hash Join  (cost=307.95..418.68 rows=2071 width=55) (actual time=2.850..6.030 rows=2070 loops=1)
                  Hash Cond: (x.enrollment_id = e.id)
                  Buffers: shared hit=2202
                  ->  Index Scan using idx_payments_at on payments x  (cost=0.31..67.03 rows=2071 width=21) (actual time=0.068..1.172 rows=2070 loops=1)
                        Index Cond: ((at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)) AND (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                        Buffers: shared hit=2027
                  ->  Hash  (cost=288.68..288.68 rows=1517 width=18) (actual time=2.760..2.763 rows=1517 loops=1)
                        Buckets: 2048  Batches: 1  Memory Usage: 92kB
                        Buffers: shared hit=175
                        ->  Hash Join  (cost=75.13..288.68 rows=1517 width=18) (actual time=0.774..2.290 rows=1517 loops=1)
                              Hash Cond: (l.id = e.lead_id)
                              Buffers: shared hit=175
                              ->  Seq Scan on leads l  (cost=0.00..197.00 rows=6300 width=18) (actual time=0.012..0.554 rows=6300 loops=1)
                                    Buffers: shared hit=134
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=16) (actual time=0.577..0.578 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 98kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e  (cost=0.00..56.17 rows=1517 width=16) (actual time=0.024..0.241 rows=1517 loops=1)
                                          Buffers: shared hit=41
          CTE allocations
            ->  Subquery Scan on order_net  (cost=0.00..0.03 rows=1 width=110) (actual time=0.002..0.003 rows=0 loops=1)
                  ->  HashAggregate  (cost=0.00..0.01 rows=1 width=78) (actual time=0.002..0.002 rows=0 loops=1)
                        Group Key: id
                        Filter: bool_or((at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                        Batches: 1  Memory Usage: 24kB
                        ->  Result  (cost=0.00..0.00 rows=0 width=30) (actual time=0.000..0.001 rows=0 loops=1)
                              One-Time Filter: false
          CTE cohort
            ->  HashAggregate  (cost=1148.71..1148.73 rows=1 width=176) (actual time=26.546..26.552 rows=3 loops=1)
                  Group Key: "*VALUES*".column2
                  Batches: 1  Memory Usage: 24kB
                  Buffers: shared hit=6216
                  ->  Nested Loop  (cost=75.46..594.76 rows=6155 width=99) (actual time=0.628..12.734 rows=6160 loops=1)
                        Buffers: shared hit=6216
                        ->  Hash Left Join  (cost=75.45..384.11 rows=6155 width=64) (actual time=0.610..7.122 rows=6160 loops=1)
                              Hash Cond: (l_1.id = e_1.lead_id)
                              Buffers: shared hit=6216
                              ->  Index Scan using idx_leads_branch_at on leads l_1  (cost=0.31..292.81 rows=6155 width=67) (actual time=0.035..4.006 rows=6160 loops=1)
                                    Index Cond: ((at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)) AND (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                                    Buffers: shared hit=6175
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=13) (actual time=0.561..0.562 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 88kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e_1  (cost=0.00..56.17 rows=1517 width=13) (actual time=0.063..0.269 rows=1517 loops=1)
                                          Buffers: shared hit=41
                        ->  Memoize  (cost=0.01..0.10 rows=1 width=64) (actual time=0.000..0.000 rows=1 loops=6160)
                              Cache Key: l_1.branch, l_1.assignee_id, l_1.source, l_1.campaign_id, l_1.topic
                              Cache Mode: binary
                              Hits: 6112  Misses: 48  Evictions: 0  Overflows: 0  Memory Usage: 7kB
                              ->  Values Scan on "*VALUES*"  (cost=0.00..0.09 rows=1 width=64) (actual time=0.001..0.005 rows=1 loops=48)
                                    Filter: ((column2 IS NOT NULL) AND (column1 = 'branch'::text))
                                    Rows Removed by Filter: 5
          CTE finance
            ->  HashAggregate  (cost=245.24..245.26 rows=1 width=128) (actual time=12.003..12.008 rows=3 loops=1)
                  Group Key: "*VALUES*_1".column2
                  Batches: 1  Memory Usage: 24kB
                  Buffers: shared hit=2209
                  ->  Nested Loop  (cost=1.43..230.92 rows=1909 width=80) (actual time=0.111..11.402 rows=1877 loops=1)
                        Buffers: shared hit=2209
                        ->  Append  (cost=1.43..97.29 rows=1909 width=64) (actual time=0.106..8.202 rows=1877 loops=1)
                              Buffers: shared hit=2209
                              ->  Subquery Scan on "*SELECT* 1"  (cost=1.43..27.34 rows=528 width=21) (actual time=0.105..0.513 rows=528 loops=1)
                                    Buffers: shared hit=7
                                    ->  Hash Join  (cost=1.43..22.06 rows=528 width=21) (actual time=0.104..0.446 rows=528 loops=1)
                                          Hash Cond: (s.campaign_id = c.id)
                                          Buffers: shared hit=7
                                          ->  Index Scan using spend_pkey on spend s  (cost=0.29..18.56 rows=528 width=10) (actual time=0.057..0.209 rows=528 loops=1)
                                                Index Cond: ((day >= (((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89)) AND (day <= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date))
                                                Buffers: shared hit=6
                                          ->  Hash  (cost=1.06..1.06 rows=6 width=5) (actual time=0.028..0.029 rows=6 loops=1)
                                                Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                                Buffers: shared hit=1
                                                ->  Seq Scan on campaigns c  (cost=0.00..1.06 rows=6 width=5) (actual time=0.021..0.022 rows=6 loops=1)
                                                      Buffers: shared hit=1
                              ->  Subquery Scan on "*SELECT* 2"  (cost=0.00..60.41 rows=1381 width=80) (actual time=2.855..7.458 rows=1349 loops=1)
                                    Buffers: shared hit=2202
                                    ->  CTE Scan on cash  (cost=0.00..46.60 rows=1381 width=80) (actual time=2.854..7.285 rows=1349 loops=1)
                                          Filter: (source = 'Ads'::text)
                                          Rows Removed by Filter: 721
                                          Buffers: shared hit=2202
                        ->  Values Scan on "*VALUES*_1"  (cost=0.00..0.06 rows=1 width=64) (actual time=0.000..0.001 rows=1 loops=1877)
                              Filter: (column1 = 'branch'::text)
                              Rows Removed by Filter: 3
          InitPlan 5
            ->  Aggregate  (cost=2.13..2.14 rows=1 width=32) (actual time=38.918..38.923 rows=1 loops=1)
                  Buffers: shared hit=8426
                  ->  Merge Left Join  (cost=1.61..1.69 rows=3 width=256) (actual time=38.725..38.738 rows=3 loops=1)
                        Merge Cond: ((cohort_1.kind = finance.kind) AND (cohort_1.key = finance.key))
                        Buffers: shared hit=8426
                        ->  Merge Left Join  (cost=1.58..1.62 rows=3 width=192) (actual time=38.698..38.707 rows=3 loops=1)
                              Merge Cond: ((cohort_1.kind = cohort.kind) AND (cohort_1.key = cohort.key))
                              Buffers: shared hit=8426
                              ->  Sort  (cost=1.55..1.56 rows=3 width=80) (actual time=38.668..38.673 rows=3 loops=1)
                                    Sort Key: cohort_1.kind, cohort_1.key
                                    Sort Method: quicksort  Memory: 25kB
                                    Buffers: shared hit=8426
                                    ->  Hash Left Join  (cost=1.49..1.53 rows=3 width=80) (actual time=38.631..38.637 rows=3 loops=1)
                                          Hash Cond: (cohort_1.key = sc.sale_key)
                                          Join Filter: (cohort_1.kind = 'sale'::text)
                                          Buffers: shared hit=8426
                                          ->  HashAggregate  (cost=0.07..0.10 rows=3 width=64) (actual time=38.577..38.579 rows=3 loops=1)
                                                Group Key: cohort_1.kind, cohort_1.key
                                                Batches: 1  Memory Usage: 24kB
                                                Buffers: shared hit=8425
                                                ->  Append  (cost=0.00..0.06 rows=3 width=64) (actual time=26.552..38.569 rows=6 loops=1)
                                                      Buffers: shared hit=8425
                                                      ->  CTE Scan on cohort cohort_1  (cost=0.00..0.02 rows=1 width=64) (actual time=26.551..26.556 rows=3 loops=1)
                                                            Buffers: shared hit=6216
                                                      ->  CTE Scan on finance finance_1  (cost=0.00..0.02 rows=1 width=64) (actual time=12.005..12.007 rows=3 loops=1)
                                                            Buffers: shared hit=2209
                                                      ->  Result  (cost=0.00..0.00 rows=0 width=64) (actual time=0.001..0.001 rows=0 loops=1)
                                                            One-Time Filter: false
                                          ->  Hash  (cost=1.38..1.38 rows=3 width=48) (actual time=0.041..0.043 rows=0 loops=1)
                                                Buckets: 1024  Batches: 1  Memory Usage: 8kB
                                                Buffers: shared hit=1
                                                ->  Subquery Scan on sc  (cost=1.29..1.38 rows=3 width=48) (actual time=0.040..0.042 rows=0 loops=1)
                                                      Buffers: shared hit=1
                                                      ->  HashAggregate  (cost=1.29..1.35 rows=3 width=48) (actual time=0.040..0.041 rows=0 loops=1)
                                                            Group Key: allocations.closing_sale_id
                                                            Batches: 1  Memory Usage: 24kB
                                                            Buffers: shared hit=1
                                                            ->  Hash Join  (cost=0.12..1.27 rows=3 width=96) (actual time=0.038..0.040 rows=0 loops=1)
                                                                  Hash Cond: (s_1.id = allocations.closing_sale_id)
                                                                  Buffers: shared hit=1
                                                                  ->  Seq Scan on sales s_1  (cost=0.00..1.09 rows=9 width=4) (actual time=0.021..0.021 rows=1 loops=1)
                                                                        Buffers: shared hit=1
                                                                  ->  Hash  (cost=0.08..0.08 rows=3 width=96) (actual time=0.006..0.007 rows=0 loops=1)
                                                                        Buckets: 1024  Batches: 1  Memory Usage: 8kB
                                                                        ->  Append  (cost=0.00..0.08 rows=3 width=96) (actual time=0.006..0.007 rows=0 loops=1)
                                                                              ->  CTE Scan on allocations  (cost=0.00..0.02 rows=1 width=96) (actual time=0.003..0.004 rows=0 loops=1)
                                                                                    Filter: (NOT split_applied)
                                                                              ->  CTE Scan on allocations allocations_1  (cost=0.00..0.02 rows=1 width=96) (actual time=0.000..0.001 rows=0 loops=1)
                                                                                    Filter: split_applied
                                                                              ->  CTE Scan on allocations allocations_2  (cost=0.00..0.02 rows=1 width=96) (actual time=0.001..0.001 rows=0 loops=1)
                                                                                    Filter: split_applied
                              ->  Sort  (cost=0.03..0.04 rows=1 width=176) (actual time=0.025..0.025 rows=3 loops=1)
                                    Sort Key: cohort.kind, cohort.key
                                    Sort Method: quicksort  Memory: 25kB
                                    ->  CTE Scan on cohort  (cost=0.00..0.02 rows=1 width=176) (actual time=0.002..0.003 rows=3 loops=1)
                        ->  Sort  (cost=0.03..0.04 rows=1 width=128) (actual time=0.023..0.024 rows=3 loops=1)
                              Sort Key: finance.kind, finance.key
                              Sort Method: quicksort  Memory: 25kB
                              ->  CTE Scan on finance  (cost=0.00..0.02 rows=1 width=128) (actual time=0.001..0.002 rows=3 loops=1)
          InitPlan 6
            ->  Aggregate  (cost=0.05..0.06 rows=1 width=32) (actual time=0.015..0.016 rows=1 loops=1)
                  ->  Sort  (cost=0.04..0.04 rows=1 width=160) (actual time=0.014..0.014 rows=0 loops=1)
                        Sort Key: (to_char((day)::timestamp with time zone, 'YYYY-MM'::text)), branch
                        Sort Method: quicksort  Memory: 25kB
                        ->  HashAggregate  (cost=0.00..0.03 rows=1 width=160) (actual time=0.002..0.002 rows=0 loops=1)
                              Group Key: branch, to_char((day)::timestamp with time zone, 'YYYY-MM'::text)
                              Batches: 1  Memory Usage: 24kB
                              ->  Result  (cost=0.00..0.00 rows=0 width=72) (actual time=0.001..0.001 rows=0 loops=1)
                                    One-Time Filter: false
  ->  Sort  (cost=1.54..1.55 rows=1 width=32) (actual time=39.019..39.020 rows=3 loops=1)
        Sort Key: ((item.value ->> 'key'::text))
        Sort Method: quicksort  Memory: 27kB
        Buffers: shared hit=8426
        ->  Nested Loop  (cost=0.01..1.53 rows=1 width=32) (actual time=38.995..38.999 rows=3 loops=1)
              Buffers: shared hit=8426
              ->  CTE Scan on snapshot  (cost=0.00..0.02 rows=1 width=32) (actual time=38.979..38.980 rows=1 loops=1)
                    Buffers: shared hit=8426
              ->  Function Scan on jsonb_array_elements item  (cost=0.01..1.50 rows=1 width=32) (actual time=0.013..0.014 rows=3 loops=1)
                    Filter: ((value ->> 'kind'::text) = 'branch'::text)
Planning:
  Buffers: shared hit=695
Planning Time: 5.380 ms
Execution Time: 39.960 ms
```

#### after / sale

```text
Aggregate  (cost=1519.27..1519.28 rows=1 width=32) (actual time=40.220..40.237 rows=1 loops=1)
  Buffers: shared hit=8296
  CTE snapshot
    ->  Result  (cost=1517.68..1517.71 rows=1 width=32) (actual time=40.061..40.078 rows=1 loops=1)
          Buffers: shared hit=8296
          CTE cash
            ->  Result  (cost=0.00..0.00 rows=0 width=55) (never executed)
                  One-Time Filter: false
          CTE allocations
            ->  Subquery Scan on order_net  (cost=272.60..306.72 rows=758 width=110) (actual time=8.884..10.336 rows=1510 loops=1)
                  Buffers: shared hit=2078
                  ->  HashAggregate  (cost=272.60..295.35 rows=758 width=78) (actual time=8.879..9.466 rows=1510 loops=1)
                        Group Key: e.id
                        Filter: bool_or((x.at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                        Batches: 1  Memory Usage: 449kB
                        Rows Removed by Filter: 7
                        Buffers: shared hit=2078
                        ->  Hash Join  (cost=75.43..142.60 rows=2080 width=30) (actual time=0.740..2.857 rows=2080 loops=1)
                              Hash Cond: (x.enrollment_id = e.id)
                              Buffers: shared hit=2078
                              ->  Index Scan using idx_payments_at on payments x  (cost=0.29..61.99 rows=2080 width=21) (actual time=0.026..1.143 rows=2080 loops=1)
                                    Index Cond: (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))
                                    Buffers: shared hit=2037
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=14) (actual time=0.675..0.676 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 87kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e  (cost=0.00..56.17 rows=1517 width=14) (actual time=0.025..0.258 rows=1517 loops=1)
                                          Buffers: shared hit=41
          CTE cohort
            ->  HashAggregate  (cost=1148.71..1148.73 rows=1 width=176) (actual time=26.703..26.714 rows=9 loops=1)
                  Group Key: "*VALUES*".column2
                  Batches: 1  Memory Usage: 24kB
                  Buffers: shared hit=6216
                  ->  Nested Loop  (cost=75.46..594.76 rows=6155 width=99) (actual time=0.620..12.831 rows=6099 loops=1)
                        Buffers: shared hit=6216
                        ->  Hash Left Join  (cost=75.45..384.11 rows=6155 width=64) (actual time=0.602..7.181 rows=6160 loops=1)
                              Hash Cond: (l.id = e_1.lead_id)
                              Buffers: shared hit=6216
                              ->  Index Scan using idx_leads_branch_at on leads l  (cost=0.31..292.81 rows=6155 width=67) (actual time=0.034..4.026 rows=6160 loops=1)
                                    Index Cond: ((at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)) AND (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                                    Buffers: shared hit=6175
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=13) (actual time=0.553..0.553 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 88kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e_1  (cost=0.00..56.17 rows=1517 width=13) (actual time=0.062..0.259 rows=1517 loops=1)
                                          Buffers: shared hit=41
                        ->  Memoize  (cost=0.01..0.10 rows=1 width=64) (actual time=0.000..0.000 rows=1 loops=6160)
                              Cache Key: l.branch, l.assignee_id, l.source, l.campaign_id, l.topic
                              Cache Mode: binary
                              Hits: 6112  Misses: 48  Evictions: 0  Overflows: 0  Memory Usage: 6kB
                              ->  Values Scan on "*VALUES*"  (cost=0.00..0.09 rows=1 width=64) (actual time=0.002..0.004 rows=1 loops=48)
                                    Filter: ((column2 IS NOT NULL) AND (column1 = 'sale'::text))
                                    Rows Removed by Filter: 5
          CTE finance
            ->  HashAggregate  (cost=0.00..0.01 rows=1 width=128) (actual time=0.002..0.002 rows=0 loops=1)
                  Group Key: column2
                  Batches: 1  Memory Usage: 24kB
                  ->  Result  (cost=0.00..0.00 rows=0 width=80) (actual time=0.000..0.001 rows=0 loops=1)
                        One-Time Filter: false
          InitPlan 5
            ->  Aggregate  (cost=62.15..62.16 rows=1 width=32) (actual time=39.968..39.975 rows=1 loops=1)
                  Buffers: shared hit=8296
                  ->  Merge Left Join  (cost=60.35..60.52 rows=11 width=256) (actual time=39.594..39.620 rows=9 loops=1)
                        Merge Cond: ((cohort_1.kind = finance.kind) AND (cohort_1.key = finance.key))
                        Buffers: shared hit=8296
                        ->  Merge Left Join  (cost=60.32..60.42 rows=11 width=192) (actual time=39.574..39.596 rows=9 loops=1)
                              Merge Cond: ((cohort_1.kind = cohort.kind) AND (cohort_1.key = cohort.key))
                              Buffers: shared hit=8296
                              ->  Sort  (cost=60.29..60.31 rows=11 width=80) (actual time=39.533..39.539 rows=9 loops=1)
                                    Sort Key: cohort_1.kind, cohort_1.key
                                    Sort Method: quicksort  Memory: 25kB
                                    Buffers: shared hit=8296
                                    ->  Hash Right Join  (cost=58.24..60.10 rows=11 width=80) (actual time=39.471..39.491 rows=9 loops=1)
                                          Hash Cond: (allocations.closing_sale_id = cohort_1.key)
                                          Join Filter: (cohort_1.kind = 'sale'::text)
                                          Buffers: shared hit=8296
                                          ->  HashAggregate  (cost=56.75..57.77 rows=51 width=48) (actual time=12.678..12.686 rows=9 loops=1)
                                                Group Key: allocations.closing_sale_id
                                                Batches: 1  Memory Usage: 24kB
                                                Buffers: shared hit=2079
                                                ->  Hash Join  (cost=1.20..56.37 rows=51 width=96) (actual time=8.938..12.167 rows=1510 loops=1)
                                                      Hash Cond: (allocations.closing_sale_id = s.id)
                                                      Buffers: shared hit=2079
                                                      ->  Append  (cost=0.00..52.11 rows=1137 width=96) (actual time=8.888..11.652 rows=1510 loops=1)
                                                            Buffers: shared hit=2078
                                                            ->  CTE Scan on allocations  (cost=0.00..15.16 rows=379 width=96) (actual time=8.887..11.227 rows=1510 loops=1)
                                                                  Filter: (NOT split_applied)
                                                                  Buffers: shared hit=2078
                                                            ->  CTE Scan on allocations allocations_1  (cost=0.00..15.16 rows=379 width=96) (actual time=0.134..0.134 rows=0 loops=1)
                                                                  Filter: split_applied
                                                                  Rows Removed by Filter: 1510
                                                            ->  CTE Scan on allocations allocations_2  (cost=0.00..16.11 rows=379 width=96) (actual time=0.130..0.130 rows=0 loops=1)
                                                                  Filter: split_applied
                                                                  Rows Removed by Filter: 1510
                                                      ->  Hash  (cost=1.09..1.09 rows=9 width=4) (actual time=0.022..0.023 rows=9 loops=1)
                                                            Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                                            Buffers: shared hit=1
                                                            ->  Seq Scan on sales s  (cost=0.00..1.09 rows=9 width=4) (actual time=0.015..0.016 rows=9 loops=1)
                                                                  Buffers: shared hit=1
                                          ->  Hash  (cost=1.35..1.35 rows=11 width=64) (actual time=26.774..26.776 rows=9 loops=1)
                                                Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                                Buffers: shared hit=6217
                                                ->  HashAggregate  (cost=1.24..1.35 rows=11 width=64) (actual time=26.765..26.769 rows=9 loops=1)
                                                      Group Key: cohort_1.kind, cohort_1.key
                                                      Batches: 1  Memory Usage: 24kB
                                                      Buffers: shared hit=6217
                                                      ->  Append  (cost=0.00..1.19 rows=11 width=64) (actual time=26.707..26.755 rows=18 loops=1)
                                                            Buffers: shared hit=6217
                                                            ->  CTE Scan on cohort cohort_1  (cost=0.00..0.02 rows=1 width=64) (actual time=26.706..26.719 rows=9 loops=1)
                                                                  Buffers: shared hit=6216
                                                            ->  CTE Scan on finance finance_1  (cost=0.00..0.02 rows=1 width=64) (actual time=0.003..0.003 rows=0 loops=1)
                                                            ->  Seq Scan on sales s_1  (cost=0.00..1.09 rows=9 width=36) (actual time=0.026..0.028 rows=9 loops=1)
                                                                  Buffers: shared hit=1
                              ->  Sort  (cost=0.03..0.04 rows=1 width=176) (actual time=0.036..0.038 rows=9 loops=1)
                                    Sort Key: cohort.kind, cohort.key
                                    Sort Method: quicksort  Memory: 26kB
                                    ->  CTE Scan on cohort  (cost=0.00..0.02 rows=1 width=176) (actual time=0.002..0.005 rows=9 loops=1)
                        ->  Sort  (cost=0.03..0.04 rows=1 width=128) (actual time=0.018..0.018 rows=0 loops=1)
                              Sort Key: finance.kind, finance.key
                              Sort Method: quicksort  Memory: 25kB
                              ->  CTE Scan on finance  (cost=0.00..0.02 rows=1 width=128) (actual time=0.001..0.001 rows=0 loops=1)
          InitPlan 6
            ->  Aggregate  (cost=0.05..0.06 rows=1 width=32) (actual time=0.017..0.018 rows=1 loops=1)
                  ->  Sort  (cost=0.04..0.04 rows=1 width=160) (actual time=0.015..0.016 rows=0 loops=1)
                        Sort Key: (to_char((day)::timestamp with time zone, 'YYYY-MM'::text)), branch
                        Sort Method: quicksort  Memory: 25kB
                        ->  HashAggregate  (cost=0.00..0.03 rows=1 width=160) (actual time=0.002..0.003 rows=0 loops=1)
                              Group Key: branch, to_char((day)::timestamp with time zone, 'YYYY-MM'::text)
                              Batches: 1  Memory Usage: 24kB
                              ->  Result  (cost=0.00..0.00 rows=0 width=72) (actual time=0.001..0.001 rows=0 loops=1)
                                    One-Time Filter: false
  ->  Sort  (cost=1.54..1.55 rows=1 width=32) (actual time=40.128..40.129 rows=9 loops=1)
        Sort Key: ((item.value ->> 'key'::text))
        Sort Method: quicksort  Memory: 31kB
        Buffers: shared hit=8296
        ->  Nested Loop  (cost=0.01..1.53 rows=1 width=32) (actual time=40.096..40.103 rows=9 loops=1)
              Buffers: shared hit=8296
              ->  CTE Scan on snapshot  (cost=0.00..0.02 rows=1 width=32) (actual time=40.068..40.070 rows=1 loops=1)
                    Buffers: shared hit=8296
              ->  Function Scan on jsonb_array_elements item  (cost=0.01..1.50 rows=1 width=32) (actual time=0.024..0.027 rows=9 loops=1)
                    Filter: ((value ->> 'kind'::text) = 'sale'::text)
Planning:
  Buffers: shared hit=697
Planning Time: 5.208 ms
Execution Time: 41.100 ms
```

#### after / cash

```text
CTE Scan on snapshot  (cost=523.63..523.66 rows=1 width=32) (actual time=10.823..10.839 rows=1 loops=1)
  Buffers: shared hit=2202
  CTE snapshot
    ->  Result  (cost=523.60..523.63 rows=1 width=32) (actual time=10.814..10.829 rows=1 loops=1)
          Buffers: shared hit=2202
          CTE cash
            ->  Hash Join  (cost=307.95..418.68 rows=2071 width=55) (actual time=3.369..6.919 rows=2070 loops=1)
                  Hash Cond: (x.enrollment_id = e.id)
                  Buffers: shared hit=2202
                  ->  Index Scan using idx_payments_at on payments x  (cost=0.31..67.03 rows=2071 width=21) (actual time=0.042..1.310 rows=2070 loops=1)
                        Index Cond: ((at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)) AND (at < (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date + 1))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                        Buffers: shared hit=2027
                  ->  Hash  (cost=288.68..288.68 rows=1517 width=18) (actual time=3.304..3.307 rows=1517 loops=1)
                        Buckets: 2048  Batches: 1  Memory Usage: 92kB
                        Buffers: shared hit=175
                        ->  Hash Join  (cost=75.13..288.68 rows=1517 width=18) (actual time=0.950..2.798 rows=1517 loops=1)
                              Hash Cond: (l.id = e.lead_id)
                              Buffers: shared hit=175
                              ->  Seq Scan on leads l  (cost=0.00..197.00 rows=6300 width=18) (actual time=0.014..0.822 rows=6300 loops=1)
                                    Buffers: shared hit=134
                              ->  Hash  (cost=56.17..56.17 rows=1517 width=16) (actual time=0.664..0.665 rows=1517 loops=1)
                                    Buckets: 2048  Batches: 1  Memory Usage: 98kB
                                    Buffers: shared hit=41
                                    ->  Seq Scan on enrollments e  (cost=0.00..56.17 rows=1517 width=16) (actual time=0.062..0.317 rows=1517 loops=1)
                                          Buffers: shared hit=41
          CTE allocations
            ->  Subquery Scan on order_net  (cost=0.00..0.03 rows=1 width=110) (never executed)
                  ->  HashAggregate  (cost=0.00..0.01 rows=1 width=78) (never executed)
                        Group Key: id
                        Filter: bool_or((at >= (((((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date - 89))::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)))
                        ->  Result  (cost=0.00..0.00 rows=0 width=30) (never executed)
                              One-Time Filter: false
          CTE cohort
            ->  HashAggregate  (cost=0.00..0.02 rows=1 width=176) (actual time=0.002..0.002 rows=0 loops=1)
                  Group Key: column2
                  Batches: 1  Memory Usage: 24kB
                  ->  Result  (cost=0.00..0.00 rows=0 width=99) (actual time=0.000..0.001 rows=0 loops=1)
                        One-Time Filter: false
          CTE finance
            ->  HashAggregate  (cost=0.00..0.01 rows=1 width=128) (actual time=0.001..0.001 rows=0 loops=1)
                  Group Key: column2
                  Batches: 1  Memory Usage: 24kB
                  ->  Result  (cost=0.00..0.00 rows=0 width=80) (actual time=0.000..0.000 rows=0 loops=1)
                        One-Time Filter: false
          InitPlan 5
            ->  Aggregate  (cost=2.13..2.14 rows=1 width=32) (actual time=0.042..0.049 rows=1 loops=1)
                  ->  Merge Left Join  (cost=1.61..1.69 rows=3 width=256) (actual time=0.039..0.046 rows=0 loops=1)
                        Merge Cond: ((cohort_1.kind = finance.kind) AND (cohort_1.key = finance.key))
                        ->  Merge Left Join  (cost=1.58..1.62 rows=3 width=192) (actual time=0.039..0.045 rows=0 loops=1)
                              Merge Cond: ((cohort_1.kind = cohort.kind) AND (cohort_1.key = cohort.key))
                              ->  Sort  (cost=1.55..1.56 rows=3 width=80) (actual time=0.038..0.044 rows=0 loops=1)
                                    Sort Key: cohort_1.kind, cohort_1.key
                                    Sort Method: quicksort  Memory: 25kB
                                    ->  Hash Left Join  (cost=1.49..1.53 rows=3 width=80) (actual time=0.006..0.012 rows=0 loops=1)
                                          Hash Cond: (cohort_1.key = sc.sale_key)
                                          Join Filter: (cohort_1.kind = 'sale'::text)
                                          ->  HashAggregate  (cost=0.07..0.10 rows=3 width=64) (actual time=0.006..0.008 rows=0 loops=1)
                                                Group Key: cohort_1.kind, cohort_1.key
                                                Batches: 1  Memory Usage: 24kB
                                                ->  Append  (cost=0.00..0.06 rows=3 width=64) (actual time=0.005..0.007 rows=0 loops=1)
                                                      ->  CTE Scan on cohort cohort_1  (cost=0.00..0.02 rows=1 width=64) (actual time=0.003..0.003 rows=0 loops=1)
                                                      ->  CTE Scan on finance finance_1  (cost=0.00..0.02 rows=1 width=64) (actual time=0.001..0.001 rows=0 loops=1)
                                                      ->  Result  (cost=0.00..0.00 rows=0 width=64) (actual time=0.000..0.001 rows=0 loops=1)
                                                            One-Time Filter: false
                                          ->  Hash  (cost=1.38..1.38 rows=3 width=48) (never executed)
                                                ->  Subquery Scan on sc  (cost=1.29..1.38 rows=3 width=48) (never executed)
                                                      ->  HashAggregate  (cost=1.29..1.35 rows=3 width=48) (never executed)
                                                            Group Key: allocations.closing_sale_id
                                                            ->  Hash Join  (cost=0.12..1.27 rows=3 width=96) (never executed)
                                                                  Hash Cond: (s.id = allocations.closing_sale_id)
                                                                  ->  Seq Scan on sales s  (cost=0.00..1.09 rows=9 width=4) (never executed)
                                                                  ->  Hash  (cost=0.08..0.08 rows=3 width=96) (never executed)
                                                                        ->  Append  (cost=0.00..0.08 rows=3 width=96) (never executed)
                                                                              ->  CTE Scan on allocations  (cost=0.00..0.02 rows=1 width=96) (never executed)
                                                                                    Filter: (NOT split_applied)
                                                                              ->  CTE Scan on allocations allocations_1  (cost=0.00..0.02 rows=1 width=96) (never executed)
                                                                                    Filter: split_applied
                                                                              ->  CTE Scan on allocations allocations_2  (cost=0.00..0.02 rows=1 width=96) (never executed)
                                                                                    Filter: split_applied
                              ->  Sort  (cost=0.03..0.04 rows=1 width=176) (never executed)
                                    Sort Key: cohort.kind, cohort.key
                                    ->  CTE Scan on cohort  (cost=0.00..0.02 rows=1 width=176) (never executed)
                        ->  Sort  (cost=0.03..0.04 rows=1 width=128) (never executed)
                              Sort Key: finance.kind, finance.key
                              ->  CTE Scan on finance  (cost=0.00..0.02 rows=1 width=128) (never executed)
          InitPlan 6
            ->  Aggregate  (cost=102.71..102.72 rows=1 width=32) (actual time=10.722..10.723 rows=1 loops=1)
                  Buffers: shared hit=2202
                  ->  Sort  (cost=101.16..101.67 rows=207 width=160) (actual time=10.603..10.604 rows=12 loops=1)
                        Sort Key: (to_char((cash.day)::timestamp with time zone, 'YYYY-MM'::text)), cash.branch
                        Sort Method: quicksort  Memory: 25kB
                        Buffers: shared hit=2202
                        ->  HashAggregate  (cost=88.02..93.19 rows=207 width=160) (actual time=10.545..10.554 rows=12 loops=1)
                              Group Key: cash.branch, to_char((cash.day)::timestamp with time zone, 'YYYY-MM'::text)
                              Batches: 1  Memory Usage: 40kB
                              Buffers: shared hit=2202
                              ->  CTE Scan on cash  (cost=0.00..51.77 rows=2071 width=72) (actual time=3.460..9.465 rows=2070 loops=1)
                                    Buffers: shared hit=2202
Planning:
  Buffers: shared hit=682
Planning Time: 5.533 ms
Execution Time: 11.651 ms
```

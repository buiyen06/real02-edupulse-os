# Dữ liệu và hiệu năng · M2 cục bộ

## Đối chiếu ngày 23/12/2026

Seed 90 ngày trên PGlite riêng, 3 cơ sở, 9 Sale, 6 chiến dịch, không có dữ liệu khách hàng thật. Trước migration, Panel gộp 7.201 dòng. Sau migration, Panel hiển thị riêng 6.661 hội thoại và 540 dòng Ads. Trong hội thoại có 910 dòng thuộc hợp các nhóm thiếu người nhận, chat chứa số định dạng bẩn, trùng hoặc lỗi (13,66%). Có 529 lượt trích từ text, 316 gộp, 45 cách ly. Các nhóm có giao nhau. Sau loại trùng và lỗi còn 6.300 Lead, 3.437 có số, 1.996 hẹn, 1.517 đăng ký.

57 hoàn, 39 hoàn khác tháng Việt Nam. Mỗi đăng ký thu 5.000.000 đồng một hoặc hai đợt. Trừ 57 khoản hoàn 1.000.000 đồng cho thực thu 7.528.000.000 đồng. Tổng signed payments khớp tổng net từ fact_snapshot.

| Phát hiện từ RPC | Giá trị trong lần chạy |
|---|---|
| P0 Ads #3 HCM | 700 Lead, chi 85.900.500 đồng, lấy số 11% |
| P1 HN1 | lấy số 57,86%, chốt trên số 2,99%, phản hồi 58,02 phút |
| P2 Organic | Lộ trình thực tế 1.400 Inbox, Trực diện 700 |

## CR-02 · BLOCKED trước M3

Chưa đo trên Supabase. Không sử dụng thời gian chạy unit test thay cho độ trễ API.

| Báo cáo | EXPLAIN trước / sau | p50 / p95 trước | p50 / p95 sau |
|---|---|---|---|
| Phễu 90 ngày theo cơ sở | Chưa đo | Chưa đo | Chưa đo |
| Hiệu suất 9 Sale | Chưa đo | Chưa đo | Chưa đo |
| Dòng tiền và hoàn theo tháng | Chưa đo | Chưa đo | Chưa đo |

Khi M2 đạt, cố định kỳ dữ liệu, tài khoản CEO, máy đo và trạng thái cache. Giữ nguyên DB sau CR-01, lưu EXPLAIN (ANALYZE, BUFFERS) kèm kế hoạch truy vấn bên trong RPC. Đo 20 lần gọi tuần tự thành công từng báo cáo trước khi tối ưu. Sắp xếp thời gian tăng dần, p50 tại vị trí 10 và p95 tại vị trí 19 theo nearest rank. Sau migration riêng lặp cùng điều kiện, so hash kết quả, số đơn và thực thu. Không reset hoặc seed lại.

# EduPulse OS · Kiểm định và khắc phục Mốc 2

23/12/2026 · **M2 chưa nghiệm thu. Production BLOCKED.**

Đã đối chiếu 15 mục người dùng chuyển, đề bài lưu trong brief.tmp, SPEC.md, DATA_CONTRACT.md, SQL 0001–0005 và mã hiện hành gồm cả thay đổi cục bộ sau fe45a86. Không tìm thấy bản Antigravity độc lập trong dự án, thư mục báo cáo cục bộ và tìm kiếm tên trên Drive. Phân loại dưới đây chỉ áp dụng cho các nhận định có thể kiểm chứng trong danh sách đã nhận. Chưa thể xác nhận đã đọc toàn văn bản gốc.

## Đối chiếu 15 mục

Tên migration dưới đây được rút gọn theo số thứ tự trong supabase/migrations. Các phép thử cơ sở dữ liệu dùng PostgreSQL 17.12 cục bộ, hàm auth.uid() mô phỏng bằng thiết lập phiên. Bằng chứng kiểm tra mã được ghi riêng với kết quả thực thi.

| Mục | Phân loại chính | Trước và nguyên nhân | Sau và bằng chứng | Tệp chính |
|---|---|---|---|---|
| C1 | CONFIRMED BUG | ARE chạy được lookbehind. Chat 090 123.4567 và +84.901.234.568 đã đúng. (090)123-4569 và trường phone +84 901234560 trả null vì thiếu ngoặc và chỉ chuẩn hóa text. | clean_phone dùng chung cả Sale. Hai ca trả 0901234569 và 0901234560. Lấy số hợp lệ đầu, số sai độ dài và thiếu số trả null. Lead thiếu số vẫn được tạo. | 0006, 0008, tests/remediation.mjs |
| C2 | CONFIRMED BUG | Lead chỉ có ad_id cho ra branch, source, total nhưng thiếu campaign. SQL cũ tính cash riêng song chỉ xuất nhóm có cohort và không trả ads_net. | UNATTRIBUTED_ADS nhận 400 đồng ròng trong ca thử. FULL JOIN giữ nhóm chỉ có dòng tiền. Tử và mẫu khớp theo 3 chiều. Chi 0 → null, chi 100 thu 0 → 0, hoàn 200 từ đơn cũ → −2. | 0007, public/app.js, tests/remediation.mjs |
| C3 | SPEC GAP | captured_at và assignee hiện tại không chứng minh lịch sử người lấy số. Đề giao chia credit ở M3. | capture_history giữ thời điểm, nguồn bằng chứng, người ghi nhận khi biết. Dữ liệu cũ không tự gán chủ. HN → HCM gộp nhưng HCM đọc 0 Lead HN. Bảy ví dụ chia chỉ kiểm hợp đồng, chưa có CR-01 thực thi. | 0008, SPEC.md, DATA_CONTRACT.md, tests/attribution-spec.test.mjs, tests/native.mjs |
| C4 | CONFIRMED BUG | Chỉ sandbox_orders tạo tiền. Tra record_payment trả null. Sale vốn có ô nhập, pattern chỉ nhận số chuẩn. | API và RPC khóa đơn. Thu 300 + 200, hoàn 100 còn 400, hoàn 501 bị chặn. Trùng mã cùng nội dung trả replayed, khác số tiền bị chặn. Hai lần đồng thời hoàn toàn bộ chỉ một lần thành công. | 0008, src/routes/api.js, public/app.js, tests/http.test.mjs, tests/native.mjs |
| C5 | CONFIRMED BUG | 7.201 receipts gồm 540 dòng Ads. Lead đến ngày 2 trước ngày 1 vẫn mang ngày 2. Không lưu số replay tích lũy. | Tách kênh. Đổi về ngày 1 cho Lead mở cùng cơ sở, giữ first_event sau chăm sóc. Có kiểm tra chờ khóa thật và replay. Không sửa chủ khi gộp xuyên cơ sở. | 0006, 0007, tests/remediation.mjs, tests/native.mjs |
| M1 | CONFIRMED BUG | Kiểm tra mã cho thấy chỉ có cookie access, session kiểm sự tồn tại và logout nuốt lỗi. Giả thuyết authenticated gọi trực tiếp operate là FALSE POSITIVE theo has_function_privilege. | Refresh xoay hai cookie, logout báo chưa xác minh nếu lỗi. workflow lấy auth.uid(). Bốn vai trò gọi operate trực tiếp bị 42501. Mock kiểm CSRF và cookie. Service key dành cho ingest, kết quả audit/digest tin cậy, Cron và công cụ sandbox. | 0009, src/routes/api.js, public/app.js, tests/http.test.mjs |
| M2 | CONFIRMED BUG | Đã có bốn tiêu chí và lỗi theo câu. Thiếu sửa sau kiểm định. SQL cũ cho phép hai bài HN lúc 00:00 UTC ngày 01/01/2030. Chỉ xếp hạng 72h. | Sửa trả Draft, không duyệt lại được trước audit. Hai lịch trùng phút cùng trang bị từ chối nguyên tử. Xếp hạng riêng 24h và 72h. | 0009, public/app.js, tests/remediation.mjs, tests/local.test.mjs |
| M3 | SPEC GAP | SQL dùng topic tự do, chọn hai cực trị bất kỳ. Không thấy điều kiện hardcode #3 hay HN1 trong bộ phát hiện. | Gom hai tuyến xác định và Khác. Không dùng Khác để kết luận P2. Fallback tìm đủ ba cảnh báo. Mock JSON thừa số, sai schema, 429, timeout đều quay về số SQL. | 0007, src/services/analyst.js, tests/resilience.test.mjs |
| M4 | CONFIRMED BUG | service_role có DELETE trên enrollments, đơn chưa có trigger bảo vệ. payments đã có trigger. | Quyền DELETE trên đơn chuyển từ true sang false. DELETE đơn và UPDATE tiền bị trigger chặn. Sale và Marketing đọc 0 giao dịch. HCM chỉ có tiền HCM. | 0008, tests/native.mjs, tests/remediation.mjs |
| M5 | SPEC GAP | Có lease, uncertain, Cron 20h Việt Nam và retry 429. Thiếu đối soát quản trị và UI sinh UUID mới khi thử lại. | CEO tra trạng thái, đối soát uncertain với mã 42 → sent. Dùng lại UUID trên nút khi thử lại trước khi rời màn hình. Mock timeout và hết lease không tự gửi lại. Gửi thật BLOCKED. | 0009, src/routes/api.js, public/app.js, tests/resilience.test.mjs |
| M6 | SPEC GAP | care buộc qua trial. E/T sai nếu mở đăng ký trực tiếp. | Giả định cho phép từ phone_captured sang enrolled, trial vẫn false. direct_enrollments = 1 trong ca thử. Chốt trên hẹn chỉ dùng đăng ký đã hẹn. | 0007, 0008, public/app.js, tests/remediation.mjs |
| m1 | OPTIONAL IMPROVEMENT | Đã có chênh tuyệt đối đúng SPEC. Chưa có % thay đổi. | delta_pct lấy tuần trước làm gốc, null khi mẫu 0. Đối chiếu delta và phần trăm trên PostgreSQL. | 0007, tests/native.mjs |
| m2 | FALSE POSITIVE | Không có cột tên thật. RLS đã lọc toàn bộ dòng Lead đối với Marketing, API từ chối danh sách. | PostgreSQL trả 0 Lead cho Marketing và 0 Lead ngoài HN1 cho Sale. Chưa kiểm chứng REST thật. Nếu bổ sung tên phải xét lại quyền. | 0001 giữ nguyên, SPEC.md, tests/native.mjs |
| m3 | CONFIRMED BUG | Kiểm tra mã thấy giới hạn theo ký tự và giải mã UTF-8 thay lỗi, lô có lỗi vẫn HTTP 200. | Mock kiểm UTF-8 BOM, byte lỗi → 400, 501 dòng → 400, 350.000 ký tự ba byte → 413, lô hỗn hợp → 207. | src/utils/input.js, src/routes/api.js, tests/http.test.mjs |
| m4 | FALSE POSITIVE | Có đúng tên SELF_AUDIT_REAL02.md, PERFORMANCE_AND_DATA_AUDIT.md và tests/e2e_security_and_cr.test.mjs trong workspace. Chưa đủ điều kiện tag 2–4. | Giữ milestone-1-spec tại d4cab87. Tên tệp đúng không đồng nghĩa nghiệm thu. Hai phép thử CR còn TODO. | Báo cáo tạm, tests/e2e_security_and_cr.test.mjs |

## Dữ liệu và phương pháp

Khởi tạo PostgreSQL riêng chỉ lắng nghe loopback, nạp fixture V1 một lần sau 0001–0005 rồi áp dụng 0006–0009 trên cùng DB. Không reset, DROP bảng hoặc seed lại bản này. Một DB riêng chỉ có schema cũ và vài sự kiện thử dùng để xác minh bổ sung. Không có quyền đối chiếu dữ liệu Production.

| Chỉ tiêu | Trước | Sau |
|---|---:|---:|
| Lead | 6.300 | 6.300 |
| Đăng ký | 1.517 | 1.517 |
| Giao dịch | 2.080 | 2.080 |
| Tổng VND có dấu | 7.528.000.000 | 7.528.000.000 |

- Hội thoại duy nhất 6.661 = 6.300 tạo + 316 gộp + 45 lỗi. 529 trích số là chỉ tiêu giao nhau. 540 chi phí riêng. Replay trước nâng cấp chưa có lịch sử. 57 khoản hoàn, 39 khác tháng trên fixture PGlite.
- ROAS dòng tiền toàn hệ thống 4.887.000.000 / 186.903.000 = 26,147 sau làm tròn. Đối chiếu tổng ads_net, spend, ads_leads, ads_phones và ads_enrolled theo campaign, branch, source với total. Chính sách chưa được khách hàng duyệt nằm trong SPEC.
- Fallback P0 chiến dịch 3 có 700 Lead và 11% lấy số. P1 HN1 lấy số 57,86%, chốt 2,99%, phản hồi 58,02 phút. P2 có 1.400 và 700 Inbox. Gemini thật chưa kiểm chứng.

## Nhật ký regression

| Lệnh hoặc phép thử | Kết quả quan sát |
|---|---|
| npm test | 11 đạt, 0 lỗi. Gồm thử PGlite riêng, Worker dùng upstream mô phỏng và ví dụ hợp đồng CR. |
| npm run test:native | PostgreSQL 17.12 Windows. Phiên thử m2_1798027608798 chạy regression trong transaction rollback, sau đó hai kết nối độc lập commit trên bản sao. pg_blocking_pids xác nhận chờ ở cả ingest và hoàn tiền. Bốn vai trò trả lần lượt 24, 11, 2, 15 nhóm. |
| node tests/ui.mjs | Chrome headless 390×844 và 1440×900, bốn vai trò với API giả lập. Các màn đã kiểm không tràn ngang, ảnh lỗi, console error, ô dưới 16px hoặc nút dưới 40px. |
| TypeScript 5.9.3, tham số như npm run typecheck | Kiểm tra JS từ hai entrypoint không có chẩn đoán. |
| npm run build và node scripts/check.mjs | esbuild 0.28.2 tạo hai bundle JS cục bộ trong .local/build. Tệp nguồn dài nhất 139 dòng. Bảng đầy đủ trong SELF_AUDIT_REAL02.md. |
| node --test tests/e2e_security_and_cr.test.mjs | BLOCKED tại kiểm tra cấu hình sandbox, một lỗi điều kiện đầu vào, hai TODO. Chưa thử Worker thật, JWT Supabase thật, Telegram thật hoặc Cron triển khai. |

Để chạy lại native cần PostgreSQL thử riêng tại 127.0.0.1 cổng 55483, role qa có quyền tạo bản sao, QA_PASSWORD trong môi trường, database postgres là fixture V1 đã nâng cấp và không có kết nối khác. Không trỏ tới dữ liệu thật. Test dùng auth.uid() mô phỏng qua app.uid. Mỗi lần tạo một bản sao để tránh thay đổi fixture gốc.

## Phạm vi còn mở

Không triển khai hay gắn tag M2. Còn thiếu cấu hình sandbox Supabase, bốn tài khoản thật, Worker URL và bằng chứng từ bot/nhóm Telegram được phép. M3 cần V1 được nghiệm thu trước khi backfill, đo hiệu năng và áp dụng CR. M4 chờ các cổng Production, báo cáo cuối và video. Không dùng kết quả local thay kiểm định Production.

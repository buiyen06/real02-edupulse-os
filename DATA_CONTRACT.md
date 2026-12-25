# Hợp đồng dữ liệu V1

Phạm vi bắt buộc theo PDF gồm hai đầu ingest, phân loại, hai cửa sổ chống trùng, tiền nhiều đợt, phân quyền, RPC tính số, Outbox. Tên trường, quy tắc biên, mẫu số và chính sách vận hành sau là quyết định kỹ thuật có thể kiểm chứng.

## ERD logic

```mermaid
erDiagram
 branches ||--o{ sales : employs
 branches ||--o{ campaigns : runs
 campaigns ||--o{ spend : costs
 branches ||--o{ profiles : scopes
 sales o|--o| profiles : login
 sales o|--o{ leads : handles
 campaigns o|--o{ leads : attracts
 leads o|--o{ receipts : merges
 receipts ||--o| ingestion_dead_letters : rejects
 leads ||--o| enrollments : wins
 enrollments ||--o{ payments : collects
 posts ||--o{ publishing_outbox : schedules
 branches ||--o{ publishing_outbox : page
```

- branches PK mã HN/HCM/DN. sales, campaigns PK mã, FK branch. profiles PK uuid FK auth.users, role enum logic, manager bắt buộc branch, sales bắt buộc Sale duy nhất. FK ghép đảm bảo cùng cơ sở.
- leads PK tự sinh, branch FK, campaign và assignee nullable, phone chuẩn hoặc null, thời điểm, nguồn, tuyến, trạng thái, mốc hẹn, phản hồi phút không âm và ghi chú. Index phone/time và sender/time. receipts PK event_id, cờ bóc, gộp, FK Lead nullable. ingestion_dead_letters PK FK event_id lưu mã lỗi, không lưu chat.
- spend PK campaign_id + ngày VN, VND nguyên không âm. enrollments PK mã, Lead unique FK. payments PK mã giao dịch, FK đơn, signed VND khác 0, timestamptz. audit_log PK tự sinh, actor, thao tác, lúc ghi, không chép PII. Chặn update/delete tiền và log, không cấp truncate.
- posts PK tự sinh, body, tuyến, audit JSON, trạng thái. publishing_outbox PK post + branch, due_at, published_at, mã giả và hai điểm tương tác. telegram_outbox PK khóa gửi, payload đã chốt, attempts, lease, state.
- Bật RLS mọi bảng, thu hồi mặc định. SELECT Lead theo hồ sơ cùng cơ sở hoặc assignee, đơn và tiền cho quản lý đúng cơ sở, nội dung CEO/Marketing. Các bảng nội bộ chỉ qua RPC. SECURITY DEFINER khóa search_path, kiểm auth.uid() và quyền từng hàm, không cấp anon. Service key chỉ dùng phía máy chủ cho ingest/Cron và cấp dữ liệu thử.

## Giao tiếp và giao dịch

POST /api/login JSON email,password. POST /api/logout. GET /api/dashboard trả fact_snapshot theo hồ sơ. GET /api/leads, /api/payments, /api/posts giới hạn như SPEC. POST /api/lead cập nhật trạng thái và ghi chú. POST /api/analyze, /api/digest và /api/settings cho CEO. POST /api/posts, /api/audit, /api/approve, /api/schedule cho vòng đời bài. JSON, lỗi 400 cấu trúc, 401 thiếu phiên, 403 trái quyền, 409 xung đột. Mỗi RPC ghi và audit cùng transaction, khóa dòng khi đổi trạng thái.

POST /api/ingest/conversations với Bearer nội bộ, JSON mảng event_id, branch, sender, at ISO có múi giờ, text, tùy chọn phone, assignee_id, ad_id, campaign_id, topic, minutes. POST /api/ingest/ad-spend cùng khóa, JSON mảng hoặc CSV header campaign_id,day,amount. Lặp cùng khóa giữ lần đầu. Kiểm khóa trước ghi, serialize chống hai tác vụ tạo Lead trùng. Dòng sai nghiệp vụ cách ly riêng, lỗi hạ tầng rollback cả lô. Không ghi log khóa hoặc nội dung thô.

1. Tìm ứng viên độc lập bằng (?<![0-9])(?:0|\+?84)[ ().-]*[35789](?:[ ().-]*[0-9]){8}(?![0-9]). Bỏ dấu, đổi 84 thành 0, lấy số đầu, dùng clean_phone cho cả hai nguồn, ưu tiên ứng viên đầu trong phone. Ví dụ PDF chứa tuổi 8, Quận 3, 090 123.4567 và +84-901-234-567 cho đúng một 0901234567. Không thấy số vẫn là Lead. Chỉ đếm bóc khi lấy từ text.
2. Có ad_id hoặc campaign_id không rỗng là Ads, thiếu cả hai Organic. Ads chỉ có ad_id giữ nhóm chưa rõ chiến dịch. Sai FK cơ sở hoặc chiến dịch, thời gian lỗi, thiếu khóa, Sale sai cơ sở vào dead letter. Thiếu assignee giữ null cho quản lý, không đưa vào KPI cá nhân.
3. Cùng sender trong một cơ sở trong 24h nếu số không mâu thuẫn, hoặc cùng số xuyên Fanpage trong 7 ngày. So thời gian sự kiện với Lead gốc, lấy gần nhất, ưu tiên điện thoại. Bao gồm biên, vượt 1 giây tạo mới nếu không khớp quy tắc khác. Chọn first-touch theo (at, event_id) sớm nhất trong cùng cơ sở khi Lead còn new hoặc phone_captured, chưa có nhật ký care và chưa đăng ký. Sau đó khóa nguồn. Không đổi assignee hay cơ sở khi gộp. Sự kiện khác cơ sở chỉ ghi bằng chứng, không mở quyền PII. Replay không tăng received. Panel tách channel conversations và ad-spend. received = created + merged + errors. attempts = received + replayed. extracted là tập con có thể giao với merged. Khóa lỗi cũ không rõ kênh vào legacy_receipts. Không suy diễn số replay trước migration.
4. Một đơn một lần chốt. Thu 3 triệu và 2 triệu tháng 1, hoàn 1 triệu tháng 2 → tháng 1 +5, tháng 2 −1, toàn kỳ +4 triệu, một học viên. Không sửa giao dịch gốc. CR sau V1 tính từ lần lấy số đến chốt, phần lẻ VND giao người chốt.

## AI và lịch

RPC fact_snapshot trả nhóm branch, source, campaign, sale, topic, tháng, chất lượng và so tuần. Không gồm danh tính khách. Gemini JSON chỉ được chọn mã phát hiện và hành động hợp lệ. Từ chối kết quả ngoài tập kiểm chứng, dựng toàn bộ số từ snapshot. Thiếu key, quá hạn, quota hoặc JSON sai dùng cùng luật SQL và mẫu cố định. P0 Ads yếu, P1 chốt thấp kèm phản hồi chậm, P2 cơ hội nội dung. Nguyên nhân là giả thuyết cần thử.

Playbook giả định cho phụ huynh và học viên, ưu tiên “lộ trình”, “học thử”, tránh “đỉnh cao”, “cam kết 100%”, CTA nhắn tin hoặc đăng ký, độ dài 80–800 ký tự. Mỗi tiêu chí 25 điểm. Draft → Audited → Approved chỉ CEO duyệt → Scheduled ba dòng nguyên tử, cộng ngẫu nhiên 15..60 phút liên tiếp → Published khi đủ ba. Cron khóa việc đến hạn, ghi mã giả duy nhất, cập nhật mốc từ published_at đúng một lần.

Digest giả định 20h VN, khóa theo ngày hoặc UUID gửi tay. Claim nguyên tử pending → sending có hạn. Thành công lưu message_id, 429 hẹn lại có giới hạn, lỗi vĩnh viễn failed. Timeout, kết quả không rõ hoặc crash hết lease → uncertain chờ đối soát, không tự gửi lại vì Telegram không bảo đảm exactly once.

## Bổ sung M2 từ migration 0006–0009

- POST /api/refresh xoay cookie __Host-edu theo hạn JWT và __Host-refresh tối đa 7 ngày. Cả hai HttpOnly, Secure, SameSite=Lax, Path=/. Khi gặp 401 chỉ thử làm mới một lần. Logout xóa cả hai ngay cả khi chưa xác nhận thu hồi máy chủ. Access JWT đã phát hành có thể còn hiệu lực tới hạn.
- Dữ liệu UTF-8, chấp nhận BOM, tối đa 1.000.000 byte và 1–500 dòng mỗi lô. CSV giới hạn ba trường đơn giản, không hỗ trợ xuống dòng trong ô. Trả 200 nếu không lỗi dòng, 207 khi có dòng cách ly, 413 quá byte, 400 sai cấu trúc. Chỉ gửi lại lỗi đã sửa với khóa mới.
- GET /api/orders và POST /api/payment {tx, order_id, vnd} cho CEO và quản lý đúng cơ sở. tx gồm 1–100 chữ ASCII, số, gạch ngang hoặc gạch dưới. VND nguyên khác 0, âm là hoàn. RPC record_payment khóa đơn, tổng ròng không âm, trùng cùng nội dung trả replayed, khác nội dung xung đột. Sổ theo giờ máy chủ. Không sửa/xóa đơn, tiền và log.
- capture_history lưu lead_id, phone_captured_at theo thời điểm sự kiện hoặc lúc Sale nhập, sale và evidence. Dòng cũ dùng captured_at, sale để null và evidence legacy-unverified. Với hội thoại mới, captured_by là Sale được khai báo khi sự kiện có số, chưa chứng minh quyền hưởng hoa hồng. Những lần chạm lặp được lưu riêng. Không cấp SELECT lịch sử cho client.
- fact_snapshot gồm from, date, metrics và cash. ads_leads, ads_phones, ads_enrolled là mẫu số cho CPL, CPP, CPE. ads_net và spend là tử và mẫu ROAS. Tiền không hiện cho Sale. delta là tuần hiện tại trừ tuần trước, delta_pct lấy tuần trước làm gốc.
- POST /api/revise đưa Draft hoặc Audited về Draft, xóa kết quả cũ. GET /api/outbox trả tối đa 100 trạng thái cho CEO, ưu tiên uncertain. POST /api/reconcile nhận job và message_id đã kiểm chứng để chuyển sent, hoặc confirmed_absent=true để chốt failed. Không tự phát lại. workflow dùng auth.uid(). operate chỉ cho luồng tin cậy gồm kết quả kiểm định và bản tin do Worker tạo.

## Bổ sung M3 từ migration 0010–0011 (CR-01 & CR-02)

- Migration `0010_cr01_attribution.sql` bổ sung tăng tiến trên `enrollments`: `lead_owner_id`, `closing_sale_id`, `closing_branch`, `phone_captured_at`, `split_applied` và backfill toàn bộ đơn cũ không mất dữ liệu (giữ nguyên số đơn và tổng thực thu).
- RPC `close_enrollment(order_id, lid, closer_id, closed_at)` (qua `POST /api/enroll`) hỗ trợ chốt đơn liên cơ sở (VD: `HN → HCM`) mà không thay đổi quyền PII của `leads.branch`. Cửa sổ 14 ngày (`336 giờ` bao gồm biên): khác Sale và trong `[phone_captured_at, phone_captured_at + 336h]` chia `40%` (`trunc(net * 0.4)`) cho `lead_owner_id` và phần còn lại (`net - owner_share`) cho `closing_sale_id` vào cột `split_credit`; cùng Sale, quá 1 giây hoặc thiếu `lead_owner_id` ghi nhận `100%` vào `self_closed`.
- Migration `0011_cr02_perf.sql` bổ sung 9 Composite & Partial Indexes trên `payments`, `leads`, `enrollments`, `spend`, `capture_history` và tối ưu đẩy lọc thời gian trong `fact_snapshot()` đảm bảo hash kết quả trước và sau trùng khớp 100%.

## Kiểm thử độc lập

Node.js 26 và Chrome. Cài npm install, chạy npm test và npm run ui. PGlite trong bộ nhớ chỉ phục vụ kiểm thử V1 tự động. Không trỏ kiểm thử local vào dữ liệu đã triển khai. BROWSER_CHANNEL cho phép chọn trình duyệt khác được Playwright hỗ trợ.

## Triển khai V1 trên môi trường được cấp riêng

1. Kiểm tra tài khoản, project ref và gói miễn phí. Chạy tuần tự các file supabase/migrations/0001 đến 0016 đúng một lần trên Supabase EduPulse mới. Chỉ chạy các migration chưa áp dụng theo thứ tự, không seed lại. Các script cục bộ yêu cầu SUPABASE_URL khớp EDUPULSE_SANDBOX_REF. SERVICE_KEY là Supabase service_role JWT, ANON_KEY là anon JWT. Không đưa khóa vào public hoặc Git.
2. Qua biến môi trường riêng, khai báo CEO_EMAIL, CEO_PASSWORD và các cặp tương ứng BRANCH_MANAGER, SALES, MARKETING. Chỉ dùng email sandbox, mật khẩu ngẫu nhiên khác nhau từ 16 ký tự. Chạy node scripts/provision_sandbox.mjs rồi node scripts/seed_realistic_data.mjs một lần cho V1. Kiểm tra số liệu RPC trước khi nghiệm thu. Không chạy lại seed để nâng cấp.
3. Trong tài khoản Cloudflare được phép, dùng Wrangler cho Worker edupulse-os theo wrangler.toml. Thiết lập secrets SUPABASE_URL, ANON_KEY, SERVICE_KEY, INGEST_KEY ngẫu nhiên ít nhất 24 ký tự. Tùy chọn GEMINI_KEY và GEMINI_MODEL thuộc Free Tier. Chỉ đặt TELEGRAM_TOKEN và TEST_CHAT_ID cho bot và nhóm thử đã được phép. Không đưa email, mật khẩu hay service key vào mã trình duyệt. npx wrangler deploy chỉ áp dụng khi đã xác nhận đúng tài khoản và Worker riêng.
4. Cron mỗi phút kiểm lịch mô phỏng và Outbox. Telegram mặc định tắt, CEO bật sau khi xác minh nhóm. Bản tin ngày bắt đầu từ 20 giờ Việt Nam. Nếu trạng thái uncertain, kiểm tra nhóm theo thời gian và nội dung trước khi quyết định gửi lại. Không có tích hợp đăng thật lên Meta.
5. Đặt WORKER_URL là origin HTTPS workers.dev vừa triển khai, không có dấu gạch cuối. Với biến sandbox và bốn cặp đăng nhập ở bước 2, chạy node --test tests/e2e_security_and_cr.test.mjs. Script không gửi Telegram. Xác minh riêng bằng nút CEO và Cron, lưu bằng chứng đã che thông tin cá nhân. Đo riêng ba API bằng node scripts/measure_reports.mjs.

## Quy tắc hiện hành từ 0013–0016

- Tra lịch sử lấy số theo SĐT chuẩn trên tất cả Lead trong 336 giờ, độc lập cửa sổ gộp 168 giờ. Không suy đoán chủ từ Sale hiện tại khi thiếu bằng chứng. Đơn mới yêu cầu chốt sau hoặc đúng thời điểm tạo và lấy số, không quá giờ máy chủ. Chỉ CEO chốt liên cơ sở, không chuyển PII. Cả care và close_enrollment dùng chung kiểm tra.
- Đọc đơn và ghi tiền theo closing_branch. ROAS theo cơ sở khai thác Ads, kế toán theo cơ sở chốt. Phần người khai thác trong kỳ bằng trunc(0,4 × ròng lũy kế cuối kỳ) trừ trunc(0,4 × ròng trước kỳ). Người chốt nhận phần còn lại. Có dòng cho cả Sale không có Lead trong cohort.
- executive_report chỉ cho CEO, section thuộc branch, sale, cash. Đối chiếu cùng ngày với fact_snapshot. Không áp dụng lại migration trên dữ liệu thật để benchmark.
- Telegram lưu queued_at, scheduled_at từ sự kiện Cron và confirmed_at khi xác nhận gửi thành công. Các mốc chưa có bằng chứng để null, không suy diễn từ available.

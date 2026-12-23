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

1. Tìm ứng viên độc lập bằng (?<![0-9])(?:0|\+?84)[ .-]*[35789](?:[ .-]*[0-9]){8}(?![0-9]). Bỏ dấu, đổi 84 thành 0, lấy số đầu, ưu tiên trường phone hợp lệ. Ví dụ PDF chứa tuổi 8, Quận 3, 090 123.4567 và +84-901-234-567 cho đúng một 0901234567. Không thấy số vẫn là Lead. Chỉ đếm bóc khi lấy từ text.
2. Có ad_id hoặc campaign_id không rỗng là Ads, thiếu cả hai Organic. Ads chỉ có ad_id giữ nhóm chưa rõ chiến dịch. Sai FK cơ sở hoặc chiến dịch, thời gian lỗi, thiếu khóa, Sale sai cơ sở vào dead letter. Thiếu assignee giữ null cho quản lý, không đưa vào KPI cá nhân.
3. Cùng sender trong một cơ sở trong 24h nếu số không mâu thuẫn, hoặc cùng số xuyên Fanpage trong 7 ngày. So thời gian sự kiện với Lead gốc, lấy gần nhất, ưu tiên điện thoại. Bao gồm biên, vượt 1 giây tạo mới nếu không khớp quy tắc khác. Giữ nguồn và chủ lần nhận đầu, bổ sung số thiếu, không mở quyền cơ sở thứ hai. Replay event_id không tăng tổng. Panel đếm receipts, bóc, gộp, lỗi riêng.
4. Một đơn một lần chốt. Thu 3 triệu và 2 triệu tháng 1, hoàn 1 triệu tháng 2 → tháng 1 +5, tháng 2 −1, toàn kỳ +4 triệu, một học viên. Không sửa giao dịch gốc. CR sau V1 tính từ lần lấy số đến chốt, phần lẻ VND giao người chốt.

## AI và lịch

RPC fact_snapshot trả nhóm branch, source, campaign, sale, topic, tháng, chất lượng và so tuần. Không gồm danh tính khách. Gemini JSON chỉ được chọn mã phát hiện và hành động hợp lệ. Từ chối kết quả ngoài tập kiểm chứng, dựng toàn bộ số từ snapshot. Thiếu key, quá hạn, quota hoặc JSON sai dùng cùng luật SQL và mẫu cố định. P0 Ads yếu, P1 chốt thấp kèm phản hồi chậm, P2 cơ hội nội dung. Nguyên nhân là giả thuyết cần thử.

Playbook giả định cho phụ huynh và học viên, ưu tiên “lộ trình”, “học thử”, tránh “đỉnh cao”, “cam kết 100%”, CTA nhắn tin hoặc đăng ký, độ dài 80–800 ký tự. Mỗi tiêu chí 25 điểm. Draft → Audited → Approved chỉ CEO duyệt → Scheduled ba dòng nguyên tử, cộng ngẫu nhiên 15..60 phút liên tiếp → Published khi đủ ba. Cron khóa việc đến hạn, ghi mã giả duy nhất, cập nhật mốc từ published_at đúng một lần.

Digest giả định 20h VN, khóa theo ngày hoặc UUID gửi tay. Claim nguyên tử pending → sending có hạn. Thành công lưu message_id, 429 hẹn lại có giới hạn, lỗi vĩnh viễn failed. Timeout, kết quả không rõ hoặc crash hết lease → uncertain chờ đối soát, không tự gửi lại vì Telegram không bảo đảm exactly once.

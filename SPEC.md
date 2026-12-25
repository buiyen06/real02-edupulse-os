# EduPulse OS · Đặc tả V1

Nguồn chính là PDF Dự án thực chiến #02 (Capstone 4–5 ngày), mục 1–3, cùng chỉ dẫn triển khai trong phiên. Mục 1 PDF là nhu cầu đã phỏng vấn. Mục 2–3 là tiêu chí Mentor, gồm cả CR giả lập sau V1. Các ngưỡng vận hành và lựa chọn triển khai ngoài đó dưới đây là giả định kỹ thuật.

## Bài toán đã xác nhận

1. Hội thoại và sổ học phí tách rời khiến CEO không biết Ads nào sinh học viên, ai chậm phản hồi. Nối nguồn đầu tiên qua Lead tới đăng ký và dòng tiền, đối chiếu theo cơ sở và Sale.
2. Số nằm giữa câu, liên hệ lặp đa trang, thiếu người nhận, đóng nhiều đợt và hoàn sau tháng làm sai cả phễu lẫn doanh thu. Đo riêng số dòng nhận, bóc được, gộp, cách ly và tiền theo ngày phát sinh.
3. Bài thiếu CTA và đăng đồng phút làm giảm tương tác. Chấm từng câu theo Playbook, duyệt rồi giãn lịch, xếp hạng sau 24 và 72 giờ.
4. Dữ liệu liên cơ sở và thông tin phụ huynh dễ lộ. Thu hẹp ở PostgreSQL trước khi trả về Worker, thử lại cả REST trực tiếp.

## Luồng và ma trận quyền V1

Đăng nhập qua Worker → Supabase Auth → cookie HttpOnly Secure SameSite=Lax. Worker kiểm Origin và header CSRF cho thay đổi, chuyển JWT theo từng request. DB tra auth.uid(), bỏ qua role do trình duyệt khai. Đăng xuất xóa cookie và thu hồi phiên Auth. Mặc định từ chối.

|Vai trò|Dòng và cột đọc|Thao tác theo thứ tự|Cấm|
|---|---|---|---|
|ceo|HN, HCM, DN, toàn phễu, học viên, Sale, chi phí, thu và hoàn|ghi thu và hoàn → kiểm chất lượng → so nguồn và Sale → chạy chẩn đoán → cấu hình bật gửi và gửi ngay → duyệt và hẹn bài|xóa giao dịch, lịch sử|
|branch_manager|chỉ cơ sở trong hồ sơ, kể cả học viên, tiền, chi phí, từng Sale|đối chiếu phễu → tìm Sale yếu → kiểm đăng ký và tiền từng tháng, ghi thu và hoàn trong cơ sở|dữ liệu cơ sở khác, cấu hình toàn hệ thống|
|sales|chỉ Lead có assignee_id của mình và KPI cá nhân, gồm SĐT, trạng thái, ghi chú|mở danh sách → ghi chú → new → phone_captured → trial_booked → enrolled hoặc lost|Lead khác, chi phí, tổng thu cơ sở|
|marketing|tổng ẩn danh theo nguồn, chiến dịch, tuyến bài và nội dung|so nguồn → soạn → kiểm định → chờ CEO duyệt → chọn lịch ba trang → xem xếp hạng|tên, điện thoại, ghi chú, thu chi tiết, tự duyệt|

## Quy ước tính (giả định kỹ thuật)

90 ngày lịch Việt Nam tính cả hôm nay. Cohort theo ngày Lead đầu tiên, nhóm theo cơ sở, nguồn, chiến dịch hoặc Sale. L là số Lead duy nhất, P có điện thoại hợp lệ, T từng đặt lịch, E đã đăng ký, kể cả hoàn sau đó. Đếm mốc đã đạt dù đã lost. Tỷ lệ phần trăm lần lượt 100P/L, 100T/P, 100 × số đăng ký đã từng hẹn/T, thêm 100E/P và 100E/L. Phản hồi là trung bình phút phản hồi đầu có dữ liệu. So 7 ngày gần nhất với 7 ngày liền trước, chênh tuyệt đối và 100 × chênh lệch/tuần trước, trả null nếu tuần trước bằng 0.
 
Cùng kỳ, cơ sở và nguồn Ads có chi S, CPL=S/L, Cost per Phone=S/P, Cost per Enrollment=S/E, ROAS dòng tiền = (thu Ads trong kỳ − độ lớn khoản hoàn Ads trong kỳ)/S. Không lấy Organic làm mẫu số. Mẫu số 0 hoặc chi phí không xác định trả null. Tiền theo ngày giao dịch độc lập cohort. Hiển thị thu dương, hoàn là độ lớn, thực thu bằng thu trừ hoàn. Ví dụ 2 triệu chi, 100/50/25/10 và 6 triệu ròng cho CPL 20.000, CPP 40.000, CPE 200.000, ROAS 3.

## Kiến trúc và tiêu chí nghiệm thu

Worker và assets cùng origin, Cron theo UTC, Supabase Free riêng. Chỉ dùng dữ liệu mô phỏng. Gemini Free tùy chọn, không gửi PII. Không gọi Meta. Hợp đồng chi tiết trong DATA_CONTRACT.md.

|Cổng|Phép thử và kết quả yêu cầu|
|---|---|
|M1|hai tài liệu trước mã ứng dụng, lịch sử từng mốc riêng|
|M2 ingest|3 cơ sở × 3 Sale, 6 chiến dịch, 90 ngày, ≥5000 hội thoại và ≥5000 Lead sau gộp, khoảng 15% bẩn, ≥1200 đăng ký, ≥30 hoàn, có khác tháng. Gửi lại đồng thời cùng khóa chỉ có một hiệu ứng|
|M2 quyền|4 Auth thật. HCM hỏi HN/DN, Sale HN hỏi người khác và chi Ads, Marketing hỏi SĐT và tiền chi tiết đều 403 hoặc 0 dòng ở API và REST. CEO đủ ba cơ sở, không xóa được tiền hay log|
|M2 AI|SQL đối chiếu 100% số Dashboard và ba ý tóm tắt. Phát hiện ≥2/3 gồm Ads 3 HCM dưới 15%, một Sale HN trên 45% nhưng dưới 8% chốt/P và trên 45 phút, Inbox lộ trình gấp đôi trực diện. Thử thiếu key, 429, timeout, số giả|
|M2 nội dung|4 điểm thành phần, lỗi theo câu và bản sửa. Bỏ bước duyệt bị chặn, đúng 3 lịch cách nhau 15–60 phút, Cron lặp không đăng đôi, có hai mốc tương tác|
|M2 digest|gửi ngay và cuối ngày vào nhóm thử được phép, kiểm 429, timeout, crash trước/sau gửi và uncertain|
|M3 sau V1 có dữ liệu|migration tăng tiến, giữ nguyên số đơn và tổng tiền. Cùng người 100%, khác người ngày 6 và đúng 14 ngày 40/60, quá 1 giây 0/100. So hai cột Tự chốt và Đồng khai thác, cả ca HN → HCM. Đo EXPLAIN (ANALYZE, BUFFERS) và p50/p95 20 API mỗi phía cho phễu cơ sở 90 ngày, 9 Sale, dòng tiền tháng, cùng dữ liệu, không reset|
|M4|chạy lại trên Production sandbox, xác thực Telegram thật. 390×844 và 1440×900 không tràn ngang, ảnh lỗi hay lỗi console, ô nhập ≥16px, nút ≥40px, link phụ ≥32px. Mỗi file ≤450 dòng, trần 500. Báo cáo, bốn tag, tài khoản chuyển riêng, video thật 4–6 phút đủ năm luồng|

## Quyết định V1 còn chờ xác nhận của khách hàng

- Chấp nhận đăng ký trực tiếp sau khi có SĐT. Không tự tạo hẹn. E gồm mọi đăng ký và direct_enrollments là phần chưa từng hẹn. Tỷ lệ chốt trên hẹn chỉ tính người từng có hẹn. Chưa mở đăng ký vô danh.
- CEO và quản lý cơ sở được ghi thu, hoàn bằng mã giao dịch duy nhất. Sale chỉ ghi nhận đăng ký. Marketing xem chi phí và thực thu Ads tổng hợp, không xem sổ hay định danh. Chưa thu thập tên thật. Ghi chú là PII.
- Bảng cohort lấy Lead có lần chạm đầu trong kỳ, đếm các mốc đã đạt. ROAS là chỉ số dòng tiền theo ngày giao dịch, có thể âm. Không suy ra lợi nhuận hay ROAS cohort. Chi dương không có thu trả 0, chi bằng 0 hoặc không rõ trả null. Ads chưa gắn chiến dịch không tự phân bổ chi phí. Tổng theo chiến dịch gồm UNATTRIBUTED_ADS. Đối chiếu bằng cộng tử và mẫu riêng.
- Taxonomy Organic gồm Lộ trình thực tế, Trực diện, Khác. P0 cần chi dương và tỷ lệ lấy số dưới 15%. P1 cần lấy số trên 45%, chốt trên số dưới 8% và phản hồi trên 45 phút. P2 cần hai tuyến xác định với chênh lệch ít nhất hai lần. Phân tích dùng tỷ lệ SQL đã làm tròn. Gemini chỉ được chọn A hoặc B cho mỗi cảnh báo.
- Chặn trùng phút trên cùng Fanpage. Khi có xung đột hủy cả yêu cầu lên lịch. CEO đối soát uncertain bằng mã tin đã xác minh hoặc xác nhận không có tin. Không tự gửi lại khi chưa rõ kết quả.

## CR-01 sau kiểm định 25/12/2026

Cơ sở sở hữu PII và người đang chăm sóc không tự thay đổi theo lần chốt. Doanh thu kế toán vào cơ sở chốt, credit là báo cáo riêng, không cộng thêm vào tiền thực thu. Chọn lần khai thác hợp lệ sớm nhất có bằng chứng trong [thời điểm chốt − 336 giờ, thời điểm chốt]. Khác người chia 40/60, cùng người, thiếu chủ hoặc quá hạn thì 100% cho người chốt. Không suy diễn chủ từ assignee hiện tại. Thiếu người chốt cần đối soát riêng. Tính 40% trên số ròng lũy kế từng đơn, bỏ phần lẻ về 0, người chốt nhận phần còn lại. Mỗi giao dịch lấy chênh lệch số lũy kế trước và sau, hoàn đảo theo cùng tỷ lệ. Chỉ CEO được xác nhận chốt liên cơ sở. Quản lý chỉ chốt trong cơ sở mình, Sale chỉ chốt Lead được giao cho chính mình. Chỉ CEO được khai ngày chốt lịch sử hợp lệ.

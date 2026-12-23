# EduPulse OS

Ứng dụng Cloudflare Worker và Supabase riêng cho sandbox EduPulse Academy. Phạm vi và tiêu chí nằm trong [SPEC](SPEC.md) và [hợp đồng](DATA_CONTRACT.md). Trạng thái trong [SUBMISSION](SUBMISSION.md).

## Kiểm thử độc lập

Node.js 26 và Chrome. Cài npm install, chạy npm test và npm run ui. PGlite trong bộ nhớ chỉ phục vụ kiểm thử V1 tự động. Không trỏ kiểm thử local vào dữ liệu đã triển khai. BROWSER_CHANNEL cho phép chọn trình duyệt khác được Playwright hỗ trợ.

## Triển khai V1 trên môi trường được cấp riêng

1. Kiểm tra tài khoản, project ref và gói miễn phí. Chạy tuần tự các file supabase/migrations/0001 đến 0009 đúng một lần trên Supabase EduPulse mới. Với cơ sở đã áp dụng 0001–0005 chỉ chạy 0006–0009, không seed lại. Các script cục bộ yêu cầu SUPABASE_URL khớp EDUPULSE_SANDBOX_REF. SERVICE_KEY là Supabase service_role JWT, ANON_KEY là anon JWT. Không đưa khóa vào public hoặc Git.
2. Qua biến môi trường riêng, khai báo CEO_EMAIL, CEO_PASSWORD và các cặp tương ứng BRANCH_MANAGER, SALES, MARKETING. Chỉ dùng email sandbox, mật khẩu ngẫu nhiên khác nhau từ 16 ký tự. Chạy node scripts/provision_sandbox.mjs rồi node scripts/seed_realistic_data.mjs một lần cho V1. Kiểm tra số liệu RPC trước khi nghiệm thu. Không chạy lại seed để nâng cấp.
3. Trong tài khoản Cloudflare được phép, dùng Wrangler cho Worker real02-edupulse-os theo wrangler.toml. Thiết lập secrets SUPABASE_URL, ANON_KEY, SERVICE_KEY, INGEST_KEY ngẫu nhiên ít nhất 24 ký tự. Tùy chọn GEMINI_KEY và GEMINI_MODEL thuộc Free Tier. Chỉ đặt TELEGRAM_TOKEN và TEST_CHAT_ID cho bot và nhóm thử đã được phép. Không đưa email, mật khẩu hay service key vào mã trình duyệt. npx wrangler deploy chỉ áp dụng khi đã xác nhận đúng tài khoản và Worker riêng.
4. Cron mỗi phút kiểm lịch mô phỏng và Outbox. Telegram mặc định tắt, CEO bật sau khi xác minh nhóm. Bản tin ngày bắt đầu từ 20 giờ Việt Nam. Nếu trạng thái uncertain, kiểm tra nhóm theo thời gian và nội dung trước khi quyết định gửi lại. Không có tích hợp đăng thật lên Meta.
5. Đặt WORKER_URL là origin HTTPS workers.dev vừa triển khai, không có dấu gạch cuối. Với biến sandbox và bốn cặp đăng nhập ở bước 2, chạy node --test tests/e2e_security_and_cr.test.mjs. Script không gửi Telegram. Xác minh riêng bằng nút CEO và Cron, lưu bằng chứng đã che thông tin cá nhân. Hai bài CR chỉ hoàn thiện sau khi V1 đã nghiệm thu.

## Nhập liệu

POST /api/ingest/conversations nhận JSON array, /api/ingest/ad-spend nhận JSON array hoặc text/csv ba cột campaign_id,day,amount. Dùng Authorization Bearer INGEST_KEY từ hệ thống nội bộ. Tối đa 500 dòng mỗi lần. Dữ liệu ví dụ có thể lấy từ generate() của scripts/seed_realistic_data.mjs mà không ghi DB. Không dùng tên hoặc thông tin liên hệ làm topic, sender, id hay nội dung bài. Chỉ dùng mã giả lập.

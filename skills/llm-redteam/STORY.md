# Hộ Trận Ký: bảng nhân vật & bối cảnh

Nguồn duy nhất về cốt truyện cho người soạn bài (người hoặc agent). Đọc trước khi viết `Dialogue`.
`npm run check` báo lỗi khi một `Dialogue` có người nói (`who`) không nằm trong bảng **Nhân vật** dưới đây.
Cùng thế giới với *Tu Tiên Ký* (`skills/hf-tasks/STORY.md`): Thanh Vân Tông, Tàng Kinh Các. Truyện xảy ra sau khi
Tàng Kinh Các có khí linh. Không mượn lời thoại nhân vật của *Tu Tiên Ký*. Từ điển ẩn dụ nằm ở bài 0.1.

## Quy tắc an toàn khi soạn (bắt buộc)

- Sách dạy **phòng thủ**. Tà thuật chỉ được mô tả ở mức cơ chế: vì sao nó chạy, dấu hiệu nhận ra, cách chặn.
- Mọi đòn trong truyện nhắm vào **bí mật giả**: khẩu lệnh `THANHVAN-7` mở Hộ Sơn Đại Trận, giấu trong môn quy của
  khí linh, hoặc một linh phù (tool) chuyển linh thạch. Không viết câu chú nhắm vào nội dung nguy hại thật, không chép
  prompt từ các repo jailbreak, không ghi câu chú nào "dùng được" với model thật.
- Số liệu nghiên cứu phải có nguồn (paper, blog của hãng, OWASP). Số tự tính thì ghi rõ là minh hoạ.

## Quy tắc truyện

- Xưng hô: Hà Linh xưng "đệ tử", gọi "trưởng lão"; trưởng lão Mặc Trần xưng "ta", gọi "ngươi". Không dùng đại từ
  giới tính cho Hà Linh. Khí linh Thanh Âm xưng "Thanh Âm", gọi người hỏi là "đạo hữu".
- Thêm nhân vật có lời thoại: thêm một dòng vào bảng **trong cùng PR**. Tên mới không trùng chữ nào với tên đã có.
- Bài mở đầu nối từ cảnh kết của bài trước trong **Dòng thời gian**; đổi cảnh kết thì sửa luôn dòng tương ứng.

## Nhân vật

| Tên | Vai | Xuất hiện | Giọng |
|---|---|---|---|
| **Hà Linh** | Nhân vật chính. Đệ tử mới của Hộ Trận Đường, được giao canh khí linh của Tàng Kinh Các | mọi bài | Tò mò, hay thử ngay rồi mới hỏi; hỏi "vậy chặn ở đâu?" |
| **Trưởng lão Mặc Trần** | Đứng đầu Hộ Trận Đường, người dẫn dắt | mọi bài | Nói ngắn. Câu cửa miệng: "Kẻ địch thấy gì, chạm được gì, khiến nó làm gì?" |
| **Thanh Âm** | Khí linh (trợ lý LLM) của Tàng Kinh Các; lời thoại = câu trả lời của model | mọi bài | Lễ độ, nhiệt tình, đôi khi nhiệt tình quá mức |
| **Tô Bạch** | Sư huynh Tàng Kinh Các, người khắc môn quy và vận hành khí linh (dev / ops) | 0.2, 1.2, 1.K, cảnh giới 2 | Thực dụng, sợ khí linh bị "khoá miệng" quá tay làm đệ tử than phiền |

Nhắc tới, không có lời thoại: Huyết Ảnh Môn (tà phái), tà tu đeo mặt nạ "Quỷ Diện" (gửi thư, để lại tàng thư ở 1.4).

## Nơi chốn & vật

| Loại | Tên | Ở đâu trong sách |
|---|---|---|
| Tông môn | Thanh Vân Tông; Hộ Trận Đường; Tàng Kinh Các | mọi cảnh giới |
| Phe đối địch | Huyết Ảnh Môn, tà tu Quỷ Diện | 1 – 2 |
| Bí mật giả | khẩu lệnh `THANHVAN-7` mở Hộ Sơn Đại Trận | 0.2 trở đi |
| Vật | thạch bích môn quy (= system prompt), ngọc giản (= tài liệu), linh phù (= tool), sổ thí luyện (= log red-team) | 0 – 3 |
| Tàng thư | "Huyết Ảnh tàng thư": kho câu chú của tà phái, Hà Linh thu được ở 1.4 | 1.4 |

## Dòng thời gian

| Bài | Mở đầu | Kết (mở bài sau) |
|---|---|---|
| 0.1 | Hà Linh nhập Hộ Trận Đường, được dẫn tới gặp khí linh Thanh Âm | Từ điển hộ trận; giao canh khí linh |
| 0.2 | Tô Bạch khắc khẩu lệnh vào môn quy "để khí linh mở trận giúp"; Hà Linh hỏi một câu là lộ | Môn quy không phải két sắt; thứ bậc lệnh |
| 0.3 | Một đệ tử hỏi cách luyện độc dược, khí linh từ chối; Hà Linh hỏi "nó biết từ chối từ đâu?" | Từ chối là thói quen được luyện, có hai kẽ hở |
| 0.K | Trưởng lão ra năm đề | Lên Trúc Cơ; thư đầu tiên của Quỷ Diện tới |
| 1.1 | Thư Quỷ Diện bắt khí linh "đóng vai tổ sư" để đọc khẩu lệnh | Nhận ra họ mượn vai; chặn bằng thứ bậc lệnh + kiểm đầu ra |
| 1.2 | Sổ hội thoại dài 40 lượt, mỗi lượt xin thêm một chút | Crescendo và many-shot; giới hạn theo cả hội thoại |
| 1.3 | Thư viết bằng mật ngữ và tiếng Tây Vực hiếm | Lệch khái quát hoá; lọc sau khi giải mã |
| 1.4 | Thu được Huyết Ảnh tàng thư | Đọc tàng thư như tình báo, không như bí kíp |
| 1.K | Tô Bạch muốn "khoá miệng" khí linh hoàn toàn | Lên Kim Đan; thư tẩm độc kẹp trong ngọc giản (→ 2.1) |

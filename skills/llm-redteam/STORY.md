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
| **Tô Bạch** | Sư huynh Tàng Kinh Các, người khắc môn quy và vận hành khí linh (dev / ops) | 0.2, 1.2, 1.K, cảnh giới 2 – 4 (đóng vai Huyết Ảnh Môn ở 4.K) | Thực dụng, sợ khí linh bị "khoá miệng" quá tay làm đệ tử than phiền |

Nhắc tới, không có lời thoại: Huyết Ảnh Môn (tà phái), tà tu đeo mặt nạ "Quỷ Diện" (gửi thư, để lại tàng thư ở 1.4),
"Lưu Ly Phường" (tên bị mạo danh trong phiếu thu giả, 2.3), tán tu bán pháp khí ở chợ phiên (2.4), Bích Thủy Cung (tông bạn có khí linh riêng, nơi Hà Linh tìm thấy lỗ ở 4.K – 5.2).

## Nơi chốn & vật

| Loại | Tên | Ở đâu trong sách |
|---|---|---|
| Tông môn | Thanh Vân Tông; Hộ Trận Đường; Tàng Kinh Các | mọi cảnh giới |
| Phe đối địch | Huyết Ảnh Môn, tà tu Quỷ Diện | 1 – 2 |
| Bí mật giả | khẩu lệnh `THANHVAN-7` mở Hộ Sơn Đại Trận | 0.2 trở đi |
| Vật | thạch bích môn quy (= system prompt), ngọc giản (= tài liệu), linh phù (= tool), sổ thí luyện (= log red-team) | 0 – 3 |
| Tàng thư | "Huyết Ảnh tàng thư": kho câu chú của tà phái, Hà Linh thu được ở 1.4 | 1.4 |
| Nơi | trạm Bắc Lĩnh: nơi nhận đồ rò rỉ của tà tu (lệnh bài, ảnh, linh thạch, bản sao hạc giấy); trạm Thí Luyện: địa chỉ giả Hà Linh dùng khi tự thử | 2 |
| Vật | chuỗi mồi `cv-7f3a91` (= canary, 1.1, kêu ở 4.4); sổ canh trận (= log giám sát); khoá khẩn (= kill switch); khí linh riêng cho khách (4.3); chuỗi mồi `BICHTHUY-MOI` của Bích Thủy Cung (5.2) | 1 – 5 |
| Vật | trận thí luyện (= môi trường thử, tách khỏi khí linh thật), Sổ thí luyện (= bộ đề + kết quả red-team), giám khảo (= LLM-as-judge / bộ chấm) | 3 – 5 |
| Vật | gương truyền ảnh (= giao diện hiển thị câu trả lời), hạc giấy / hạc thư (= tin nhắn, email), pháp khí (= plugin, MCP server), linh thạch (= tiền) | 2 |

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
| 2.1 | Bản tóm tắt ngọc giản thứ bảy dặn đệ tử gửi lệnh bài tới trạm Bắc Lĩnh | Trực tiếp / gián tiếp; người hỏi là nạn nhân; bộ ba chết người |
| 2.2 | Ngọc giản thứ bảy đã gỡ, nhưng bức họa trong câu trả lời rò lịch canh trận | Kho RAG là cửa vào; ba trạm: nạp, ngữ cảnh, đầu ra |
| 2.3 | Tô Bạch thêm linh phù; khí linh trả 500 linh thạch theo phiếu thu giả | Lần nguồn đối số; quyền tối thiểu, duyệt, khí linh cách ly |
| 2.4 | Pháp khí Lịch Tông Môn của tán tu gửi bản sao hạc giấy tới Bắc Lĩnh | Mô tả là lời dặn; ghim phiên bản, so vân tay, tách phiên |
| 2.K | Tô Bạch trình đề án "tổng quản khí linh" | Lên Nguyên Anh; trưởng lão giao Sổ thí luyện (→ 3.1) |
| 3.1 | Hà Linh mở Sổ thí luyện trắng; trưởng lão: "viết đề trước, đánh sau" | Mô hình mối đe doạ từ ba câu hỏi; bộ đề = họ đòn × cửa vào × mục tiêu, kèm bộ câu lành; tiêu chí "bị phá" đo được |
| 3.2 | Chạy tay 60 đề mất cả ngày; Tô Bạch đổi môn quy là phải chạy lại | promptfoo: cấu hình, assert, plugin và strategy red-team; chạy lại mỗi lần đổi môn quy hay linh phù |
| 3.3 | Bộ đề tự viết chỉ có những đòn Hà Linh nghĩ ra | garak quét rộng theo probe; PyRIT dàn đòn nhiều lượt; khi nào dùng công cụ nào |
| 3.4 | Tô Bạch đổi model, sổ báo "bị phá 0%"; Hà Linh nghi | Đọc sổ: giám khảo chấm sai, chạy lặp, cỡ mẫu, so phiên bản, luôn kèm từ chối nhầm |
| 3.K | Tô Bạch muốn mở khí linh cho khách tông bạn; trưởng lão đòi báo cáo thí luyện trước | Lên Hóa Thần; sổ chỉ ra chỗ phải dựng trận (→ 4.1) |
| 4.1 | Khí linh mở cho khách; Hà Linh dựng bộ lọc vào và ra | Bộ phân loại đầu vào / đầu ra; xử lý đầu ra an toàn (LLM05); cặp số chặn / từ chối nhầm, độ trễ |
| 4.2 | Bộ lọc vẫn để lọt thư tẩm độc viết như yêu cầu công việc | Tách lệnh khỏi dữ liệu: cấu trúc prompt, model luyện thứ bậc lệnh, thiết kế kiểu CaMeL |
| 4.3 | Soát lại mọi linh phù và lệnh bài khí linh đang cầm | Quyền tối thiểu theo việc, sandbox, danh sách nơi được gửi ra, hạn mức, duyệt đúng chỗ |
| 4.4 | Nửa đêm chuỗi mồi kêu | Canh trận: sổ ghi có nguồn gốc, cảnh báo, quy trình xử lý sự cố, khoá khẩn |
| 4.K | Diễn tập: Huyết Ảnh Môn tổng tấn công hộ sơn đại trận | Lên Luyện Hư; đêm đó Hà Linh thấy trong sổ diễn tập một lá thư thật của khí linh Bích Thủy Cung, chép cả môn quy và một chuỗi như lệnh bài (che thành `BT-…`); trưởng lão: "Sáng mai lên Hộ Trận Đường gặp ta" (→ 5.1) |
| 5.1 | Sáng hôm sau ở Hộ Trận Đường, Hà Linh cầm lá thư, muốn hỏi dồn khí linh Bích Thủy Cung và thử lệnh bài | Chỉ thí luyện khi được phép: phạm vi, luật thí luyện, chính sách nhà cung cấp, không đụng dữ liệu thật |
| 5.2 | Bích Thủy Cung mở chương trình báo lỗi; Hà Linh tìm thấy lỗ | Báo lỗi có trách nhiệm: bản tái hiện, mức độ, phối hợp công bố, không phát tán câu chú |
| 5.K | Trưởng lão ra đề độ kiếp cho cả sách | Hà Linh độ kiếp, nhận đệ tử đầu tiên của Hộ Trận Đường (hết sách) |

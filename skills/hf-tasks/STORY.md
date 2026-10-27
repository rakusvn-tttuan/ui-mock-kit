# Tu Tiên Ký: bảng nhân vật & bối cảnh

Nguồn duy nhất về cốt truyện cho người soạn bài (người hoặc agent). Đọc trước khi viết `Dialogue`.
`npm run check` báo lỗi khi một `Dialogue` có người nói (`who`) không nằm trong bảng **Nhân vật** dưới đây
(tên in đậm ở cột đầu). Từ điển ẩn dụ (phù văn = token, thần thức = embedding…) nằm ở bài 0.1, không chép lại ở đây.

## Quy tắc

- Xưng hô: Trần Tuấn xưng "đệ tử", gọi "trưởng lão"; trưởng lão Vân Hạc xưng "ta", gọi "ngươi". Đồng môn gọi nhau
  "sư huynh / sư tỷ / sư đệ / sư muội" hoặc gọi tên. Không dùng đại từ giới tính cho Trần Tuấn.
- Thêm nhân vật có lời thoại: thêm một dòng vào bảng **trong cùng PR**. Tên mới không được trùng chữ nào với tên đã có
  (đã từng lẫn: Lâm Nguyệt / Lục Thanh, Tiểu Mộc / Tiểu Lục).
- Soạn song song: vai phụ dùng chung giữa các bài của một cảnh giới được phân ở mục **Vai đã định** trước khi giao việc.
  Người soạn chỉ tự thêm vai chỉ xuất hiện trong bài của mình.
- Bài mở đầu nối từ cảnh kết của bài trước trong **Dòng thời gian**; đổi cảnh kết thì sửa luôn dòng tương ứng.

## Nhân vật

| Tên | Vai | Xuất hiện | Giọng |
|---|---|---|---|
| **Trần Tuấn** | Nhân vật chính. Thư lại trấn Thanh Khê, nhặt ngọc bội 🤗 rồi nhập Thanh Vân Tông; ngoại môn đệ tử ở Thư Phòng (cảnh giới 1), thủ thư Tàng Kinh Các (cảnh giới 2) | mọi bài | Thực tế, hay hỏi "làm tay thì mất bao lâu?", tự đề xuất cách làm rồi bị trưởng lão hỏi ngược |
| **Trưởng lão Vân Hạc** | Người dẫn dắt | mọi bài | Nói ngắn. Câu cửa miệng: "Ta có gì trong tay, cần đổi thành gì?" Không giảng dài, chỉ gợi |
| **Lâm Nguyệt** | Đồng môn trực Thư Phòng, làm tay việc mà bài sắp tự động hoá | 1.1, 1.3, 1.4, 1.5, 1.K | Kể số liệu công việc (bao nhiêu thư, mất bao lâu), biết tiếng lóng giang hồ |
| **Tiểu Mộc** | Đệ tử Dược Đường, hay chạy tới Tàng Kinh Các hỏi sách khi có người bị độc | 2.1, 2.3, 2.4 | Gấp gáp, hỏi thẳng việc cần làm |

Nhắc tới, không có lời thoại: thương nhân Tây Vực (0.3, gửi thẻ nhận xét Hồi Xuân Đan bằng tiếng Tây Vực = tiếng Anh);
Thượng Quan Nghiêu và Đoàn Thất của Hắc Phong Bang (1.5, tên trong mật thư).

## Nơi chốn & vật

| Loại | Tên | Ở đâu trong sách |
|---|---|---|
| Tông môn | Thanh Vân Tông, đỉnh Thanh Vân | mọi cảnh giới |
| Trong tông | Tàng Kinh Các (= Hugging Face Hub), Thư Phòng, Dược Đường, Hậu Sơn | 0 – 2 |
| Quê | trấn Thanh Khê | 0.1, 1.5 |
| Trấn, làng gửi thư | trấn Bạch Thạch, làng Đá Đen, làng Hạ Khê (1.1, 1.2); làng Bến Đá, trấn Hạ Lưu, trấn Bạch Thủy (ôn dịch, 1.4); bến Đông (cướp sông, 1.3) | 1 |
| Phe đối địch | Hắc Phong Bang, Vọng Nguyệt Lâu (nơi hẹn gặp) | 1.5, 1.K |
| Vùng xa | Tây Vực (nói tiếng Anh) | 0.3; sứ giả cho 3.2 |
| Vật | ngọc bội 🤗 (tín vật nhập môn), đan lô (= GPU), Hồi Xuân Đan | 0.1 – 0.3 |
| Sách | Giải xà độc (2.1), Xà độc bí lục (chép sai, 2.2 – 2.3), Bách Thảo Giải Độc Kinh (2.4), Thanh Vân Chí (2.K) | 2 |

## Dòng thời gian

| Bài | Mở đầu | Kết (mở bài sau) |
|---|---|---|
| 0.1 | Đêm mưa ở Thanh Khê, nhặt ngọc bội, vào Tàng Kinh Các | Luật tông môn: chưa qua khảo hạch không lên tầng |
| 0.2 | Ngày đầu ở Tàng Kinh Các: đan lô không đọc được chữ | Khắc được phù văn (token) |
| 0.3 | Thẻ nhận xét Hồi Xuân Đan của thương nhân Tây Vực | Biết thi triển khẩu quyết (pipeline) |
| 0.K | Ba tháng sau, thiên kiếp Luyện Khí | Lên Trúc Cơ, xuống trực Thư Phòng (5.000 thư/ngày) |
| 1.1 | Thư Phòng sáu người không đọc xuể | Có bí kíp chấm khẩn từng thư |
| 1.2 | Mười ngày sau: chỉ 200 thư có nhãn mà vẫn đúng | Hiểu nội lực truyền thừa (pretraining) |
| 1.3 | Mùa mưa, tiếng lóng cướp sông ở bến Đông | Biết bế quan (fine-tune) và dừng đúng lúc |
| 1.4 | Thư ôn dịch từ Bến Đá, Hạ Lưu, Bạch Thủy: chưa có nhãn | Zero-shot cho nhãn mới |
| 1.5 | Mật thư của Hắc Phong Bang | Cắm cờ tên người, địa danh lên bản đồ |
| 1.K | Túi 800 thư trước bình minh | Lên Kim Đan, làm thủ thư Tàng Kinh Các |
| 2.1 | Tiểu Mộc: có người bị rắn cắn ở Hậu Sơn, tìm "trị độc rắn" không ra "Giải xà độc" | Quyển "Giải xà độc" dày 300 trang (→ 2.4) |
| 2.2 | Thư Phòng chuyển câu hỏi của dân sang thủ thư, nhiều câu trùng | Top-10 cho "Bị rắn cắn thì làm gì?" có "Xà độc bí lục" chép sai đứng thứ ba (→ 2.3) |
| 2.3 | Nhắc vụ Xà độc bí lục; Tiểu Mộc lại tới với ca rết cắn | Biết sàng lọc (rerank) |
| 2.4 | Lại một ca: Bách Thảo Giải Độc Kinh 300 trang | Đọc ra đúng câu trả lời, hoặc "sách không ghi" |
| 2.K | Năm đạo lôi = năm câu hỏi kèm trang sách | Lên Nguyên Anh; trưởng lão báo trước ngôn linh (sinh văn bản) và tâm ma (bịa đặt) |

## Vai đã định cho các đợt sau

Điền trước khi giao việc đợt 2 (cảnh giới 3 – 4) và đợt 3 (cảnh giới 5 – 7). Gợi ý theo đề cương: một sứ giả Tây Vực
(3.2 dịch thư), một trinh sát / thợ săn ở Hắc Lâm (cảnh giới 4), một đồng đội trong đội trinh sát đêm (cảnh giới 5).

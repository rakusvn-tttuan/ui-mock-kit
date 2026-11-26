// One small, valid example per block: shown in the catalog playground (/catalog/), returned by the MCP
// `get_component` tool and the `kit` CLI, and validated by a test so it can never drift from the schemas.
// Keep them short: an example is read by Claude before it writes a spec, so every line costs tokens.
import type { BlockName } from './blocks.ts';

type Row = Record<string, unknown>;
type ExampleNode = { c: BlockName } & Record<string, unknown>;
/** `with` = other blocks shown under it in the playground, for blocks that only make sense next to one (a filter bar and its table). */
export type Example = { node: ExampleNode; data?: Record<string, Row[]>; with?: ExampleNode[] };

/** Sidebar groups of the playground; every block belongs to exactly one. */
export const blockGroups: { label: string; blocks: BlockName[] }[] = [
  { label: 'Bố cục', blocks: ['Section', 'Card', 'Grid', 'Ticket', 'Part'] },
  { label: 'Nội dung', blocks: ['Prose', 'Callout', 'Facts', 'List', 'Checklist', 'Questions', 'Cards', 'Code', 'Gallery', 'Dialogue'] },
  { label: 'Bảng & số liệu', blocks: ['Table', 'Bars', 'LineChart', 'Matrix', 'Diagram'] },
  { label: 'App mock (có data)', blocks: ['DataTable', 'FilterBar', 'StatCards', 'DetailPanel', 'Form'] },
  { label: 'Bài học', blocks: ['Steps', 'Terminal', 'Quiz', 'Bisect', 'Reduce', 'Shell', 'Threads', 'DebugTrace', 'AlgoTrace'] },
];

const orders: Row[] = [
  { id: 'DH-1042', customer: 'Công ty An Phát', channel: 'Web', status: 'Hoàn thành', total: 1200000, date: '2026-11-20' },
  { id: 'DH-1043', customer: 'Nguyễn Thị Hoa', channel: 'Cửa hàng', status: 'Chờ xử lý', total: 90000, date: '2026-11-21' },
  { id: 'DH-1044', customer: 'Công ty Minh Long', channel: 'Web', status: 'Đã hủy', total: 300000, date: '2026-11-21' },
  { id: 'DH-1045', customer: 'Trần Văn Bình', channel: 'Điện thoại', status: 'Hoàn thành', total: 2450000, date: '2026-11-23' },
  { id: 'DH-1046', customer: 'Công ty An Phát', channel: 'Web', status: 'Chờ xử lý', total: 560000, date: '2026-11-24' },
];

export const examples: Record<BlockName, Example> = {
  Grid: {
    node: { c: 'Grid', cols: 2, children: [
      { c: 'Callout', tone: 'info', title: 'Cột 1', text: 'Mỗi phần tử con chiếm một cột.' },
      { c: 'Callout', tone: 'success', title: 'Cột 2', text: 'Màn hình hẹp tự xếp thành một cột.' },
    ] },
  },
  Section: {
    node: { c: 'Section', id: 'nguyen-nhan', toc: 'Nguyên nhân', title: 'Nguyên nhân', children: [
      { c: 'Prose', text: 'Mục có tiêu đề h2. `id` để link tới, `toc` để hiện trong mục lục bên trái.' },
    ] },
  },
  Ticket: {
    node: {
      c: 'Ticket', ref: 'BUG-01', toc: 'Sai tổng tiền', title: 'Tổng tiền không cộng phí vận chuyển',
      severity: { label: 'must', tone: 'danger' }, tags: [{ text: 'checkout' }, { text: 'đã tái hiện', tone: 'success' }],
      children: [
        { c: 'Part', label: 'Hiện tượng', children: [{ c: 'Prose', text: 'Đơn có phí vận chuyển vẫn hiện tổng bằng tiền hàng.' }] },
      ],
    },
  },
  Part: {
    node: { c: 'Part', label: 'Cách tái hiện', children: [
      { c: 'List', ordered: true, items: ['Thêm một sản phẩm vào giỏ', 'Chọn giao hàng nhanh', 'Xem tổng tiền ở bước xác nhận'] },
    ] },
  },
  Card: {
    node: { c: 'Card', id: 'pham-vi', title: 'Phạm vi ảnh hưởng', sub: '3 màn hình, 1 batch', open: true, children: [
      { c: 'Prose', text: 'Thẻ đóng mở được, không cần JS. Đặt `open: false` cho phần phụ lục dài.' },
    ] },
  },

  Prose: { node: { c: 'Prose', text: ['Đoạn văn hỗ trợ `code`, **chữ đậm** và [link](#top).', 'Mỗi phần tử của mảng là một đoạn.'] } },
  Callout: { node: { c: 'Callout', tone: 'warn', title: 'Cần xác nhận', text: 'Thay đổi này đổi spec, hỏi phía Nhật trước khi sửa.' } },
  Dialogue: {
    node: { c: 'Dialogue', title: 'Buổi sáng thứ Hai', lines: [
      { text: 'Bảng CI đỏ từ đêm qua.' },
      { who: 'Lan', text: 'Test nào fail đầu tiên?' },
      { who: 'Minh', text: 'Chưa biết, mình chỉ thấy **42 test đỏ**.' },
    ] },
  },
  Cards: {
    node: { c: 'Cards', items: [
      { title: 'Chỉ viết spec', text: 'Trang là JSON ghép từ catalog.' },
      { title: 'Một giao diện', text: 'Mọi trang dùng chung token màu, chữ, khoảng cách.' },
      { title: 'Sửa bằng patch', text: 'Đổi một dòng không cần gửi lại cả trang.' },
    ] },
  },
  Table: {
    node: {
      c: 'Table', tools: ['search', 'sort', 'filter', 'columns'], hide: ['File'],
      cols: [{ label: 'ID', mono: true }, 'Mức khẩn', 'Nhóm', { label: 'Ưu tiên', mono: true }, 'Trạng thái', { label: 'File', mono: true }],
      rows: [
        ['V-008', { t: 'Khẩn cấp', tone: 'danger', badge: true }, 'Phân quyền', '8', { t: 'Đã sửa', tone: 'success' }, 'ActionController.php'],
        ['V-012', { t: 'Khẩn cấp', tone: 'danger', badge: true }, 'unserialize', '12', { t: 'Đang làm', tone: 'warn' }, 'Handover.php'],
        ['V-030', { t: 'Khẩn cấp', tone: 'danger', badge: true }, 'XSS', '30', { t: 'Đã sửa', tone: 'success' }, 'list.tpl'],
        ['V-069', { t: 'Định kỳ sớm', tone: 'warn', badge: true }, 'Phân quyền', '94', { t: 'Đã sửa', tone: 'success' }, 'FileController.php'],
        ['V-102', { t: 'Định kỳ sớm', tone: 'warn', badge: true }, 'SQL injection', '131', '', 'SearchQuery.php'],
        ['V-113', { t: 'Định kỳ sớm', tone: 'warn', badge: true }, 'SSRF', '154', { t: 'Đang làm', tone: 'warn' }, 'Webhook.php'],
        ['V-164', { t: 'Định kỳ', tone: 'neutral', badge: true }, 'XSS', '296', '', 'detail.tpl'],
        ['V-185', { t: 'Định kỳ', tone: 'neutral', badge: true }, 'Phân quyền', '310', '', 'MailboxController.php'],
      ],
    },
  },
  Code: {
    node: { c: 'Code', file: 'src/Cart.php:41', add: [3], del: [2], code: 'public function total(): int {\n    return $this->items->sum("price");\n    return $this->items->sum("price") + $this->shippingFee;\n}' },
  },
  List: { node: { c: 'List', ordered: true, items: ['Đọc mô tả lỗi', 'Tái hiện trên môi trường test', 'Sửa và viết test'] } },
  Gallery: {
    node: { c: 'Gallery', items: [
      { src: '/placeholder.svg', tag: 'Trước', caption: 'Tổng tiền thiếu phí vận chuyển' },
      { src: '/placeholder.svg', tag: 'Sau', caption: 'Tổng tiền đã cộng phí' },
    ] },
  },
  Diagram: {
    node: {
      c: 'Diagram', title: 'Luồng đặt hàng', width: 640, height: 180,
      nodes: [
        { id: 'web', x: 110, y: 90, label: 'Web', tag: 'Astro' },
        { id: 'api', x: 320, y: 90, label: 'API', tag: 'PHP', style: 'hub' },
        { id: 'db', x: 530, y: 90, label: 'Postgres', style: 'ext' },
      ],
      edges: [{ from: 'web', to: 'api', label: 'POST /orders' }, { from: 'api', to: 'db', label: 'insert', kind: 'new' }],
    },
  },
  Matrix: {
    node: { c: 'Matrix', corner: 'gọi →', rows: ['Order', 'Cart', 'Mail'], cols: ['Order', 'Cart', 'Mail'],
      cells: [['Order', 'Cart', 4, 0], ['Cart', 'Order', 2, 2], ['Order', 'Mail', 1, 0]], rings: [['Order', 'Cart']] },
  },
  Questions: {
    node: { c: 'Questions', items: [
      { id: 'Q1', q: 'Nhánh base là `develop-11_05`, đúng không?', why: 'Phiếu ghi merge vào nhánh này.', rec: 'Mỗi lỗi một nhánh con.', answer: 'Đúng, PR vào nhánh gộp.' },
      { id: 'Q2', q: 'Có cần tài liệu test cho từng dòng không?', why: '165 dòng, nhiều PR.' },
    ] },
  },
  Facts: {
    node: { c: 'Facts', items: [
      { label: 'Đối tượng', value: '165 dòng có bản phát hành `v11.5.0`' },
      { label: 'Thời hạn', value: 'Merge trước **2027/1/15**' },
    ] },
  },
  Checklist: {
    node: { c: 'Checklist', items: [
      { text: 'Tái hiện lỗi trên môi trường test', done: true, detail: 'Tài khoản user thường, ngày 2026-11-20' },
      { text: 'Viết test hồi quy', done: false },
    ] },
  },
  Bars: {
    node: { c: 'Bars', title: 'Theo nhóm lỗ hổng', items: [
      { label: 'Phân quyền / IDOR', value: 76, tone: 'danger' },
      { label: 'XSS', value: 33 },
      { label: 'SQL injection', value: 17 },
      { label: 'SSRF', value: 7 },
    ] },
  },

  Steps: {
    node: { c: 'Steps', items: [
      { title: 'Tìm commit tốt gần nhất', text: 'Chạy test trên tag phát hành trước.', code: '$ git checkout v1.4.0 && npm test' },
      { title: 'Bắt đầu bisect', text: 'Đánh dấu hai đầu rồi để git chia đôi.' },
    ] },
  },
  Terminal: { node: { c: 'Terminal', title: 'CI', text: '$ npm test\n! 1 failing: total() should add shipping fee\nTests: 41 passed, 1 failed' } },
  Quiz: {
    node: { c: 'Quiz', title: 'Kiểm tra nhanh', pass: 50, items: [
      { q: 'Bisect cần biết gì trước khi bắt đầu?', choices: ['Một commit tốt và một commit lỗi', 'Tác giả của lỗi', 'Toàn bộ log CI'], answer: 0, why: 'Hai đầu mút xác định khoảng tìm kiếm.' },
    ] },
  },
  Bisect: {
    node: { c: 'Bisect', title: 'Tìm commit gây lỗi', task: 'Commit đầu chạy đúng, commit cuối lỗi. Tìm commit lỗi đầu tiên.', firstBad: 'c4', verb: 'Chạy test',
      items: [
        { id: 'c1', label: 'a1f3 thêm giỏ hàng' }, { id: 'c2', label: 'b272 đổi thuế' }, { id: 'c3', label: 'c9d0 refactor tổng tiền' },
        { id: 'c4', label: 'd41e gộp phí vận chuyển', detail: 'Quên cộng phí khi giỏ có mã giảm giá' }, { id: 'c5', label: 'e5aa cập nhật giao diện' },
      ] },
  },
  Reduce: {
    node: { c: 'Reduce', title: 'Thu nhỏ đầu vào', task: 'Form lỗi khi gửi đủ 4 trường. Bỏ bớt cho tới khi còn ít trường nhất mà vẫn lỗi.', mode: 'remove',
      items: [{ id: 'name', label: 'Tên' }, { id: 'mail', label: 'Email có dấu +' }, { id: 'phone', label: 'Số điện thoại' }, { id: 'note', label: 'Ghi chú' }],
      culprits: [['mail']] },
  },
  Shell: {
    node: { c: 'Shell', title: 'Đọc log', files: { 'app.log': 'INFO start\nERROR db timeout\nINFO retry\nERROR db timeout\nERROR disk full' }, start: 'grep ERROR app.log',
      tasks: [{ q: 'Có bao nhiêu dòng ERROR?', answer: '3', hint: 'Nối thêm `| wc -l`', solution: 'grep ERROR app.log | wc -l' }] },
  },
  Threads: {
    node: { c: 'Threads', title: 'Mất cập nhật', task: 'Hai luồng cùng tăng `count`. Tìm thứ tự chạy khiến kết quả khác 2.', goal: 'race', vars: { count: 0 }, expect: { count: 2 },
      threads: [
        { name: 'A', steps: [{ op: 'load', var: 'count' }, { op: 'add', value: 1 }, { op: 'store', var: 'count' }] },
        { name: 'B', steps: [{ op: 'load', var: 'count' }, { op: 'add', value: 1 }, { op: 'store', var: 'count' }] },
      ] },
  },
  DebugTrace: {
    node: { c: 'DebugTrace', title: 'Tổng sai', task: 'Hàm trả về 5 thay vì 6. Dòng nào sai đầu tiên?', answer: 3,
      code: 'function sum(xs) {\n  let total = 0;\n  for (let i = 1; i < xs.length; i++) {\n    total += xs[i];\n  }\n  return total;\n}',
      trace: [
        { line: 2, stack: [{ fn: 'sum', vars: { xs: '[1, 2, 3]', total: '0' } }] },
        { line: 3, stack: [{ fn: 'sum', vars: { xs: '[1, 2, 3]', total: '0', i: '1' } }] },
        { line: 4, stack: [{ fn: 'sum', vars: { xs: '[1, 2, 3]', total: '2', i: '1' } }] },
        { line: 4, stack: [{ fn: 'sum', vars: { xs: '[1, 2, 3]', total: '5', i: '2' } }] },
        { line: 6, stack: [{ fn: 'sum', vars: { xs: '[1, 2, 3]', total: '5' } }] },
      ] },
  },
  AlgoTrace: {
    node: { c: 'AlgoTrace', title: 'Tìm nhị phân', task: 'Tìm 23 trong mảng đã sắp xếp.', view: 'array',
      frames: [
        { note: 'Khoảng tìm là cả mảng.', values: [3, 8, 15, 23, 42, 57, 61], pointers: { lo: 0, hi: 6 } },
        { note: 'Giữa là 23: tìm thấy.', marks: { 3: 'found' }, pointers: { lo: 0, mid: 3, hi: 6 } },
      ] },
  },
  LineChart: {
    node: { c: 'LineChart', title: 'Thời gian build', xLabel: 'Tuần', yLabel: 'Giây', series: [
      { label: 'Trước', points: [[1, 92], [2, 95], [3, 99], [4, 104]] },
      { label: 'Sau khi cache', points: [[1, 92], [2, 61], [3, 58], [4, 57]] },
    ] },
  },

  StatCards: {
    data: { orders },
    node: { c: 'StatCards', items: [
      { label: 'Số đơn', source: 'orders', agg: 'count' },
      { label: 'Doanh thu', source: 'orders', agg: 'sum', field: 'total', format: 'money' },
      { label: 'Tỉ lệ hủy', value: '4,2%' },
    ] },
  },
  FilterBar: {
    data: { orders },
    node: { c: 'FilterBar', source: 'orders', search: 'Tìm mã đơn, khách hàng…', filters: [{ field: 'status', label: 'Trạng thái' }, { field: 'channel', label: 'Kênh' }] },
    with: [{ c: 'DataTable', source: 'orders', cols: [{ key: 'id', label: 'Mã' }, { key: 'customer', label: 'Khách hàng' }, { key: 'status', label: 'Trạng thái', format: 'badge' }] }],
  },
  DataTable: {
    data: { orders },
    node: { c: 'DataTable', source: 'orders', title: 'Đơn hàng', tools: ['search', 'sort', 'filter', 'columns'], hide: ['Ngày'], cols: [
      { key: 'id', label: 'Mã' }, { key: 'customer', label: 'Khách hàng' }, { key: 'channel', label: 'Kênh' },
      { key: 'status', label: 'Trạng thái', format: 'badge' }, { key: 'total', label: 'Tổng', format: 'money' }, { key: 'date', label: 'Ngày', format: 'date' },
    ] },
  },
  DetailPanel: {
    data: { orders },
    node: { c: 'DetailPanel', source: 'orders', title: 'Chi tiết', fields: [{ key: 'id', label: 'Mã đơn' }, { key: 'status', label: 'Trạng thái', format: 'badge' }, { key: 'total', label: 'Tổng', format: 'money' }] },
    with: [{ c: 'DataTable', source: 'orders', title: 'Bấm một dòng để xem chi tiết', cols: [{ key: 'id', label: 'Mã' }, { key: 'customer', label: 'Khách hàng' }] }],
  },
  Form: {
    data: { orders },
    node: { c: 'Form', title: 'Thêm đơn', source: 'orders', submit: 'Thêm', fields: [
      { name: 'id', label: 'Mã' }, { name: 'customer', label: 'Khách hàng' },
      { name: 'status', label: 'Trạng thái', type: 'select', options: ['Chờ xử lý', 'Hoàn thành'] },
    ] },
    with: [{ c: 'DataTable', source: 'orders', title: 'Đơn hàng', cols: [{ key: 'id', label: 'Mã' }, { key: 'customer', label: 'Khách hàng' }, { key: 'status', label: 'Trạng thái', format: 'badge' }] }],
  },
};

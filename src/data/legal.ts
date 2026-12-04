export type LegalDocId = 'dieu-khoan' | 'bao-mat' | 'giao-hang'

export interface LegalSection {
  heading: string
  body: string
}

export interface LegalDocument {
  id: LegalDocId
  title: string
  updatedAt: string
  intro: string
  sections: LegalSection[]
}

export const LEGAL_DOCS: Record<LegalDocId, LegalDocument> = {
  'dieu-khoan': {
    id: 'dieu-khoan',
    title: 'Điều khoản đặt hoa',
    updatedAt: 'Cập nhật: 12/2026',
    intro:
      'Khi đặt hoa tại ÉN Floral Studio, quý khách vui lòng xem qua các quy chuẩn phối hoa, xác nhận đơn và thanh toán dưới đây để trải nghiệm nhận hoa luôn trọn vẹn.',
    sections: [
      {
        heading: '1. Xác nhận đơn hàng & chỉnh sửa thiết kế',
        body: 'Mỗi bó hoa đều được thợ cắm kết thủ công theo công thức bạn đã chọn. Để thay đổi lời chúc trên thiệp hoặc khung giờ nhận hoa, vui lòng liên hệ ÉN tối thiểu 4 tiếng trước giờ giao dự kiến.',
      },
      {
        heading: '2. Công cụ tự phối hoa trực tuyến',
        body: 'Hình ảnh xem trước trên khung thiết kế thể hiện bố cục, bảng màu và tỷ lệ cành hoa dự kiến. Tiệm luôn chụp ảnh bó hoa hoàn thiện gửi bạn duyệt trước khi bàn giao đơn vị vận chuyển.',
      },
      {
        heading: '3. Thanh toán chuyển khoản VietQR',
        body: 'Hệ thống tự động tạo mã VietQR khớp đúng số tiền và nội dung mã đơn (EN...). Tiệm bắt đầu chuẩn bị hoa ngay khi nhận được thanh toán chuyển khoản hợp lệ.',
      },
      {
        heading: '4. Hủy hoặc hoãn lịch giao',
        body: 'Đơn đặt trước có thể dời ngày giao miễn phí khi báo trước 12 tiếng. Với các bó hoa đặt riêng theo màu hoa nhập khẩu, vui lòng thông báo sớm nhất để tiệm giữ hoa tươi đúng lịch.',
      },
      {
        heading: '5. Liên hệ hỗ trợ',
        body: 'Mọi yêu cầu đặc biệt về hóa đơn, phối màu hoặc giao gấp, quý khách vui lòng gửi email về hello@en-hoa.id.vn hoặc nhắn hotline hiển thị ở chân trang.',
      },
    ],
  },
  'bao-mat': {
    id: 'bao-mat',
    title: 'Chính sách bảo mật',
    updatedAt: 'Cập nhật: 12/2026',
    intro:
      'ÉN Floral Studio cam kết tôn trọng quyền riêng tư và bảo vệ tuyệt đối thông tin người đặt cũng như người nhận hoa.',
    sections: [
      {
        heading: '1. Thông tin đặt hàng',
        body: 'Tên, số điện thoại, địa chỉ nhận hoa, email xác nhận và lời nhắn thiệp chỉ được sử dụng cho mục đích liên hệ giao hoa, xuất hóa đơn (nếu có) và gửi email xác nhận đơn.',
      },
      {
        heading: '2. Đăng nhập Google (tuỳ chọn)',
        body: 'Nếu bạn chọn đăng nhập bằng tài khoản Google để điền nhanh thông tin, hệ thống chỉ đọc tên hiển thị, email và ảnh đại diện. Phiên được bảo vệ bằng cookie HttpOnly ký xác thực trong tối đa 7 ngày.',
      },
      {
        heading: '3. Gửi thông báo đơn hàng qua Brevo',
        body: 'Thông tin tóm tắt đơn hoa được gửi tự động đến email xác nhận bạn cung cấp và hộp thư tiếp nhận đơn của tiệm qua cổng SMTP bảo mật của Brevo.',
      },
      {
        heading: '4. Trợ lý AI gợi ý bó hoa',
        body: 'Các tiêu chí dịp tặng, loại hoa, tông màu, ngân sách và ghi chú ngắn được gửi qua Google Gemini để đề xuất công thức phối hoa. Quý khách vui lòng không nhập thông tin mật khẩu hoặc giấy tờ cá nhân vào ô ghi chú.',
      },
      {
        heading: '5. Lưu thiết kế & giỏ hàng cục bộ',
        body: 'Bản phối bó hoa và giỏ hàng được lưu trên trình duyệt của bạn để không bị mất khi chuyển trang. Website không lưu số thẻ ngân hàng hay mã PIN.',
      },
    ],
  },
  'giao-hang': {
    id: 'giao-hang',
    title: 'Giao hàng & đổi trả',
    updatedAt: 'Cập nhật: 12/2026',
    intro:
      'Chính sách vận chuyển, giữ ẩm hoa tươi và bảo hành sản phẩm của ÉN Floral Studio.',
    sections: [
      {
        heading: '1. Ngày & khung giờ giao hoa',
        body: 'Quý khách có thể đặt lịch trước từ 1 đến 30 ngày theo 3 khung giờ tiêu chuẩn: Buổi sáng (08:30 – 11:30), Buổi chiều (13:30 – 17:00) và Buổi tối (18:00 – 20:30).',
      },
      {
        heading: '2. Quy cách đóng gói & giữ tươi',
        body: 'Mỗi bó hoa đều được bọc bông dưỡng ẩm ở gốc cành, cố định dáng gói hoặc cắm sẵn bình kèm gói dưỡng hoa và thiệp viết tay miễn phí.',
      },
      {
        heading: '3. Đặc tính tự nhiên của hoa tươi',
        body: 'Hoa tươi thay đổi nhẹ theo mùa và độ nở từng ngày; sắc độ thực tế có thể chênh nhẹ nhưng tiệm luôn đảm bảo đúng bảng màu chủ đạo, loại hoa chính và giá trị bó hoa.',
      },
      {
        heading: '4. Chính sách đổi trả trong 24 giờ',
        body: 'Nếu hoa bị gãy dập trong quá trình vận chuyển hoặc giao sai mẫu đã chốt, ÉN cam kết bó lại miễn phí hoặc hoàn tiền 100% khi nhận phản hồi kèm ảnh trong vòng 24 giờ kể từ lúc nhận hàng.',
      },
      {
        heading: '5. Đối soát thanh toán VietQR',
        body: 'Khi chuyển khoản qua mã VietQR kèm đúng mã đơn hàng (EN...), hệ thống đối chiếu ngay theo mã giao dịch để ưu tiên lên lịch bó và giao đúng giờ hẹn.',
      },
    ],
  },
}

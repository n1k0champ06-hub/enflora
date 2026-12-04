/**
 * Cấu hình thông tin tiệm hoa ÉN Floral Studio.
 * Bạn có thể thay nhanh tên, khu vực phục vụ, giờ mở cửa, hotline/Zalo, email và Instagram tại đây.
 *
 * Lưu ý về thanh toán & gửi email:
 * - Số tài khoản nhận VietQR (VIETQR_BANK_ID, VIETQR_ACCOUNT_NO, VIETQR_ACCOUNT_NAME)
 *   và email nhận thông báo đơn mới (SHOP_NOTIFY_EMAIL) được cấu hình trong
 *   Cloudflare Pages (Settings -> Variables and Secrets) hoặc `.dev.vars` khi chạy trên máy.
 */
export const STORE_CONFIG = {
  brandName: 'ÉN Floral Studio',
  shortName: 'ÉN',
  tagline: 'Hoa gửi lời, Én gửi tình',
  siteUrl: 'https://enflora.pages.dev',
  announcement:
    'Đặt hoa tươi thiết kế riêng · Tặng kèm thiệp viết tay · Giao theo khung giờ hẹn',
  serviceArea: 'Giao hoa tận nơi trong ngày tại TP.HCM & khu vực lân cận',
  openHours: '08:00 – 21:00 mỗi ngày',
  contactEmail: 'hello@en-hoa.id.vn',
  hotlineDisplay: '',
  instagramHandle: '@en.floral.vn',
} as const

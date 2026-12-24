/**
 * Canonical RFC 7807 ProblemDetails errorCode -> Vietnamese UI message mapping.
 * Synced 1-to-1 with eco-api EcoBO/Common/ErrorCodes.cs (28 codes).
 */
export const PROBLEM_DETAILS_ERROR_MESSAGES = Object.freeze({
  VALIDATION_FAILED: 'Dữ liệu nhập vào chưa hợp lệ. Vui lòng kiểm tra lại.',
  AUTH_UNAUTHORIZED: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.',
  AUTH_FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  RESOURCE_NOT_FOUND: 'Không tìm thấy dữ liệu yêu cầu.',
  CONFLICT: 'Yêu cầu bị xung đột với dữ liệu hiện có.',
  INTERNAL_SERVER_ERROR: 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.',
  CONTACT_NOT_FOUND: 'Không tìm thấy thông tin liên hệ.',
  FEEDBACK_NOT_FOUND: 'Không tìm thấy phản hồi.',
  POST_NOT_FOUND: 'Bài viết không tồn tại hoặc đã bị gỡ.',
  EVENT_NOT_FOUND: 'Sự kiện không tồn tại.',
  EVENT_INVALID_DATE_RANGE: 'Ngày kết thúc sự kiện phải sau ngày bắt đầu.',
  EVENT_IN_THE_PAST: 'Không thể tạo sự kiện trong quá khứ.',
  EVENT_NOT_PUBLISHED: 'Sự kiện hiện chưa mở đăng ký.',
  EVENT_ENDED: 'Sự kiện đã kết thúc.',
  EVENT_FULL: 'Sự kiện đã đủ số lượng người tham gia.',
  EVENT_ALREADY_REGISTERED: 'Bạn hoặc email này đã đăng ký sự kiện này rồi.',
  DONATION_INVALID_AMOUNT: 'Số tiền ủng hộ phải lớn hơn 0.',
  PAYMENT_CREATION_FAILED: 'Không thể khởi tạo liên kết thanh toán. Vui lòng thử lại.',
  PAYMENT_IDEMPOTENCY_KEY_REQUIRED: 'Thiếu mã xác định giao dịch. Vui lòng thử tạo lại liên kết thanh toán.',
  PAYMENT_IDEMPOTENCY_KEY_INVALID: 'Mã xác định giao dịch không hợp lệ. Vui lòng thử lại.',
  PAYMENT_IDEMPOTENCY_CONFLICT: 'Thông tin thanh toán đã thay đổi so với yêu cầu trước đó. Vui lòng thử lại.',
  PAYMENT_WEBHOOK_INVALID_SIGNATURE: 'Chữ ký xác thực giao dịch không hợp lệ.',
  PAYMENT_WEBHOOK_AMOUNT_MISMATCH: 'Số tiền thanh toán không khớp với đơn hàng.',
  MEDIA_FILE_REQUIRED: 'Vui lòng chọn tệp ảnh hoặc video.',
  MEDIA_INVALID_FILE_TYPE: 'Định dạng tệp không được hỗ trợ.',
  MEDIA_FILE_TOO_LARGE: 'Dung lượng tệp vượt quá giới hạn cho phép.',
  MEDIA_UPLOAD_FAILED: 'Tải tệp lên thất bại. Vui lòng thử lại.',
  TURNSTILE_VERIFICATION_FAILED: 'Xác minh bảo mật thất bại. Vui lòng hoàn thành bước xác thực và thử lại.',
});

function extractFirstValidationError(errors) {
  if (!errors || typeof errors !== 'object') {
    return null;
  }

  for (const value of Object.values(errors)) {
    if (Array.isArray(value)) {
      const match = value.find((item) => typeof item === 'string' && item.trim());
      if (match) {
        return match.trim();
      }
    } else if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  return null;
}

/**
 * Translates Axios / RFC 7807 ProblemDetails / legacy EcoIdentity errors into
 * user-friendly Vietnamese messages without leaking 5xx internal details.
 */
export function getApiErrorMessage(
  error,
  fallbackMessage = 'Đã xảy ra lỗi. Vui lòng thử lại.'
) {
  if (!error?.response) {
    if (error?.code === 'ECONNABORTED') {
      return 'Yêu cầu quá thời gian phản hồi. Vui lòng thử lại.';
    }
    if (error?.request || error?.code === 'ERR_NETWORK') {
      return 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng.';
    }
    return fallbackMessage;
  }

  const data = error.response.data;
  const errorCode = data?.errorCode;

  if (errorCode === 'VALIDATION_FAILED') {
    return (
      extractFirstValidationError(data?.errors) ||
      PROBLEM_DETAILS_ERROR_MESSAGES.VALIDATION_FAILED
    );
  }

  if (typeof errorCode === 'string' && PROBLEM_DETAILS_ERROR_MESSAGES[errorCode]) {
    return PROBLEM_DETAILS_ERROR_MESSAGES[errorCode];
  }

  const validationFallback = extractFirstValidationError(data?.errors);
  if (validationFallback) {
    return validationFallback;
  }

  // TODO(BE-07): remove legacy EcoIdentity { message } fallback once Modules.Identity replaces EcoIdentity
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message;
  }

  if (
    error.response.status < 500 &&
    typeof data?.detail === 'string' &&
    data.detail.trim()
  ) {
    return data.detail;
  }

  return fallbackMessage;
}

import { describe, it, expect } from 'vitest';
import {
  PROBLEM_DETAILS_ERROR_MESSAGES,
  getApiErrorMessage,
} from '../apiError';

const CANONICAL_ERROR_CODES = [
  'VALIDATION_FAILED',
  'AUTH_UNAUTHORIZED',
  'AUTH_FORBIDDEN',
  'RESOURCE_NOT_FOUND',
  'CONFLICT',
  'INTERNAL_SERVER_ERROR',
  'CONTACT_NOT_FOUND',
  'FEEDBACK_NOT_FOUND',
  'POST_NOT_FOUND',
  'EVENT_NOT_FOUND',
  'EVENT_INVALID_DATE_RANGE',
  'EVENT_IN_THE_PAST',
  'EVENT_NOT_PUBLISHED',
  'EVENT_ENDED',
  'EVENT_FULL',
  'EVENT_ALREADY_REGISTERED',
  'DONATION_INVALID_AMOUNT',
  'PAYMENT_CREATION_FAILED',
  'PAYMENT_IDEMPOTENCY_KEY_REQUIRED',
  'PAYMENT_IDEMPOTENCY_KEY_INVALID',
  'PAYMENT_IDEMPOTENCY_CONFLICT',
  'PAYMENT_WEBHOOK_INVALID_SIGNATURE',
  'PAYMENT_WEBHOOK_AMOUNT_MISMATCH',
  'MEDIA_FILE_REQUIRED',
  'MEDIA_INVALID_FILE_TYPE',
  'MEDIA_FILE_TOO_LARGE',
  'MEDIA_UPLOAD_FAILED',
  'TURNSTILE_VERIFICATION_FAILED',
];

describe('PROBLEM_DETAILS_ERROR_MESSAGES and getApiErrorMessage', () => {
  it('maps all 28 canonical BE-03/FE-04 errorCodes to non-empty Vietnamese UI messages', () => {
    expect(Object.keys(PROBLEM_DETAILS_ERROR_MESSAGES)).toHaveLength(28);
    expect(Object.keys(PROBLEM_DETAILS_ERROR_MESSAGES)).toEqual(
      CANONICAL_ERROR_CODES
    );

    for (const errorCode of CANONICAL_ERROR_CODES) {
      const error = {
        response: {
          status: errorCode === 'INTERNAL_SERVER_ERROR' ? 500 : 400,
          data: {
            errorCode,
            detail: 'Raw English server detail that must not be shown',
          },
        },
      };

      const message = getApiErrorMessage(error, 'Fallback');
      expect(message).toBe(PROBLEM_DETAILS_ERROR_MESSAGES[errorCode]);
      expect(message.trim().length).toBeGreaterThan(0);
      expect(message).not.toBe('Raw English server detail that must not be shown');
      expect(message).not.toBe('Fallback');
    }
  });

  it('surfaces field validation error when VALIDATION_FAILED includes errors dictionary', () => {
    const arrayError = {
      response: {
        status: 400,
        data: {
          errorCode: 'VALIDATION_FAILED',
          errors: {
            Email: ['Email không đúng định dạng.'],
          },
        },
      },
    };
    expect(getApiErrorMessage(arrayError)).toBe('Email không đúng định dạng.');

    const stringError = {
      response: {
        status: 400,
        data: {
          errorCode: 'VALIDATION_FAILED',
          errors: {
            Amount: 'Số tiền ủng hộ tối thiểu 10.000đ.',
          },
        },
      },
    };
    expect(getApiErrorMessage(stringError)).toBe('Số tiền ủng hộ tối thiểu 10.000đ.');

    const emptyErrors = {
      response: {
        status: 400,
        data: {
          errorCode: 'VALIDATION_FAILED',
          errors: { Email: ['   '] },
        },
      },
    };
    expect(getApiErrorMessage(emptyErrors)).toBe(
      PROBLEM_DETAILS_ERROR_MESSAGES.VALIDATION_FAILED
    );
  });

  it('supports legacy EcoIdentity { message } payload fallback', () => {
    const error = {
      response: {
        status: 400,
        data: {
          message: 'Email hoặc mật khẩu không chính xác.',
        },
      },
    };

    expect(getApiErrorMessage(error, 'Fallback')).toBe(
      'Email hoặc mật khẩu không chính xác.'
    );
  });

  it('uses detail fallback only when status < 500 and never leaks 5xx untyped detail', () => {
    const client4xx = {
      response: {
        status: 422,
        data: {
          detail: 'Trường dữ liệu chưa hợp lệ.',
        },
      },
    };
    expect(getApiErrorMessage(client4xx, 'Fallback')).toBe(
      'Trường dữ liệu chưa hợp lệ.'
    );

    const server500 = {
      response: {
        status: 500,
        data: {
          detail: 'Npgsql.PostgresException: relation does not exist',
        },
      },
    };
    expect(getApiErrorMessage(server500, 'Lỗi hệ thống mặc định.')).toBe(
      'Lỗi hệ thống mặc định.'
    );

    const server503 = {
      response: {
        status: 503,
        data: {
          detail: 'Internal upstream stack trace',
        },
      },
    };
    expect(getApiErrorMessage(server503)).toBe(
      'Đã xảy ra lỗi. Vui lòng thử lại.'
    );
  });

  it('handles network errors and ECONNABORTED timeouts cleanly', () => {
    expect(getApiErrorMessage({ code: 'ECONNABORTED' })).toBe(
      'Yêu cầu quá thời gian phản hồi. Vui lòng thử lại.'
    );

    expect(getApiErrorMessage({ code: 'ERR_NETWORK' })).toBe(
      'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng.'
    );

    expect(getApiErrorMessage({ request: {} })).toBe(
      'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng.'
    );

    expect(getApiErrorMessage(new Error('Unexpected'), 'Custom fallback')).toBe(
      'Custom fallback'
    );
  });
});

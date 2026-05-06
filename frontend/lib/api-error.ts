type ApiErrorPayload = {
  error?: {
    code?: string;
    message?: string;
    details?: Array<{ message?: string }>;
  };
};

function tryParseApiError(error: unknown): ApiErrorPayload | null {
  if (!(error instanceof Error)) return null;
  try {
    return JSON.parse(error.message) as ApiErrorPayload;
  } catch {
    return null;
  }
}

export function getReadableApiError(error: unknown, fallback = 'Request failed') {
  const parsed = tryParseApiError(error);
  const code = parsed?.error?.code;
  const message = parsed?.error?.message;

  if (code === 'UNAUTHORIZED' && message === 'Invalid credentials') {
    return 'Неверный email или пароль.';
  }

  if (code === 'FORBIDDEN' && message === 'Email not verified') {
    return 'Подтвердите email перед входом в аккаунт.';
  }

  if (code === 'UNAUTHORIZED' && message === 'Invalid or expired verification link') {
    return 'Ссылка недействительна или устарела';
  }

  if (code === 'NOT_FOUND' && message === 'User with this email was not found') {
    return 'Пользователь с такой почтой не найден.';
  }

  if (code === 'VALIDATION_ERROR' && message === 'Passwords do not match') {
    return 'Пароли не совпадают.';
  }

  if (code === 'VALIDATION_ERROR' && parsed?.error?.details?.length) {
    const firstDetail = parsed.error.details[0]?.message;
    if (firstDetail) return `Ошибка ввода: ${firstDetail}`;
  }

  if (message) return message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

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

const MESSAGE_TRANSLATIONS: Record<string, string> = {
  'Invalid credentials': 'Неверный email или пароль.',
  'Email not verified': 'Подтвердите email перед входом в аккаунт.',
  'Invalid or expired verification link': 'Ссылка недействительна или устарела.',
  'Invalid or expired reset token': 'Ссылка для сброса пароля недействительна или устарела.',
  'Invalid refresh token': 'Сессия устарела. Войдите заново.',
  'Invalid Google token': 'Не удалось подтвердить вход через Google.',
  'User with this email was not found': 'Пользователь с такой почтой не найден.',
  'Passwords do not match': 'Пароли не совпадают.',
  'Email already in use': 'Пользователь с такой почтой уже существует.',
  'Unauthorized': 'Необходимо войти в аккаунт.',
  'Forbidden': 'Недостаточно прав для этого действия.',
  'Not Found': 'Запрошенные данные не найдены.',
  'Cannot PATCH': 'Не удалось обновить данные.',
  'Cannot POST': 'Не удалось отправить данные.',
  'Cannot GET': 'Не удалось загрузить данные.',
  'Cannot DELETE': 'Не удалось удалить данные.',
  'Internal server error': 'Внутренняя ошибка сервера. Попробуйте позже.',
  'Invalid request body': 'Проверьте введённые данные.',
  'Missing from/to query params': 'Не указан период для загрузки данных.',
  'Tag with this name already exists': 'Тег с таким названием уже существует.',
  'Tag not found': 'Тег не найден.',
  'Task not found': 'Задача не найдена.',
  'Parent task not found': 'Родительская задача не найдена.',
  'Dependency task not found': 'Задача-зависимость не найдена.',
  'Dependency not found': 'Зависимость не найдена.',
  'Task cannot depend on itself': 'Задача не может зависеть сама от себя.',
  'Circular dependency detected': 'Обнаружена циклическая зависимость между задачами.',
  'Time block not found': 'Блок времени не найден.',
  'Schedule entry not found': 'Запись расписания не найдена.',
  'Only task schedule entries can be moved': 'Перемещать можно только задачи в расписании.',
  'Schedule entry end must be later than start': 'Время окончания должно быть позже времени начала.',
  'Schedule snapshot not found': 'Сохранённая версия расписания не найдена.',
  'Google Calendar is not connected': 'Google Calendar не подключён.',
  'Missing user context for Google Calendar connect': 'Не удалось определить пользователя для подключения Google Calendar.',
  'Google callback is missing code or state': 'Google не вернул необходимые данные для входа.',
  'Google OAuth token exchange failed': 'Не удалось получить токены Google OAuth.',
  'Google OAuth did not return required tokens. Re-consent is required.': 'Google не вернул необходимые токены. Подключите аккаунт повторно.',
  'Google Calendar access was not granted with offline access': 'Google Calendar подключён без долгосрочного доступа. Подключите аккаунт повторно.',
  'Failed to refresh Google Calendar token': 'Не удалось обновить доступ к Google Calendar.',
  'Google profile response is incomplete': 'Google вернул неполные данные профиля.',
  'Invalid Google OAuth state': 'Сессия подключения Google устарела. Попробуйте ещё раз.',
  'GOOGLE_CLIENT_ID is not configured': 'На сервере не настроен GOOGLE_CLIENT_ID.',
  'GOOGLE_CLIENT_SECRET is not configured': 'На сервере не настроен GOOGLE_CLIENT_SECRET.',
  'Google token has no email': 'Google не вернул email аккаунта.',
  'NetworkError when attempting to fetch resource.': 'Не удалось подключиться к серверу.',
  'Failed to fetch': 'Не удалось подключиться к серверу.',
  'Load failed': 'Не удалось загрузить данные.',
};

function translateClassValidatorMessage(message: string) {
  const propertyMatch = message.match(/^property (.+) should not exist$/);
  if (propertyMatch) return `Поле "${propertyMatch[1]}" не поддерживается. Обновите страницу и попробуйте ещё раз.`;

  const mustBeEmail = message.match(/^(.+) must be an email$/);
  if (mustBeEmail) return `Поле "${mustBeEmail[1]}" должно содержать корректную почту.`;

  const mustBeString = message.match(/^(.+) must be a string$/);
  if (mustBeString) return `Поле "${mustBeString[1]}" должно быть строкой.`;

  const shouldNotBeEmpty = message.match(/^(.+) should not be empty$/);
  if (shouldNotBeEmpty) return `Поле "${shouldNotBeEmpty[1]}" не должно быть пустым.`;

  const minLength = message.match(/^(.+) must be longer than or equal to (\d+) characters$/);
  if (minLength) return `Поле "${minLength[1]}" должно быть не короче ${minLength[2]} символов.`;

  const enumMessage = message.match(/^(.+) must be one of the following values:/);
  if (enumMessage) return `Поле "${enumMessage[1]}" содержит неподдерживаемое значение.`;

  const isoDate = message.match(/^(.+) must be a valid ISO 8601 date string$/);
  if (isoDate) return `Поле "${isoDate[1]}" должно быть корректной датой.`;

  const numberMessage = message.match(/^(.+) must be a number/);
  if (numberMessage) return `Поле "${numberMessage[1]}" должно быть числом.`;

  return MESSAGE_TRANSLATIONS[message] ?? null;
}

function translateMessage(message: string) {
  if (MESSAGE_TRANSLATIONS[message]) return MESSAGE_TRANSLATIONS[message];

  for (const [raw, translated] of Object.entries(MESSAGE_TRANSLATIONS)) {
    if (message.includes(raw)) return translated;
  }

  return translateClassValidatorMessage(message);
}

export function getReadableApiError(error: unknown, fallback = 'Не удалось выполнить действие.') {
  const parsed = tryParseApiError(error);
  const code = parsed?.error?.code;
  const message = parsed?.error?.message;

  if (code === 'VALIDATION_ERROR' && parsed?.error?.details?.length) {
    const firstDetail = parsed.error.details[0]?.message;
    if (firstDetail) return translateMessage(firstDetail) ?? `Ошибка ввода: ${firstDetail}`;
  }

  if (message) return translateMessage(message) ?? message;
  if (error instanceof TypeError) return 'Не удалось подключиться к серверу. Проверьте, что backend запущен.';
  if (error instanceof Error && error.message) return translateMessage(error.message) ?? fallback;
  return fallback;
}

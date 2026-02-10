# QR Authenticator

Расширение для Safari на macOS для генерации кодов двухфакторной аутентификации (2FA/TOTP).

## Возможности

- ✅ Генерация 6-значных TOTP кодов
- ✅ Поддержка стандартного формата `otpauth://totp/...`
- ✅ Импорт из Google Authenticator (`otpauth-migration://offline?data=...`)
- ✅ Автоматическое обновление кодов каждые 30 секунд
- ✅ Визуальный таймер обратного отсчета
- ✅ Локальное хранение данных (все данные остаются на вашем устройстве)

## Установка

1. Откройте проект `qr_authicator.xcodeproj` в Xcode
2. Выберите схему сборки для вашего устройства
3. Нажмите Run (⌘R) для сборки и запуска приложения
4. В Safari откройте Настройки → Расширения
5. Включите "QR Authenticator"

## Использование

### Добавление аккаунта вручную

1. Нажмите кнопку "+ Добавить"
2. Выберите вкладку "Вручную"
3. Введите название аккаунта (например, "Google")
4. Введите секретный ключ (обычно предоставляется при настройке 2FA)
5. Нажмите "Сохранить"

### Импорт из otpauth:// URL

1. Нажмите кнопку "+ Добавить"
2. Выберите вкладку "Импорт"
3. Вставьте URL в формате:
   ```
   otpauth://totp/Google:user@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Google
   ```
4. Нажмите "Импортировать"

### Импорт из Google Authenticator

1. В приложении Google Authenticator выберите "Экспорт аккаунтов"
2. Отсканируйте QR-код или скопируйте URL (начинается с `otpauth-migration://`)
3. В расширении нажмите "+ Добавить" → "Импорт"
4. Вставьте скопированный URL
5. Нажмите "Импортировать"

Формат URL:
```
otpauth-migration://offline?data=BASE64_ENCODED_DATA
```

## Технические детали

### Алгоритм TOTP

Расширение использует стандартный алгоритм TOTP (RFC 6238):
- Временной шаг: 30 секунд
- Длина кода: 6 цифр
- Хеш-функция: HMAC-SHA1
- Кодирование ключа: Base32

### Формат otpauth-migration://

Google Authenticator использует Protocol Buffers для экспорта данных:
```protobuf
message MigrationPayload {
  repeated OtpParameters otp_parameters = 1;
}

message OtpParameters {
  bytes secret = 1;
  string name = 2;
  string issuer = 3;
  Algorithm algorithm = 4;
  DigitCount digits = 5;
  OtpType type = 6;
}
```

### Безопасность

- Все данные хранятся локально в `browser.storage.local`
- Секретные ключи не передаются на внешние серверы
- Коды генерируются на устройстве пользователя

## Структура проекта

```
qr_authicator Extension/Resources/
├── manifest.json          # Манифест расширения
├── popup.html            # UI расширения
├── popup.css             # Стили
├── popup.js              # Основная логика UI
├── totp.js               # TOTP алгоритм и парсинг
├── background.js         # Фоновый скрипт
└── _locales/en/
    └── messages.json     # Локализация
```

## Разработка

### Требования

- macOS 11.0+
- Xcode 13.0+
- Safari 15.0+

### Отладка

1. В Safari включите меню "Разработка" (Настройки → Дополнения)
2. Разработка → Веб-расширения → QR Authenticator
3. Откройте консоль для отладки

## Лицензия

MIT License

// Переключатели возможностей мини-аппа.
//
// PAID_PRINTING — платная печать (чистый лист без рекламы, двусторонняя печать).
//   Чтобы включить: true здесь, PAID_PRINTING=1 в backend/.env и подключить оплату.
// QR_PICKUP — печать начинается после скана QR на экране принтера.
//   Выключено: тестовый принтер без экрана, файл печатается сразу по кнопке.
export const PAID_PRINTING = false;
export const QR_PICKUP = false;

export const PRICE_PER_PAGE = 25;
export const MAX_COPIES = 5;

// Демо-данные для вёрстки. Позже их заменит ответ бэкенда.

export const user = {
  firstName: "Айжан",
  fullName: "Айжан Серикова",
  initials: "АС",
  referralLink: "t.me/printbot?start=ref_aizhan",
};

export const printPoint = {
  name: "Нархоз · главный корпус",
  location: "[Этаж и ориентир, например: 2 этаж, у входа в библиотеку]",
  hours: "Пн–Сб, 8:00–20:00",
  updated: "Обновлено 1 минуту назад",
  online: true,
  paper: { label: "Много", sheets: 360, percent: 72 },
  queue: { people: 2, waitMinutes: 3 },
  printedToday: { sheets: 418, students: 86 },
};

export const limits = {
  today: { left: 14, total: 20 },
  week: { left: 62, total: 100 },
  bonus: 20,
  chart: [
    { day: "пн", value: 14 },
    { day: "вт", value: 6 },
    { day: "ср", value: 0 },
    { day: "чт", value: 12 },
    { day: "пт", value: 6 },
    { day: "сб", value: 0 },
    { day: "вс", value: 0 },
  ],
};

// status: done | cancelled | error
export const history = [
  { id: 1, name: "Микроэкономика_билеты.pdf", type: "pdf", date: "Сегодня, 10:42", sheets: "6 листов", price: 0, status: "done" },
  { id: 2, name: "Курсовая_финансы.docx", type: "docx", date: "Вчера, 16:05", sheets: "24 листа", price: 600, status: "done" },
  { id: 3, name: "Эссе_английский.pdf", type: "pdf", date: "Вчера, 09:12", sheets: "3 листа", price: 0, status: "cancelled" },
  { id: 4, name: "Статистика_семинар_4.pdf", type: "pdf", date: "8 дек, 13:30", sheets: "12 листов", price: 0, status: "done" },
  { id: 5, name: "Реферат_история.docx", type: "docx", date: "8 дек, 11:02", sheets: "5 листов", note: "листы вернули", price: 0, status: "error" },
  { id: 6, name: "Бухучёт_задачи.pdf", type: "pdf", date: "7 дек, 15:48", sheets: "8 листов", price: 0, status: "done" },
  { id: 7, name: "Резюме_стажировка.pdf", type: "pdf", date: "6 дек, 18:20", sheets: "2 листа", price: 50, status: "done" },
];

export const friends = [
  { id: 1, initials: "ДК", name: "Данияр К.", tone: "indigo", status: "+10 начислено", credited: true },
  { id: 2, initials: "МА", name: "Мадина А.", tone: "pink", status: "+10 начислено", credited: true },
  { id: 3, initials: "ТН", name: "Тимур Н.", tone: "gray", status: "ждём первую печать", credited: false },
];

export const faq = [
  {
    q: "Почему на обороте реклама?",
    a: "Рекламодатели оплачивают бумагу и печать, поэтому для вас она бесплатная. Нужен чистый лист — выберите платный режим.",
  },
  {
    q: "Что будет, если печать сорвалась?",
    a: "Если принтер не напечатал файл, листы вернутся в ваш лимит автоматически. Если оплачивали — вернём деньги.",
  },
  {
    q: "Где хранятся мои файлы?",
    a: "Файлы хранятся только до печати и удаляются сразу после неё. Если не напечатали — удалятся через 10 минут.",
  },
  {
    q: "Можно ли печатать за друга?",
    a: "Лучше пригласите друга: он получит свои бесплатные листы, а вы — +10 бонусных.",
  },
];

export const adminStats = [
  { label: "Напечатано листов", value: "418" },
  { label: "Студентов", value: "86" },
  { label: "Платная печать", value: "1 250 ₸" },
  { label: "Сканов QR рекламы", value: "37" },
];

export const adminErrors = [
  { time: "14:05", text: "Замятие бумаги, лоток 2", status: "устранено" },
  { time: "11:20", text: "Нет связи с компьютером, 3 мин", status: "устранено" },
];

export const adPackages = [
  { name: "[Рекламодатель 1]", used: 640, total: 1000 },
  { name: "[Рекламодатель 2]", used: 310, total: 2500 },
];

// flag: suspicious | blocked
export const adminUsers = [
  { id: 1, initials: "АС", name: "Айжан Серикова", meta: "@aizhan_s · сегодня 6 · всего 212 листов" },
  { id: 2, initials: "ДК", name: "Данияр Касымов", meta: "@daniyar_k · сегодня 20 · всего 640 листов", flag: "suspicious", note: "Каждый день упирается в лимит. Возможно, печатает на продажу." },
  { id: 3, initials: "МА", name: "Мадина Ахметова", meta: "@madina_a · сегодня 0 · всего 98 листов" },
  { id: 4, initials: "НБ", name: "Нурлан Б.", meta: "@nurlan_b2 · заблокирован 8 дек", flag: "blocked", note: "3 аккаунта с одного номера телефона." },
  { id: 5, initials: "ТН", name: "Тимур Нурланов", meta: "@timur_n · сегодня 4 · всего 31 лист" },
];

export const formatPrice = (n) => `${n.toLocaleString("ru-RU")} ₸`;

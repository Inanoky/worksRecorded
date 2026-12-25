import { z } from "zod";

export const workerLanguageSchema = z.enum(["lv", "en", "ru"]);
export type WorkerLanguage = z.infer<typeof workerLanguageSchema>;

export const workerLanguageLabels: Record<WorkerLanguage, string> = {
  lv: "Latviešu",
  en: "English",
  ru: "Русский",
};

export function workerLanguage(value: unknown): WorkerLanguage {
  return workerLanguageSchema.safeParse(value).data ?? "lv";
}

export function workerLocale(language: WorkerLanguage) {
  return { lv: "lv-LV", en: "en-GB", ru: "ru-RU" }[language];
}

const translations = {
  menu: ["Izvēlne", "Menu", "Меню"],
  workerMenu: ["Darbinieks", "Worker", "Работник"],
  workTracking: ["Darba uzskaite", "Work tracking", "Учёт работ"],
  start: ["Uzsākt", "Start", "Начать"],
  openMenu: ["Atvērt izvēlni", "Open menu", "Открыть меню"],
  latestReports: ["Jaunākie ieraksti", "Latest reports", "Последние отчёты"],
  reopenMenu: [
    "Atveriet darbinieka izvēlni vēlreiz.",
    "Please reopen the worker menu.",
    "Откройте меню работника ещё раз.",
  ],
  submitWork: ["Iesniegt darbu", "Submit work", "Сдать работу"],
  additionalWork: ["Papildu darbs", "Additional work", "Дополнительная работа"],
  myReports: ["Mani ieraksti", "My reports", "Мои отчёты"],
  chooseAction: [
    "Ko vēlies darīt?",
    "What would you like to do?",
    "Что вы хотите сделать?",
  ],
  workSubmitted: [
    "Paldies, darbs ir iesniegts.",
    "Thank you, your work report has been submitted.",
    "Спасибо, отчёт о работе отправлен.",
  ],
  chooseWorkProject: [
    "Izvēlieties projektu",
    "Choose a project",
    "Выберите проект",
  ],
  projectLabel: ["Projekts", "Project", "Проект"],
  continueToWork: ["Turpināt", "Continue", "Продолжить"],
  projectUnavailable: [
    "Izvēlieties kādu no savas organizācijas projektiem.",
    "Choose a project from your organization.",
    "Выберите проект своей организации.",
  ],
  noAvailableProjects: [
    "Jūsu organizācijā nav pieejamu projektu. Sazinieties ar darbu vadītāju.",
    "There are no available projects in your organization. Contact your supervisor.",
    "В вашей организации нет доступных проектов. Свяжитесь с руководителем.",
  ],
  accessApproved: [
    "Piekļuve apstiprināta.",
    "Access approved.",
    "Доступ подтверждён.",
  ],
  workerAccessMenu: [
    "Piekļuve apstiprināta. Loma — Darbinieks. Raksti “Izvēlne”, lai atvērtu darbību sarakstu.",
    "Access approved. Role: worker. Send “Menu” to open the actions.",
    "Доступ подтверждён. Роль: работник. Отправьте «Меню», чтобы открыть список действий.",
  ],
  accessRevoked: [
    "Piekļuve projektam vairs nav pieejama. Sazinieties ar darbu vadītāju.",
    "You do not have access to this project. Contact your supervisor.",
    "Этот проект недоступен. Свяжитесь с руководителем работ.",
  ],
  actionFailed: [
    "Darbību neizdevās pabeigt.",
    "Could not complete the action.",
    "Не удалось выполнить действие.",
  ],
  formUnavailable: [
    "Darba forma pašlaik nav pieejama.",
    "The work form is currently unavailable.",
    "Форма отчёта сейчас недоступна.",
  ],
  startForm: [
    "Atveriet jaunu formu WhatsApp sarunā ar komandu “Darbs”.",
    "Send “Work” in WhatsApp to open a new form.",
    "Отправьте «Работа» в WhatsApp, чтобы открыть новую форму.",
  ],
  loadFailed: [
    "Formu nevar ielādēt. Rakstiet “Darbs”, lai mēģinātu vēlreiz.",
    "Could not load the form. Send “Work” to try again.",
    "Не удалось загрузить форму. Отправьте «Работа», чтобы повторить.",
  ],
  entryChanged: [
    "Ieraksts ir mainījies. Atveriet to vēlreiz sadaļā “Mani ieraksti”. Jaunai atskaitei čatā rakstiet “Darbs”.",
    "The report has changed. Reopen it from “My reports”. Send “Work” for a new report.",
    "Отчёт изменился. Откройте его снова в разделе «Мои отчёты». Для нового отчёта отправьте «Работа».",
  ],
  editExpired: [
    "Labojuma laiks ir beidzies. Atveriet ierakstu vēlreiz sadaļā “Mani ieraksti”. Jaunai atskaitei čatā rakstiet “Darbs”.",
    "The edit has expired. Reopen the report from “My reports”. Send “Work” for a new report.",
    "Время редактирования истекло. Откройте отчёт снова в разделе «Мои отчёты». Для нового отчёта отправьте «Работа».",
  ],
  entryUnavailable: [
    "Ieraksts nav pieejams.",
    "The report is unavailable.",
    "Отчёт недоступен.",
  ],
  entryApproved: [
    "Ieraksts jau ir apstiprināts. To vairs nevar labot.",
    "This report has already been approved. Editing is closed.",
    "Отчёт уже утверждён. Редактирование закрыто.",
  ],
  entryApprovedTitle: [
    "Ieraksts apstiprināts",
    "Report approved",
    "Отчёт утверждён",
  ],
  formInvite: [
    "Norādi stundas, paveikto darbu un fotoattēlus.",
    "Enter your hours, completed work and photos.",
    "Укажите время работы, выполненную работу и фотографии.",
  ],
  editInvite: [
    "Pārbaudi un labo iesniegtā darba datus.",
    "Review and edit your submitted report.",
    "Проверьте и исправьте отправленный отчёт.",
  ],
  openForm: ["Atvērt darba formu", "Open work form", "Открыть форму"],
  openEdit: ["Atvērt labojumu", "Open report to edit", "Открыть для правки"],
  awaitingApproval: [
    "Gaida apstiprinājumu",
    "Awaiting approval",
    "Ожидает проверки",
  ],
  approved: ["Apstiprināts", "Approved", "Утверждён"],
  noDate: ["Datums nav norādīts", "No date given", "Дата не указана"],
  noWork: ["Darbs", "Work", "Работа"],
  olderReports: ["Vecāki ieraksti", "Older reports", "Старые отчёты"],
  noOlderReports: [
    "Vecāku ierakstu nav.",
    "There are no older reports.",
    "Более ранних отчётов нет.",
  ],
  noReports: [
    "Tev vēl nav iesniegtu darbu.",
    "You have not submitted any reports yet.",
    "Вы пока не отправили ни одного отчёта.",
  ],
  reportNumber: [
    "Ieraksts Nr. {number}",
    "Report no. {number}",
    "Отчёт № {number}",
  ],
  chooseReport: [
    "Izvēlies iesniegto darbu.",
    "Choose a submitted report.",
    "Выберите отправленный отчёт.",
  ],
  edit: ["Labot", "Edit", "Изменить"],
  edited: ["Labots", "Edited", "Изменён"],
  formTitle: ["Darba ievade", "Work report", "Отчёт о работе"],
  editTitle: [
    "Labot ierakstu Nr. {number}",
    "Edit report no. {number}",
    "Правка отчёта № {number}",
  ],
  dateLabel: ["Darba datums", "Work date", "Дата работы"],
  workLabel: ["Paveiktais darbs", "Completed work", "Выполненная работа"],
  locationLabel: ["Darba vieta", "Work location", "Место работы"],
  durationLabel: ["Darba ilgums", "Time spent", "Время работы"],
  startTimeLabel: ["Sākuma laiks *", "Start time *", "Начало работы *"],
  endTimeLabel: ["Beigu laiks *", "End time *", "Конец работы *"],
  timeHint: [
    "Formāts HH:MM, piem. 07:30.",
    "Use HH:MM, e.g. 07:30.",
    "Формат ЧЧ:ММ, напр. 07:30.",
  ],
  wrongTimeRange: [
    "Ievadiet darba sākuma un beigu laiku formātā HH:MM.",
    "Enter the start and end times in HH:MM format.",
    "Укажите время начала и окончания в формате ЧЧ:ММ.",
  ],
  wrongStartTime: [
    "Ievadiet derīgu sākuma laiku.",
    "Enter a valid start time.",
    "Укажите верное время начала.",
  ],
  wrongEndTime: [
    "Ievadiet derīgu beigu laiku.",
    "Enter a valid end time.",
    "Укажите верное время окончания.",
  ],
  endBeforeStart: [
    "Beigu laikam jābūt vēlākam par sākuma laiku.",
    "End time must be later than start time.",
    "Время окончания должно быть позже времени начала.",
  ],
  customDuration: ["Cits ilgums", "Custom duration", "Другое время"],
  hoursLabel: ["Stundas", "Hours", "Часы"],
  hoursHint: [
    "Ievadiet no 0 līdz 24 stundām.",
    "Enter 0 to 24 hours.",
    "Укажите от 0 до 24 часов.",
  ],
  minutesLabel: ["Minūtes", "Minutes", "Минуты"],
  minutesHint: [
    "Ievadiet no 0 līdz 59 minūtēm.",
    "Enter 0 to 59 minutes.",
    "Укажите от 0 до 59 минут.",
  ],
  hoursUnit: ["h", "h", "ч"],
  minutesUnit: ["min", "min", "мин"],
  quantityKind: ["Apjoma veids", "Quantity type", "Вид объёма"],
  units: ["Darba mērvienībā", "In work units", "В единицах работы"],
  percent: ["Procentos no plāna", "Percentage of plan", "В процентах от плана"],
  percentLabel: ["Apjoms (%)", "Quantity (%)", "Объём (%)"],
  percentHint: [
    "No Forma 2 plāna. Ievadiet veselu skaitli no 1 līdz 100.",
    "Of the Forma 2 plan. Enter a whole number from 1 to 100.",
    "От плана Forma 2. Введите целое число от 1 до 100.",
  ],
  quantityLabel: ["Apjoms ({unit})", "Quantity ({unit})", "Объём ({unit})"],
  defaultQuantity: [
    "Izpildītais apjoms",
    "Completed quantity",
    "Выполненный объём",
  ],
  chooseWorkForUnit: [
    "Izvēlieties darbu, lai redzētu mērvienību.",
    "Choose work to see its unit.",
    "Выберите работу, чтобы увидеть единицу.",
  ],
  integerHint: [
    "Ievadiet veselu skaitli.",
    "Enter a whole number.",
    "Введите целое число.",
  ],
  decimalHint: [
    "Decimāldaļai lietojiet komatu vai punktu.",
    "Use a point or comma for decimals.",
    "Для дробей используйте точку или запятую.",
  ],
  planned: [
    "Plānotais apjoms {amount}.",
    "Planned quantity {amount}.",
    "Плановый объём {amount}.",
  ],
  remaining: ["Atlikums {amount}", "Remaining {amount}", "Остаток {amount}"],
  nearQuantityLimit: ["Tuvojas limits", "Near limit", "Скоро предел"],
  quantityLimitReached: [
    "Apjoma limits sasniegts. Kopīgu darbu var iesniegt ar tā paša darba apjomu.",
    "Quantity limit reached. Use the same quantity to log shared work.",
    "Лимит объёма достигнут. Для общей работы укажите тот же объём.",
  ],
  photosLabel: ["Darba fotoattēli", "Work photos", "Фото работы"],
  commentsLabel: ["Komentārs", "Comment", "Комментарий"],
  savedPhotos: [
    "Jau pievienotie fotoattēli ({count})",
    "Previously added photos ({count})",
    "Ранее добавленные фото ({count})",
  ],
  chosenPhotos: [
    "Atlasītie fotoattēli ({count})",
    "Selected photos ({count})",
    "Выбранные фото ({count})",
  ],
  previewButton: ["Pārbaudīt ievadi", "Review report", "Проверить отчёт"],
  previewTitle: [
    "Darba priekšskatījums",
    "Review work report",
    "Проверка отчёта",
  ],
  editPreviewTitle: [
    "Labojuma priekšskatījums",
    "Review changes",
    "Проверка изменений",
  ],
  previewInstruction: [
    "Pārbaudiet ievadi un iesniedziet atskaiti darbu vadītājam.",
    "Check the details and submit the report to your supervisor.",
    "Проверьте данные и отправьте отчёт руководителю.",
  ],
  saveButton: ["Saglabāt atskaiti", "Save report", "Сохранить отчёт"],
  saveEditButton: ["Saglabāt labojumu", "Save changes", "Сохранить правки"],
  savedTitle: ["Atskaite saglabāta", "Report saved", "Отчёт сохранён"],
  editedTitle: ["Labojums saglabāts", "Changes saved", "Правки сохранены"],
  firstToday: [
    "Paldies! Šī ir tava pirmā šodienas atskaite šajā projektā.",
    "Thank you! This is your first report in this project today.",
    "Спасибо! Это ваш первый отчёт в этом проекте сегодня.",
  ],
  moreToday: [
    "Paldies! Arī šī atskaite ir saglabāta.",
    "Thank you! This report has also been saved.",
    "Спасибо! Этот отчёт тоже сохранён.",
  ],
  editSaved: [
    "Paldies! Ieraksts ir atjaunināts.",
    "Thank you! The report has been updated.",
    "Спасибо! Отчёт обновлён.",
  ],
  noChanges: [
    "Ievadītie dati sakrīt ar esošajiem.",
    "The report details are unchanged.",
    "Данные отчёта остались прежними.",
  ],
  numberLabel: [
    "Žurnāla ieraksta numurs",
    "Site diary report number",
    "Номер записи в журнале",
  ],
  close: ["Atgriezties čatā", "Return to chat", "Вернуться в чат"],
  unavailableTitle: [
    "Forma nav pieejama",
    "Form unavailable",
    "Форма недоступна",
  ],
  wrongInput: [
    "Pārbaudiet datumu, stundas, apjomu un fotoattēlu skaitu.",
    "Check the date, hours, quantity and number of photos.",
    "Проверьте дату, время, объём и число фотографий.",
  ],
  wrongDuration: [
    "Darba laiks vienā atskaitē ir no 1 minūtes līdz 24 stundām.",
    "Enter between 1 minute and 24 hours per report.",
    "Укажите от 1 минуты до 24 часов в одном отчёте.",
  ],
  workOrPlaceChanged: [
    "Darba vai vietas izvēle ir mainījusies. Izvēlieties to vēlreiz.",
    "The work or location options have changed. Choose again.",
    "Список работ или мест изменился. Сделайте выбор заново.",
  ],
  wrongPercent: [
    "Ievadiet veselus procentus no 1 līdz 100.",
    "Enter a whole percentage from 1 to 100.",
    "Введите целый процент от 1 до 100.",
  ],
  percentMissingPlan: [
    "Pozīcijai vajadzīgs plānotais apjoms Forma 2. Izvēlieties darba mērvienību.",
    "This item needs a planned quantity in Forma 2. Choose work units.",
    "Для позиции нужен плановый объём в Forma 2. Выберите единицы работы.",
  ],
  percentRoundsToZero: [
    "Noapaļotais apjoms ir mazāks par {amount} {unit}. Ievadiet apjomu darba mērvienībā.",
    "The rounded quantity is below {amount} {unit}. Enter the quantity in work units.",
    "Округлённый объём меньше {amount} {unit}. Введите объём в единицах работы.",
  ],
  wrongAmount: [
    "Ievadiet apjomu, kas lielāks par nulli.",
    "Enter a quantity greater than zero.",
    "Введите объём больше нуля.",
  ],
  wrongInteger: [
    "Mērvienībai {unit} ievadiet veselu skaitli.",
    "Enter a whole number for {unit}.",
    "Введите целое число для единицы {unit}.",
  ],
  exceedsPlan: [
    "Apjoms pārsniedz šīs pozīcijas plānu ({amount} {unit}).",
    "The quantity exceeds the plan for this item ({amount} {unit}).",
    "Объём превышает план по этой позиции ({amount} {unit}).",
  ],
  exceedsRemaining: [
    "Apjoms pārsniedz šīs pozīcijas atlikumu ({amount} {unit}).",
    "The quantity exceeds the remaining amount ({amount} {unit}).",
    "Объём превышает остаток по позиции ({amount} {unit}).",
  ],
  repeatedPhoto: [
    "Viens fotoattēls pievienots vairākas reizes.",
    "The same photo was attached more than once.",
    "Одна фотография добавлена несколько раз.",
  ],
  changedReport: [
    "Ievade ir mainījusies. Pārbaudiet ievadi vēlreiz.",
    "The values have changed. Review them again.",
    "Введённые данные изменились. Проверьте их ещё раз.",
  ],
  saveFailed: [
    "Atskaiti neizdevās saglabāt. Mēģiniet vēlreiz.",
    "Could not save the report. Try again.",
    "Не удалось сохранить отчёт. Попробуйте ещё раз.",
  ],
  photosFailed: [
    "Fotoattēlus neizdevās saglabāt. Mēģiniet vēlreiz vai pievienojiet tos no jauna.",
    "Could not save the photos. Try again or attach them again.",
    "Не удалось сохранить фотографии. Повторите попытку или добавьте их снова.",
  ],
  tooManyPhotos: [
    "Vienam ierakstam var pievienot līdz 10 fotoattēliem.",
    "You can attach up to 10 photos per report.",
    "К одному отчёту можно приложить до 10 фотографий.",
  ],
  missingCatalog: [
    "Pārbaudiet, vai projektam ir Forma 2 darbu pozīcijas un vietu saraksts (līdz 200 izvēlēm katrā).",
    "Check that the project has Forma 2 work items and locations (up to 200 options in each list).",
    "Проверьте наличие работ Forma 2 и мест в проекте (до 200 вариантов в каждом списке).",
  ],
  changeDate: ["Datums", "Date", "Дата"],
  changeWork: ["Darbs", "Work", "Работа"],
  changeLocation: ["Vieta", "Location", "Место"],
  changeDuration: ["Ilgums", "Duration", "Время"],
  changeTimeRange: ["Darba laiks", "Work time", "Время работы"],
  changeQuantity: ["Apjoms", "Quantity", "Объём"],
  changeUnit: ["Mērvienība", "Unit", "Единица измерения"],
  changeWorkers: ["Darbinieku skaits", "Number of workers", "Количество работников"],
  changePhotos: ["Fotoattēli", "Photos", "Фото"],
  changeComments: ["Piezīmes", "Notes", "Примечания"],
  changeWeather: ["Laikapstākļi", "Weather", "Погода"],
  changeDateCustom1: ["Papildu datums 1", "Additional date 1", "Дополнительная дата 1"],
  changeDateCustom2: ["Papildu datums 2", "Additional date 2", "Дополнительная дата 2"],
  changeLocationCustom1: ["Papildu lokācija 1", "Additional location 1", "Дополнительное место 1"],
  changeLocationCustom2: ["Papildu lokācija 2", "Additional location 2", "Дополнительное место 2"],
  changeWorkCustom1: ["Papildu darba lauks 1", "Additional work field 1", "Дополнительное поле работы 1"],
  changeWorkCustom2: ["Papildu darba lauks 2", "Additional work field 2", "Дополнительное поле работы 2"],
  changeCommentsCustom1: ["Papildu komentāri 1", "Additional comments 1", "Дополнительные комментарии 1"],
  changeCommentsCustom2: ["Papildu komentāri 2", "Additional comments 2", "Дополнительные комментарии 2"],
} as const satisfies Record<string, readonly [string, string, string]>;

const languageIndex: Record<WorkerLanguage, number> = { lv: 0, en: 1, ru: 2 };

export type WorkerText = keyof typeof translations;

export function workerText(
  language: WorkerLanguage,
  key: WorkerText,
  values?: Record<string, string | number>,
) {
  const text = translations[key][languageIndex[language]];
  return values
    ? text.replace(/\{(\w+)\}/g, (match, name) =>
        Object.hasOwn(values, name) ? String(values[name]) : match,
      )
    : text;
}

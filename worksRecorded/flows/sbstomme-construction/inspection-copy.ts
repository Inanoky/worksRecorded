import type { WorkerLanguage } from "./whatsapp-language";

export const inspectionDiaryLabel = "Pieņemšanas kontrole";

const messages = {
	title: [inspectionDiaryLabel, "Acceptance check", "Приёмочный контроль"],
	start: ["Atvērt kontroli", "Open inspection", "Открыть проверку"],
	invite: [
		"Norādi piegādātāju vai darbu izpildītāju un pārbaudes rezultātu.",
		"Enter the supplier or contractor and the inspection result.",
		"Укажите поставщика или подрядчика и результат проверки.",
	],
	project: ["Projekts", "Project", "Проект"],
	next: ["Turpināt", "Continue", "Продолжить"],
	supplier: ["Piegādātājs", "Supplier", "Поставщик"],
	supplierHint: [
		"Uzņēmums, darbu izpildītājs vai pašnodarbinātais",
		"Company, contractor or freelancer",
		"Компания, подрядчик или самозанятый",
	],
	date: ["Pārbaudes datums", "Inspection date", "Дата проверки"],
	problems: ["Pārbaudes rezultāts", "Inspection result", "Результат проверки"],
	hasDefects: ["Ir defekti", "Defects found", "Есть дефекты"],
	defectTypes: ["Defektu veids", "Defect types", "Виды дефектов"],
	defectPhoto: ["Defekta foto", "Defect photo", "Фото дефекта"],
	notes: ["Apraksts", "Description", "Описание"],
	photos: ["Pievienot foto", "Add photos", "Добавить фото"],
	photoHelp: [
		"Konstatējot jebkuru defektu, obligāti pievieno vismaz vienu foto.",
		"At least one photo is required if any defect is found.",
		"При любом дефекте необходимо приложить хотя бы одно фото.",
	],
	photoRequired: [
		"Pievieno vismaz vienu defekta foto.",
		"Attach at least one photo of the defect.",
		"Приложите хотя бы одно фото дефекта.",
	],
	invalidPhotos: [
		"Neizdevās nolasīt fotoattēlus. Pievieno tos vēlreiz.",
		"Could not read the photos. Attach them again.",
		"Не удалось прочитать фотографии. Добавьте их ещё раз.",
	],
	review: ["Pārbaudīt ievadi", "Review inspection", "Проверить данные"],
	save: ["Iesniegt kontroli", "Submit inspection", "Отправить проверку"],
	saved: ["Kontrole iesniegta", "Inspection submitted", "Проверка отправлена"],
	submitted: [
		"Paldies, pieņemšanas kontrole ir iesniegta.",
		"Thank you, your acceptance check has been submitted.",
		"Спасибо, приёмочный контроль отправлен.",
	],
	pending: [
		"Gaida apstiprinājumu",
		"Awaiting approval",
		"Ожидает подтверждения",
	],
	close: ["Atgriezties čatā", "Return to chat", "Вернуться в чат"],
	unavailable: [
		"Pieņemšanas kontrole šajā projektā tev nav pieejama.",
		"You do not have permission to submit in this project.",
		"У вас нет доступа к проверкам этого проекта.",
	],
	invalid: [
		"Pārbaudi piegādātāju, datumu un rezultātu. Bez defektiem izvēlies vienu atbilstošo atbildi.",
		"Check the supplier, date and result. If there are no defects, select only that option.",
		"Проверьте поставщика, дату и результат. Если дефектов нет, выберите только этот вариант.",
	],
	invalidSupplier: [
		"Norādi piegādātāju vai darbu izpildītāju.",
		"Enter the supplier or contractor.",
		"Укажите поставщика или подрядчика.",
	],
	invalidDate: [
		"Norādi derīgu pārbaudes datumu, kas nav nākotnē.",
		"Select a valid inspection date that is not in the future.",
		"Укажите допустимую дату проверки, не позднее сегодняшней.",
	],
	invalidProblems: [
		"Izvēlies rezultātu. Bez defektiem izvēlies tikai šo atbildi.",
		"Select a result. If there are no defects, select only that option.",
		"Выберите результат. Если дефектов нет, выберите только этот вариант.",
	],
	invalidDescription: [
		"Apraksts nedrīkst pārsniegt 1000 rakstzīmes.",
		"The description must be at most 1000 characters.",
		"Описание должно содержать не более 1000 символов.",
	],
	saveFailed: [
		"Kontroli neizdevās saglabāt. Mēģini vēlreiz.",
		"Could not save the inspection. Try again.",
		"Не удалось сохранить проверку. Попробуйте ещё раз.",
	],
} as const;

export function inspectionText(
	language: WorkerLanguage,
	name: keyof typeof messages,
) {
	return messages[name][language === "en" ? 1 : language === "ru" ? 2 : 0];
}

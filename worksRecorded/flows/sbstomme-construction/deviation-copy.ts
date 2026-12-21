import type { WorkerLanguage } from "./whatsapp-language";

export const deviationTimeZone = "Europe/Stockholm";
export const deviationDiaryLabel = "Neatbilstības";

const copy = {
	title: [deviationDiaryLabel, "Nonconformity report", "Несоответствия"],
	invite: [
		"Apraksti, kas notika un kā to varētu novērst.",
		"Describe what happened and how it could be fixed.",
		"Опишите, что произошло и как это можно исправить.",
	],
	open: ["Atvērt ziņojumu", "Open report", "Открыть отчёт"],
	choose: ["Izvēlies projektu", "Choose a project", "Выберите проект"],
	project: ["Projekts", "Project", "Проект"],
	next: ["Turpināt", "Continue", "Продолжить"],
	address: ["Adrese", "Address", "Адрес"],
	noAddress: ["Nav norādīta", "Not set", "Не указан"],
	date: ["Datums", "Date", "Дата"],
	author: ["Sastādītājs", "Reported by", "Автор"],
	worker: ["Darbinieks", "Worker", "Работник"],
	description: ["Kas notika?", "What happened?", "Что произошло?"],
	fix: ["Kā to novērst?", "Proposed fix", "Как это исправить?"],
	costs: ["Aptuvenās izmaksas", "Estimated costs", "Примерные затраты"],
	amount: ["Ievadīt summu", "Enter an amount", "Указать сумму"],
	amountField: ["Summa", "Amount", "Сумма"],
	pending: ["Tiks precizētas", "To be confirmed", "Будут уточнены"],
	photos: ["Pievienot foto", "Add photos", "Добавить фото"],
	photoCount: ["Pievienotie foto", "Photos attached", "Прикреплено фото"],
	review: ["Pārbaudīt ziņojumu", "Review report", "Проверить отчёт"],
	submit: ["Iesniegt ziņojumu", "Submit report", "Отправить отчёт"],
	saved: ["Ziņojums iesniegts", "Report submitted", "Отчёт отправлен"],
	openStatus: ["Atvērts", "Open", "Открыт"],
	close: ["Atgriezties čatā", "Return to chat", "Вернуться в чат"],
	unavailable: [
		"Atver jaunu neatbilstības ziņojumu no WhatsApp izvēlnes.",
		"Open a new nonconformity report from the WhatsApp menu.",
		"Откройте новый отчёт в меню WhatsApp.",
	],
	invalid: [
		"Pārbaudi aprakstu, risinājumu un izmaksas. Summai lieto līdz divām zīmēm aiz komata.",
		"Check the description, proposed fix and costs. Use up to two decimal places.",
		"Проверьте описание, решение и сумму. Укажите не более двух знаков после запятой.",
	],
	saveFailed: [
		"Ziņojumu neizdevās saglabāt. Pārbaudi savienojumu un mēģini vēlreiz.",
		"Couldn't save the report. Check your connection and try again.",
		"Не удалось сохранить отчёт. Проверьте подключение и повторите попытку.",
	],
} as const;

export function deviationText(
	language: WorkerLanguage,
	name: keyof typeof copy,
) {
	return copy[name][language === "en" ? 1 : language === "ru" ? 2 : 0];
}

export function deviationNumber(number: number) {
	return `N-${String(number).padStart(4, "0")}`;
}

export function parseDeviationNumber(value: string) {
	const match = /^N-(\d{1,10})$/i.exec(value.trim());
	const number = Number(match?.[1]);
	return Number.isInteger(number) && number > 0 && number <= 2_147_483_647
		? number
		: null;
}

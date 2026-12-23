import "server-only";

import * as XLSX from "xlsx";
import {
	type ClientAdditionalFile,
	type ClientAdditionalImage,
	clientAdditionalLabels,
	clientAdditionalPhotoLimit,
	clientAdditionalWorksSchema,
	totalClientAdditionalQuantity,
} from "./client-additional-report";
import { publicClientText } from "./client-weekly-report";

type Cell = string | number | null;
const relationships =
	"http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const xmlDeclaration =
	'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const emuPerPixel = 9525;
const headerRow = 4;

function createSheet(
	workbook: XLSX.WorkBook,
	name: string,
	metadata: Cell[][],
	headers: string[],
	rows: Cell[][],
	widths: number[],
	quantityColumn?: number,
) {
	const sheet = XLSX.utils.aoa_to_sheet([...metadata, [], headers, ...rows]);
	sheet["!cols"] = widths.map((wch) => ({ wch }));
	if (quantityColumn !== undefined) {
		for (let index = 0; index < rows.length; index++) {
			const cell =
				sheet[
					XLSX.utils.encode_cell({
						r: headerRow + 1 + index,
						c: quantityColumn,
					})
				];
			if (cell?.t === "n") cell.z = Number.isInteger(cell.v) ? "0" : "0.######";
		}
	}
	if (rows.length)
		sheet["!autofilter"] = {
			ref: XLSX.utils.encode_range({
				s: { r: headerRow, c: 0 },
				e: { r: headerRow + rows.length, c: headers.length - 1 },
			}),
		};
	XLSX.utils.book_append_sheet(workbook, sheet, name);
	return sheet;
}

function photoSize(photo: ClientAdditionalImage) {
	const scale = Math.min(1, 350 / photo.width, 240 / photo.height);
	return {
		width: Math.round(photo.width * scale),
		height: Math.round(photo.height * scale),
	};
}

function embedWorksheetPhotos(bytes: Buffer, photos: ClientAdditionalImage[]) {
	const archive = XLSX.CFB.read(bytes, { type: "buffer" });
	const add = (path: string, value: string | Uint8Array) =>
		XLSX.CFB.utils.cfb_add(archive, path, Buffer.from(value));
	const originalXml = (path: string) => {
		const entry = XLSX.CFB.find(archive, path);
		if (!entry?.content) throw new Error("Excel sheet is missing.");
		return Buffer.from(entry.content).toString("utf8");
	};
	const sheetPath = "/xl/worksheets/sheet3.xml";
	add(
		sheetPath,
		originalXml(sheetPath).replace(
			"</worksheet>",
			'<drawing r:id="rId1"/></worksheet>',
		),
	);
	const contentTypesPath = "/[Content_Types].xml";
	add(
		contentTypesPath,
		originalXml(contentTypesPath).replace(
			"</Types>",
			'<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>',
		),
	);
	const packageRelationships =
		"http://schemas.openxmlformats.org/package/2006/relationships";
	add(
		"/xl/worksheets/_rels/sheet3.xml.rels",
		`${xmlDeclaration}<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${relationships}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`,
	);
	const anchors: string[] = [];
	const imageRelationships: string[] = [];
	for (const [index, photo] of photos.entries()) {
		const id = index + 1;
		const size = photoSize(photo);
		const cx = size.width * emuPerPixel;
		const cy = size.height * emuPerPixel;
		const imageFile = `additional-photo-${id}.jpg`;
		add(`/xl/media/${imageFile}`, photo.jpeg);
		imageRelationships.push(
			`<Relationship Id="rId${id}" Type="${relationships}/image" Target="../media/${imageFile}"/>`,
		);
		anchors.push(
			`<xdr:oneCellAnchor><xdr:from><xdr:col>1</xdr:col><xdr:colOff>38100</xdr:colOff><xdr:row>${headerRow + 1 + index}</xdr:row><xdr:rowOff>38100</xdr:rowOff></xdr:from><xdr:ext cx="${cx}" cy="${cy}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="Photo ${id}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`,
		);
	}
	add(
		"/xl/drawings/drawing1.xml",
		`${xmlDeclaration}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${relationships}">${anchors.join("")}</xdr:wsDr>`,
	);
	add(
		"/xl/drawings/_rels/drawing1.xml.rels",
		`${xmlDeclaration}<Relationships xmlns="${packageRelationships}">${imageRelationships.join("")}</Relationships>`,
	);
	return new Uint8Array(
		XLSX.CFB.write(archive, {
			fileType: "zip",
			type: "buffer",
			compression: true,
		}),
	);
}

export async function buildClientAdditionalWorkbook(
	args: ClientAdditionalFile,
) {
	const works = clientAdditionalWorksSchema.parse(args.works);
	if (args.photos.length > clientAdditionalPhotoLimit)
		throw new Error("Papildu darbu atskaitē atļauti līdz desmit foto.");
	const t = clientAdditionalLabels[args.language];
	const metadata: Cell[][] = [
		[t.title],
		[t.project, publicClientText(args.projectName) || t.project],
		[t.period, `${args.period.from} – ${args.period.through}`],
	];
	const workbook = XLSX.utils.book_new();
	createSheet(
		workbook,
		t.summary,
		metadata,
		[t.code, t.work, t.unit, t.total, t.unmeasured],
		works.map((work) => [
			work.code,
			work.name,
			work.unit,
			totalClientAdditionalQuantity(work),
			work.entries.filter((entry) => entry.quantity === null).length,
		]),
		[17, 58, 12, 19, 26],
		3,
	);
	createSheet(
		workbook,
		t.records,
		metadata,
		[t.code, t.work, t.date, t.location, t.quantity, t.unit, t.description],
		works.flatMap((work) =>
			work.entries.map((entry) => [
				work.code,
				work.name,
				entry.date,
				entry.location,
				entry.quantity,
				work.unit,
				entry.description,
			]),
		),
		[17, 42, 14, 24, 15, 12, 70],
		4,
	);
	if (args.photos.length) {
		const sheet = createSheet(
			workbook,
			t.photos,
			metadata,
			[t.code, t.photos],
			args.photos.map((photo) => [photo.reference, ""]),
			[58, 56],
		);
		sheet["!rows"] = [
			...Array.from({ length: headerRow + 1 }, () => ({})),
			...args.photos.map((photo) => ({
				hpt: Math.max(50, photoSize(photo).height * 0.75 + 12),
			})),
		];
		delete sheet["!autofilter"];
	}
	const bytes = XLSX.write(workbook, {
		bookType: "xlsx",
		type: "buffer",
		compression: true,
	}) as Buffer;
	return args.photos.length
		? embedWorksheetPhotos(bytes, args.photos)
		: new Uint8Array(bytes);
}

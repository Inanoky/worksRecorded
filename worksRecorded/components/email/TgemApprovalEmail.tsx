import {
	Body,
	Button,
	Container,
	Head,
	Heading,
	Hr,
	Html,
	Preview,
	Section,
	Text,
} from "@react-email/components";

export function TgemApprovalEmail({
	reference,
	documentUrl,
}: {
	reference: string;
	documentUrl: string;
}) {
	return (
		<Html lang="lv">
			<Head>
				<meta content="width=device-width, initial-scale=1.0" name="viewport" />
			</Head>
			<Preview>Jums ir dokuments, kas gaida apstiprinājumu TGEM.</Preview>
			<Body
				style={{
					backgroundColor: "#eff4fb",
					fontFamily: "Arial, Helvetica, sans-serif",
					margin: 0,
					padding: "32px 12px",
					color: "#14233a",
				}}
			>
				<Container
					style={{
						backgroundColor: "#ffffff",
						border: "1px solid #dde5ef",
						borderTop: "4px solid #214ea3",
						borderRadius: "8px",
						maxWidth: "600px",
						width: "100%",
					}}
				>
					<Section style={{ padding: "28px 28px 0" }}>
						<Text
							style={{
								color: "#214ea3",
								fontSize: "28px",
								fontWeight: 800,
								letterSpacing: "-1px",
								lineHeight: "32px",
								margin: 0,
							}}
						>
							TGEM
						</Text>
						<Text
							style={{
								color: "#66758b",
								fontSize: "12px",
								lineHeight: "18px",
								margin: "4px 0 0",
							}}
						>
							Rēķinu apstiprināšana
						</Text>
					</Section>
					<Section style={{ padding: "28px" }}>
						<Text
							style={{
								color: "#214ea3",
								fontSize: "11px",
								fontWeight: 700,
								letterSpacing: "1px",
								lineHeight: "16px",
								margin: "0 0 12px",
								textTransform: "uppercase",
							}}
						>
							Nepieciešama Jūsu darbība
						</Text>
						<Heading
							as="h1"
							style={{
								fontFamily: "Georgia, Times New Roman, serif",
								fontSize: "29px",
								fontWeight: 400,
								letterSpacing: "-0.5px",
								lineHeight: "36px",
								margin: "0 0 18px",
							}}
						>
							Jūsu apstiprinājums ir nepieciešams
						</Heading>
						<Text
							style={{
								fontSize: "15px",
								lineHeight: "24px",
								margin: "0 0 24px",
							}}
						>
							Jūs esat nākamais dokumenta apstiprinātājs. Pārskatiet dokumentu
							un pieņemiet lēmumu TGEM.
						</Text>
						<Section
							style={{
								backgroundColor: "#f5f8fc",
								borderLeft: "3px solid #214ea3",
								padding: "16px 18px",
								margin: "0 0 24px",
							}}
						>
							<Text
								style={{
									color: "#66758b",
									fontSize: "12px",
									lineHeight: "18px",
									margin: "0 0 6px",
								}}
							>
								Dokumenta atsauce
							</Text>
							<Text
								style={{
									fontFamily: "Courier New, monospace",
									fontSize: "18px",
									fontWeight: 700,
									letterSpacing: "1px",
									lineHeight: "24px",
									margin: "0 0 8px",
								}}
							>
								{reference}
							</Text>
							<Text
								style={{
									color: "#66758b",
									fontSize: "12px",
									lineHeight: "19px",
									margin: 0,
								}}
							>
								Dokumenta dati un pielikumi ir redzami tikai pēc pierakstīšanās.
							</Text>
						</Section>
						<Button
							href={documentUrl}
							style={{
								backgroundColor: "#214ea3",
								borderRadius: "6px",
								color: "#ffffff",
								display: "inline-block",
								fontSize: "15px",
								fontWeight: 700,
								lineHeight: "20px",
								padding: "14px 22px",
								textDecoration: "none",
							}}
						>
							Atvērt dokumentu
						</Button>
						<Text
							style={{
								color: "#66758b",
								fontSize: "12px",
								lineHeight: "19px",
								margin: "18px 0 0",
							}}
						>
							Saite atver dokumentu Jūsu kontā. Dokumenta apstiprināšanai ir
							jāpierakstās.
						</Text>
						<Hr
							style={{
								border: 0,
								borderTop: "1px solid #dde5ef",
								margin: "24px 0 18px",
							}}
						/>
						<Text
							style={{
								color: "#66758b",
								fontSize: "12px",
								lineHeight: "19px",
								margin: 0,
							}}
						>
							Ja šis solis jau ir pabeigts, papildu darbība nav nepieciešama.
							Šis ir vienreizējs paziņojums par Jums piešķirto apstiprināšanas
							soli.
						</Text>
					</Section>
				</Container>
				<Text
					style={{
						color: "#66758b",
						fontSize: "11px",
						lineHeight: "18px",
						margin: "16px 0 0",
						textAlign: "center",
					}}
				>
					TGEM · WorksRecorded
				</Text>
			</Body>
		</Html>
	);
}

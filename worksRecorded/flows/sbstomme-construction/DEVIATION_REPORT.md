# SB Stomme neatbilstības ziņojums

Darbinieks iesniedz neatbilstību WhatsApp. Darbu vadītājs to atrod projekta darbu žurnālā attiecīgajā datumā, pārskata foto un atzīmē, kad neatbilstība ir atrisināta.

## Pirmā versija

Sākotnēji Meta forma **SB Stomme Deviation Report** (`1175265368212383`) tika izveidota `DRAFT` statusā ar nulli JSON validācijas kļūdu. Lietotnes kodā ir WhatsApp izvēlnes poga **Neatbilstības**, formas datu galapunkts, ziņojuma saglabāšana un darbu žurnāla rinda ar statusa maiņu. Projekta vadītājs adresi un izmaksu valūtu norāda projekta iestatījumos sadaļā **Neatbilstību iestatījumi**. Ziņojuma datumu rāda pēc Stokholmas laika, un noklusējuma valūta ir SEK.

Testa palaišanai piemēro jauno migrāciju un izvieto lietotni ar `SBSTOMME_WHATSAPP_DEVIATION_FLOW_ID=1175265368212383` un `SBSTOMME_WHATSAPP_DEVIATION_FLOW_MODE=draft`. Melnrakstu piesaista izvietotajam formas datu galapunktam pēc sekmīgas šifrētas veselības pārbaudes.

```sh
npx tsx scripts/provision-sbstomme-whatsapp-flow.ts --waba-id <WABA_ID> \
  --deviation --connect-draft 1175265368212383 \
  --endpoint-uri https://www.worksrecorded.com/api/webhook/meta/flow/sbstomme/deviation
```

Pirms atsevišķa foto redaktora izstrādes īstā WhatsApp klientā atver **Pievienot foto**, pārbauda zīmuļa rīku gan kameras, gan galerijas ceļā un atver saglabāto foto neatbilstības rindā darbu žurnālā. Atzīmei jābūt redzamai saglabātajā failā. PDF eksports un foto atzīmēšanas redaktors ir turpmākie darbi.

## Prasības un pieņēmumi

| Avots | Pieprasījums |
| --- | --- |
| Lietotāja uzdevums | Trešā poga esošajā WhatsApp izvēlnē atver atsevišķu novirzes formu. Jāizplāno arī WorksRecorded saskarne un dati. |
| Pievienotais prasību attēls | Automātiski aizpildīts projekts, adrese, datums un sastādītājs. Obligāts problēmas apraksts, iespējamais risinājums un aptuvenās izmaksas vai **Tiks precizētas**. Foto ar iespēju telefonā apvilkt problēmas vietu. Atsevišķs hronoloģisks reģistrs ar statusu **Atvērts** vai **Atrisināts**. Eksports angliski vai zviedriski. |
| SB Stomme PDF paraugs | Paraugs rāda numurētu ziņojumu ar kopsavilkumu un atsevišķām foto lapām. Tajā ir arī būves daļa, rasējuma atsauce, cēlonis, atbildīgā puse un lēmums par remontu. Šie papildu lauki ir apspriežami, ja jāatveido klienta veidlapa. |

Priekšlikumā ziņojumu var iesniegt apstiprināts projekta darbinieks. Darbu vadītājs un projekta vadītājs attiecīgajā projektā redz reģistru, var mainīt statusu un eksportēt. Foto ir brīvprātīgi, jo attēlā obligāto lauku uzskaitījums attiecas uz tekstu un izmaksām. Eksporta formāts ir viena ziņojuma PDF, un valodas izvēle attiecas arī uz ziņojuma tekstu.

## WhatsApp darbiniekam

Čata izvēlne

```text
[ Iesniegt darbu ]
[ Mani ieraksti ]
[ Neatbilstības ]
```

Poga darbojas kā esošās čata pogas. Bots atsūta ziņu ar formas atvēršanas pogu. Tā izmanto savu Meta Flow ID. WhatsApp čata ziņā ietilpst trīs atbilžu pogas. Kad izvēlnē parādīsies ceturtā augšējā līmeņa darbība, visu izvēlni var attēlot kā WhatsApp sarakstu. Formu palaišanas un atbilžu ID var saglabāt pārejai un vecajām ziņām. [Meta atbilžu pogas](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/interactive-reply-buttons-messages) · [Meta saraksta ziņas](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/interactive-list-messages)

| Ekrāns | Saturs un darbība |
| --- | --- |
| **Projekts** | Rāda tikai apstiprinātos projektus. Ja ir viens, tas jau atlasīts. Pēc izvēles parāda projekta adresi no iestatījumiem. Datumu un sastādītāju iegūst serverī. |
| **Aprakstīt neatbilstību** | Divi teksta lauki **Kas notika?** un **Kā to varētu novērst?**. Izmaksām ir izvēle **Ievadīt summu** vai **Tiks precizētas**. Summu rāda kopā ar projektam iestatīto valūtu. **Pievienot foto** ļauj uzņemt attēlu vai atlasīt to galerijā. Darbība **Pārbaudīt ziņojumu**. |
| **Pārskatīt ziņojumu** | Vienā skatā redzams projekts, adrese, datums, sastādītājs, abi teksti, izmaksas un pievienoto foto skaits. Atgriežoties ievadē, saglabā tekstu un izvēles. Meta `PhotoPicker` uzvedību pēc atgriešanās pārbauda tālrunī, jo komponents nepieņem sākotnēji aizpildītu failu sarakstu. Darbība **Iesniegt ziņojumu**. |
| **Ziņojums iesniegts** | Pēc saglabāšanas rāda cilvēkam lasāmu ziņojuma numuru un statusu **Atvērts**. Darbība **Atgriezties čatā**. Pabeigšanas ziņā var atvērt foto atzīmēšanu, ja ir pievienots foto un tālrunī vajadzīgs WorksRecorded redaktors. |

WhatsApp izvēlnes un formas tekstiem izmanto darbinieka profilā izvēlēto valodu (`lv`, `en`, `ru`) visos viņa projektos. PDF valodu izvēlas eksportējot. Formā pietiek ar vienu galveno darbību katrā ekrānā, īsiem lauku nosaukumiem un laukam piesaistītām kļūdām.

### Foto atzīmēšana telefonā

Meta `PhotoPicker` dokumentē foto uzņemšanu un izvēli. Builder foto izvēli imitē. Pirms paļauties uz apriņķošanu formā, pārbauda kameru un galeriju uz iPhone un Android un apskata faktiski saglabāto attēlu. Pārbaudes rezultāts nosaka, vai ar WhatsApp piedāvāto rediģēšanu pietiek. [Meta `PhotoPicker`](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/media_upload#photopicker)

Ja apriņķošana formā nav pieejama abās platformās, čata apstiprinājumā rāda **Atzīmēt foto**. Saite atver mobilu WorksRecorded skatu precīzi šim ziņojumam. Autors atlasītajam attēlam var pievienot vai pielāgot apli, atcelt izmaiņas un saglabāt. Darbiniekam bez paneļa konta izmanto īslaicīgu, šim autoram un ziņojumam piesaistītu atļauju. Atzīmes pievienošanai serveris vēlreiz pārbauda aktuālo piekļuvi. Oriģinālo foto saglabā un WorksRecorded atzīmi glabā atsevišķi attēla relatīvajās koordinātēs. Tas ļauj izmantot vienu marķējumu telefonā, detaļu skatā un PDF. Ja foto atzīmei jābūt obligātai pirms iesniegšanas, mobilais redaktors jāiekļauj pirms gala apstiprinājuma, un būs jāizstrādā melnraksta atjaunošana pēc atgriešanās no pārlūka.

## WorksRecorded projekta sadaļa

Esošie un jaunie neatbilstību ziņojumi parādās darbu žurnāla tabulā kopā ar darba ierakstiem attiecīgajā datumā. Darba veida filtrā var atlasīt **Neatbilstības** un tad izvēlēties **Visas**, **Atvērtas** vai **Atrisinātas**. Redzams ziņojuma numurs, sastādītājs, problēmas apraksts, foto poga un statuss. **Skatīt** atver visas ziņojuma detaļas un foto. Iepriekšējās `/deviations` saites atver filtrētu darbu žurnālu.

```text
Darbu žurnāls
[ Darba veids: Neatbilstības ] [ Visas ]

Nr.       Datums     Apraksts                   Statuss
N-0004    17.12.     Plaisa sienas panelī         Gaida apstiprinājumu
N-0003    16.12.     Bojāta paneļa mala           Apstiprināts
```

Saraksts sākas ar jaunākajiem ierakstiem. Datu avots ir esošais `SbStommeDeviation` modelis, lai neatbilstībai nepieskaitītu darba apjomu un stundas. Detaļu virsrakstā ir ziņojuma numurs un statuss. Zem tā ir sastādītājs un projekta dati, apraksts, piedāvātais risinājums, izmaksas un foto. Poga **Atzīmēt kā atrisinātu** saglabā vadītāju un laiku un uzreiz atjauno statusu. Izmaksas rāda kā summu ar valūtu vai **Tiks precizētas**. Žurnāla nolasīšanai un statusa maiņai pārbauda projekta piekļuvi un lomu.

Plānotajā **Eksportēt PDF** skatā paredzētas **English** un **Svenska** valodas. Parauga struktūru izmanto kā pamatu vienas lapas kopsavilkumam ar turpmākām foto lapām pēc vajadzības. Galvenes valodu un ievadīto tekstu apstrādā atsevišķi. Saglabā oriģinālo aprakstu un risinājumu, un pirms ārējas kopīgošanas rāda vadītājam pārbaudāmu tulkotā teksta priekšskatījumu. Tulkojuma izveides veids un prasība precīzi atkārtot klienta veidlapu jāvienojas pirms eksporta realizācijas.

## Kods un dati

| Daļa | Ieviešana |
| --- | --- |
| WhatsApp izvēlne | Pievieno `sbstomme:deviation` darbību [worker-menu-actions.ts](./worker-menu-actions.ts) un palaišanu [worker-menu.ts](./worker-menu.ts). Esošais [Meta ziņojumu tīmekļa āķis](../../app/api/webhook/meta/webhook/route.ts) saņem pogas un `nfm_reply`. Pabeigšanas ziņojumam izmanto formas sesijas veidu un serverī pārbaudītu ziņojuma numuru. |
| Forma un datu apmaiņa | [deviation-report.json](./deviation-report.json) izmanto atsevišķu Meta Flow ID un formas datu adresi. Ar darba formu koplieto [Meta paraksta pārbaudi un atšifrēšanu](./flow-envelope.ts), projekta piekļuves pārbaudi un [foto ielādi](./work-form-photos.ts). Katra forma pārbauda savai sesijai piesaistīto parakstu un tvērumu. |
| Ziņojuma dati | Atsevišķs Prisma modelis ar organizāciju, projektu, sastādītāju, ziņojuma numuru, servera laiku, statusu, problēmas aprakstu, piedāvāto risinājumu un izmaksu izvēli. Summu glabā decimāldaļās kopā ar valūtas kodu. **Tiks precizētas** ir atsevišķa izvēle. Saglabā projekta nosaukumu, adresi un sastādītāja vārdu ziņojuma izdošanas brīdī, lai pēc iestatījumu maiņas vēsturiskais PDF atbilstu ziņojumam. |
| Projekta adrese un datums | [Prisma `Site` modelī](../../prisma/schema.prisma) novirzes ziņojuma adresi glabā atsevišķā teksta laukā. Ja adrese vēl nav ievadīta, forma to skaidri parāda. Ziņojuma datumu atvasina no servera laika. |
| Foto un statusa maiņa | Foto sasaista ar ziņojumu, saglabājot faila atsauci, secību un atzīmes. Statusam ieraksta atrisināšanas laiku un lietotāju. Pirmajā versijā pietiek ar pāreju **Atvērts → Atrisināts**. Atkārtotu atvēršanu pievieno, ja tā vajadzīga reālajā procesā. |
| Piekļuve un atkārtota piegāde | Pārbauda `sbstomme-construction` piešķīrumu un aktuālo projekta dalību gan atverot, gan saglabājot formu. Unikāls iesnieguma ID datubāzē nodrošina, ka Meta atkārtots pieprasījums atgriež to pašu ziņojuma numuru. Saglabā apstiprinājuma ziņas aizsardzību pret atkārtotu piegādi. |
| Darbu žurnāls | [deviation-diary-read.ts](./deviation-diary-read.ts) apvieno ziņojumus ar darba ierakstiem lapošanas un datumu secībā. Servera vaicājumi atlasa pēc organizācijas un projekta. Atsevišķā ziņojuma PDF vēl jāizstrādā. |

## Plānotā sasaite ar Forma 2 neatbilstībām

Forma 2 manuāli pievienotās neatbilstību pozīcijas ir projekta kategorijas WhatsApp ziņojumiem. Katrs darbinieka iesniegums saglabā savu numuru, datumu, sastādītāju, aprakstu, foto un statusu. Katram ziņojumam Forma 2 ir sava labošanas izmaksu rinda zem izvēlētās kategorijas.

- Pēc projekta izvēles WhatsApp ielādē šī projekta manuālo pozīciju nosaukumus un ID un vienmēr piedāvā arī **Cita neatbilstība**. Ziņojumu var iesniegt arī projektā bez Forma 2 importa un bez manuāli izveidotām kategorijām.
- Ziņojumā saglabā kategorijas ID. Tukša vērtība apzīmē **Cita neatbilstība**, tostarp vēsturiskajiem ziņojumiem. Kategorijai un ziņojumam jābūt vienā projektā un organizācijā.
- Vadītājs Forma 2 redz katru ziņojumu un tā statusu, atver detaļas un norāda labošanas apjomu, fiksētu summu, vienības cenu vai stundas un stundas likmi. Izmanto esošo [Forma 2 neatbilstību izmaksu aprēķinu](./forma2-nonconformities.ts). Izmaksu rinda ir piesaistīta konkrētā ziņojuma ID, un sākotnēji tās izmaksas ir tukšas.
- Manuāli ievadītās izmaksas saglabā kā patstāvīgas pozīcijas. Ja manuālā pozīcija paredzēta tikai kategorijai, tās izmaksas atstāj tukšas. Kategorijas kopsummu veido katras individuālās izmaksu rindas summa vienu reizi. Darbinieka sākotnēji norādīto aptuveno summu saglabā ziņojumā informatīvi.
- Vadītājs var pārvietot **Cita neatbilstība** ziņojumu uz esošu vai jaunu kategoriju. Ziņojuma numurs un tā labošanas izmaksas paliek piesaistītas tam pašam ziņojumam.
- WhatsApp formas izstrādē papildina `deviation-report.json` un servera datu apmaiņu kopā. Pieņemšanas pārbaudē izmanto MyOrg un šīs formas testa versiju.

### Pieņemšanas pārbaudes

| Scenārijs | Sagaidāmais rezultāts |
| --- | --- |
| Projektā nav manuālo kategoriju | WhatsApp darbinieks izvēlas **Cita neatbilstība**, iesniedz ziņojumu un vadītājs to redz žurnālā un Forma 2. |
| Divi apstiprināti projekti ar atšķirīgām kategorijām | Pēc projekta izvēles redzamas tikai šī projekta kategorijas. Cita projekta kategorijas ID iesniegumu serveris noraida. |
| Divi darbinieki izvēlas vienu kategoriju | Saglabājas divi atšķirīgi ziņojuma numuri un divas izmaksu rindas. Vadītājs ievada, piemēram, 150 EUR un 75 EUR, un kategorijas kopsumma ir 225 EUR. |
| Ziņojuma atkārtota nosūtīšana | Atgriež jau saglabāto numuru, Forma 2 saglabā vienu izmaksu rindu. |
| Kategorijas maiņa | Vadītājs pārvieto ziņojumu uz citu kategoriju, saglabājot tā numuru, vēsturi un vienreiz uzskaitītās izmaksas. |
| Vēsturiskie ziņojumi un tāmes aizstāšana | Esošie ziņojumi parādās pie **Cita neatbilstība**, manuālās pozīcijas, kategoriju saites un izmaksas saglabājas pēc Forma 2 importa aizstāšanas. |
| Piekļuves pārbaude | Darbinieks var iesniegt ziņojumu savā apstiprinātajā projektā. Labošanas izmaksas var saglabāt tikai esošajām tiesīgajām vadītāju lomām. |

## Izstrādes secība

1. Izveido Meta melnrakstu un pārbauda `PhotoPicker` uz iPhone un Android. Apstiprina PDF izkārtojumu un to, kurā brīdī vajadzīga foto atzīme.
2. Savieno trešo pogu, formas ekrānus, servera saglabāšanu un projekta reģistru vienā pārbaudāmā scenārijā. Pievieno vadītāja statusa maiņu, foto atzīmēšanu pēc izvēlētā ceļa un divvalodu eksportu.
3. Pieņemšanas pārbaudē iesniedz no reāla testa tālruņa ar summu un ar **Tiks precizētas**, pārbauda projekta adresi un autoru, pievieno un atzīmē foto, atrod ierakstu reģistrā, atrisina to un eksportē gan EN, gan SV. Papildus pārbauda dublikātus, atsauktu dalību, cita projekta piekļuvi un esošo darba atskaiti. [WhatsApp plūsmu izstrādes rokasgrāmata](./WHATSAPP_FLOWS.md)

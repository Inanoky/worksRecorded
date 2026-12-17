# SB Stomme novirzes ziņojums

Darbinieks iesniedz novirzi WhatsApp. Darbu vadītājs to atrod projekta noviržu reģistrā, pārskata foto un atzīmē, kad novirze ir atrisināta.

## Pirmā versija

Meta forma **SB Stomme Deviation Report** (`1175265368212383`) ir `DRAFT` statusā ar nulli JSON validācijas kļūdu. Lietotnes kodā ir WhatsApp izvēlnes poga, atsevišķs formas datu galapunkts, ziņojuma saglabāšana un projekta **Novirzes** reģistrs ar statusa maiņu. Projekta vadītājs adresi un izmaksu valūtu iestata sadaļā **Ziņojuma iestatījumi**. Ziņojuma datumu rāda pēc Stokholmas laika, un noklusējuma valūta ir SEK.

Testa palaišanai piemēro jauno migrāciju un izvieto lietotni ar `SBSTOMME_WHATSAPP_DEVIATION_FLOW_ID=1175265368212383` un `SBSTOMME_WHATSAPP_DEVIATION_FLOW_MODE=draft`. Melnrakstu piesaista izvietotajam formas datu galapunktam pēc sekmīgas šifrētas veselības pārbaudes.

```sh
npx tsx scripts/provision-sbstomme-whatsapp-flow.ts --waba-id <WABA_ID> \
  --deviation --connect-draft 1175265368212383 \
  --endpoint-uri https://www.worksrecorded.com/api/webhook/meta/flow/sbstomme/deviation
```

Pirms atsevišķa foto redaktora izstrādes īstā WhatsApp klientā atver **Pievienot foto**, pārbauda zīmuļa rīku gan kameras, gan galerijas ceļā un atver saglabāto foto **Novirzes** lapā. Atzīmei jābūt redzamai saglabātajā failā. PDF eksports un foto atzīmēšanas redaktors ir turpmākie darbi.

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
[ Novirzes ziņojums ]
```

Poga darbojas kā esošās čata pogas. Bots atsūta ziņu ar formas atvēršanas pogu. Tā izmanto savu Meta Flow ID. WhatsApp čata ziņā ietilpst trīs atbilžu pogas. Kad izvēlnē parādīsies ceturtā augšējā līmeņa darbība, visu izvēlni var attēlot kā WhatsApp sarakstu. Formu palaišanas un atbilžu ID var saglabāt pārejai un vecajām ziņām. [Meta atbilžu pogas](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/interactive-reply-buttons-messages) · [Meta saraksta ziņas](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/interactive-list-messages)

| Ekrāns | Saturs un darbība |
| --- | --- |
| **Projekts** | Rāda tikai apstiprinātos projektus. Ja ir viens, tas jau atlasīts. Pēc izvēles parāda projekta adresi no iestatījumiem. Datumu un sastādītāju iegūst serverī. |
| **Aprakstīt novirzi** | Divi teksta lauki **Kas notika?** un **Kā to varētu novērst?**. Izmaksām ir izvēle **Ievadīt summu** vai **Tiks precizētas**. Summu rāda kopā ar projektam iestatīto valūtu. **Pievienot foto** ļauj uzņemt attēlu vai atlasīt to galerijā. Darbība **Pārbaudīt ziņojumu**. |
| **Pārskatīt ziņojumu** | Vienā skatā redzams projekts, adrese, datums, sastādītājs, abi teksti, izmaksas un pievienoto foto skaits. Atgriežoties ievadē, saglabā tekstu un izvēles. Meta `PhotoPicker` uzvedību pēc atgriešanās pārbauda tālrunī, jo komponents nepieņem sākotnēji aizpildītu failu sarakstu. Darbība **Iesniegt ziņojumu**. |
| **Ziņojums iesniegts** | Pēc saglabāšanas rāda cilvēkam lasāmu ziņojuma numuru un statusu **Atvērts**. Darbība **Atgriezties čatā**. Pabeigšanas ziņā var atvērt foto atzīmēšanu, ja ir pievienots foto un tālrunī vajadzīgs WorksRecorded redaktors. |

WhatsApp izvēlnes un formas tekstiem izmanto esošo projekta dalībnieka valodu (`lv`, `en`, `ru`). PDF valodu izvēlas eksportējot. Formā pietiek ar vienu galveno darbību katrā ekrānā, īsiem lauku nosaukumiem un laukam piesaistītām kļūdām.

### Foto atzīmēšana telefonā

Meta `PhotoPicker` dokumentē foto uzņemšanu un izvēli. Builder foto izvēli imitē. Pirms paļauties uz apriņķošanu formā, pārbauda kameru un galeriju uz iPhone un Android un apskata faktiski saglabāto attēlu. Pārbaudes rezultāts nosaka, vai ar WhatsApp piedāvāto rediģēšanu pietiek. [Meta `PhotoPicker`](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/media_upload#photopicker)

Ja apriņķošana formā nav pieejama abās platformās, čata apstiprinājumā rāda **Atzīmēt foto**. Saite atver mobilu WorksRecorded skatu precīzi šim ziņojumam. Autors atlasītajam attēlam var pievienot vai pielāgot apli, atcelt izmaiņas un saglabāt. Darbiniekam bez paneļa konta izmanto īslaicīgu, šim autoram un ziņojumam piesaistītu atļauju. Atzīmes pievienošanai serveris vēlreiz pārbauda aktuālo piekļuvi. Oriģinālo foto saglabā un WorksRecorded atzīmi glabā atsevišķi attēla relatīvajās koordinātēs. Tas ļauj izmantot vienu marķējumu telefonā, detaļu skatā un PDF. Ja foto atzīmei jābūt obligātai pirms iesniegšanas, mobilais redaktors jāiekļauj pirms gala apstiprinājuma, un būs jāizstrādā melnraksta atjaunošana pēc atgriešanās no pārlūka.

## WorksRecorded projekta sadaļa

Blakus projekta darba žurnālam un **Forma 2** pievieno sadaļu **Novirzes**. Izmanto esošo SB Stomme tipogrāfiju, pogas un tabulas. Statusu rāda tekstā ar esošajiem statusu stiliem. Plašā skatā saglabā projekta tabulas blīvumu. Telefonā katram ierakstam rāda numuru, pirmo apraksta rindu, datumu un statusu. Detaļas atver atsevišķā skatā, kur foto var pietuvināt un atzīmes apskatīt virs attēla.

```text
Novirzes
[ Visas ] [ Atvērtas ] [ Atrisinātas ]

Nr.       Datums     Apraksts                   Statuss
N-0004    17.12.     Plaisa sienas panelī         Atvērts
N-0003    16.12.     Bojāta paneļa mala           Atrisināts
```

Saraksts sākas ar jaunākajiem ziņojumiem. Detaļu virsrakstā ir ziņojuma numurs un statuss. Zem tā ir sastādītājs un projekta dati, apraksts, piedāvātais risinājums, izmaksas un foto. Poga **Atzīmēt kā atrisinātu** saglabā vadītāju un laiku un uzreiz atjauno statusu. Izmaksas rāda kā summu ar valūtu vai **Tiks precizētas**. Reģistrs, saglabāšana, statusa maiņa, foto un PDF izmanto vienu projekta piekļuves pārbaudi.

Poga **Eksportēt PDF** piedāvā **English** un **Svenska**. Parauga struktūru izmanto kā pamatu vienas lapas kopsavilkumam ar turpmākām foto lapām pēc vajadzības. Galvenes valodu un ievadīto tekstu apstrādā atsevišķi. Saglabā oriģinālo aprakstu un risinājumu, un pirms ārējas kopīgošanas rāda vadītājam pārbaudāmu tulkotā teksta priekšskatījumu. Tulkojuma izveides veids un prasība precīzi atkārtot klienta veidlapu jāvienojas pirms eksporta realizācijas.

## Kods un dati

| Daļa | Ieviešana |
| --- | --- |
| WhatsApp izvēlne | Pievieno `sbstomme:deviation` darbību [worker-menu-actions.ts](./worker-menu-actions.ts) un palaišanu [worker-menu.ts](./worker-menu.ts). Esošais [Meta ziņojumu tīmekļa āķis](../../app/api/webhook/meta/webhook/route.ts) saņem pogas un `nfm_reply`. Pabeigšanas ziņojumam izmanto formas sesijas veidu un serverī pārbaudītu ziņojuma numuru. |
| Forma un datu apmaiņa | [deviation-report.json](./deviation-report.json) izmanto atsevišķu Meta Flow ID un formas datu adresi. Ar darba formu koplieto [Meta paraksta pārbaudi un atšifrēšanu](./flow-envelope.ts), projekta piekļuves pārbaudi un [foto ielādi](./work-form-photos.ts). Katra forma pārbauda savai sesijai piesaistīto parakstu un tvērumu. |
| Ziņojuma dati | Atsevišķs Prisma modelis ar organizāciju, projektu, sastādītāju, ziņojuma numuru, servera laiku, statusu, problēmas aprakstu, piedāvāto risinājumu un izmaksu izvēli. Summu glabā decimāldaļās kopā ar valūtas kodu. **Tiks precizētas** ir atsevišķa izvēle. Saglabā projekta nosaukumu, adresi un sastādītāja vārdu ziņojuma izdošanas brīdī, lai pēc iestatījumu maiņas vēsturiskais PDF atbilstu ziņojumam. |
| Projekta adrese un datums | [Prisma `Site` modelī](../../prisma/schema.prisma) novirzes ziņojuma adresi glabā atsevišķā teksta laukā. Ja adrese vēl nav ievadīta, forma to skaidri parāda. Ziņojuma datumu atvasina no servera laika. |
| Foto un statusa maiņa | Foto sasaista ar ziņojumu, saglabājot faila atsauci, secību un atzīmes. Statusam ieraksta atrisināšanas laiku un lietotāju. Pirmajā versijā pietiek ar pāreju **Atvērts → Atrisināts**. Atkārtotu atvēršanu pievieno, ja tā vajadzīga reālajā procesā. |
| Piekļuve un atkārtota piegāde | Pārbauda `sbstomme-construction` piešķīrumu un aktuālo projekta dalību gan atverot, gan saglabājot formu. Unikāls iesnieguma ID datubāzē nodrošina, ka Meta atkārtots pieprasījums atgriež to pašu ziņojuma numuru. Saglabā apstiprinājuma ziņas aizsardzību pret atkārtotu piegādi. |
| Reģistrs un PDF | Pievieno projekta maršrutu zem `app/dashboard/sites/[siteId]` un saiti esošajā projekta navigācijā. Servera vaicājumi atlasa pēc organizācijas un projekta. PDF ģenerē serverī ar projektā esošo `pdf-lib`, izmantojot vienu veidni divām valodām. |

## Izstrādes secība

1. Izveido Meta melnrakstu un pārbauda `PhotoPicker` uz iPhone un Android. Apstiprina PDF izkārtojumu un to, kurā brīdī vajadzīga foto atzīme.
2. Savieno trešo pogu, formas ekrānus, servera saglabāšanu un projekta reģistru vienā pārbaudāmā scenārijā. Pievieno vadītāja statusa maiņu, foto atzīmēšanu pēc izvēlētā ceļa un divvalodu eksportu.
3. Pieņemšanas pārbaudē iesniedz no reāla testa tālruņa ar summu un ar **Tiks precizētas**, pārbauda projekta adresi un autoru, pievieno un atzīmē foto, atrod ierakstu reģistrā, atrisina to un eksportē gan EN, gan SV. Papildus pārbauda dublikātus, atsauktu dalību, cita projekta piekļuvi un esošo darba atskaiti. [WhatsApp plūsmu izstrādes rokasgrāmata](./WHATSAPP_FLOWS.md)

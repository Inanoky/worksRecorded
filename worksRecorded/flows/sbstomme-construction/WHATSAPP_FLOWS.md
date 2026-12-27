# SB Stomme WhatsApp plūsmu izstrāde

## Darba uzskaite SB STOMME darbiniekiem un vadītājiem

Pirmais `INIT` pieprasījums ielādē izvēlni, lietotājam pieejamos projektus un līdz astoņiem jaunākajiem paša iesniegtajiem darbiem ar detaļām. Projektu sarakstu un šos ierakstus WhatsApp atver lokāli ar `navigate`. Vecākus ierakstus, izvēlētā projekta datus un labojumus ielādē no servera. Pirms labojuma un saglabāšanas serveris atkārtoti pārbauda piekļuvi un ieraksta versiju.

Vienotās formas darba ekrāni vienmēr saņem `feedback_text`. To rāda tikai tad, ja `show_error` ir patiess. Pirms jaunā Meta JSON augšupielādes pārbauda, vai izvietotā galapunkta GET atbildē ir `preload` ar vērtību `8`. Atsevišķās darba formas datu lauki nemainās.

**SB Stomme Darbinieks 6** (ID 2270486337218897) ir vienotā SB STOMME WhatsApp forma. Gan darbinieks, gan vadītājs saņem uzaicinājumu **SB STOMME**, **Darba uzskaite**, **Uzsākt**. Izvēlnes saturu nosaka serverī pārbaudītā loma.

- Darbiniekam pieejamas tikai divas izvēles — **Iesniegt darbu** un **Mani ieraksti**. Darbinieks var iesniegt darbu visos organizācijas projektos.
- Darbu vadītājam un projekta vadītājam papildus pieejamas **Neatbilstības**, **Pieņemšanas kontrole** un **Instrumenti**. Iesniedzot darbu, neatbilstību vai pieņemšanas kontroli, vadītājs izvēlas kādu no projektiem, kuros viņam ir vadītāja tiesības. Nākamreiz forma automātiski atlasa pēdējo izvēlēto projektu, ja tas joprojām ir pieejams. Komanda “Projekts” joprojām darbojas.
- Neatbilstību reģistra teksta laukā `workerId` vadītāja iesniegumiem saglabā `user:<lietotāja ID>`, bet agrākajiem darbinieku iesniegumiem saglabā sākotnējo darbinieka ID. Žurnāla un Excel filtros izmanto to pašu autora identitāti.
- Tikai vadītāja izvēlnē pieejami **Instrumenti**. **Pievienot instrumentu** atver trīs ekrānus. Vispirms fotografē visu instrumentu saraksta priekšskatījumam, pēc tam etiķeti sērijas numura nolasīšanai. Ekrānā **Instrumenta dati** vadītājs pārbauda informāciju un apstiprina pievienošanu. **Pārvietot instrumentu** ar `open_url` atver [tīmekļa formu](https://www.worksrecorded.com/sb-stomme/instrumenti/parvietot). Saite nesatur sesijas datus. Serveris no jauna pārbauda pilnvaras katrā instrumentu darbībā un pirms saglabāšanas. Skatīt [instrumentu uzskaiti](./tool-inventory/IMPLEMENTATION.md).

[Formas apraksts](./darbinieks-flow.ts) apvieno trīs esošo formu ekrānus ar izvēlni, ierakstu sarakstu un detaļām. **Mani ieraksti** rāda pa astoņiem paša iesniegtajiem darbiem no visiem pieejamajiem projektiem. **Labot** pieejams līdz apstiprināšanai. Labojot ierakstu, tā projekts un pēdējā izvēle nemainās. Pārvietojoties un izmantojot WhatsApp atpakaļpogu, jaunas čata ziņas netiek sūtītas. Pēc formas noslēgšanas serveris izvēlni atkārtoti nesūta.

Vienotās formas **Pieņemšanas kontrole** izmanto Darbinieks sesiju. Pēc izvēles **Ir defekti** lauks **Defektu veids** saņem tikai projekta sarakstu **Darbu žurnāls → Lokācijas/Darbi → Biežākās problēmas**, saglabātajā secībā. Pirms pārskatīšanas serveris pārbauda izvēlētās problēmas pret projekta sarakstu.

Forma lieto `mode=published`. Iepriekšējo formu (`1988703425183993`, `1592324089594462`, `2048836212452033`, `1055287970952741` un `1597839968819044`) derīgie uzaicinājumi paliek spēkā līdz sesijas beigām ar aktuālajām piekļuves tiesībām. Ja `SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID` nav iestatīts vai satur kādu no iepriekšējo formu ID, jauniem uzaicinājumiem izmanto publicēto formu. Cits konfigurēts ID paredzēts melnraksta pārbaudei. Tukša vērtība izslēdz vienoto formu. Arī melnraksta iesniegumi raksta izvēlētā projekta datos.

[Galapunkta](../../app/api/webhook/meta/flow/sbstomme/darbinieks/route.ts) GET pārbaude serverī izpilda parakstītu, šifrētu `ping` ar to pašu POST apstrādātāju. Produkcijas piesaistes komanda salīdzina formas ID un publiskās atslēgas nospiedumu ar Meta datiem, ja lokāli nav `META_APP_SECRET`. Citos domēnos piesaistei nepieciešams lokāli parakstīts pieprasījums.

```sh
npx tsx scripts/provision-sbstomme-whatsapp-flow.ts --waba-id <WABA_ID> \
  --darbinieks --connect-draft <JAUNĀ_MELNRAKSTA_ID> \
  --endpoint-uri https://www.worksrecorded.com/api/webhook/meta/flow/sbstomme/darbinieks
```

## Iepriekšējā darba forma un tās statuss

2026. gada 17. decembrī Meta Graph API konfigurētajā WhatsApp Business kontā atgrieza vienu SB Stomme formu **SB Stomme Construction Work Report LV** (`3818887108273843`). Tā ir `DRAFT` statusā ar nulli JSON validācijas kļūdu. Meta lietotne ir **Loxton**. Meta formas veselības statuss konfigurētajam sūtītājam bija `AVAILABLE`, un produkcijas galapunkts uz parakstītu, šifrētu `ping` atbildēja ar HTTP `200` un `active`.

No Meta lejupielādētais `flow.json` strukturāli sakrita ar `origin/master` (`54132598e`), un Vercel produkcijas domēns bija piesaistīts tā paša komita izvietojumam no `master`. Lokālajā `master` (`8b26960e0`) atšķīrās divi `WORK_REPORT` piemēru teksti par apjomu procentos no plāna. Aktīvie organizāciju piešķīrumi šajā pārbaudē netika pārbaudīti.

[Projekta README](./README.md) dokumentē reālu MyOrg testa tālruņa iesniegumu SBSTOMME žurnālā ar statusu **Gaida apstiprinājumu**. Šajā izpētē tika atkārtota galapunkta veselības pārbaude. Formas iesniegšana no tālruņa un jauns ieraksts žurnālā šajā reizē netika atkārtoti pārbaudīti.

| Slānis | Esošā ieviešana |
| --- | --- |
| WorksRecorded plūsmas modulis | `sbstomme-construction`, ieslēgts organizācijai ar aktīvu `FlowAssignment`. Darbinieks var iesniegt atskaites visos savas organizācijas projektos. `SbStommeProjectMember` nosaka projekta vadītāju lomas un pieņemšanas kontroles norīkojumus. |
| WhatsApp čats | `Sveiki` vai `Izvēlne` atver **Iesniegt darbu** un **Mani ieraksti**. `Darbs` atver formu tieši. Ierakstu saraksts, detaļas un labojuma poga izmanto čata ziņas. **Labot** atver to pašu Meta formu ar esošā ieraksta datiem. Vadītāja komanda `Projekts` izmanto kopīgo projektu izvēlni čatā. |
| Meta formas ekrāni | `PROJECT_SELECT` → `WORK_REPORT` → `REPORT_PREVIEW` → `REPORT_SAVED`. `REPORT_UNAVAILABLE` rāda gadījumus, kad turpināt vairs nevar. |
| Meta versijas | Flow JSON `7.3`, Data API `3.0`, nosūtīšanas `flow_message_version` ir `3`. Versijas attiecas uz atšķirīgiem līgumiem. |
| Meta ziņojumu tīmekļa āķis | `POST /api/webhook/meta/webhook` apstrādā tekstu, čata pogas un `interactive.nfm_reply` pēc formas pabeigšanas. |
| Formas datu galapunkts | `POST https://www.worksrecorded.com/api/webhook/meta/flow/sbstomme` apkalpo šifrētus `INIT`, `data_exchange`, `BACK` un `ping` pieprasījumus. |

Pēc projekta izvēles serveris ielādē darba pozīcijas un vietas šim projektam. Vienā atskaitē ievada vienu darba pozīciju, datumu, ilgumu, apjomu un fotoattēlus. Apjoma režīms **Procentos no plāna** rēķina no pilnā plānotā Forma 2 pozīcijas apjoma. Serveris vēlreiz pārbauda aktuālo atlikumu saglabāšanas laikā. Darbiniekam ar vienu projektu forma arī sākas ar projekta ekrānu. Labojumā pieejams tikai ieraksta projekts.

**Saglabāt atskaiti** raksta žurnālā datu apmaiņas laikā. Pārskata apstiprinājums ir piesaistīts servera pārbaudītajiem laukiem. Saglabāšana atkārtoti pārbauda piekļuvi, Forma 2 datus un rediģētā ieraksta versiju. Atkārtoti sūtot to pašu iesniegumu, atgriež jau saglabātā ieraksta numuru. Pēc **Atgriezties čatā** `nfm_reply` sasaista pabeigšanu ar saglabāto ierakstu un iedarbina čata apstiprinājumu. Jauniem darbiem tas parāda **Paldies, darbs ir iesniegts.** un abas izvēlnes pogas.

## Kur mainīt kodu

| Fails | Atbildība |
| --- | --- |
| [work-report.lv.json](./work-report.lv.json) | Meta ekrāni, `routing_model`, `data` shēmas, darbību `payload` un `PhotoPicker`. |
| [work-form.ts](./work-form.ts), [whatsapp-language.ts](./whatsapp-language.ts) | Ekrānu dati, ievades validācija, formas teksti un lokalizācija latviešu, angļu un krievu valodā. |
| [backend.ts](./backend.ts), [access.ts](./access.ts), [scope.ts](./scope.ts) | Moduļa un darbinieka maršrutēšana, dalība un darba tvērums. |
| [worker-menu-actions.ts](./worker-menu-actions.ts), [worker-menu.ts](./worker-menu.ts) | Komandu un atbilžu parsēšana, izvēlne, formas palaišana, ierakstu saraksts un čata apstiprinājums. |
| [work-form-token.ts](./work-form-token.ts) | 30 minūšu parakstīta sesija ar organizāciju, darbinieku, projektu un formas ID piesaisti. Labojuma sesijā ir arī ieraksts un versija. |
| [Datu galapunkts](../../app/api/webhook/meta/flow/sbstomme/route.ts), [work-form-endpoint.ts](./work-form-endpoint.ts), [flow-crypto.ts](../../lib/utils/whatsapp-helpers/meta/flow-crypto.ts) | Meta paraksta pārbaude, pieprasījuma atšifrēšana, ekrānu datu apmaiņa, saglabāšana un atbildes šifrēšana. |
| [work-form-photos.ts](./work-form-photos.ts) | Meta CDN fotoattēlu lejupielāde, integritātes un formāta pārbaude, atšifrēšana un glabāšana UploadThing. |
| [Meta ziņojumu tīmekļa āķis](../../app/api/webhook/meta/webhook/route.ts) | Ienākošo ziņojumu pārbaude, atkārtotas piegādes apstrāde un nodošana SB Stomme modulim. Esošā formas pabeigšanas apstrāde un žurnālu filtrēšana atpazīst darba formas tokena prefiksu. |
| [Izveides skripts](../../scripts/provision-sbstomme-whatsapp-flow.ts), [whatsapp-flow-provision.ts](./whatsapp-flow-provision.ts) | Pārbauda WABA un sūtītāja atbilstību, atrod konkrēto formu vai izveido un piesaista tās melnrakstu. Esoša JSON augšupielādei izmanto Meta Builder vai Graph API. |

## Meta platformas darba gaita

1. Definē ekrānu ID, atļautās pārejas, ekrānu datus un serverim sūtāmos laukus vienā versētā Flow JSON failā. Izmanto `navigate`, ja nākamā ekrāna dati jau ir pieejami, un `data_exchange`, ja jāielādē aktuāli dati, jāpārbauda piekļuve vai jāsaglabā ieraksts. Noslēguma ekrānā `complete` atgriež atbildi čatā. [Meta Flow JSON](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/flowjson) · [Komponenti un fotoattēli](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/components#media_upload) · [Atbildes saņemšana](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/receiveflowresponse)
2. Datu apmaiņai izmanto HTTPS galapunktu un Meta sūtītājam reģistrētu publisko atslēgu. Esošajā konfigurācijā privātā atslēga ir `PRIVATE_KEY` Base64 formātā, tās parole pēc vajadzības ir `PASSPHRASE`, un `META_APP_SECRET` pārbauda Meta pieprasījumu parakstu. `META_ACCESS_TOKEN` ar `whatsapp_business_management` un `META_PHONE_NUMBER_ID` izmanto izveides skripts. Meta Data API `4.0` pievieno platformas pārbaudi un ļauj serverim papildus pārbaudīt Meta `flow_token_signature`. Pāreju uz `4.0` pārbauda ar savietojamu galapunktu un melnrakstu. [Meta datu galapunkts](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/implementingyourflowendpoint) · [Meta izmaiņu žurnāls](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/changelog) · [Meta Node.js paraugs](https://github.com/WhatsApp/WhatsApp-Flows-Tools/tree/main/examples/endpoint/nodejs/basic)
3. Izveido Meta melnrakstu WhatsApp Manager sadaļā **Account tools → Flows** vai Graph API `POST /{WABA_ID}/flows`. Augšupielādē `flow.json` caur Builder vai `POST /{FLOW_ID}/assets`. Pārbauda `validation_errors`, formas `status`, `endpoint_uri` un `health_status`. Builder Preview, darbību žurnāls un Endpoint Health Check palīdz pārbaudīt ekrānus un datu apmaiņu. [Meta Flows API](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/flowsapi) · [Meta stāvokļa uzraudzība](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/healthmonitoring)
4. Čatā formu nosūta ar Cloud API `interactive.type = flow`, norādot `flow_id`, `flow_cta` un sesijas `flow_token`. Darba forma izmanto `flow_action = data_exchange` un `SBSTOMME_WHATSAPP_FLOW_MODE=draft` melnraksta pārbaudei. Čata izvēlne sākas ar lietotāja ziņu. Proaktīvai nosūtīšanai ārpus 24 stundu klientu apkalpošanas loga nepieciešama Meta apstiprināta ziņas veidne. [Meta formas nosūtīšana](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/sendingaflow) · [24 stundu logs](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages#customer-service-windows)
5. Pēc apstiprinātas tālruņa pārbaudes formu publicē ar Builder vai `POST /{FLOW_ID}/publish` un pārslēdz attiecīgo konfigurāciju uz `published`. Meta atbalsta nelielu labojumu melnrakstu ar to pašu formas ID. Esošās čata ziņas saglabā iepriekšējo saturu, un `mode=published` nosūta pēdējo publicēto versiju. Būtiskai līguma maiņai Meta paredz jaunu vai klonētu formu ar savu ID. [Meta formas dzīves cikls](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/lifecycle)

## Papildu forma SB Stomme izvēlnē

Vienas atskaites soļiem izmanto esošās formas ekrānus. Atsevišķam lietošanas gadījumam ar savu ievadi un saglabāšanas rezultātu paredz atsevišķu Meta Flow ID un izvēlnes darbību tajā pašā `sbstomme-construction` modulī. Esošais `SBSTOMME_WHATSAPP_FLOW_ID` un `getWorkFormConfig()` ir paredzēti tieši darba atskaitei.

1. Fiksē palaišanas pogu vai komandu, lomu, projektu atlasi, ievades laukus, saglabājamo rezultātu un apstiprinājuma tekstu. WhatsApp valodu ņem no darbinieka profila organizācijas iestatījumos (`workers.whatsappLanguage`). Tā ir kopīga visiem darbinieka projektiem.
2. Pievieno formas JSON, servera ekrānu datus, ievades validāciju un saglabāšanas apstrādi. Pievieno šai formai savu konfigurāciju un Meta formas ID. Parakstīto sesiju piesaista konkrētajai formai un iesniedzējam. Pirms saglabāšanas pārbauda organizāciju un tiesības izvēlētajai darbībai.
3. Izmanto esošo Meta ziņojumu tīmekļa āķi. Ja vairākām formām der viens datu galapunkts, kopīgais slānis pārbauda Meta parakstu, atšifrē pieprasījumu un izvēlas apstrādātāju pēc pārbaudītas formas sesijas. Atsevišķs formas datu URL ir piemērots, ja formai vajadzīga cita Meta konfigurācija vai neatkarīga palaišana. Izvēli izdara, kad zināms jaunās formas līgums.
4. Pievieno izvēlnes darbību un pabeigšanas atbildi. `nfm_reply` maršrutēšanai izmanto pārbaudīto sesiju vai formas veida lauku pabeigšanas datos, jo Meta atbildē formas ID nav pieejams. Piesaista rezultātu pareizajam ierakstam un no pilno ziņojumu žurnāliem izslēdz jaunās formas sesiju un iesnieguma datus. Saglabāšana un apstiprinājuma ziņa iztur atkārtotu piegādi. [Meta formas atbildes tīmekļa āķis](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/flowswebhooks#flowresponse)
5. Pārbauda jauno formu un esošo darba atskaiti. Izvieto ar saderīgu servera versiju pirms Meta JSON, kas izmanto jauno līgumu. Melnrakstā pārbauda īstu testa tālruni, pareizo projektu, sagaidīto ierakstu un atbildi čatā. Ja uzdevumā ir fotoattēli, iekļauj reāla fotoattēla saglabāšanu. Pēc katras aktivizācijas pārbauda produkcijas domēnu un Meta statusu.

## Pārbaudes

Šī komanda nolasa formas metadatus un pārbauda sūtītāja piederību WABA. Tā izmanto repozitorijā jau esošo lokālo konfigurāciju.

```sh
npx tsx scripts/provision-sbstomme-whatsapp-flow.ts --waba-id <WABA_ID>
```

Orientieris darba formas regresijas pārbaudei. 2026. gada 17. decembrī izturēti 97 testi četrās testu kopās.

```sh
npx jest --watchman=false --runInBand \
  flows/sbstomme-construction/work-form-endpoint.test.ts \
  flows/sbstomme-construction/work-form-photos.test.ts \
  flows/sbstomme-construction/whatsapp-flow-provision.test.ts \
  test/meta-webhook-audio-replay.test.ts
```

Ar katru jauno formu pārbauda lomas, organizācijas robežas, projekta maiņu, nederīgu vai beigušos sesiju un vienas darbības atkārtojumu. Esošajai darba atskaitei saglabā pārbaudi par viena un vairāku projektu izvēli, atkārtotu iesniegšanu, neapstiprināta ieraksta labošanu, jau apstiprināta ieraksta bloķēšanu, Forma 2 atlikumu un fotoattēliem.

Ja galapunkts atgriež `432`, pārbauda Meta lietotnes un `META_APP_SECRET` atbilstību. `421` norāda uz atšifrēšanas kļūdu. Pārbauda sūtītāja publisko atslēgu un servera privāto atslēgu. `427` formas atvēršanā norāda uz sesijas vai piekļuves noraidījumu. Ja `ping` izdodas, bet iesniegšana neizdodas, pārbauda `INIT` un `data_exchange` ar testa darbinieku un pārliecinās par servera un Meta JSON versiju saderību. [Meta galapunkta kļūdu kodi](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/reference/error-codes#endpoint_error_codes)

## Pieņemšanas kontrole

Meta melnraksts **SB Stomme Acceptance Inspection** (`1158519997022016`) izmanto [inspection-flow.json](./inspection-flow.json). Sadaļā **Projekta iestatījumi → Komanda** vadītājs norīko līdz diviem organizācijas darbiniekiem ar tālruņa numuru. Žurnālā vadītājs pārskata iesniegumus un eksportē apstiprinātās kontroles XLSX formātā par izvēlēto nedēļu no pirmdienas līdz svētdienai.

Pirms pilota palaišanas jāpiemēro migrācija `20261217190000_add_sbstomme_inspections` un jāizvieto servera kods. Piesaisti melnrakstu tikai pēc sekmīgas galapunkta veselības pārbaudes. Pēc piesaistes izvieto ar `SBSTOMME_WHATSAPP_INSPECTION_FLOW_ID=1158519997022016` un `SBSTOMME_WHATSAPP_INSPECTION_FLOW_MODE=draft`.

```sh
npx tsx scripts/provision-sbstomme-whatsapp-flow.ts --waba-id <WABA_ID> \
  --inspection --connect-draft 1158519997022016 \
  --endpoint-uri https://www.worksrecorded.com/api/webhook/meta/flow/sbstomme/inspection
```

Ar norīkotu darbinieku atver **Izvēlne → Pieņemšanas kontrole**. Vadītājs izvēlas projektu ar **Projekts** un atver formu ar **Pārbaude**. Pārbaudi variantu **Bez defektiem** bez foto un kontroli ar defektu un foto. Vadītāja skatā izlabo vienu lauku, apstiprini kontroli un atrodi to attiecīgās nedēļas eksportā.

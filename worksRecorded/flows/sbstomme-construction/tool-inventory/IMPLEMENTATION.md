# SB Stomme instrumentu uzskaite

## 1. Instrumentu reģistrs un sākotnējais Excel imports

Ieviests tīmekļa panelī zem sadaļas **Instrumenti** blakus atskaitēm. Reģistrs pieder organizācijai. Atverot to no jebkura SB Stomme projekta, ir pieejams viens kopīgs saraksts ar objektu filtru. Atrašanās vietas objekta identifikators ir esošā `Site.id` vērtība.

- Excel imports nolasa visas atpazīstamās instrumentu lapas ar instrumenta nosaukuma un sērijas numura kolonnām. Excel virsraksts un tukšās rindas tiek izlaistas.
- Priekšskatījumā redzamas nolasītās vērtības, avota rinda, nepilnīgie dati un atkārtotie sērijas numuri. Lietotājs izvēlas importējamās rindas un apstiprina importu.
- Esošam objektam automātiski tiek piesaistīta precīzi un viennozīmīgi atbilstoša atrašanās vieta. Noliktava un remonts ir atsevišķas atrašanās vietas. Tukša atrašanās vieta paliek nenorādīta. Nepiesaistīts nosaukums ir saglabāts turpmākai pārbaudei.
- Iegādes datums un garantijas termiņš tiek saglabāti kā teksts, lai varētu atšķirt pilnu datumu, mēnesi un nepilnīgu vērtību no Excel. Iegādes datumu var labot ar kalendāru. Ja Excel norādīts tikai mēnesis, kalendārs sākotnēji attēlo mēneša pirmo dienu un saglabā mēneša precizitāti līdz lietotājs norāda konkrētu dienu. Sērijas numurs tiek glabāts kā teksts. Identiskas Excel rindas vienā failā patur atsevišķus instrumentu identifikatorus. Atkārtoti importējot tās pašas rindas, esošie instrumenti netiek pārrakstīti vai dublēti. Ja jaunā failā dati par to pašu sērijas numuru atšķiras, priekšskatījumā redzams brīdinājums un lietotājs var rindu izslēgt.
- Instrumentu var pievienot un rediģēt manuāli. Excel norādītie atbildīgo personu vārdi tiek saglabāti pārbaudei un piesaistīšanai esošai personai. Pārvietojot instrumentu, sistēma saglabā lietotāju, iepriekšējo vietu, jauno vietu un laiku vienā datubāzes transakcijā ar instrumenta labojumu.
- Sarakstā var atlasīt atsevišķus instrumentus vai visas filtrētās rindas. Atlasītos instrumentus var kopā pārvietot, mainīt īpašnieku vai atbildīgo personu, kā arī eksportēt uz Excel. Pārvietojot vairākus instrumentus, katra instrumenta pārvietojums tiek reģistrēts vienā transakcijā.
- Darbu vadītājs ar piešķirtu SB Stomme tīmekļa piekļuvi un pilnvarots projekta/uzņēmuma vadītājs var strādāt ar organizācijas reģistru. Autorizācija tiek pārbaudīta serverī pie katra pieprasījuma.
- Excel eksportā iekļauj aktīvās atlases instrumentus, piemēram, viena objekta Hilti Fleet instrumentus. Sarakstu un darbības saskarne sākotnēji ir latviešu valodā.

Sākotnējā reģistra migrācija ir `20261223120000_add_sbstomme_tool_inventory`.

## 2. Atbildība un norakstīšana

- Atbildīgo personu izvēlas no aktīvajiem organizācijas lietotājiem un organizācijas darbiniekiem. Objekta darbiniekiem un vadītājiem atlasē ir priekšroka. Personas identitāte ir `worker:<id>` vai `user:<id>`. Iepriekš norādītie vārdi paliek redzami līdz piesaistīšanai.
- Atbildības maiņai glabā iepriekšējās un jaunās personas identifikatorus un vārdu, izpildītāju un datumu. Darbinieka dzēšana vai atvienošana no organizācijas saglabā vēsturi. Jauna piesaiste ir pieejama tikai aktuālajām organizācijas personām.
- Pārvietojot vienu vai vairākus instrumentus, iepriekšējā atbildība saglabājas pēc noklusējuma. Pārvietošanas apstiprinājumā var arī norādīt jaunu atbildīgo personu vai noņemt atbildību. Atrašanās vieta un atbildība tiek mainīta vienā transakcijā.
- Norakstīšanu apstiprina ar iemeslu. To var veikt instrumenta faktiskā objekta pilnvarots projekta vadītājs vai uzņēmuma vadītājs ar esošo SB Stomme organizācijas pārskata piekļuvi. Noliktavas, remonta un nepiesaistītas vietas instrumentus var norakstīt uzņēmuma vadītājs. Tiesības pārbauda katram instrumentam serverī.
- Norakstītie instrumenti redzami atsevišķā sarakstā ar datumu, iemeslu, izpildītāju, atrašanās vietas un atbildības vēsturi. Aktīvā uzskaite, pārvietošana un labošana izmanto aktīvos instrumentus. Abus sarakstus var eksportēt.

Šim posmam nepieciešama jaunā migrācija `20261223220000_add_sbstomme_tool_accountability`.

## 3. Korektā Excel saraksta ieviešana

Kad SB Stomme iesniedz korekto sākotnējo sarakstu, aizstāj identificētos 174 parauga ierakstus, saglabājot atsevišķi pievienotos īstos instrumentus. Pirms datu maiņas pārbauda parauga avota atslēgas, esošos instrumentus un iespējamos dublikātus. Precīzi vienādu avota rindu atkārtota ielāde jānodrošina arī tad, ja parauga versija ir saglabāta vēsturē. Šo pāreju sagatavo, kad ir pieejams korektais fails.

## 4. WhatsApp pārvietošanas pieprasījumi

- **Instrumenti** izvēlnē ir **Pievienot instrumentu**, **Pārvietot instrumentu** un **Mani pieprasījumi**. Darbinieks var apvienot etiķešu foto ar manuālu atlasi. Sarakstā **Pievienot manuāli** ir līdz 200 instrumentiem vienā lapā, arī instrumenti bez norādītas vai piesaistītas atrašanās vietas. Meklēšana nav obligāta un aptver visu pieejamo aktīvo inventāru. Vienā pieprasījumā var iekļaut līdz desmit instrumentiem.
- Vienā pieprasījumā var iekļaut instrumentus no vairākiem objektiem, noliktavas vai remonta. Pārvietojot uz objektu, pieprasījumu izskata galamērķa objekta vadītājs. Noliktava un remonts sarakstā parādās vienreiz. Pieprasījumu apstiprina vienīgā zināmā izcelsmes objekta vadītājs. Ja iespējami vairāki objekti un izcelsme nav viennozīmīga, darbinieks izvēlas apstiprinošo objektu.
- Pārskatā norāda iekļauto instrumentu skaitu no visas atlases. Instrumentus, kas jau ir galamērķī vai gaida cita pieprasījuma apstiprinājumu, izlaiž un saskaita atsevišķi.
- Apstiprinot pieprasījumu, izlaiž norakstītos instrumentus un tos, kas jau ir galamērķī. Pārējo instrumentu pārvietojumus un apstiprinājumu saglabā vienā transakcijā. Pieprasījumā redzams katra instrumenta iznākums. Pēc atbildīgās personas maiņas apstiprinājums saglabā jaunāko piesaisti. Citas atrašanās vietas vai identifikācijas izmaiņas prasa jaunu pārskatīšanu. Vecākiem pieprasījumiem pārbauda pieejamos pārvietojumu un atbildības ierakstus. Pārvietošanas vēsturē parādās pieprasījuma iesniedzējs un vadītājs.
- Pārvietošanai nepieciešama migrācija `20261225110000_add_sbstomme_tool_transfer_requests` pēc instrumentu uzskaites un atbildības migrācijām. WhatsApp pieprasījumu var iesniegt organizācijas darbinieks, un tīmeklī to izskata atbildīgā objekta vadītājs.

## 5. Sērijas numuru nolasīšana no foto

- Var pievienot līdz desmit fotoattēliem ar vienu vai vairākiem sērijas numuriem katrā. Atpazīšana fonā apstrādā līdz trim foto reizē. Ja nolasīšana turpinās, pogu **Atjaunot** izmanto apstrādes skatā.
- Viennozīmīgas sakritības nonāk tieši kopsavilkumā. Darbinieks precizē tikai neskaidros numurus, var izvēlēties starp vairākām sakritībām vai izlaist numuru. Atkārtoti nolasīts instruments atlasē parādās vienreiz.
- Darbinieks pārskata instrumentus un galamērķi, iesniedz pieprasījumu un rezultātu redz sadaļā **Mani pieprasījumi**. Līdz vadītāja apstiprinājumam atrašanās vieta nemainās.

## 6. Instrumenta pievienošana

- Viena instrumenta etiķetes foto ir neobligāts. Ja ražotājs, modelis un sērijas numurs ir nolasāmi, forma tos aizpilda. Darbinieks var labot laukus un norāda nosaukumu, sērijas numuru un atrašanās vietu.
- Ja pārvietošanas laikā sērijas numuram nav atbilstības, darbinieks var sākt atsevišķu pievienošanas pieprasījumu. Pārējos instrumentus pārvieto ar citu pieprasījumu.
- Pievienošanai izmanto esošo pieprasījumu tabulu. Vienīgajā `items` ierakstā ir `registration` dati. Iesniedzot pārbauda reģistrētos numurus un neizskatītos pieprasījumus. Apstiprinot atkārtoti pārbauda piekļuvi un sērijas numuru. Vadītāja lēmumu, jauno instrumentu un pirmo vēstures ierakstu saglabā vienā transakcijā. Noraidījums nemaina reģistru.

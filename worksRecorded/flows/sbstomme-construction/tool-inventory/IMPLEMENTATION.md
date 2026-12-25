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

## 4. WhatsApp pārvietošanas izmēģinājums

- **Instrumenti** esošajā **Darbinieks** plūsmā ļauj darbiniekam meklēt un atlasīt līdz desmit instrumentiem, norādīt galamērķi, pārskatīt atlasi un iesniegt pieprasījumu. Sadaļā **Mani pieprasījumi** redzams izskatīšanas rezultāts.
- Izmēģinājumā izmanto vienu objektu, noliktavu un remontu. Darbiniekam vajadzīga apstiprināta piekļuve izmēģinājuma objektam. Pilnvarots vadītājs pieprasījumus izskata šī objekta tīmekļa sadaļā **Instrumenti**.
- Apstiprinot pieprasījumu, pārvietojums un apstiprinājums tiek saglabāti vienā transakcijā. Atbildīgā persona paliek piesaistīta. Pārvietošanas vēsturē parādās pieprasījuma iesniedzējs un vadītājs. Ja instrumenta dati mainīti kopš atlases, vadītājs pieprasījumu var noraidīt un darbinieks var iesniegt jaunu.
- Izmēģinājumam nepieciešama migrācija `20261225110000_add_sbstomme_tool_transfer_requests` pēc instrumentu uzskaites un atbildības migrācijām. Pēc servera izvietošanas atjaunina **Darbinieks** plūsmas melnrakstu. `SBSTOMME_TOOL_TRANSFER_PILOT_SITE_ID` norāda izmēģinājuma objekta ID, kad melnraksts ir gatavs pārbaudei.

## 5. Foto un QR identifikācija

- Pieņemt vairākus instrumentu etiķešu fotoattēlus, nolasīt sērijas numurus un meklēt atbilstības vienas organizācijas reģistrā.
- Parādīt atrastos instrumentus, neskaidros numurus un izvēlēto galamērķi. Iespējot kļūdu labošanu un skaidru apstiprinājumu pirms pārvietošanas.
- Ļaut instrumentu identificēt ar unikālu QR uzlīmi vai manuāli, ja sērijas numurs ir bojāts vai atkārtojas.
- Pārvietošanai izmantot to pašu autorizāciju un vēstures saglabāšanu kā tīmekļa reģistrā.

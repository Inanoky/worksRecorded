# SB Stomme instrumentu uzskaite

## 1. Instrumentu reģistrs un sākotnējais Excel imports

Ieviests tīmekļa panelī zem sadaļas **Instrumenti** blakus atskaitēm. Reģistrs pieder organizācijai. Atverot to no jebkura SB Stomme projekta, ir pieejams viens kopīgs saraksts ar objektu filtru. Atrašanās vietas objekta identifikators ir esošā `Site.id` vērtība.

- Excel imports nolasa visas atpazīstamās instrumentu lapas ar instrumenta nosaukuma un sērijas numura kolonnām. Excel virsraksts un tukšās rindas tiek izlaistas.
- Priekšskatījumā redzamas nolasītās vērtības, avota rinda, nepilnīgie dati un atkārtotie sērijas numuri. Lietotājs izvēlas importējamās rindas un apstiprina importu.
- Esošam objektam automātiski tiek piesaistīta precīzi un viennozīmīgi atbilstoša atrašanās vieta. Noliktava un remonts ir atsevišķas atrašanās vietas. Tukša atrašanās vieta paliek nenorādīta. Nepiesaistīts nosaukums ir saglabāts turpmākai pārbaudei.
- Iegādes datums un garantijas termiņš tiek saglabāti kā teksts, lai varētu atšķirt pilnu datumu, mēnesi un nepilnīgu vērtību no Excel. Iegādes datumu var labot ar kalendāru. Ja Excel norādīts tikai mēnesis, kalendārs sākotnēji attēlo mēneša pirmo dienu un saglabā mēneša precizitāti līdz lietotājs norāda konkrētu dienu. Sērijas numurs tiek glabāts kā teksts. Identiskas Excel rindas vienā failā patur atsevišķus instrumentu identifikatorus. Atkārtoti importējot tās pašas rindas, esošie instrumenti netiek pārrakstīti vai dublēti. Ja jaunā failā dati par to pašu sērijas numuru atšķiras, priekšskatījumā redzams brīdinājums un lietotājs var rindu izslēgt.
- Instrumentu var pievienot un rediģēt manuāli. Atbildīgās personas vārdu var norādīt kā tekstu. Pārvietojot instrumentu, sistēma saglabā lietotāju, iepriekšējo vietu, jauno vietu un laiku vienā datubāzes transakcijā ar instrumenta labojumu.
- Sarakstā var atlasīt atsevišķus instrumentus vai visas filtrētās rindas. Atlasītos instrumentus var kopā pārvietot, mainīt īpašnieku vai atbildīgo personu, kā arī eksportēt uz Excel. Pārvietojot vairākus instrumentus, katra instrumenta pārvietojums tiek reģistrēts vienā transakcijā.
- Darbu vadītājs ar piešķirtu SB Stomme tīmekļa piekļuvi un pilnvarots projekta/uzņēmuma vadītājs var strādāt ar organizācijas reģistru. Autorizācija tiek pārbaudīta serverī pie katra pieprasījuma.
- Excel eksportā iekļauj aktīvās atlases instrumentus, piemēram, viena objekta Hilti Fleet instrumentus. Sarakstu un darbības saskarne sākotnēji ir latviešu valodā.

Pirms ieviešanas produkcijā jāpiemēro migrācija `20261223120000_add_sbstomme_tool_inventory` un jāsaskaņo pareizais SB Stomme sākotnējā importa fails. Parauga datu imports produkcijā nav nepieciešams.

## 2. Atbildība, norakstīšana un datu sakārtošana

- Piesaistīt atbildīgo personu esošam organizācijas darbiniekam vai lietotājam, ļaujot saglabāt atbildības maiņu vēsturi.
- Norakstīšanai ieviest atsevišķu darbību ar iemeslu, datumu un pilnvarotās personas identitāti. Norakstīti instrumenti paliek vēsturē. Pārbaudīt projekta vadītāja un uzņēmuma vadītāja pilnvaru apjomu attiecībā pret konkrēto instrumenta atrašanās vietu.
- Precizēt atkārtota koriģētu Excel sarakstu importa un esošo ierakstu salīdzināšanas procesu.
- Pēc nepieciešamības pievienot tīmekļa saskarnes angļu valodas tulkojumus.

## 3. WhatsApp un QR identifikācija

- Pieņemt vairākus instrumentu etiķešu fotoattēlus, nolasīt sērijas numurus un meklēt atbilstības vienas organizācijas reģistrā.
- Parādīt atrastos instrumentus, neskaidros numurus un izvēlēto galamērķi. Iespējot kļūdu labošanu un skaidru apstiprinājumu pirms pārvietošanas.
- Ļaut instrumentu identificēt ar unikālu QR uzlīmi vai manuāli, ja sērijas numurs ir bojāts vai atkārtojas.
- Pārvietošanai izmantot to pašu autorizāciju un vēstures saglabāšanu kā tīmekļa reģistrā.

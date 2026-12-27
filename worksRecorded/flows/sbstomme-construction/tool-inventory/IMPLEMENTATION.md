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

## 4. Foto, vēsture un atlase

Pirms jaunās versijas palaišanas lieto migrāciju `20261227160000_add_sbstomme_tool_photos_and_changes`. Tā pievieno foto un izmaiņu tabulas. Esošie instrumenti un to iepriekšējās kustības saglabājas.

- Tīmekļa reģistra ailē **Foto** atver palielinātu attēlu. Ja attēla nav, vadītājs to var pievienot instrumenta kartītē. Kartītē var arī nomainīt vai noņemt foto. JPG, PNG un WebP failus līdz 4 MB saglabā WebP formātā divos izmēros. Foto ir pieejams tikai pēc piekļuves un organizācijas pārbaudes.
- Pēdējā ailē **Vēsture** redzams ierakstu skaits. Nospiežot to, atveras instrumenta notikumi no jaunākā līdz vecākajam. Sarakstā ir sākotnējā vieta, pārvietošanas, atbildības maiņas, norakstīšana un kopš šīs versijas saglabātās datu, īpašnieka un foto izmaiņas. Vecāki labojumi, kuriem nav saglabāta vēsture, netiek izdomāti.
- Nospiežot datu ailes virsrakstu, maina kārtošanas virzienu. Foto kārto pēc tā esamības, vēsturi pēc ierakstu skaita. Kārtošana saglabā atlasi un ietekmē arī Excel rindu secību. Atlasīto instrumentu darbības paliek redzamas zem projekta galvenes.

## 5. Instrumenti vadītāja WhatsApp izvēlnē

- SB STOMME darbu vadītājam vai projekta vadītājam ar apstiprinātu piekļuvi izvēlētajam objektam poga **Instrumenti** atver **Pievienot instrumentu** un **Pārvietot instrumentu**. Vadītāja uzaicinājums izmanto savu parakstītu sesiju. Serveris pārbauda lomu katrā solī un darījuma laikā pirms saglabāšanas. Darbinieka sesijā instrumentu izvēlne un tās darbības ir bloķētas arī iepriekšējo versiju uzaicinājumiem.
- **Pārvietot instrumentu** atver `/sb-stomme/instrumenti/parvietot`. Ja vadītājs nav pieslēdzies WorksRecorded, pēc pieslēgšanās viņš atgriežas formā. Serveris pārbauda aktīvo kontu un vadītāja tiesības WhatsApp izvēlētajā objektā. Saite nepārsūta tālruņa numuru vai WhatsApp sesijas datus.
- **Meklēt instrumentu** ļauj atlasīt vairākus aktīvos instrumentus, arī bez norādītas vietas. Meklēšana aptver visu sarakstu pēc nosaukuma, ražotāja, modeļa, numura vai vietas.
- Vienlaikus var izvēlēties līdz desmit etiķešu foto. Viennozīmīgas sakritības nonāk atlasē. Ja numurs nav salasāms vai tam ir vairākas atbilstības, instrumentu var atrast manuāli. Etiķetes foto nekļūst par pastāvīgo instrumenta attēlu.
- **Pārvietot uz** ļauj izvēlēties organizācijas objektu, noliktavu vai remontu. Poga **Pārvietot** iesniedz atlasi bez instrumentiem, kas jau ir galamērķī. Serveris pārbauda instrumentu versijas un saglabā vietu un vēsturi vienā transakcijā.
- Pēc pārvietošanas **Pārvietot vēl** ielādē aktuālo sarakstu. **Atpakaļ uz WhatsApp** atver WorksRecorded saraksti.
- **Pievienot instrumentu** paliek WhatsApp formā. Pirmajā ekrānā **Fotografēt instrumentu** pievieno visa instrumenta attēlu. Pāreja uz otro ekrānu **Fotografēt sērijas numuru** notiek lokāli. Tikai otrā ekrāna foto izmanto etiķetes nolasīšanai. Abus foto var izlaist un datus ievadīt manuāli.
- Apstiprinot **Instrumenta dati**, serveris apstrādā pirmā ekrāna foto. Ja apstrāde neizdodas, ievadītie dati paliek formā. Serveris vēlreiz pārbauda vadītāja tiesības un sērijas numura unikalitāti. Instrumentu, sīktēlu, lielo priekšskatījumu un vēsturi saglabā vienā transakcijā. Iepriekšējo pieprasījumu dati saglabājas vēsturē. Jaunus pieprasījumus neveido.

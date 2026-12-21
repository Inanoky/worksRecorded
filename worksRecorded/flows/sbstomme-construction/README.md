# SB Stomme darbu žurnāls un WhatsApp

Piešķirot organizācijai **SB Stomme Construction**, atverot projektu vai izvēloties **Darbu žurnāls**, redzams standarta būvdarbu žurnāls. Katram projektam **Projekta iestatījumi → Komanda** pieejama apstiprinātajiem darbu un projekta vadītājiem. Saite **Komanda** darbu žurnālā atver šo sadaļu. **Forma 2** pieejama projekta navigācijā. WhatsApp darba atskaites ir pieejamas darbiniekiem apstiprinātajos projektos.

| Loma | Piešķiršana | Iespējas |
| --- | --- | --- |
| Darbinieks | Esošs organizācijas darbinieks ar tālruņa numuru un apstiprinājumu katrā projektā | Var iesniegt darbu WhatsApp, apskatīt savus iesniegumus un labot darbu līdz vadītāja apstiprinājumam. |
| Darbu vadītājs | Projekta vadītājs izvēlas aktīvu organizācijas lietotāju | Pārvalda darbinieku piekļuvi, labo un apstiprina darba ierakstus, pievieno savas stundas. |
| Projekta vadītājs | Apstiprināta projekta loma, aktīvs projekta īpašnieks vai aktīvs plūsmu administrators savā organizācijā | Var piesaistīt projektam esošu organizācijas darbinieku, kā arī piešķirt un atsaukt citu vadītāju lomas. Savu lomu mainīt nevar. |

## Vietējā pārbaude

No lietotnes saknes palaidiet šīs pārbaudes. Meta API, autentifikācija un datubāze testos tiek aizstātas ar testa datiem.

```sh
npx jest --watchman=false --runInBand sbstomme lib/site-diary/site-day-weather.test.ts lib/flows/ lib/production-flow/config-server.test.ts test/meta-webhook-audio-replay.test.ts components/projects/workspace-access.test.ts components/projects/workspace-store.test.ts app/dashboard/admin/flow-configs
```

Pārbaudes aptver žurnāla atvēršanu organizācijas projektos, WhatsApp atskaites vairākos apstiprinātos projektos, sākotnējās plūsmas atjaunošanu, lomu piešķiršanu, piekļuves atsaukšanu un atkārtotu Meta ziņojumu apstrādi. Saglabāšanas testi pārbauda iesnieguma atkārtošanu, fotoattēlu pievienošanu, Forma 2 piesaisti un piekļuves atsaukšanu starp pārskatu un iesniegšanu.

## Darbinieka WhatsApp izvēlnes pārbaudes statuss

| Scenārijs | Rezultāts |
| --- | --- |
| **Sveiki** vai **Izvēlne**, darba iesniegšana un atgriešanās čatā | Lokālie testi pārbauda vienu pateicības ziņu ar abām pogām arī pēc atkārtotas tā paša Meta notikuma piegādes. Izolētā PostgreSQL abos MyOrg testa projektos atskaite gaida apstiprinājumu jau pirms pogu izmantošanas. |
| **Projekta izvēle** un divas atskaites vienā datumā | Pieņemšanas testi izturēti, tostarp ar izolētu PostgreSQL un diviem sintētiskiem MyOrg projektiem. Katrā formā ielādējas sava Forma 2 un vietas. Neapstiprinātie projekti izvēlnē nerādās. Piekļuves atsaukšana pirms iesniegšanas aptur saglabāšanu. |
| Formas atvēršana ar vienu projektu un no pogas **Labot** | Lokālie regresijas testi pārbauda, ka forma sākas ar **Projekts** ekrānu. Labojumā var izvēlēties tikai ieraksta projektu. |
| **Mani ieraksti** un **Vecāki ieraksti** | Lokālie testi izturēti. Sarakstā ir tikai darbinieka iesniegumi no apstiprinātajiem projektiem. |
| **Labot**, mainot apjomu no 12 uz 10 | Lokālie testi izturēti, tostarp ar izolētu PostgreSQL. Žurnālā saglabājas viens ieraksts ar to pašu numuru, darbinieku un esošajiem fotoattēliem. |
| **Procentos no plāna** | Pieņemšanas testi izturēti. Izolētā PostgreSQL divos sintētiskos MyOrg projektos 10 % no 1,05 m² un 50 % no 40 m² žurnālā saglabājās kā 0,11 m² un 20 m² ar statusu **Gaida apstiprinājumu**. Pārbaudīti abi atlikumi, kopīgs darbs un labojumi pēc plāna maiņas. |
| Vadītājs apstiprina darbu, kamēr atvērta labojuma forma | WhatsApp parāda **Ieraksts jau ir apstiprināts. To vairs nevar labot.** Paziņojums parādās arī tad, ja nospiež vecu pogu **Labot**. |
| MyOrg testa tālrunis | Reāla WhatsApp atskaite nonāca SBSTOMME žurnālā ar statusu **Gaida apstiprinājumu**. |

## Darbu vadītāja pārbaudes statuss

| Pārbaude | Rezultāts |
| --- | --- |
| Darbinieka iesniegtā darba apstiprināšana | Lokālie testi izturēti. Standarta žurnālā WhatsApp atskaite rāda **Gaida apstiprinājumu**, zem tā atrodas trīs punktu izvēlne. Datora un mobilajā skatā **Apstiprināt** saglabā vadītāju un laiku, un attiecīgās rindas statuss mainās uzreiz. Lasīšanas režīmā pieejams statuss un labojumu vēsture. Produkcijā standarta žurnālā vēl jāpārbauda. |
| Komanda projekta iestatījumos | Lokālie testi izturēti diviem MyOrg projekta scenārijiem. **Komanda** ir pirmā sadaļa projekta iestatījumos, un saite standarta žurnālā ir pieejama darbu un projekta vadītājiem. Dalībnieku apstiprināšana, piekļuves atsaukšana un valodu izvēle izmanto attiecīgā projekta esošās piekļuves tiesības. |
| Iesniegtā darba labošana | Lokālie testi izturēti. **Labot** standarta žurnāla trīs punktu izvēlnē atver SB Stomme redaktoru. Pēc labojuma darbs atkal gaida apstiprinājumu, un saglabājas darbinieka autorība un fotoattēli. Pārbaudīti abi izkārtojumi un parastās žurnāla izvēlnes standarta būvniecības un ZTC plūsmās. |
| Darbinieka vārds žurnālā un galerijā | Lokālie testi izturēti. SB Stomme žurnālā darbību kolonna ir 200 px plata, un pie darba nosaukuma redzams darbinieka vārds un uzvārds. Projekta un dienas galerijā iesniedzējs redzams pie foto sīktēla un atvērtā attēlā. Fotoattēliem ar trūkstošu autorību redzams **Iesniedzējs nav zināms**. |
| Žurnāla kolonnu virsraksti | SB Stomme žurnālā lieto **Darba veids** un **Apjoms**. Apjoma kolonnas minimālais platums ir 104 px, un virsrakstā vārdi netiek sadalīti. Trīs tabulas izkārtojumi pārbaudīti lokālajos testos un Chromium testa skatā pie 1000, 1280 un 1600 px pieejamā platuma. Datora un mobilajā SB Stomme darbu žurnālā noņemta arī **Avots** sadaļa. |
| Forma 2 pozīcijas numurs žurnālā | Datora un mobilajā **Darba veids** skatā pie saistītajiem ierakstiem rāda Forma 2 pozīcijas numuru (piemēram, **1.1 · Betonēšana**). Numuru nosaka pēc konkrētās pozīcijas piesaistes, un esošu numuru darba nosaukumā neatkārto. Pārbaudītas vienādu darbu nosaukumu atšķirīgas pozīcijas, vadītāja labojumi, vēsturiskās piesaistes un standarta būvniecības un ZTC plūsmas. Izturēti 143 saistītie testi. MyOrg pārlūka pārbaude veicama pēc izvietošanas. |
| Atskaites fotoattēlu skatīšana | SB Stomme darbu žurnāla rindu foto pogas noņemtas. Foto pieejami dienas un projekta galerijā, kā arī SB Stomme darbu un ierakstu atskaišu, noviržu un pieņemšanas kontroles foto modāllogos. Attēlus var pārslēgt ar pogām vai bultiņu taustiņiem, pietuvināt ar peles rullīti vai ekrāna pogām. Lokāli pārbaudīti ieraksti ar un bez foto, kā arī modāllogi ar līdz 10 foto. MyOrg pārbaude ar reāliem WhatsApp attēliem veicama pēc izvietošanas. |
| Laika norma un plānotā stundas izmaksa | **Lokācijas/Darbi → Darbi** var aizpildīt vai notīrīt laika normu stundās uz mērvienību un plānoto izmaksu EUR stundā. Žurnāls tās rāda blakus komentāriem, izmantojot ieraksta Forma 2 pozīciju vai izvēlēto noklusējuma darbu. Lokāli pārbaudīti tukšie lauki un vienādi darbu nosaukumi dažādās pozīcijās. Forma 2 automātiska aizpildīšana ir atvērta. |
| Labojumu vēsture | Ieviesta un lokāli pārbaudīta. Katra darba ieraksta trīs punktu izvēlnē **Labojumu vēsture** atver konkrētā ieraksta labojumu sarakstu ar laiku, autoru un laukiem **Pirms/Pēc**. Vēsturi ielādē pēc pieprasījuma. Labojumus saglabā WhatsApp darbinieka un abu tīmekļa redaktoru darbībās, tostarp vēsturiskām rindām. Atkārtots vienādu vērtību saglabāšanas pieprasījums neveido otru labojumu. Vecākiem labojumiem, kuriem saglabāts tikai veicējs un laiks, rāda pieejamos datus. 220 saistītie SB Stomme un servera testi, 37 standarta būvniecības un 9 ZTC testi izturēti. Autentificēta MyOrg pārbaude veicama pēc izvietošanas. |
| Vadītāja paša darbs | Lokālie testi izturēti. Poga **Jauns ieraksts** ir tabulas virsrakstā. Darbu izvēlas no Forma 2 vai projekta noklusējuma saraksta, arī projektā, kuram vēl nav Forma 2. |
| Projekta Forma 2 | Sadaļa atrodas blakus **Darbu žurnālam** un izmanto standarta būvniecības tāmi. Darbu vadītājs var skatīt datus un eksportēt atskaiti. Importēto tāmi var dzēst lietotājs ar apstiprinātu projekta vadītāja lomu šajā projektā. |
| **Iekšējās Excel atskaites** | Projekta sadaļā **Atskaites** darbu un projekta vadītāji izvēlas periodu, darbiniekus un Excel lapas. Pieejama mēneša tabele, projekta stundu budžets un izpilde, darbinieku efektivitāte, darbi pa dienām un žurnāla dati. Kopdarba apjomu sadala pēc iesniegtajām stundām, normstundas salīdzina ar atbilstošajām apstiprinātajām stundām, gaidošās stundas rāda atsevišķi. Izturēts 21 pieņemšanas tests jaunajai funkcionalitātei un 215 saistītie regresijas testi. Ar **Jaunā Testa Projekta** 2026. gada decembra produkcijas testa datiem lasīšanas režīmā ģenerēts XLSX ar piecām lapām, 17 ierakstiem, 37 apstiprinātām un 33 gaidošām stundām. Pilnā Jest pārbaudē izturētas 595 no 600 testu kopām. Neizturētās kopas attiecas uz WhatsApp audio, projekta izveides/piekļuves un vēsturiskās foto galerijas pārbaudēm. Pārlūka pārbaude veicama pēc izvietošanas. |
| **Klienta nedēļas PDF** | Sadaļā **Atskaites → Klienta PDF** darbu un projekta vadītāji izvēlas nedēļu, rediģē angļu avotu un zviedru tulkojumu, saglabā melnrakstu katram projektam un nedēļai, izvēlas līdz diviem foto un priekšskatījumā pārbauda A4 PDF. Sākotnējie dati ietver apstiprinātos darbus un apjomus, novirzes, papildu darbus, kavējumus, defektus un neatbilstības. Modelim un PDF tiek nodoti tikai klienta atskaites lauki, un teksta validācija noraida atpazīstamus stundu un finanšu datus. Kopdarba fiziskais apjoms tiek skaitīts vienreiz. Ja saturs neietilpst vienā lapā, vadītājs to saīsina. Izturēti 17 jaunās funkcijas testi un 187 saistītie testi. Izolētā PostgreSQL pārbaudīta migrācija, abu valodu saglabāšana, konfliktu apstrāde un divu foto ierobežojums. No **Jaunā Testa Projekta** 2026. gada 14.–20. decembra testa datiem lasīšanas režīmā izveidoti un vizuāli pārbaudīti abi A4 PDF ar diviem foto un lokāli sagatavotiem tulkojumiem. AI tulkošanas integrācija un OpenAI strukturētais pieprasījums pārbaudīti ar aizvietotu HTTP atbildi. Pilnajā Jest pārbaudē izturētas 600 no 605 testu kopām, saglabājas piecas iepriekšējās kļūdas. AI eval datu pārbaudes bez modeļu izsaukumiem izturētas. Produkcijas migrācija, autorizēts reāls AI izsaukums un autentificēta pārlūka pārbaude vēl jāveic. Atsevišķi noviržu un papildu darbu PDF paredzēti nākamajā posmā. |
| **Papildu darbi** | Lokālie pieņemšanas testi izturēti. Darbu žurnālā abi apstiprinātie vadītāji var izmantot pogu **Pievienot papildu darbu** un norādīt darba nosaukumu un mērvienību. Projekta vadītājs var noteikt plānoto apjomu un izmaksas, kā arī labot papildu pozīcijas Forma 2 tabulā. Pozīcijas izmanto tās pašas izmaksu kolonnas, tiek iekļautas Forma 2 kopējās plānotajās un faktiskajās izmaksās un atlikumā un ir pieejamas darbinieka WhatsApp darba izvēlnē un vadītāja žurnālā. Noteiktam plānotajam apjomam piemēro esošo apjoma kontroli. Pārbaudīta izveide abām vadītāju lomām, kataloga atjaunošanās žurnālā pēc saglabāšanas, manuālo ierakstu un WhatsApp ierakstu piesaiste Forma 2, procentu pārrēķins, piekļuves ierobežojumi un papildu pozīciju saglabāšana, aizstājot vai dzēšot importēto tāmi. Izturētas 14 saistītās testu kopas (191 tests). MyOrg pārlūka un tālruņa pārbaude veicama pēc izvietošanas. |
| **Neatbilstības (Forma 2)** | Lokālie pieņemšanas testi izturēti. Apstiprināti darbu un projekta vadītāji var pievienot un labot neatbilstības, norādot aprakstu, apjomu un mērvienību no izvēlnes. Labošanas izmaksas var ievadīt kā fiksētu summu vai aprēķināt pēc apjoma un vienības cenas vai labošanas stundām un stundas likmes. Izmaksām ir atsevišķa kopsumma un Excel darblapa. Ierakstus var veidot arī pirms tāmes importēšanas. Pārbaudīta izveide, labošana, atkārtojumi, piekļuves un novecojušu labojumu atteikums, kā arī saglabāšana pēc tāmes aizstāšanas un dzēšanas. Izturētas 15 saistītās testu kopas (133 testi), izolētā PostgreSQL pārbaudīta vienlaicīga ievade un abu sintētisko MyOrg projektu datu atdalīšana, pārlūkā izturēta datora un mobilā skata pārbaude. MyOrg autentificētā projekta pārbaude veicama pēc izvietošanas. |
| Atkārtota žurnāla un Forma 2 atvēršana | Lokālie testi izturēti. Tās pašas paneļa sesijas laikā jau ielādēto skatu parāda uzreiz. Pēc 30 sekundēm datus fonā pārbauda, atgriežoties skatā vai pārlūka cilnē. Žurnāla un Forma 2 izmaiņas atjauno saistītos datus. |
| **Atskaišu ielāde** | Atvērtā SB Stomme projektā sadaļa **Atskaites** pārslēdzas uzreiz, parādot virsrakstu, atskaišu veidus, perioda un Excel lapu izvēli. Darbinieku saraksta ielādes laikā redzams skelets, un eksportēšana ir atspējota līdz saraksta ielādei. Atkārtoti atverot sadaļu, saraksts ir pieejams no projekta un lomas keša līdz tā atjaunošanai fonā. Pārlūka cilnes nosaukumu nosaka kopējais izkārtojums. Lokāli pārbaudīta pārslēgšanās starp atskaitēm, novirzēm un pieņemšanas kontroli bez jauna lapas pieprasījuma, keša atdalīšana projektiem, piekļuves pārbaude un kļūdas atkārtota ielāde. Izturētas 20 saistītās testu kopas (133 testi). MyOrg pārlūka ielādes laiku pārbaude vēl jāveic. |
| **Pieņemšanas kontrole darbu žurnālā** | Esošās un jaunās pieņemšanas pārbaudes redzamas kopā ar darbiem un neatbilstībām pēc pārbaudes datuma. **Darba veids → Pieņemšanas kontrole** ļauj atlasīt visas, gaidošās un apstiprinātās pārbaudes, kā arī pārskata nedēļu. Rindās redzams PK numurs, piegādātājs, sastādītājs, rezultāts, apraksts, foto un statuss. **Skatīt** atver modāllogu, kur vadītājs var labot, apstiprināt un pievienot foto; saglabātās izmaiņas atjauno konkrēto rindu. Vecās `/inspections` saites atver filtrētu žurnālu, norīkotos darbiniekus pārvalda sadaļā **Komanda**. Saglabāts apstiprināto nedēļas pārbaužu XLSX, un pārbaudes iekļautas arī filtrētajā žurnāla eksportā. Lokāli pārbaudīta kopīga lapošana, piekļuves, statusa un datuma filtri, labojumu konflikti un foto apskate/augšupielāde. Izturēti 483 testi 39 saistītajās testu kopās. TypeScript pārbaudē atkārtojās 178 iepriekšējās diagnostikas. MyOrg pārlūka pārbaude veicama pēc izvietošanas. |
| **Neatbilstības darbu žurnālā** | Esošie un jaunie WhatsApp neatbilstību ziņojumi ir pieejami standarta žurnālā attiecīgajā Stokholmas datumā. Rindās redzams numurs, sastādītājs, apraksts, foto un statuss. Darba veida un statusa filtri darbojas arī lapošanā un Excel eksportā. Apstiprināti vadītāji var atzīmēt neatbilstību kā atrisinātu, un rinda atjaunojas uzreiz. Iepriekšējās `/deviations` saites pāradresē uz filtrētu žurnālu, ziņojuma iestatījumi pārcelti uz projekta iestatījumiem. WhatsApp izvēlnes un formas tekstos lieto **Neatbilstības**. Pieņemšanas testos vispirms konstatēta trūkstošā integrācija, pēc ieviešanas izturēti 312 testi 17 saistītajās testu kopās. Pilnajā Jest pārbaudē izturētas 603 no 608 testu kopām, saglabājas piecas iepriekšējās kļūdas. AI eval datu pārbaudes bez modeļu izsaukumiem izturētas. TypeScript pārbaudē atkārtojās 178 iepriekšējās diagnostikas. Autentificēta MyOrg žurnāla un WhatsApp tālruņa pārbaude veicama pēc izvietošanas. |
| **WhatsApp neatbilstību saistība ar Forma 2** | Plānots. Forma 2 manuālās pozīcijas kļūst par WhatsApp kategorijām, vienmēr pieejama arī **Cita neatbilstība**. Katram iesniegumam ir atsevišķa labošanas izmaksu rinda, vadītājs norāda izmaksas Forma 2 un var mainīt kategoriju. [Ieviešanas plāns un pieņemšanas scenāriji](./DEVIATION_REPORT.md#plānotā-sasaite-ar-forma-2-neatbilstībām). |
| Jaunu ierakstu ielāde atvērtā žurnālā | Lokālie testi pārbauda **Atjaunot ierakstus** blakus **Jauns ieraksts**, filtru saglabāšanu un jaunu atskaišu parādīšanos. Redzamā cilnē ik pēc 30 sekundēm pārbauda piekļuvi un ierakstu kopsavilkumu. Pilnu žurnālu ielādē, ja mainījies ierakstu kopums vai lietotājs nospiež pogu. |
| **Kopsavilkums** | Saite uz organizācijas kopsavilkumu redzama tikai atvērtā SB Stomme projekta navigācijā blakus **Forma 2**. Lietotājam organizācijas iestatījumos jābūt **Project manager** lomai. Piekļuvei papildus nepieciešama apstiprināta projekta vadītāja loma vai plūsmu administratora tiesības savā organizācijā. Lokāli pārbaudīta datora un mobilā navigācija, piekļuves atteikums Site manager kontam ar saglabātu projekta vadītāja lomu un navigācijas atjaunošana, mainot savu lomu. |
| Laikapstākļi pēc darba datuma | Lokālie testi izturēti. Open‑Meteo 2026. gada 15. decembrim atgrieza 24 stundu datus Rīgas testa vietai. |
| Objekta teritorijas karte projekta iestatījumos | MyOrg pilotprojekta Google kartē iepriekš konstatēta `BillingNotEnabledMapError`. Lokāli projekta iestatījumos ieviesta MapLibre karte ar OpenFreeMap datiem. Pārlūkā izturēta uzzīmēšana, stūru labošana, notīrīšana un mobilā skata pārbaude. Lokālie testi pārbauda ģeozonas saglabāšanu, iepriekšējo koordinātu saglabāšanu un Open-Meteo ielasīšanu pēc jaunās saites. Pēc izvietošanas jāpārbauda saglabāšana un laikapstākļi MyOrg testa projektā. |

Apstiprināšana, labošana un paša darba ievade ir pieejama apstiprinātajiem darbu un projekta vadītājiem attiecīgajā projektā. WhatsApp atskaites var apstiprināt standarta **Darbu žurnālā**, SB Stomme skatā **Ieraksti** un atvērtas Forma 2 pozīcijas ierakstu sarakstā.

Sadaļā **Projekta iestatījumi → Objekta teritorija** var uzzīmēt un labot projekta robežas OpenFreeMap kartē. SB Stomme laukus **Projekta koordinātas laikapstākļiem** automātiski aizpilda no jaunās teritorijas centra, un platumu un garumu var mainīt arī ar roku. Poga **Ielasīt laikapstākļus** vispirms izmanto saglabāto punktu. Ja ir saglabāta tikai ģeozona, izmanto tās centru. Ja projektam vēl nav atrašanās vietas, ieraksta forma parāda saiti uz iestatījumiem. Laikapstākļus var arī ierakstīt ar roku.

Pēc izvietošanas MyOrg testa projektā pārbaudiet koordinātu saglabāšanu, laikapstākļu ielasīšanu, Forma 2 atvēršanu un vienu reālu apstiprināšanas ciklu.

## Priekšskatījums lokālajā lietotnē

Atveriet savas organizācijas projektu lokālajā izstrādes serverī un izvēlieties **SB Stomme priekšskatījums**. Priekšskatījumu var atvērt arī no projekta ceļa `/dashboard/sites/[siteId]/sbstomme-preview`. Šajā pārlūka sesijā **Darbu žurnāls** atveras visos organizācijas projektos. Esošie projekta ieraksti un Forma 2 pozīcijas tiek ielādētas lasīšanas režīmā. Izvēlnē **Vairāk** var atvērt **Standarta būvdarbu žurnālu** vai beigt priekšskatījumu.

## Pārbaude pēc izvietošanas

1. Pirms pārslēgšanas pārbaudiet divu organizācijas projektu sākumskatus.
2. Sadaļā `/dashboard/admin/flow-configs` piešķiriet testa organizācijai **SB Stomme Construction**. Pārbaudei izvēlieties divus šīs organizācijas projektus.
3. Abos projektos pārbaudiet, ka sākumskatā ir standarta žurnāls. Atveriet **Projekta iestatījumi → Komanda** vai saiti **Komanda** žurnālā un apstipriniet vienu un to pašu testa darbinieku. Katrā projektā sagatavojiet Forma 2 darba pozīciju un vietu ar atšķirīgu nosaukumu.
4. No MyOrg testa numura nosūtiet **Darbs**. Izvēlieties pirmo projektu un iesniedziet atskaiti. Vēlreiz nosūtiet **Darbs** un iesniedziet atskaiti otrajā projektā ar to pašu darba datumu. Pārbaudiet katra projekta darbus, vietas un atsevišķo ierakstu žurnālā. Sadaļā **Mani ieraksti** atveriet vienu atskaiti un pārbaudiet, ka labojuma projekta izvēlnē ir tikai tās projekts. Atsauciet piekļuvi otrajam projektam un pārbaudiet, ka jaunās formas izvēlnē redzams tikai pirmais projekts.
5. Testa projektā iesniedziet darbu ar fotoattēlu. Atveriet **Mani ieraksti** un samaziniet apjomu. Žurnālā saglabājas viens ieraksts ar to pašu numuru un fotoattēlu. Vēlreiz atveriet labojumu un tikmēr apstipriniet darbu vadītāja skatā. Saglabājot formu, jāparādās statusam **Apstiprināts**.
   Atveriet WhatsApp izvēlni **Neatbilstības**, iesniedziet ziņojumu ar foto un pārbaudiet to attiecīgās dienas darbu žurnālā. Atlasiet darba veidu **Neatbilstības**, pārbaudiet atvērtā ziņojuma detaļas un statusa maiņu vadītāja kontā.
6. Vadītāja kontā WhatsApp ierakstiet **Projekts** un izvēlieties testa projektu. Pārbaudiet lomu, pēc tam ar **Projekts** atgriezieties iepriekšējā projektā. Meta tīmekļa āķa adrese paliek nemainīga.
7. Lai nomainītu organizācijas plūsmu, izvēlieties **Default Construction** un saglabājiet. Pārlādējiet paneli un pārbaudiet abus projektus. Iepriekš apstiprinātie dalībnieki paliek datubāzē un atkārtotas aktivizēšanas gadījumā atgūst piekļuvi. Pirms apturēšanas atsauciet nevajadzīgās tiesības.

## WhatsApp darba formas priekšskatījums

Izveides komanda izmanto [work-report.lv.json](./work-report.lv.json) un piešķir Meta melnrakstam nosaukumu **SB Stomme Construction Work Report LV**. Tā pārbauda, vai konfigurētais `META_PHONE_NUMBER_ID` pieder norādītajam WhatsApp Business kontam. Ja forma ar šo nosaukumu jau ir kontā, komanda nolasa tās ID un statusu.

```sh
npx tsx scripts/provision-sbstomme-whatsapp-flow.ts --waba-id <WABA_ID>
npx tsx scripts/provision-sbstomme-whatsapp-flow.ts --waba-id <WABA_ID> --create-draft
```

Komanda izmanto `META_ACCESS_TOKEN` ar `whatsapp_business_management` atļauju. Konta ID var norādīt arī ar `SBSTOMME_WHATSAPP_WABA_ID`. Forma tiek izveidota statusā `DRAFT`, un Meta atbilde parāda formas ID un JSON validācijas rezultātu. Veidojot jaunu melnrakstu, izvietota galapunkta HTTPS adresi ar ceļu `/api/webhook/meta/flow/sbstomme` var norādīt ar `--endpoint-uri`. Formas datu apmaiņai vajadzīga WhatsApp numuram reģistrētās publiskās atslēgas privātā atslēga un lietotnes noslēpums. [Meta Flows API](https://www.postman.com/meta/whatsapp-business-platform/request/30jvxag/create-flow)

MyOrg pārbaudei izmanto Meta melnrakstu `3818887108273843`, kas ir piesaistīts WorksRecorded produkcijas galapunktam. Ja izmaiņas skar arī formas JSON, vispirms izvietojiet servera kodu un pēc tam atjauniniet melnrakstu. Pirms publicēšanas pārbaudiet iesniegšanu ar testa numuru.

Pēc galapunkta izvietošanas piesaistiet esošo melnrakstu. Komanda pārbauda galapunktu ar parakstītu, šifrētu pieprasījumu, izmantojot sūtītāja publisko atslēgu. Pēc piesaistes tā nolasa saglabāto adresi un melnraksta statusu no Meta. [Meta formas metadatu API](https://www.postman.com/meta/whatsapp-business-platform/request/wkmr7hj/update-flow-metadata)

```sh
node --import tsx scripts/provision-sbstomme-whatsapp-flow.ts --waba-id 3434646156702980 --connect-draft 3818887108273843 --endpoint-uri https://pilot.example/api/webhook/meta/flow/sbstomme
```

| Vides mainīgais | Vērtība |
| --- | --- |
| `PRIVATE_KEY` | Esošā Meta Flow privātā atslēga Base64 formātā |
| `PASSPHRASE` | Atslēgas parole, ja atslēga ir aizsargāta |
| `META_APP_SECRET` | Meta lietotnes noslēpums parakstu pārbaudei |
| `SBSTOMME_WHATSAPP_FLOW_ID` | `3818887108273843` MyOrg testa vidē. Tukša vērtība izslēdz formas atvēršanu. |
| `SBSTOMME_WHATSAPP_FLOW_MODE` | MyOrg formas melnraksta pārbaudei izmanto `draft`. Pēc publicēšanas izmanto `published`. |

Apstiprinātais testa darbinieks nosūta **Sveiki** vai **Izvēlne**. WhatsApp rāda **Iesniegt darbu** un **Mani ieraksti**. Komanda **Darbs** atver formu tieši. Forma aizpilda šodienas datumu pēc Rīgas laika un piedāvā izvēlēties darba ilgumu vai ievadīt precīzas stundas un minūtes. Pēc Forma 2 darba izvēles apjoma laukā redzama tā mērvienība. Režīmā **Darba mērvienībā** gabaliem ievada veselus skaitļus, bet mērījumiem var ievadīt decimāldaļas.

Režīmā **Procentos no plāna** darbinieks ievada veselu skaitli no 1 līdz 100. Serveris reizina izvēlētās Forma 2 pozīcijas pilno plānoto apjomu ar ievadītajiem procentiem un dala ar 100. Rezultātu noapaļo līdz divām zīmēm aiz komata, rāda pārskatā un saglabā pozīcijas mērvienībā. Ja plānoti 40 m², pārskatā 25 % parādās kā 10 m². Procentu ievadei pozīcijas plānotajam apjomam jābūt lielākam par nulli.

Ar **Pārbaudīt ievadi** var pārskatīt atskaiti. Nospiežot **Saglabāt atskaiti**, serveris saglabā datus un atlasītos fotoattēlus un parāda žurnāla ieraksta numuru. Pēc **Atgriezties čatā** bots par jaunu atskaiti nosūta ziņu **Paldies, darbs ir iesniegts.** ar pogām **Iesniegt darbu** un **Mani ieraksti**. Darbu žurnāla skatā **Ieraksti** atskaite ir redzama ar statusu **Gaida apstiprinājumu**, Forma 2 piesaisti un fotoattēlu saitēm. Atkārtoti nosūtot to pašu iesniegumu, forma atgriež esošo numuru.

Viena atskaite attiecas uz vienu darba pozīciju. Stundas redzamas darbu žurnālā pie izvēlētās Forma 2 pozīcijas.

## Forma 2 pozīcijas apjoma limits

Aktīvās Forma 2 tāmes pozīcijā atlikumu samazina ar to sasaistītie SB Stomme ieraksti no WhatsApp un vadītāja žurnāla ievades, arī tie, kas vēl gaida apstiprinājumu. Limitu rēķina pozīcijas mērvienībā. WhatsApp un darbu žurnālā rādās brīdinājums, kad atlikuši 10 % vai mazāk. Jauna darba apjomu virs 100 % serveris noraida, pārbaudot atlikumu arī galīgās saglabāšanas laikā. Darbu žurnāls parāda pārsniegumu, ja pozīcijas plāns vēlāk samazināts zem jau iesniegtā apjoma.

Kopīgu WhatsApp darbu atpazīst pēc vienādas Forma 2 pozīcijas, darba datuma, vietas, mērvienības un apjoma. Ja trīs darbinieki iesniedz vienu kopīgu 100 m² darbu, tas izmanto 100 m² no plāna, un katram saglabājas savas stundas. Pārbaude salīdzina saglabājamos apjomus mērvienībās arī tad, ja darbinieki izmanto dažādus ievades režīmus. Ja vienā vietā vienā datumā var būt divi atšķirīgi darbi ar vienādu apjomu, identisku pieteikumu atšķiršanai vajadzīga skaidra piesaiste kopīgā darba ierakstam.

## Darba laiks pa Forma 2 pozīcijām

Atveriet **SB Stomme žurnāls** un izvēlieties datumu intervālu. Skatā **Pa darbiem** atveriet Forma 2 pozīciju, lai redzētu tās saistītos ierakstus. Skatā **Ieraksti** var atlasīt arī rindas bez Forma 2 piesaistes.

Apstiprinātais un gaidošais laiks tiek rādīts pa pozīcijām. Vēsturiskos ilgumus var apskatīt pie ierakstiem. Dienas vai brigādes ilgums kopsummās netiek pieskaitīts darbinieku laikam. Normas salīdzinājumā iekļauj apstiprinātus darbinieku ierakstus, kuru apjoms ir zināms, atbilst pozīcijas mērvienībai un nav ziņots kā kopīgs. Atšķirība ir salīdzināmais faktiskais laiks mīnus apjoms, kas reizināts ar Forma 2 laika normu.

## Projektu izvēle WhatsApp

Secība ir **Iesniegt darbu → Projekts → Darbs un vieta → Pārskats**. Projekta izvēlne atveras arī tad, ja darbiniekam ir tikai viens apstiprināts projekts. Izvēlnē parādās organizācijas projekti, kuros darbinieks ir apstiprināts skatā **Komanda**. Atverot labojumu, izvēlnē ir tikai ieraksta projekts. Pēc projekta izvēles serveris ielādē tā darbu un vietu sarakstu un piesaista izvēlēto projektu parakstītai formas sesijai.

Viena darbinieka kontu var apstiprināt vairākos projektos. Serveris pārbauda dalību pirms datu ielādes un saglabāšanas. Katrs iesniegums nonāk sava projekta žurnālā un izmanto tā Forma 2 atlikumu. Ja atļauju atsauc aizpildīšanas laikā, forma noraida iesniegumu.

## Izolācija

Aktīvs `FlowAssignment.flowModuleKey = sbstomme-construction` nosaka organizācijas plūsmu. Vēsturiskos `auto:` un `default:` iestatījumus izmanto, atjaunojot iepriekšējo plūsmu. Meta formas melnraksta režīmu nosaka vides mainīgais.

Piekļuvi glabā `SbStommeProjectMember`. Pirms saglabāšanas serveris pārbauda parakstītu formas sesiju un aktuālo dalību. Ierakstam izmanto sesijā piesaistīto organizāciju, projektu un darbinieku.

## Navigācijas veiktspējas pārbaude

Tests atver projekta A standarta žurnālu un Forma 2, atgriežas žurnālā, pēc tam atkārto secību projektā B. Pirmajā reizē katram projektam vajag servera apstiprinātu darba skatu. Atgriežoties jau atvērtā žurnālā, saglabājas skatā atlasītie filtri un tabulas dati.

Lokālais maršrutu tests pārbauda standarta žurnālu divos projektos, atgriešanos pie atlasītajiem ierakstiem un piekļuvi SB Stomme žurnālam. Izvietotās lietotnes mērījums gaida aktīvu MyOrg sesiju.

Pārlūka tests reģistrē katra soļa ielādes laiku un lietotnes pieprasījumus. Palaidiet ar abu testa projektu ID un derīgu MyOrg testa sesiju.

```sh
PERF_BASE_URL=https://www.worksrecorded.com PERF_SBSTOMME_SITE_A='PROJEKTA_A_ID' PERF_SBSTOMME_SITE_B='PROJEKTA_B_ID' PERF_SBSTOMME_ASSERT_REQUESTS=true npx playwright test --config=playwright.performance.config.ts sbstomme-journey.spec.ts
```

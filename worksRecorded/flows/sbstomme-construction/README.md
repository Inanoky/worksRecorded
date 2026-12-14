# SB Stomme projekta izmēģinājums

Pirmais posms aptver projekta lomas un piekļuves apstiprināšanu. Izvietojot kodu, izmēģinājums paliek izslēgts. Izmēģinājumu var aktivizēt vienam Deivida organizācijas projektam. Projektā žurnāls ir sakārtots pēc Forma 2 pozīcijām, un dalībnieki ir pieejami skatā **Komanda**. WhatsApp atbild ar piekļuves statusu. Pēc formas iestatīšanas apstiprinātie darbinieki var pārbaudīt darba ievadi. Priekšskatījums neveido darba laika, dienasgrāmatas vai foto ierakstus. Kopīgais Meta tīmekļa āķis turpina apstrādāt identitātes, ziņojumu dublikātus un piegādes statusus.

| Loma | Piešķiršana | Iespējas šajā posmā |
| --- | --- | --- |
| Darbinieks | Organizācijas darbinieks ar tālruņa numuru, piesaistīts testa projektam | Pēc apstiprināšanas var pārbaudīt piekļuvi WhatsApp. Nav piekļuves projekta tīmekļa skatam. |
| Darbu vadītājs | Projekta vadītājs izvēlas aktīvu organizācijas lietotāju | Apstiprina darbiniekus un atsauc viņu piekļuvi. |
| Projekta vadītājs | Pirmo lomu saņem plūsmu administrators, kurš aktivizē izmēģinājumu | Papildus piešķir un atsauc citu vadītāju lomas. Savu lomu mainīt nevar. |

## Vietējā pārbaude

No lietotnes saknes palaidiet šīs pārbaudes. Meta API, autentifikācija un datubāze testos tiek aizstātas ar testa datiem.

```sh
npx jest --watchman=false --runInBand sbstomme lib/flows/ lib/production-flow/config-server.test.ts test/meta-webhook-audio-replay.test.ts components/projects/workspace-access.test.ts components/projects/workspace-store.test.ts app/dashboard/admin/flow-configs
```

Pārbaudes aptver plūsmas izvēli vienā projektā, sākotnējās plūsmas atjaunošanu, lomu piešķiršanu, piekļuves atsaukšanu un atkārtotu Meta ziņojumu apstrādi. Budžeta un darba ierakstu tiesību testi attiecas uz noteikumiem failā `permissions.ts`. Darba ierakstu izveide, labošana, vēsture un Forma 2 imports jāievieš turpmākajos posmos. Šīs tiesības neierobežo citu moduļu esošos datus vai darbības.

## Priekšskatījums lokālajā lietotnē

Atveriet `SBSTOMME` projektu savā organizācijā, izmantojot lokālo izstrādes serveri, un izvēlieties **SB Stomme priekšskatījums**. Priekšskatījumu var atvērt arī no projekta ceļa `/dashboard/sites/[siteId]/sbstomme-preview`. Tas atver **Darbu žurnālu** projekta sākumlapā šajā pārlūka sesijā. Esošie projekta ieraksti un Forma 2 pozīcijas tiek ielādētas lasīšanas režīmā. Izvēlnē **Vairāk** var atvērt **Standarta būvdarbu žurnālu** vai beigt priekšskatījumu.

## Pārbaude pēc izvietošanas

1. Pirms pārslēgšanas pārbaudiet pašreizējo projekta skatu un vēl vienu tās pašas organizācijas projektu. Izmantojiet tikai testam paredzētu projektu un atsevišķu tālruņa numuru, kas nav reģistrēts citam lietotājam vai darbiniekam. Meta vispirms meklē darbinieku.
2. Sadaļā `/dashboard/admin/flow-configs` izvēlieties Deivida organizāciju, **SB Stomme Construction** un konkrēto testa projektu. Saglabājiet. Aktivizēt drīkst tikai plūsmu administrators ar aktīvu kontu šajā organizācijā. Izvēloties projektu, ņemiet vērā, ka tā esošais WhatsApp žurnāls izmēģinājuma laikā nepieņems jaunus ierakstus.
3. Pārlādējiet paneli. Testa projekts atver skatu **Darbu žurnāls**. Pārbaudiet, vai izvēlnē **Vairāk** var atvērt **Standarta būvdarbu žurnālu** un atgriezties. Otrā projektā jāsaglabājas iepriekšējam skatam. Organizācijas iestatījumos piesaistiet testa darbinieku testa projektam.
4. Izmantojot testa numuru, pārbaudiet trīs stāvokļus. Pirms apstiprināšanas piekļuve ir liegta. Pēc apstiprināšanas WhatsApp atbildē redzama loma. Pēc atsaukšanas piekļuve atkal ir liegta. Nevienā gadījumā nedrīkst rasties darba ieraksti.
5. Vadītāja kontā WhatsApp ierakstiet **Projekts** un izvēlieties testa projektu. Pārbaudiet lomu, pēc tam ar **Projekts** atgriezieties iepriekšējā projektā. Meta tīmekļa āķa adrese paliek nemainīga.
6. Lai apturētu izmēģinājumu, tai pašai organizācijai izvēlieties **Default Construction** un saglabājiet. Pārlādējiet paneli un pārbaudiet abus projektus. Iepriekš apstiprinātie dalībnieki paliek datubāzē un atkārtotas aktivizēšanas gadījumā atgūst piekļuvi. Pirms apturēšanas atsauciet nevajadzīgās tiesības.

## WhatsApp darba formas priekšskatījums

Izveides komanda izmanto [work-report.lv.json](./work-report.lv.json) un piešķir Meta melnrakstam nosaukumu **SB Stomme Construction Work Report LV**. Tā pārbauda, vai konfigurētais `META_PHONE_NUMBER_ID` pieder norādītajam WhatsApp Business kontam. Ja forma ar šo nosaukumu jau ir kontā, komanda nolasa tās ID un statusu.

```sh
npx tsx scripts/provision-sbstomme-whatsapp-flow.ts --waba-id <WABA_ID>
npx tsx scripts/provision-sbstomme-whatsapp-flow.ts --waba-id <WABA_ID> --create-draft
```

Komanda izmanto `META_ACCESS_TOKEN` ar `whatsapp_business_management` atļauju. Konta ID var norādīt arī ar `SBSTOMME_WHATSAPP_WABA_ID`. Forma tiek izveidota statusā `DRAFT`, un Meta atbilde parāda formas ID un JSON validācijas rezultātu. Veidojot jaunu melnrakstu, izvietota galapunkta HTTPS adresi ar ceļu `/api/webhook/meta/flow/sbstomme` var norādīt ar `--endpoint-uri`. Formas datu apmaiņai vajadzīga WhatsApp numuram reģistrētās publiskās atslēgas privātā atslēga un lietotnes noslēpums. [Meta Flows API](https://www.postman.com/meta/whatsapp-business-platform/request/30jvxag/create-flow)

2026. gada 14. decembrī WorksRecorded WhatsApp Business kontā izveidots MyOrg pilotam paredzētais melnraksts ar ID `3818887108273843`. Meta apstiprināja Flow JSON 7.3 un Data API 3.0 bez validācijas kļūdām. Lokālie testi pārbauda formas atvēršanas ziņojumu ar šo ID un `draft` režīmu. MyOrg testprojektā ir 21 Forma 2 darba pozīcija un trīs projekta vietas. Testa darbinieka konts vēl jāpiesaista un jāapstiprina. Vercel izvietojums, formas ID iestatīšana vidē, galapunkta piesaiste Meta un pārbaude telefonā vēl ir priekšā.

Pēc galapunkta izvietošanas piesaistiet esošo melnrakstu. Komanda pārbauda galapunktu ar parakstītu, šifrētu pieprasījumu, izmantojot sūtītāja publisko atslēgu. Pēc piesaistes tā nolasa saglabāto adresi un melnraksta statusu no Meta. [Meta formas metadatu API](https://www.postman.com/meta/whatsapp-business-platform/request/wkmr7hj/update-flow-metadata)

```sh
node --import tsx scripts/provision-sbstomme-whatsapp-flow.ts --waba-id 3434646156702980 --connect-draft 3818887108273843 --endpoint-uri https://pilot.example/api/webhook/meta/flow/sbstomme
```

| Vides mainīgais | Vērtība |
| --- | --- |
| `PRIVATE_KEY` | Esošā Meta Flow privātā atslēga Base64 formātā |
| `PASSPHRASE` | Atslēgas parole, ja atslēga ir aizsargāta |
| `META_APP_SECRET` | Meta lietotnes noslēpums parakstu pārbaudei |
| `SBSTOMME_WHATSAPP_FLOW_ID` | `3818887108273843` MyOrg pilota vidē. Tukša vērtība izslēdz formas atvēršanu. |
| `SBSTOMME_WHATSAPP_FLOW_MODE` | `draft` pārbaudei ar Meta testa saņēmēju. Noklusējums ir `published`. |

Apstiprinātais testa darbinieks nosūta **Darbs**, ievada datumu, stundas, minūtes un vienu Forma 2 darbu izvēlētajā vietā. Apjomu var ievadīt mērvienībās vai procentos. Apjomu mērvienībās salīdzina ar pozīcijas plānoto apjomu. Pārbaudiet vietu un darbu izvēli, nepareizu apjomu, derīga ieraksta priekšskatījumu un līdz desmit testa fotoattēlu pievienošanu. WorksRecorded priekšskatījumā parāda fotoattēlu skaitu. Pārbaudiet arī, ka pēc piekļuves atsaukšanas jau atvērtu formu vairs nevar apstiprināt.

Šis posms aptver vienas darba pozīcijas pārbaudi latviešu valodā. Iesniegumu glabāšana, fotoattēlu glabāšana WorksRecorded, vairāku darbu atskaite un atlikušā apjoma aprēķins ir atsevišķi soļi. Aktīvajā migrāciju ķēdē šai formai izmaiņu nav.

## Darba laiks pa Forma 2 pozīcijām

Atveriet darbu žurnālu un izvēlieties datumu intervālu. Skatā **Pa darbiem** atveriet Forma 2 pozīciju, lai redzētu tās saistītos ierakstus. Skatā **Ieraksti** var atlasīt arī rindas bez Forma 2 piesaistes.

Apstiprinātais un gaidošais laiks tiek rādīts pa pozīcijām. Vēsturiskos ilgumus var apskatīt pie ierakstiem. Dienas vai brigādes ilgums kopsummās netiek pieskaitīts darbinieku laikam. Normas salīdzinājumā iekļauj apstiprinātus darbinieku ierakstus, kuru apjoms ir zināms, atbilst pozīcijas mērvienībai un nav ziņots kā kopīgs. Atšķirība ir salīdzināmais faktiskais laiks mīnus apjoms, kas reizināts ar Forma 2 laika normu.

## Izolācija

`FlowAssignment.flowModuleKey` ir `sbstomme-construction`. Tikai šai plūsmai esošais lauks `defaultConstructionProfile` glabā izmēģinājuma tvērumu. Vērtība `auto:<siteId>` saglabā automātisku plūsmas izvēli pārējiem projektiem. Vērtība `default:<siteId>` saglabā iepriekš skaidri piešķirto būvniecības plūsmu. Abos gadījumos nepieciešama precīza organizācijas un projekta sakritība. Apturēšanas brīdī automātiskajai izvēlei atbilst atspējots piešķīrums.

Izmēģinājums izmanto kopīgo datubāzi un jau esošo `SbStommeProjectMember` tabulu. Izmaiņas dalībnieku sarakstā ir īstas. Pirms darba datu ievades ieviešanas jānodrošina, ka katra saglabāšanas darbība serverī pārbauda projekta dalību, ieraksta īpašnieku un apstiprinājuma stāvokli. WhatsApp formas iesnieguma datus nedrīkst izmantot kā identitātes avotu.

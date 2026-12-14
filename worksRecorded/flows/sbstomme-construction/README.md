# SB Stomme darbu žurnāls un WhatsApp izmēģinājums

Piešķirot Deivida organizācijai **SB Stomme Construction**, **Darbu žurnāls** ar Forma 2 pozīcijām kļūst par sākumskatu visos tās projektos, arī vēlāk izveidotajos. Izvēlnē **Vairāk** var atvērt **Standarta būvdarbu žurnālu**. WhatsApp izmēģinājumu var ieslēgt vienam izvēlētam projektam, kurā apstiprinātie vadītāji pārvalda piekļuvi skatā **Komanda**. Pēc formas iestatīšanas apstiprinātie darbinieki var iesniegt atskaites ar darba laiku, apjomu un fotoattēliem.

| Loma | Piešķiršana | Iespējas šajā posmā |
| --- | --- | --- |
| Darbinieks | Organizācijas darbinieks ar tālruņa numuru, piesaistīts testa projektam | Pēc apstiprināšanas var iesniegt darba atskaiti WhatsApp. |
| Darbu vadītājs | Projekta vadītājs izvēlas aktīvu organizācijas lietotāju | Apstiprina darbiniekus un atsauc viņu piekļuvi. |
| Projekta vadītājs | Pirmo lomu saņem plūsmu administrators, kurš aktivizē izmēģinājumu | Papildus piešķir un atsauc citu vadītāju lomas. Savu lomu mainīt nevar. |

## Vietējā pārbaude

No lietotnes saknes palaidiet šīs pārbaudes. Meta API, autentifikācija un datubāze testos tiek aizstātas ar testa datiem.

```sh
npx jest --watchman=false --runInBand sbstomme lib/flows/ lib/production-flow/config-server.test.ts test/meta-webhook-audio-replay.test.ts components/projects/workspace-access.test.ts components/projects/workspace-store.test.ts app/dashboard/admin/flow-configs
```

Pārbaudes aptver žurnāla atvēršanu organizācijas projektos, WhatsApp izmēģinājuma piesaisti vienam projektam, sākotnējās plūsmas atjaunošanu, lomu piešķiršanu, piekļuves atsaukšanu un atkārtotu Meta ziņojumu apstrādi. Saglabāšanas testi pārbauda iesnieguma atkārtošanu, fotoattēlu pievienošanu, Forma 2 piesaisti un piekļuves atsaukšanu starp pārskatu un iesniegšanu. Darba ierakstu labošana, vadītāja apstiprināšanas darbība un labojumu vēsture jāievieš turpmākajos posmos.

## Priekšskatījums lokālajā lietotnē

Atveriet savas organizācijas projektu lokālajā izstrādes serverī un izvēlieties **SB Stomme priekšskatījums**. Priekšskatījumu var atvērt arī no projekta ceļa `/dashboard/sites/[siteId]/sbstomme-preview`. Šajā pārlūka sesijā **Darbu žurnāls** atveras visos organizācijas projektos. Esošie projekta ieraksti un Forma 2 pozīcijas tiek ielādētas lasīšanas režīmā. Izvēlnē **Vairāk** var atvērt **Standarta būvdarbu žurnālu** vai beigt priekšskatījumu.

## Pārbaude pēc izvietošanas

1. Pirms pārslēgšanas pārbaudiet divu organizācijas projektu sākumskatus.
2. Sadaļā `/dashboard/admin/flow-configs` izvēlieties Deivida organizāciju un **SB Stomme Construction**. Sadaļā **WhatsApp testa projekts** var atstāt izvēli **Bez WhatsApp pilota**. Ja vajadzīgs WhatsApp izmēģinājums, izvēlieties tikai testam paredzētu projektu. Tā esošais WhatsApp žurnāls izmēģinājuma laikā nepieņems jaunus ierakstus.
3. Pārlādējiet paneli. Abiem projektiem jāatver **Darbu žurnāls**, un **Vairāk** izvēlnē jābūt pieejamam standarta skatam. Ja ieslēdzāt WhatsApp pilotu, piesaistiet testa darbinieku izvēlētajam projektam un izmantojiet atsevišķu tālruņa numuru, jo Meta vispirms meklē darbinieku.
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

2026. gada 14. decembrī WorksRecorded WhatsApp Business kontā izveidots MyOrg pilotam paredzētais melnraksts ar ID `3818887108273843`. Produkcijas galapunkts ir piesaistīts un Meta Health Check izdevās. Atjauninātajam formas JSON Meta redaktorā ir 0 validācijas kļūdu. Iesniegšanas kodam vēl nepieciešams produkcijas izvietojums un pārbaude telefonā. Pēc servera izvietošanas atjaunina formas JSON un publicē to esošajam Flow ID.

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
| `SBSTOMME_WHATSAPP_FLOW_MODE` | Produkcijā pēc formas publicēšanas izmanto `published`. |

Apstiprinātais testa darbinieks nosūta **Darbs**, ievada datumu, stundas, minūtes un vienu Forma 2 darbu izvēlētajā vietā. Apjomu var ievadīt mērvienībās vai procentos. Apjomu mērvienībās salīdzina ar pozīcijas plānoto apjomu. Darbinieks pārbauda ievadi un nospiež **Iesniegt atskaiti**. Tad darbu žurnālā saglabājas viens ieraksts ar statusu **Gaida apstiprinājumu**, piesaisti Forma 2 pozīcijai un atlasītajiem fotoattēliem. Atkārtoti nosūtot to pašu iesniegumu, forma atgriež esošo ieraksta numuru.

Viena atskaite attiecas uz vienu darba pozīciju. Stundas redzamas darbu žurnālā pie izvēlētās Forma 2 pozīcijas. Vairāku darbu ievade vienā formā un atlikušā apjoma aprēķins ir atsevišķi soļi.

## Darba laiks pa Forma 2 pozīcijām

Atveriet darbu žurnālu un izvēlieties datumu intervālu. Skatā **Pa darbiem** atveriet Forma 2 pozīciju, lai redzētu tās saistītos ierakstus. Skatā **Ieraksti** var atlasīt arī rindas bez Forma 2 piesaistes.

Apstiprinātais un gaidošais laiks tiek rādīts pa pozīcijām. Vēsturiskos ilgumus var apskatīt pie ierakstiem. Dienas vai brigādes ilgums kopsummās netiek pieskaitīts darbinieku laikam. Normas salīdzinājumā iekļauj apstiprinātus darbinieku ierakstus, kuru apjoms ir zināms, atbilst pozīcijas mērvienībai un nav ziņots kā kopīgs. Atšķirība ir salīdzināmais faktiskais laiks mīnus apjoms, kas reizināts ar Forma 2 laika normu.

## Izolācija

`FlowAssignment.flowModuleKey` organizācijas projektu skatam ir `sbstomme-construction`. Esošais lauks `defaultConstructionProfile` saglabā iepriekšējo plūsmu un izvēles WhatsApp testa projektu. Prefikss `auto:` saglabā automātisko plūsmu, bet `default:` saglabā skaidri piešķirto standarta būvniecības plūsmu. Ja aiz prefiksa ir projekta ID, tajā darbojas WhatsApp izmēģinājums un piekļuvi pārbauda pēc apstiprinātās projekta lomas. Pārējos projektos darbojas ierastā organizācijas piekļuve un WhatsApp plūsma.

Izmēģinājums izmanto kopīgo datubāzi un esošo `SbStommeProjectMember` tabulu. Pirms saglabāšanas serveris pārbauda parakstīto formas sesiju, darbinieka projekta dalību un apstiprināto piekļuvi. Ierakstam izmanto sesijā piesaistīto organizāciju, projektu un darbinieku.

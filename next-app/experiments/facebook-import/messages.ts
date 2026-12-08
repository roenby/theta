import { defineMessages } from "@/lib/i18n/core";

/**
 * Moving from a Facebook group (the `facebook_import` group experiment): the
 * page and the banner on the group's feed. Text from the export is content and
 * comes through as it is. The Greenlandic is Danish until it has been
 * reviewed — this is an experiment in a handful of groups.
 */
const da = {
  title: (group: string) => `Flyt fra Facebook · ${group}`,
  heading: "Flyt dine opslag fra Facebook",
  principleTitle: "Kun dine egne ord, og kun når du vælger det",
  principle: () => [
    "Dine opslag og dine svar under dem kommer med med det samme, med billeder, videoer og filer.",
    "Dine kommentarer til andres opslag kan kun du se, indtil de andre også er flyttet. Så bliver de sat ind af sig selv.",
    "Filen læses her i din browser. Kun det, du vælger for denne gruppe, bliver sendt, og andres navne bliver til koder, før noget sendes. Så bliver de, der ikke flytter, heller ikke registreret på Theta.",
  ],
  closedShown: (date: string) =>
    `Facebook-gruppen blev permanent flyttet hertil ${date}. Det, der er skrevet på Facebook derefter, flyttes ikke.`,
  deadlineShown: (date: string) => `Flyt gerne inden ${date}.`,
  cancelledShown: "Gruppens administrator har afbrudt flytningen fra Facebook. Du kan ikke flytte noget lige nu.",
  verificationShown: (date: string) =>
    `Fra ${date} skal man have en verificeret profil (MitID eller "Verificeret af Theta") for at skrive på Theta. Det gælder også for at flytte.`,
  notAvailable: "Flytning fra Facebook er ikke slået til for denne gruppe.",
  onlyMembers: "Bliv medlem af gruppen først. Så kan du tage dine opslag med.",
  toGroup: "Gå til gruppen",

  bannerAction: "Importér min gruppedata fra Facebook",
  bannerMine: "Din flytning fra Facebook",

  adminHeading: "Til dig som administrator",
  beforeTitle: "Før du beslutter dig",
  beforeItems: (verificationDate: string | null) => [
    `Kun dem, der selv flytter, kommer med. De skal have en profil på Theta${
      verificationDate ? ` og fra ${verificationDate} være verificeret (MitID eller "Verificeret af Theta")` : ""
    } og kunne hente deres data fra Facebook, hvilket kan være svært på en telefon.`,
    "Opslag og kommentarer fra dem, der ikke flytter, kommer aldrig med. Samtalerne får huller, som Theta ikke kan vise præcist. Hvert flyttet opslag får en lille besked om det.",
    "Likes og medlemslisten kommer ikke med. Alle skal selv melde sig ind her. Begivenheder og afstemninger kommer med som tekst i opslaget, ikke som rigtige begivenheder og afstemninger.",
    "Facebook-gruppen kan stadig læses, når den er sat på pause, men den bruges ikke mere.",
  ],
  howTitle: "Sådan flytter gruppen",
  howIntro:
    "Gruppens historie er skrevet af mange mennesker, og på Theta kommer ingens ord med, uden at de selv har valgt det. Derfor flytter hver enkelt sine egne opslag med sin egen fil fra Facebook. Hverken du eller Theta kan flytte de andres.",
  howItems: () => [
    "Gruppen er flyttet, når Facebook-gruppen er sat på pause med et link hertil (del 1). De gamle opslag kan komme med bagefter (del 2).",
    "Facebook-gruppen står stille, mens den er på pause. Derfor kan alle hente deres fil, når det passer dem, og den er hel.",
    "Når et medlem flytter, kommer deres opslag med det samme. Deres svar til andre bliver sat ind, når de andre også er flyttet.",
    "I begyndelsen har samtalerne huller. De fyldes ud, efterhånden som flere flytter.",
    "Det, de skriver, der aldrig flytter, bliver på Facebook. Det kan stadig læses dér.",
  ],
  checklistTitle: "Tjekliste",
  phaseMove: "Del 1: Flyt gruppen",
  phaseMoveHint: "Det vigtigste, og det er enkelt. Så er gruppen flyttet, også hvis ingen tager deres gamle opslag med.",
  stepSetup: "Gør gruppen klar her på Theta: navn, beskrivelse, billede og regler.",
  stepClose:
    "Sæt Facebook-gruppen på pause med beskeden herunder: Tryk på ··· til højre under coverbilledet, og vælg Sæt gruppe på pause. Vælg en grund, og tryk Fortsæt to gange. Sæt beskeden ind som meddelelse. Lad Dato og klokkeslæt for genoptagelse være slået fra, og tryk Sæt gruppe på pause.",
  pauseText: (url: string) =>
    `Gruppen er permanent flyttet til Theta og bruges ikke længere her. Facebook kalder det en pause, men gruppen bliver ikke åbnet igen. Intet er slettet, og alt kan stadig læses her. Du finder gruppen her: ${url}`,
  stepKeep: "Lad Facebook-gruppen blive på pause, og slet den ikke. Så kan alle tage deres gamle opslag med, også senere.",
  phaseHistory: "Del 2: Tag de gamle opslag med (valgfrit)",
  historyIntro: "Hver flytter selv sine egne opslag og kommentarer, når det passer dem.",
  stepMoveOwn: "Flyt dine egne opslag længere nede på siden (trin 1 til 3). Så kan de andre se, at det virker.",
  stepTell:
    "Fortæl medlemmerne det. Dem, der allerede er her, ser det øverst i gruppen. På Facebook kan du trykke Rediger på den pausede gruppe og sætte denne besked ind i stedet:",
  deadlineLabel: "Flyttefrist",
  deadlineHint:
    "Står i beskeden og her på siden. Man kan stadig flytte bagefter. Men efter fristen kan medlemmerne slette deres data på Facebook uden at ødelægge de andres flytning.",
  closingText: (url: string, deadline: string | null) =>
    `Gruppen er permanent flyttet til Theta og bruges ikke længere her. Facebook kalder det en pause, men gruppen bliver ikke åbnet igen. Intet er slettet, og alt kan stadig læses her. Hver især tager selv sine egne opslag med, for ingens ord flytter, uden at de selv vælger det.${
      deadline ? ` Flyt gerne inden ${deadline}.` : ""
    } Sådan gør du: ${url}`,
  copy: "Kopiér beskeden",
  copied: "Kopieret",
  stepMark: "Når den er sat på pause: Skriv hvornår, og tryk.",
  pausedOnLabel: "Sat på pause den",
  markClosed: "Facebook-gruppen er permanent flyttet",
  markClosedTitle: "Er Facebook-gruppen sat på pause?",
  markClosedBody: (date: string) =>
    `Tryk kun her, når Facebook-gruppen er sat på pause uden tidspunkt for genoptagelse. Intet, der er skrevet på Facebook efter ${date}, flyttes, heller ikke hvis gruppen bliver åbnet igen. Medlemmerne kan se, at gruppen er permanent flyttet. Du kan fortryde det, hvis det var en fejl.`,
  markClosedConfirm: "Ja, den er sat på pause",
  closedDone: (date: string) => `Facebook-gruppen blev permanent flyttet ${date}.`,
  unmarkClosed: "Det var en fejl",
  unmarkClosedHint: "Så flyttes også det, der skrives på Facebook herefter.",
  progressTitle: "Sådan går det",
  progressMoved: (n: number) => (n === 1 ? "1 medlem har flyttet." : `${n} medlemmer har flyttet.`),
  progressWaiting: (comments: number, people: number) =>
    `${comments === 1 ? "1 kommentar" : `${comments} kommentarer`} fra dem venter på ${
      people === 1 ? "én, der" : `${people}, der`
    } ikke er flyttet endnu. Theta kender kun antallet, ikke navnene.`,
  troubleTitle: "Hvis noget går galt",
  troubleIntro:
    "Flytningen ændrer ikke noget på Facebook. Går noget galt, når nogen flytter, kan de fjerne det, de har flyttet, og prøve igen.",
  troubleAbort:
    "Skal flytningen helt afbrydes: Åbn Facebook-gruppen igen (Genoptag under coverbilledet), skriv til medlemmerne med beskeden herunder, og tryk Afbryd flytningen.",
  reopenText:
    "Vi fortsætter alligevel her på Facebook, og gruppen er åben igen. Det, nogle allerede har flyttet til Theta, bliver dér, indtil de selv fjerner det.",
  copyReopen: "Kopiér beskeden",
  cancelMove: "Afbryd flytningen",
  cancelMoveTitle: "Afbryd flytningen?",
  cancelMoveBody:
    "Siden til at flytte fra Facebook lukker for alle medlemmer. Det, der allerede er flyttet, bliver her, indtil hver enkelt selv fjerner det. Facebook-gruppen åbner du selv igen på Facebook (Genoptag). Du kan åbne flytningen igen her senere.",
  cancelledDone: (date: string) => `Flytningen blev afbrudt ${date}. Medlemmerne kan ikke flytte noget lige nu.`,
  reopenMove: "Åbn flytningen igen",
  reopenMoveHint: "Så kan medlemmerne flytte igen.",

  limitTitle: "Gruppens startdato (valgfri)",
  limitIntro:
    "Flyt kun det, der er skrevet på Facebook fra og med denne dato. Det gælder alle medlemmer: et medlem kan vælge en senere dato for sig selv, men ikke en tidligere. Det gælder det, der flyttes fra nu af.",
  limitDate: "Fra og med",
  save: "Gem",
  saved: "Gemt",
  noLimit: "Ingen grænse",
  limitShown: (date: string) => `Gruppen flytter kun det, der er skrevet fra og med ${date}.`,

  step1: "1. Hent dine data fra Facebook",
  howTo:
    "På Facebook: Kontocenter → Dine oplysninger og tilladelser → Eksportér dine oplysninger → Opret eksport → Eksportér til enhed. Vælg kun Grupper, formatet JSON og hele perioden, og tryk Start eksport. Facebook sender dig en mail, når filen er klar, og så har du fire dage til at hente den.",
  openFacebook: "Åbn Facebooks side til eksport",
  opensNewTab: "(åbner i en ny fane)",
  pickFiles: "Vælg zip-filen fra Facebook",
  reading: "Læser filen …",
  notZip: "Filen kunne ikke læses som en zip-fil. Vælg den zip-fil, du hentede fra Facebook.",
  htmlOnly: "Filen er i HTML-format. Hent den igen, og vælg JSON.",
  noGroups: "Der er ingen gruppeopslag i filen. Husk at vælge Grupper, når du henter den.",
  exportOf: (name: string) => `Eksport fra ${name}`,
  oldDownload: (made: string, closed: string) =>
    `Din fil er hentet ${made}, før gruppen flyttede permanent hertil ${closed}. Det, du skrev derimellem, er ikke med. Hent gerne en ny fil, før du flytter. Fjerner du senere det flyttede for at flytte igen, forsvinder de svar, andre har skrevet til dig her.`,

  step2: "2. Vælg, hvad du vil tage med",
  fromGroup: "Fra din gruppe på Facebook",
  groupOption: (name: string, posts: number, comments: number) => `${name} (${posts} opslag, ${comments} kommentarer)`,
  renamed: "Navnene er forskellige. Det er fint, hvis gruppen har skiftet navn.",
  since: "Flyt fra og med",
  sinceHint: "Lad feltet stå tomt for at tage det hele med.",
  groupIsLater: (date: string) => `Gruppens grænse er senere (${date}), så den gælder.`,
  countPosts: "opslag",
  countComments: "kommentarer under dine opslag",
  countWaiting: (people: number) => `kommentarer til ${people === 1 ? "én anden" : `${people} andre`}`,
  countMedia: "billeder, videoer og filer",
  includeWaiting: "Tag også mine kommentarer til andres opslag med",
  includeWaitingHint:
    "De bliver sat under personens opslag, når personen også er flyttet. Indtil da kan kun du se dem. Theta får en kode i stedet for personens navn.",
  acceptReplies: "Lad andres svar til mig blive sat under mine opslag",
  acceptRepliesHint: "Når de også er flyttet. Ingen bliver spurgt om noget.",
  placeUncertain: "Sæt også mine kommentarer på, når det ikke er sikkert, hvilket opslag de hørte til",
  placeUncertainHint: "Facebook gemmer ikke, hvilket opslag en kommentar hørte til, kun hvornår. Uden dette venter de usikre, synlige kun for dig.",
  includeUnassigned: (n: number) =>
    `Tag ${n === 1 ? "ét opslag" : `${n} opslag`} med, som Facebook ikke har sat en gruppe på, men som nok hører til her`,
  unplaceable: (n: number) =>
    `${n === 1 ? "1 kommentar" : `${n} kommentarer`} kan ikke placeres, fordi Facebook ikke siger, hvis opslag de hørte til.`,
  sample: "De nyeste opslag",
  attachments: (n: number) => (n === 1 ? "1 vedhæftning" : `${n} vedhæftninger`),
  fromFacebook: "Fra Facebook · Kommentarer fra medlemmer, der ikke er flyttet, vises ikke.",

  step3: "3. Flyt",
  consent: "Det er mine egne opslag og kommentarer, og jeg vil flytte dem hertil",
  move: "Flyt",
  uploading: (n: number, total: number) => `Sender billeder, videoer og filer … ${n} af ${total}`,
  converting: "Venter på, at videoerne bliver klar …",
  moving: "Flytter …",
  mediaFailed: (n: number) => `${n === 1 ? "1 fil" : `${n} filer`} kunne ikke sendes og kommer ikke med.`,
  uploadFailed: "Filen kunne ikke sendes.",
  failed: "Det lykkedes ikke. Prøv igen.",

  doneTitle: "Du har flyttet",
  doneSummary: (posts: number, comments: number, media: number) =>
    `${posts} opslag, ${comments === 1 ? "1 kommentar" : `${comments} kommentarer`} under dem og ${
      media === 1 ? "1 billede, video eller fil" : `${media} billeder, videoer og filer`
    }.`,
  donePlaced: (placed: number, total: number, guessed: number) =>
    `${placed} af dine ${total} kommentarer til andre er sat på plads${guessed ? `, ${guessed} af dem efter bedste gæt` : ""}.`,
  choices: "Dine valg",
  removeAll: "Fjern alt, jeg har flyttet",
  removeTitle: "Fjern alt, du har flyttet?",
  removeBody: (repliesHere: number) =>
    `Dine flyttede opslag, kommentarer, billeder, videoer og filer bliver slettet herfra. Andres flyttede kommentarer under dine opslag går tilbage til at vente.${
      repliesHere
        ? ` ${repliesHere === 1 ? "1 kommentar, som en anden har" : `${repliesHere} kommentarer, som andre har`} skrevet under dine opslag her på Theta, bliver også slettet for altid.`
        : ""
    } Det, du selv har skrevet direkte på Theta, bliver.`,
  deleteOnFacebook: (deadline: string | null) =>
    deadline
      ? `Du kan slette dine opslag på Facebook, når du vil. Venter du til efter ${deadline}, kommer de svar, andre skrev til dig, med, når de flytter.`
      : "Du kan slette dine opslag på Facebook, når du vil. Venter du, til de andre er flyttet, kommer de svar, de skrev til dig, med.",
  formerTitle: "Har du heddet noget andet på Facebook?",
  formerHint:
    "Skriv navnet, som det stod på Facebook. Så kan andres kommentarer til dig under det navn også blive sat på plads. Navnet bliver til en kode, før det sendes.",
  formerLabel: "Tidligere navn",
  formerAdd: "Tilføj",
  formerRemove: (name: string) => `Fjern ${name}`,
  formerElsewhere: (n: number) =>
    `${n === 1 ? "1 tidligere navn er" : `${n} tidligere navne er`} tilføjet fra en anden enhed. Tilføjer du et navn her, erstatter listen her dem.`,
  removing: "Fjerner …",
  saving: "Gemmer …",
  cancel: "Annuller",

  waitingTitle: (n: number) => `Kun du kan se det: ${n === 1 ? "1 kommentar" : `${n} kommentarer`} venter`,
  waitingIntro: "De hører til i andres samtaler, så kun du kan se dem, indtil de andre er flyttet. Navnene står kun her på din enhed. Theta kender dem kun som koder.",
  someone: "En person",
  statusAbsent: "er ikke flyttet endnu",
  statusCollision: "to, der er flyttet, har det samme navn, så intet sættes på",
  statusOptout: "vil ikke have svar sat under sine opslag",
  statusUncertain: "det er ikke sikkert, hvilket opslag de hørte til",
  statusNofit: "er flyttet, men intet af deres opslag passer med datoerne",
  statusBefore: "skrevet før gruppens startdato",
  statusAfter: "skrevet efter at Facebook-gruppen blev sat på pause",
  comments: (n: number) => (n === 1 ? "1 kommentar" : `${n} kommentarer`),
};

type M = typeof da;

const en: M = {
  title: (group) => `Move from Facebook · ${group}`,
  heading: "Move your posts from Facebook",
  principleTitle: "Only your own words, and only when you choose",
  principle: () => [
    "Your posts and your replies under them come along at once, with photos, videos and files.",
    "Your comments on other people's posts are visible only to you until those people have moved too. Then they are placed by themselves.",
    "The file is read here in your browser. Only what you choose for this group is sent, and other people's names become codes before anything is sent. So those who do not move are not recorded on Theta either.",
  ],
  closedShown: (date) => `The Facebook group moved here permanently on ${date}. What was written on Facebook after that is not moved.`,
  deadlineShown: (date) => `Please move before ${date}.`,
  cancelledShown: "The group's admin has cancelled the move from Facebook. You cannot move anything right now.",
  verificationShown: (date) =>
    `From ${date}, you need a verified profile (MitID or "Verified by Theta") to write on Theta. That includes moving.`,
  notAvailable: "Moving from Facebook is not switched on for this group.",
  onlyMembers: "Join the group first. Then you can bring your posts.",
  toGroup: "Go to the group",
  bannerAction: "Import my group data from Facebook",
  bannerMine: "Your move from Facebook",
  adminHeading: "For you as admin",
  beforeTitle: "Before you decide",
  beforeItems: (verificationDate) => [
    `Only those who move themselves come along. They need a profile on Theta${
      verificationDate ? ` and, from ${verificationDate}, a verified one (MitID or "Verified by Theta")` : ""
    } and must be able to download their data from Facebook, which can be hard on a phone.`,
    "Posts and comments by those who do not move never come along. Conversations get gaps that Theta cannot show precisely. Every moved post carries a short note saying so.",
    "Likes and the member list do not come along. Everyone joins here themselves. Events and polls come along as text in the post, not as real events and polls.",
    "The Facebook group can still be read once it is paused, but it is no longer used.",
  ],
  howTitle: "How the group moves",
  howIntro:
    "The group's history was written by many people, and on Theta nobody's words appear unless they chose it themselves. So each member moves their own posts with their own file from Facebook. Neither you nor Theta can move other people's.",
  howItems: () => [
    "The group has moved once the Facebook group is paused with a link to here (part 1). The old posts can come along afterwards (part 2).",
    "The Facebook group stands still while it is paused. So everyone can get their file when it suits them, and it is complete.",
    "When a member moves, their posts arrive at once. Their replies to others are placed when those others have moved too.",
    "At first, conversations have gaps. They fill in as more people move.",
    "What those who never move wrote stays on Facebook. It can still be read there.",
  ],
  checklistTitle: "Checklist",
  phaseMove: "Part 1: Move the group",
  phaseMoveHint: "The essential part, and it is simple. Then the group has moved, even if nobody brings their old posts.",
  stepSetup: "Set up the group here on Theta: name, description, picture and rules.",
  stepClose:
    "Pause the Facebook group with the message below: tap ··· on the right under the cover photo, and choose Pause group. Pick a reason, and tap Continue twice. Paste the message as the announcement. Leave the resume date and time switched off, and tap Pause group.",
  pauseText: (url) =>
    `This group has moved permanently to Theta and is no longer used here. Facebook calls it a pause, but the group will not be reopened. Nothing is deleted, and everything can still be read here. You will find the group here: ${url}`,
  stepKeep: "Leave the Facebook group paused, and do not delete it. Then everyone can bring their old posts, also later.",
  phaseHistory: "Part 2: Bring the old posts (optional)",
  historyIntro: "Each member moves their own posts and comments when it suits them.",
  stepMoveOwn: "Move your own posts further down this page (steps 1 to 3). Then the others can see that it works.",
  stepTell:
    "Tell the members. Those already here see it at the top of the group. On Facebook you can tap Edit on the paused group and put this message in instead:",
  deadlineLabel: "Moving deadline",
  deadlineHint:
    "Shown in the message and on this page. Moving afterwards still works. But after the deadline, members can delete their data on Facebook without spoiling other people's moves.",
  closingText: (url, deadline) =>
    `This group has moved permanently to Theta and is no longer used here. Facebook calls it a pause, but the group will not be reopened. Nothing is deleted, and everything can still be read here. Everyone brings their own posts, because nobody's words move unless they choose it.${
      deadline ? ` Please move before ${deadline}.` : ""
    } Here is how: ${url}`,
  copy: "Copy the message",
  copied: "Copied",
  stepMark: "Once it is paused: enter when, and tap.",
  pausedOnLabel: "Paused on",
  markClosed: "The Facebook group has moved permanently",
  markClosedTitle: "Is the Facebook group paused?",
  markClosedBody: (date) =>
    `Tap this only once the Facebook group is paused with no resume time. Nothing written on Facebook after ${date} is moved, even if the group is reopened. Members can see that the group has moved permanently. You can undo this if it was a mistake.`,
  markClosedConfirm: "Yes, it is paused",
  closedDone: (date) => `The Facebook group moved permanently on ${date}.`,
  unmarkClosed: "That was a mistake",
  unmarkClosedHint: "Then what is written on Facebook from now on moves too.",
  progressTitle: "How it is going",
  progressMoved: (n) => (n === 1 ? "1 member has moved." : `${n} members have moved.`),
  progressWaiting: (comments, people) =>
    `${comments === 1 ? "1 comment" : `${comments} comments`} from them wait for ${
      people === 1 ? "one person who has" : `${people} people who have`
    } not moved yet. Theta knows only the number, not the names.`,
  troubleTitle: "If something goes wrong",
  troubleIntro:
    "The move changes nothing on Facebook. If something goes wrong when someone moves, they can remove what they moved and try again.",
  troubleAbort:
    "To call off the move entirely: reopen the Facebook group (Resume under the cover photo), write to the members with the message below, and tap Cancel the move.",
  reopenText:
    "We are staying here on Facebook after all, and the group is open again. What some have already moved to Theta stays there until they remove it.",
  copyReopen: "Copy the message",
  cancelMove: "Cancel the move",
  cancelMoveTitle: "Cancel the move?",
  cancelMoveBody:
    "The page for moving from Facebook closes for all members. What has already moved stays here until each person removes it. You reopen the Facebook group yourself on Facebook (Resume). You can open the move again here later.",
  cancelledDone: (date) => `The move was cancelled on ${date}. Members cannot move anything right now.`,
  reopenMove: "Open the move again",
  reopenMoveHint: "Then members can move again.",
  limitTitle: "The group's start date (optional)",
  limitIntro:
    "Move only what was written on Facebook on or after this date. It applies to every member: a member may choose a later date for themselves, not an earlier one. It applies to what moves from now on.",
  limitDate: "From",
  save: "Save",
  saved: "Saved",
  noLimit: "No limit",
  limitShown: (date) => `The group moves only what was written on or after ${date}.`,
  step1: "1. Get your data from Facebook",
  howTo:
    "On Facebook: Accounts Center → Your information and permissions → Export your information → Create export → Export to device. Choose only Groups, the JSON format and all time, and tap Start export. Facebook emails you when the file is ready, and you then have four days to download it.",
  openFacebook: "Open Facebook's export page",
  opensNewTab: "(opens in a new tab)",
  pickFiles: "Choose the zip file from Facebook",
  reading: "Reading the file …",
  notZip: "The file could not be read as a zip file. Choose the zip file you downloaded from Facebook.",
  htmlOnly: "The file is in HTML format. Download it again and choose JSON.",
  noGroups: "There are no group posts in the file. Remember to choose Groups when you download it.",
  exportOf: (name) => `Export of ${name}`,
  oldDownload: (made, closed) =>
    `Your file was downloaded on ${made}, before the group moved here permanently on ${closed}. What you wrote in between is not in it. Please get a new file before you move. If you later remove what you moved to move again, the replies others have written to you here disappear.`,
  step2: "2. Choose what to bring",
  fromGroup: "From your group on Facebook",
  groupOption: (name, posts, comments) => `${name} (${posts} posts, ${comments} comments)`,
  renamed: "The names differ. That is fine if the group was renamed.",
  since: "Move from",
  sinceHint: "Leave it empty to bring everything.",
  groupIsLater: (date) => `The group's limit is later (${date}), so it applies.`,
  countPosts: "posts",
  countComments: "comments under your posts",
  countWaiting: (people) => `comments to ${people === 1 ? "one other person" : `${people} others`}`,
  countMedia: "photos, videos and files",
  includeWaiting: "Also bring my comments on other people's posts",
  includeWaitingHint:
    "They are placed under that person's posts once the person has moved too. Until then only you see them. Theta gets a code instead of their name.",
  acceptReplies: "Let other people's replies to me be placed under my posts",
  acceptRepliesHint: "Once they have moved too. Nobody is asked anything.",
  placeUncertain: "Also place my comments when it is not certain which post they belonged to",
  placeUncertainHint: "Facebook does not keep which post a comment belonged to, only when. Without this, the uncertain ones wait, visible only to you.",
  includeUnassigned: (n) =>
    `Bring ${n === 1 ? "one post" : `${n} posts`} that Facebook gave no group but that probably belong here`,
  unplaceable: (n) => `${n === 1 ? "1 comment" : `${n} comments`} cannot be placed, because Facebook does not say whose post they were on.`,
  sample: "The newest posts",
  attachments: (n) => (n === 1 ? "1 attachment" : `${n} attachments`),
  fromFacebook: "From Facebook · Comments from members who have not moved are not shown.",
  step3: "3. Move",
  consent: "These are my own posts and comments, and I want to move them here",
  move: "Move",
  uploading: (n, total) => `Sending photos, videos and files … ${n} of ${total}`,
  converting: "Waiting for the videos to be ready …",
  moving: "Moving …",
  mediaFailed: (n) => `${n === 1 ? "1 file" : `${n} files`} could not be sent and are left out.`,
  uploadFailed: "The file could not be sent.",
  failed: "That did not work. Try again.",
  doneTitle: "You have moved",
  doneSummary: (posts, comments, media) =>
    `${posts === 1 ? "1 post" : `${posts} posts`}, ${comments === 1 ? "1 comment" : `${comments} comments`} under them and ${
      media === 1 ? "1 photo, video or file" : `${media} photos, videos and files`
    }.`,
  donePlaced: (placed, total, guessed) =>
    `${placed} of your ${total} comments to others have found their place${guessed ? `, ${guessed} of them by best guess` : ""}.`,
  choices: "Your choices",
  removeAll: "Remove everything I moved",
  removeTitle: "Remove everything you moved?",
  removeBody: (repliesHere) =>
    `Your moved posts, comments, photos, videos and files are deleted from here. Other people's moved comments under your posts go back to waiting.${
      repliesHere
        ? ` ${repliesHere === 1 ? "1 comment someone else has" : `${repliesHere} comments others have`} written under your posts here on Theta will also be deleted for good.`
        : ""
    } What you wrote directly on Theta yourself stays.`,
  deleteOnFacebook: (deadline) =>
    deadline
      ? `You can delete your posts on Facebook whenever you like. If you wait until after ${deadline}, the replies others wrote to you come along when they move.`
      : "You can delete your posts on Facebook whenever you like. If you wait until the others have moved, the replies they wrote to you come along.",
  formerTitle: "Did you go by another name on Facebook?",
  formerHint:
    "Write the name as it appeared on Facebook. Then other people's comments to you under that name can be placed too. The name becomes a code before it is sent.",
  formerLabel: "Former name",
  formerAdd: "Add",
  formerRemove: (name) => `Remove ${name}`,
  formerElsewhere: (n) =>
    `${n === 1 ? "1 former name was" : `${n} former names were`} added from another device. Adding a name here replaces them with the list here.`,
  removing: "Removing …",
  saving: "Saving …",
  cancel: "Cancel",
  waitingTitle: (n) => `Only you can see this: ${n === 1 ? "1 comment" : `${n} comments`} waiting`,
  waitingIntro: "They belong in other people's conversations, so only you can see them until those people have moved. The names are only here on your device. Theta knows them only as codes.",
  someone: "Someone",
  statusAbsent: "has not moved yet",
  statusCollision: "two who moved share that name, so nothing is placed",
  statusOptout: "does not want replies placed under their posts",
  statusUncertain: "it is not certain which post they belonged to",
  statusNofit: "has moved, but none of their posts fits the dates",
  statusBefore: "written before the group's start date",
  statusAfter: "written after the Facebook group was paused",
  comments: (n) => (n === 1 ? "1 comment" : `${n} comments`),
};

export default defineMessages({ da, en, kl: da });

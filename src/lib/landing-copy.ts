/**
 * Landing page copy in English and Malayalam.
 * Structure is identical for both languages; `LandingCopy` is derived from the
 * English object so the Malayalam version stays in sync at compile time.
 */

export const LANDING_EN = {
  langLabel: "മലയാളം",
  nav: {
    tagline: "Malayalam Portal",
    features: "Features",
    libraries: "Libraries",
    roadmap: "Roadmap",
    download: "Download",
    signUp: "Sign Up",
    login: "Login",
    enter: "Enter Bookary",
  },
  hero: {
    badge: "Kerala's Connected Library Network",
    title1: "Discover. Rent.",
    title2: "Read. Repeat.",
    body: "Bookary is a smart digital library ecosystem that connects readers, libraries and books through a single platform. Discover titles, reserve, rent, borrow and get books delivered — while libraries modernise without losing their identity.",
    cta1: "Explore Bookary",
    cta2: "For Libraries",
    cta3: "Get the App",
    scroll: "Scroll",
  },
  features: {
    eyebrow: "What Bookary Does",
    title: "One platform. Every library. Every reader.",
    body: "Bookary is not just library management software — it's a community-driven reading platform that modernises traditional libraries without replacing their identity.",
    items: [
      { title: "Smart Book Search", description: "Search by title, author, ISBN, genre, language, publisher, keyword or shelf code — across every connected library." },
      { title: "Reserve & Waitlist", description: "Book unavailable? Reserve it or join the waitlist and get notified automatically when it's back on the shelf." },
      { title: "Rent & Home Delivery", description: "Weekly, monthly or custom rentals. Libraries can offer home pickup, delivery and return — no visit required." },
      { title: "Shelf Locator", description: "Every book shows its rack, floor, section and shelf code — walk in, find it, walk out." },
      { title: "Loved Books", description: "Like Spotify favourites — love any book and it syncs to your personal shelf across every device." },
      { title: "Ratings & Reviews", description: "Rate books, share favourite quotes, and read what the community thinks before you borrow." },
      { title: "Smart Notifications", description: "Reservation confirmed, due date approaching, new arrivals, membership expiry — Bookary keeps you in the loop." },
      { title: "Reading Insights", description: "Day streaks, books read, diary entries, favourite genres and most-read writers — your reading life, visualised." },
    ],
    stats: [
      { value: "4,650+", label: "Books Catalogued" },
      { value: "106+", label: "Genres" },
      { value: "2,518+", label: "Writers Indexed" },
      { value: "1st", label: "Library Live in Kerala" },
    ],
  },
  action: {
    eyebrow: "Bookary in Action",
    title: "Built for readers. Loved by libraries.",
    body: "A modern, mobile-first reading experience across Android, iPhone, tablet and desktop — everything syncs automatically.",
    cards: [
      { title: "Library Home", description: "Every reader picks a library and instantly sees its catalogue, most-rented books and quick actions." },
      { title: "Book Details", description: "Rack code, availability, language, reviews, quotes, request and love — all on one page." },
      { title: "Reader Profile", description: "Reading insights, streaks, active rentals, waitlists and library memberships in one dashboard." },
    ],
  },
  forLibraries: {
    eyebrow: "For Libraries",
    title: "Every library, from village to city, goes digital.",
    body: "Public, school, college, temple, church and community libraries — Bookary replaces manual registers with a modern dashboard: books, members, rentals, reservations, QR codes and analytics.",
    points: [
      "Add books manually, in bulk, or via ISBN & barcode",
      "Member management with renewals, limits and penalties",
      "Inventory tracking — available, borrowed, reserved, lost, damaged",
      "Analytics: popular books, active readers, revenue and growth",
      "QR code per book — scan to open details, borrow, return or review",
    ],
    cta: "Digitize My Library",
    panelTitle: "Library Dashboard",
    panelStats: [
      { value: "4.6k", label: "Books" },
      { value: "2.5k", label: "Writers" },
      { value: "14", label: "Active" },
    ],
    panelRows: ["Books & inventory", "Members & renewals", "Rentals & reservations", "Analytics & QR codes"],
  },
  who: {
    eyebrow: "Who Can Use Bookary",
    title: "Every library. Every reader. Every corner of Kerala.",
    body: "Specially designed for Kerala libraries with a Malayalam-first interface — built to scale across India.",
    types: [
      "Public Libraries", "School Libraries", "College Libraries", "University Libraries",
      "Temple Libraries", "Church Libraries", "Mosque Libraries", "Corporate Libraries",
      "Private Libraries", "Reading Clubs", "Book Cafés", "Community Libraries",
    ],
  },
  roadmap: {
    eyebrow: "Roadmap",
    title: "From one library to a nation-wide network.",
    body: "Bookary's vision: build the largest connected library network in Kerala and India, making every book accessible to everyone while helping local libraries grow digitally.",
    live: "Live",
    phases: [
      { phase: "Phase 1", title: "Smart Library Foundations", items: ["Library dashboard", "Online catalogue", "Book reservations", "Rental system"] },
      { phase: "Phase 2", title: "Reader Experience", items: ["Home delivery", "AI recommendations", "Community reviews", "Reading analytics"] },
      { phase: "Phase 3", title: "Expanded Formats", items: ["E-books", "Audiobooks", "Inter-library borrowing", "Digital membership"] },
      { phase: "Phase 4", title: "Connected Network", items: ["Kerala-wide network", "National library graph", "AI Librarian & voice search", "Reading social network"] },
    ],
  },
  download: {
    eyebrow: "Download",
    title1: "Your library,",
    title2: "in your pocket.",
    body: "Bookary works on Android, iPhone, tablet and desktop — everything syncs automatically. Search, reserve, rent, request delivery and track your reading from anywhere.",
    appStoreSmall: "Download on the",
    appStore: "App Store",
    playSmall: "Get it on",
    play: "Google Play",
  },
  voices: {
    eyebrow: "Community Voices",
    title: "Loved by readers. Trusted by libraries.",
    items: [
      { quote: "I finally know exactly which book is on which rack — and I can reserve it before I even reach the library.", initial: "A", name: "Anjali Menon", role: "Reader, Kochi", ml: false },
      { quote: "4,650 books catalogued, members and rentals tracked, and readers requesting books online. Our register-book days are over.", initial: "C", name: "Cherukad Smaraka Vayanasala", role: "Library, Naduvil", ml: false },
      { quote: "എനിക്ക് വേണ്ട പുസ്തകങ്ങൾ ഒരു ക്ലിക്കിൽ കണ്ടെത്താം, വീട്ടിലേക്ക് വരുത്താം.", initial: "R", name: "Rahul Krishnan", role: "Student, Trivandrum", ml: true },
      { quote: "A reader-first product built with real respect for how village and public libraries in Kerala actually work.", initial: "D", name: "Dr. Priya Nair", role: "Professor, Calicut", ml: false },
      { quote: "ഗ്രാമീണ വായനശാലകൾക്ക് ഒരു ആധുനിക വീട്. Bookary is a modern home for grassroots libraries.", initial: "S", name: "Suresh Kumar", role: "Writer, Thrissur", ml: true },
    ],
  },
  finalCta: {
    title: "Ready to enter Bookary?",
    body: "Sign in to browse live catalogues, reserve books and start reading.",
    cta: "Sign in to Bookary",
  },
  footer: {
    about: "A smart digital library ecosystem connecting readers, libraries and books. Kerala-first, built to scale across India.",
    slogan: "Discover. Rent. Read. Repeat.",
    cols: [
      { heading: "Readers", links: ["Browse Libraries", "Search Books", "Loved Shelf", "Reading Insights", "Get the App"] },
      { heading: "Libraries", links: ["Digitize My Library", "Dashboard", "Analytics", "QR Codes", "Contact Sales"] },
      { heading: "About", links: ["Vision", "Mission", "Contact"] },
    ],
    legal: { about: "About", contact: "Contact", privacy: "Privacy", terms: "Terms" },
    copyright: "© 2026 Bookary. Crafted in Kerala.",
  },
};

export type LandingCopy = typeof LANDING_EN;

export const LANDING_ML: LandingCopy = {
  langLabel: "English",
  nav: {
    tagline: "മലയാളം പോർട്ടൽ",
    features: "സവിശേഷതകൾ",
    libraries: "ഗ്രന്ഥശാലകൾ",
    roadmap: "രൂപരേഖ",
    download: "ഡൗൺലോഡ്",
    signUp: "രജിസ്റ്റർ",
    login: "ലോഗിൻ",
    enter: "ബുക്കറിയിലേക്ക്",
  },
  hero: {
    badge: "കേരളത്തിന്റെ ഗ്രന്ഥശാലാ ശൃംഖല",
    title1: "ഇഷ്ടപ്പെട്ടത് കണ്ടെത്തുക.",
    title2: "വായിക്കുക.",
    body: "വായനക്കാരെയും ഗ്രന്ഥശാലകളെയും പുസ്തകങ്ങളെയും ഒരൊറ്റ വേദിയിൽ ബന്ധിപ്പിക്കുന്ന ഡിജിറ്റൽ ഗ്രന്ഥശാലാ സംവിധാനമാണ് ബുക്കറി. പുസ്തകങ്ങൾ കണ്ടെത്താം, റിസർവ് ചെയ്യാം, വാടകയ്ക്കെടുക്കാം, വീട്ടിലേക്ക് വരുത്താം — ഗ്രന്ഥശാലകൾക്ക് സ്വന്തം വ്യക്തിത്വം നഷ്ടപ്പെടാതെ ആധുനികമാകാം.",
    cta1: "ബുക്കറി കാണുക",
    cta2: "ഗ്രന്ഥശാലകൾക്ക്",
    cta3: "ആപ്പ് നേടുക",
    scroll: "താഴേക്ക്",
  },
  features: {
    eyebrow: "ബുക്കറി എന്ത് ചെയ്യുന്നു",
    title: "ഒരു വേദി. എല്ലാ ഗ്രന്ഥശാലകളും. എല്ലാ വായനക്കാരും.",
    body: "ബുക്കറി വെറും ലൈബ്രറി സോഫ്റ്റ്‌വെയർ അല്ല — പരമ്പരാഗത ഗ്രന്ഥശാലകളുടെ വ്യക്തിത്വം നിലനിർത്തിക്കൊണ്ട് അവയെ ആധുനികമാക്കുന്ന വായനാ കൂട്ടായ്മയാണ്.",
    items: [
      { title: "സ്മാർട്ട് പുസ്തക തിരയൽ", description: "പേര്, എഴുത്തുകാരൻ, ISBN, വിഭാഗം, ഭാഷ, പ്രസാധകൻ, കീവേഡ് അല്ലെങ്കിൽ ഷെൽഫ് കോഡ് വഴി എല്ലാ ഗ്രന്ഥശാലകളിലും തിരയാം." },
      { title: "റിസർവേഷനും വെയിറ്റ്‌ലിസ്റ്റും", description: "പുസ്തകം ലഭ്യമല്ലേ? റിസർവ് ചെയ്യുക അല്ലെങ്കിൽ വെയിറ്റ്‌ലിസ്റ്റിൽ ചേരുക — തിരിച്ചെത്തുമ്പോൾ അറിയിപ്പ് ലഭിക്കും." },
      { title: "വാടകയും ഹോം ഡെലിവറിയും", description: "ആഴ്ചയോ മാസമോ ഇഷ്ടാനുസൃതമോ ആയ കാലയളവ്. ഗ്രന്ഥശാലകൾക്ക് വീട്ടിലെത്തിക്കലും തിരിച്ചെടുക്കലും നൽകാം." },
      { title: "ഷെൽഫ് ലൊക്കേറ്റർ", description: "ഓരോ പുസ്തകത്തിന്റെയും റാക്ക്, നില, വിഭാഗം, ഷെൽഫ് കോഡ് കാണാം — ചെന്ന് എടുത്ത് മടങ്ങാം." },
      { title: "ഇഷ്ട പുസ്തകങ്ങൾ", description: "ഇഷ്ടപ്പെട്ട പുസ്തകങ്ങൾ അടയാളപ്പെടുത്തുക — എല്ലാ ഉപകരണങ്ങളിലും നിങ്ങളുടെ ഷെൽഫ് ഒന്നുപോലെ." },
      { title: "റേറ്റിംഗും അഭിപ്രായവും", description: "പുസ്തകങ്ങൾക്ക് റേറ്റിംഗ് നൽകുക, ഇഷ്ട വരികൾ പങ്കിടുക, എടുക്കും മുൻപ് മറ്റുള്ളവരുടെ അഭിപ്രായം വായിക്കുക." },
      { title: "സ്മാർട്ട് അറിയിപ്പുകൾ", description: "റിസർവേഷൻ ഉറപ്പായി, തിരിച്ചേൽപ്പിക്കൽ തീയതി, പുതിയ പുസ്തകങ്ങൾ, അംഗത്വ കാലാവധി — എല്ലാം കൃത്യസമയത്ത്." },
      { title: "വായനാ വിശകലനം", description: "തുടർച്ചയായ ദിവസങ്ങൾ, വായിച്ച പുസ്തകങ്ങൾ, ഡയറി കുറിപ്പുകൾ, ഇഷ്ട വിഭാഗങ്ങൾ, എഴുത്തുകാർ — നിങ്ങളുടെ വായനാജീവിതം ചിത്രത്തിൽ." },
    ],
    stats: [
      { value: "4,650+", label: "പുസ്തകങ്ങൾ" },
      { value: "106+", label: "വിഭാഗങ്ങൾ" },
      { value: "2,518+", label: "എഴുത്തുകാർ" },
      { value: "1st", label: "കേരളത്തിലെ ആദ്യ ഗ്രന്ഥശാല" },
    ],
  },
  action: {
    eyebrow: "ബുക്കറി പ്രവർത്തനത്തിൽ",
    title: "വായനക്കാർക്കായി. ഗ്രന്ഥശാലകൾക്ക് പ്രിയപ്പെട്ടത്.",
    body: "ആൻഡ്രോയിഡ്, ഐഫോൺ, ടാബ്‌ലെറ്റ്, ഡെസ്ക്ടോപ്പ് — എല്ലായിടത്തും ആധുനിക വായനാനുഭവം, എല്ലാം സ്വയം സിങ്ക് ആകും.",
    cards: [
      { title: "ഗ്രന്ഥശാലാ ഹോം", description: "ഓരോ വായനക്കാരനും ഒരു ഗ്രന്ഥശാല തിരഞ്ഞെടുത്താൽ അതിന്റെ ശേഖരവും ജനപ്രിയ പുസ്തകങ്ങളും ഉടൻ കാണാം." },
      { title: "പുസ്തക വിവരങ്ങൾ", description: "റാക്ക് കോഡ്, ലഭ്യത, ഭാഷ, അഭിപ്രായങ്ങൾ, ഉദ്ധരണികൾ, അഭ്യർത്ഥന — എല്ലാം ഒരു പേജിൽ." },
      { title: "വായനക്കാരന്റെ പ്രൊഫൈൽ", description: "വായനാ വിശകലനം, തുടർച്ച, സജീവ വാടകകൾ, വെയിറ്റ്‌ലിസ്റ്റ്, അംഗത്വങ്ങൾ ഒരിടത്ത്." },
    ],
  },
  forLibraries: {
    eyebrow: "ഗ്രന്ഥശാലകൾക്ക്",
    title: "ഗ്രാമം മുതൽ നഗരം വരെ എല്ലാ ഗ്രന്ഥശാലയും ഡിജിറ്റലാകുന്നു.",
    body: "പൊതു, സ്കൂൾ, കോളേജ്, ക്ഷേത്ര, പള്ളി, സാമൂഹിക ഗ്രന്ഥശാലകൾ — കൈയെഴുത്ത് രജിസ്റ്ററുകൾക്ക് പകരം ആധുനിക ഡാഷ്ബോർഡ്: പുസ്തകങ്ങൾ, അംഗങ്ങൾ, വാടക, റിസർവേഷൻ, QR കോഡ്, വിശകലനം.",
    points: [
      "പുസ്തകങ്ങൾ ഒറ്റയ്ക്കോ കൂട്ടമായോ ISBN/ബാർകോഡ് വഴിയോ ചേർക്കാം",
      "അംഗത്വ പുതുക്കൽ, പരിധി, പിഴ എന്നിവയോടെ അംഗ മാനേജ്മെന്റ്",
      "ലഭ്യം, വാടകയിൽ, റിസർവ്, നഷ്ടം, കേടുപാട് — സ്റ്റോക്ക് നിരീക്ഷണം",
      "വിശകലനം: ജനപ്രിയ പുസ്തകങ്ങൾ, സജീവ വായനക്കാർ, വരുമാനം, വളർച്ച",
      "ഓരോ പുസ്തകത്തിനും QR കോഡ് — സ്കാൻ ചെയ്ത് വിവരങ്ങൾ, വാടക, തിരികെ നൽകൽ",
    ],
    cta: "എന്റെ ഗ്രന്ഥശാല ഡിജിറ്റലാക്കുക",
    panelTitle: "ഗ്രന്ഥശാലാ ഡാഷ്ബോർഡ്",
    panelStats: [
      { value: "4.6k", label: "പുസ്തകങ്ങൾ" },
      { value: "2.5k", label: "എഴുത്തുകാർ" },
      { value: "14", label: "സജീവം" },
    ],
    panelRows: ["പുസ്തകങ്ങളും സ്റ്റോക്കും", "അംഗങ്ങളും പുതുക്കലും", "വാടകയും റിസർവേഷനും", "വിശകലനവും QR കോഡും"],
  },
  who: {
    eyebrow: "ആർക്കൊക്കെ ഉപയോഗിക്കാം",
    title: "എല്ലാ ഗ്രന്ഥശാലയും. എല്ലാ വായനക്കാരും. കേരളം മുഴുവൻ.",
    body: "മലയാളം മുൻഗണനയോടെ കേരള ഗ്രന്ഥശാലകൾക്കായി രൂപകൽപ്പന ചെയ്തത് — ഇന്ത്യ മുഴുവൻ വളരാൻ തയ്യാർ.",
    types: [
      "പൊതു ഗ്രന്ഥശാലകൾ", "സ്കൂൾ ഗ്രന്ഥശാലകൾ", "കോളേജ് ഗ്രന്ഥശാലകൾ", "സർവകലാശാലാ ഗ്രന്ഥശാലകൾ",
      "ക്ഷേത്ര ഗ്രന്ഥശാലകൾ", "പള്ളി ഗ്രന്ഥശാലകൾ", "മസ്ജിദ് ഗ്രന്ഥശാലകൾ", "കോർപ്പറേറ്റ് ഗ്രന്ഥശാലകൾ",
      "സ്വകാര്യ ഗ്രന്ഥശാലകൾ", "വായനാ കൂട്ടായ്മകൾ", "ബുക്ക് കഫേകൾ", "സാമൂഹിക ഗ്രന്ഥശാലകൾ",
    ],
  },
  roadmap: {
    eyebrow: "രൂപരേഖ",
    title: "ഒരു ഗ്രന്ഥശാലയിൽ നിന്ന് ദേശീയ ശൃംഖലയിലേക്ക്.",
    body: "കേരളത്തിലും ഇന്ത്യയിലും ഏറ്റവും വലിയ ഗ്രന്ഥശാലാ ശൃംഖല ഒരുക്കുക, ഓരോ പുസ്തകവും എല്ലാവർക്കും എത്തിക്കുക, പ്രാദേശിക ഗ്രന്ഥശാലകളെ ഡിജിറ്റലായി വളർത്തുക — ഇതാണ് ബുക്കറിയുടെ ലക്ഷ്യം.",
    live: "സജീവം",
    phases: [
      { phase: "ഘട്ടം 1", title: "സ്മാർട്ട് ഗ്രന്ഥശാലാ അടിത്തറ", items: ["ഗ്രന്ഥശാലാ ഡാഷ്ബോർഡ്", "ഓൺലൈൻ ശേഖരം", "പുസ്തക റിസർവേഷൻ", "വാടകാ സംവിധാനം"] },
      { phase: "ഘട്ടം 2", title: "വായനാനുഭവം", items: ["ഹോം ഡെലിവറി", "നിർദ്ദേശങ്ങൾ", "കൂട്ടായ്മ അഭിപ്രായങ്ങൾ", "വായനാ വിശകലനം"] },
      { phase: "ഘട്ടം 3", title: "പുതിയ രൂപങ്ങൾ", items: ["ഇ-ബുക്കുകൾ", "ഓഡിയോ ബുക്കുകൾ", "ഗ്രന്ഥശാലകൾ തമ്മിലുള്ള കൈമാറ്റം", "ഡിജിറ്റൽ അംഗത്വം"] },
      { phase: "ഘട്ടം 4", title: "ബന്ധിത ശൃംഖല", items: ["കേരളവ്യാപക ശൃംഖല", "ദേശീയ ഗ്രന്ഥശാലാ ശൃംഖല", "വോയ്സ് തിരയൽ", "വായനാ സാമൂഹിക ശൃംഖല"] },
    ],
  },
  download: {
    eyebrow: "ഡൗൺലോഡ്",
    title1: "നിങ്ങളുടെ ഗ്രന്ഥശാല,",
    title2: "പോക്കറ്റിൽ.",
    body: "ആൻഡ്രോയിഡ്, ഐഫോൺ, ടാബ്‌ലെറ്റ്, ഡെസ്ക്ടോപ്പ് — ബുക്കറി എല്ലായിടത്തും പ്രവർത്തിക്കും. തിരയാം, റിസർവ് ചെയ്യാം, വാടകയ്ക്കെടുക്കാം, ഡെലിവറി അഭ്യർത്ഥിക്കാം.",
    appStoreSmall: "ഡൗൺലോഡ് ചെയ്യുക",
    appStore: "App Store",
    playSmall: "ലഭ്യമാണ്",
    play: "Google Play",
  },
  voices: {
    eyebrow: "വായനക്കാരുടെ വാക്കുകൾ",
    title: "വായനക്കാർക്ക് പ്രിയം. ഗ്രന്ഥശാലകൾക്ക് വിശ്വാസം.",
    items: [
      { quote: "ഏത് പുസ്തകം ഏത് റാക്കിലാണെന്ന് കൃത്യമായി അറിയാം — ഗ്രന്ഥശാലയിൽ എത്തും മുൻപേ റിസർവ് ചെയ്യാം.", initial: "A", name: "അഞ്ജലി മേനോൻ", role: "വായനക്കാരി, കൊച്ചി", ml: true },
      { quote: "4,650 പുസ്തകങ്ങൾ ക്രമീകരിച്ചു, അംഗങ്ങളും വാടകയും കൃത്യമായി. രജിസ്റ്റർ ബുക്കിന്റെ കാലം കഴിഞ്ഞു.", initial: "C", name: "ചെറുകാട് സ്മാരക വായനശാല", role: "ഗ്രന്ഥശാല, നടുവിൽ", ml: true },
      { quote: "എനിക്ക് വേണ്ട പുസ്തകങ്ങൾ ഒരു ക്ലിക്കിൽ കണ്ടെത്താം, വീട്ടിലേക്ക് വരുത്താം.", initial: "R", name: "രാഹുൽ കൃഷ്ണൻ", role: "വിദ്യാർത്ഥി, തിരുവനന്തപുരം", ml: true },
      { quote: "കേരളത്തിലെ ഗ്രാമീണ, പൊതു ഗ്രന്ഥശാലകൾ യഥാർത്ഥത്തിൽ പ്രവർത്തിക്കുന്ന രീതി മനസ്സിലാക്കി ഒരുക്കിയ സംവിധാനം.", initial: "D", name: "ഡോ. പ്രിയ നായർ", role: "അധ്യാപിക, കോഴിക്കോട്", ml: true },
      { quote: "ഗ്രാമീണ വായനശാലകൾക്ക് ഒരു ആധുനിക വീട്.", initial: "S", name: "സുരേഷ് കുമാർ", role: "എഴുത്തുകാരൻ, തൃശൂർ", ml: true },
    ],
  },
  finalCta: {
    title: "ബുക്കറിയിലേക്ക് പ്രവേശിക്കാം?",
    body: "ലോഗിൻ ചെയ്ത് ഗ്രന്ഥശാലകളുടെ ശേഖരം കാണുക, പുസ്തകങ്ങൾ റിസർവ് ചെയ്യുക, വായന തുടങ്ങുക.",
    cta: "ബുക്കറിയിൽ ലോഗിൻ ചെയ്യുക",
  },
  footer: {
    about: "വായനക്കാരെയും ഗ്രന്ഥശാലകളെയും പുസ്തകങ്ങളെയും ബന്ധിപ്പിക്കുന്ന ഡിജിറ്റൽ ഗ്രന്ഥശാലാ സംവിധാനം. കേരളത്തിൽ തുടങ്ങി, ഇന്ത്യ മുഴുവൻ.",
    slogan: "ഇഷ്ടപ്പെട്ടത് കണ്ടെത്തുക. വായിക്കുക.",
    cols: [
      { heading: "വായനക്കാർ", links: ["ഗ്രന്ഥശാലകൾ", "പുസ്തക തിരയൽ", "ഇഷ്ട ഷെൽഫ്", "വായനാ വിശകലനം", "ആപ്പ് നേടുക"] },
      { heading: "ഗ്രന്ഥശാലകൾ", links: ["ഗ്രന്ഥശാല ഡിജിറ്റലാക്കുക", "ഡാഷ്ബോർഡ്", "വിശകലനം", "QR കോഡുകൾ", "ബന്ധപ്പെടുക"] },
      { heading: "ബുക്കറി", links: ["ദർശനം", "ദൗത്യം", "ബന്ധപ്പെടുക"] },
    ],
    legal: { about: "ഞങ്ങളെക്കുറിച്ച്", contact: "ബന്ധപ്പെടുക", privacy: "സ്വകാര്യത", terms: "നിബന്ധനകൾ" },
    copyright: "© 2026 ബുക്കറി. കേരളത്തിൽ നിർമ്മിച്ചത്.",
  },
};

export const LANDING_COPY = { en: LANDING_EN, ml: LANDING_ML };
export type LandingLang = keyof typeof LANDING_COPY;

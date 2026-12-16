/* Series data: the single source the catalog, shelf and hero read from.
   window.BOOKS holds the published titles; every value comes from the verified
   books.json (2026-10-29).
   `areas` lists the topics a book belongs to (cloud, ai, telco; none for Specialty Coffee).
   Optional `story: { es, en }`: one line the hero tells with the book's word.
   Paths are absolute so the same data serves /books/ and /en/books/.
   To publish a new chapter-1 sample, add its path under `sample`; the button
   appears by itself. Leave `labs` null when a book has no public labs repo. */
window.BOOKS = [
  {
    id: "kcna",
    areas: ["cloud"],
    story: { es: "El sancocho que sale perfecto en su casa y se arruina en otra cocina.", en: "The stew that comes out perfect at home and spoils in someone else’s kitchen." },
    anchor: "kubernetes",
    step: 1,
    topic: { es: "Fundamentos · KCNA y KCSA", en: "Basics · KCNA and KCSA" },
    hue: "#a3472a", hueLight: "#e08a62",
    title: {
      es: "Lo que pasa es que Kubernetes",
      en: "Here’s What’s Actually Going On with Kubernetes"
    },
    short: { es: "Kubernetes", en: "Kubernetes" },
    subtitle: {
      es: "Guía completa de Kubernetes en lenguaje sencillo",
      en: "The complete Kubernetes guide in plain language"
    },
    cover: {
      es: "kcna-kcsa-cloud-native-and-security-associate-es",
      en: "kcna-kcsa-cloud-native-and-security-associate-en"
    },
    amazon: {
      es: { kindle: "https://www.amazon.com/dp/B0HJKPLLMN", paperback: "https://www.amazon.com/dp/B0HJMS76SY", hardcover: "https://www.amazon.com/dp/B0HJMRM1Z6" },
      en: { kindle: "https://www.amazon.com/dp/B0HJFKYX8Z", paperback: "https://www.amazon.com/dp/B0HJHZG3XJ", hardcover: "https://www.amazon.com/dp/B0HJJFVR2N" }
    },
    sample: {
      es: "/books/samples/lo-que-pasa-es-que-kubernetes-es-sample.pdf",
      en: "/books/samples/lo-que-pasa-es-que-kubernetes-en-sample.pdf"
    },
    labs: null
  },
  {
    id: "cka",
    areas: ["cloud"],
    story: { es: "Una finca grande: sus cimientos, sus llaves y los turnos del restaurante.", en: "A big farm: its foundations, its keys and the restaurant’s shifts." },
    anchor: "administrar",
    step: 2,
    topic: { es: "Administrar · CKA", en: "Administer · CKA" },
    hue: "#2f6a9a", hueLight: "#7fb2de",
    title: {
      es: "Lo que pasa es que administrar Kubernetes",
      en: "Here’s What’s Actually Going On with Kubernetes Administration"
    },
    short: { es: "Administrar Kubernetes", en: "Kubernetes Administration" },
    subtitle: {
      es: "Guía completa de administración de Kubernetes en lenguaje sencillo",
      en: "The complete Kubernetes administration guide in plain language"
    },
    cover: { es: "cka-comico-es", en: "cka-comico-en" },
    amazon: {
      es: { kindle: "https://www.amazon.com/dp/B0HLXX1RQJ", paperback: "https://www.amazon.com/dp/B0HLXVJTJL", hardcover: "https://www.amazon.com/dp/B0HLXY9D88" },
      en: { kindle: "https://www.amazon.com/dp/B0HLXXJBKW", paperback: "https://www.amazon.com/dp/B0HLXKVPBT", hardcover: "https://www.amazon.com/dp/B0HLXXBNSV" }
    },
    sample: {
      es: "/books/samples/lo-que-pasa-es-que-administrar-kubernetes-es-sample.pdf",
      en: "/books/samples/lo-que-pasa-es-que-administrar-kubernetes-en-sample.pdf"
    },
    labs: "https://github.com/lfarizav/lo-que-pasa-es-que-administrar-kubernetes"
  },
  {
    id: "ckad",
    areas: ["cloud"],
    story: { es: "Un negocio de comida en un local arrendado dentro de un centro comercial.", en: "A food stall rented inside a shopping mall someone else runs." },
    anchor: "desarrollar",
    step: 3,
    topic: { es: "Desarrollar · CKAD", en: "Develop · CKAD" },
    hue: "#8c6420", hueLight: "#d9a650",
    title: {
      es: "Lo que pasa es que desarrollar en Kubernetes",
      en: "Here’s What’s Actually Going On with Kubernetes Application Development"
    },
    short: { es: "Desarrollar en Kubernetes", en: "Kubernetes App Development" },
    subtitle: {
      es: "Guía completa de desarrollo de aplicaciones en Kubernetes en lenguaje sencillo",
      en: "The complete Kubernetes application development guide in plain language"
    },
    cover: { es: "ckad-comico-es", en: "ckad-comico-en" },
    amazon: {
      es: { kindle: "https://www.amazon.com/dp/B0HMS8J1X2", paperback: "https://www.amazon.com/dp/B0HMSD351N", hardcover: "https://www.amazon.com/dp/B0HMS2F92Q" },
      en: { kindle: "https://www.amazon.com/dp/B0GX2X91VP", paperback: "https://www.amazon.com/dp/B0HMS7BQQQ", hardcover: "https://www.amazon.com/dp/B0HMW9J5WQ" }
    },
    sample: {
      es: "/books/samples/lo-que-pasa-es-que-desarrollar-en-kubernetes-es-sample.pdf",
      en: "/books/samples/lo-que-pasa-es-que-desarrollar-en-kubernetes-en-sample.pdf"
    },
    labs: null
  },
  {
    id: "cks",
    areas: ["cloud"],
    story: { es: "Un conjunto residencial: la portería, los carnés, las llaves y las cámaras.", en: "A gated residential complex: the front desk, the ID cards, the keys and the cameras." },
    anchor: "asegurar",
    step: 4,
    topic: { es: "Asegurar · CKS", en: "Secure · CKS" },
    hue: "#5b7535", hueLight: "#9cbc6c",
    title: {
      es: "Lo que pasa es que asegurar Kubernetes",
      en: "Here’s What’s Actually Going On with Kubernetes Security"
    },
    short: { es: "Asegurar Kubernetes", en: "Kubernetes Security" },
    subtitle: {
      es: "Guía completa de seguridad en Kubernetes en lenguaje sencillo",
      en: "The complete Kubernetes security guide in plain language"
    },
    cover: { es: "cks-comico-es", en: "cks-comico-en" },
    amazon: {
      es: { kindle: "https://www.amazon.com/dp/B0HNR8PQ1L", paperback: "https://www.amazon.com/dp/B0HNJ2MCXS", hardcover: "https://www.amazon.com/dp/B0HNJ2MRT5" },
      en: { kindle: "https://www.amazon.com/dp/B0HNR47KKX", paperback: "https://www.amazon.com/dp/B0HNJ3TVKJ", hardcover: "https://www.amazon.com/dp/B0HNJ8PJ3K" }
    },
    sample: {
      es: "/books/samples/lo-que-pasa-es-que-asegurar-kubernetes-es-sample.pdf",
      en: "/books/samples/lo-que-pasa-es-que-asegurar-kubernetes-en-sample.pdf"
    },
    labs: "https://github.com/lfarizav/lo-que-pasa-es-que-asegurar-kubernetes"
  },
  {
    id: "ckne",
    areas: ["cloud"],
    story: { es: "Un aeropuerto: puertas numeradas, despachador por terminal y torre de control.", en: "An airport: numbered gates, a dispatcher in every terminal and a control tower." },
    anchor: "redes",
    step: 5,
    /* state "nuevo": written and built, not yet on Amazon. The shelf, the list and the reader
       show the chapter-1 sample, a "Nuevo" badge and "pronto en Amazon", and no buy links.
       When the book goes on sale: delete state, fill amazon like the books above. */
    state: "nuevo",
    topic: { es: "Redes · CKNE", en: "Networking · CKNE" },
    hue: "#2a7a78", hueLight: "#6cc0bc",
    title: {
      es: "Lo que pasa es que la red de Kubernetes",
      en: "Here’s What’s Actually Going On with Kubernetes Networking"
    },
    short: { es: "La red de Kubernetes", en: "Kubernetes Networking" },
    subtitle: {
      es: "Guía completa de redes en Kubernetes en lenguaje sencillo",
      en: "The complete Kubernetes networking guide in plain language"
    },
    cover: { es: "ckne-comico-es", en: "ckne-comico-en" },
    amazon: null,
    sample: {
      es: "/books/samples/lo-que-pasa-es-que-redes-kubernetes-es-sample.pdf",
      en: "/books/samples/lo-que-pasa-es-que-redes-kubernetes-en-sample.pdf"
    },
    labs: "https://github.com/lfarizav/lo-que-pasa-es-que-redes-kubernetes",
    /* Kubestronaut fact for the reading order (CNCF, cncf.io/training/kubestronaut/, read 2026-11-26). */
    cert: {
      es: "CKNE es la 6.ª certificación del título Kubestronaut: obligatoria desde el 15 de febrero de 2027.",
      en: "CKNE is the 6th certification of the Kubestronaut title: required from February 15, 2027.",
      url: "https://www.cncf.io/training/kubestronaut/"
    },
    scene: false,  /* no living 3D chapter-1 scene yet: the reader hides "Ver en 3D" */
    reviews: false /* reader reviews open when the book is on sale (worker BOOK_IDS) */
  }
];

/* Books not yet on Amazon. The shelf shows them as ghost spines and the list as ghost
   covers, with a vote button. They have no Amazon links and no samples, and they stay out of
   window.BOOKS so the hero, the reader and the reading order never see them.
   Keep the ids equal to GHOST_IDS in worker/index.mjs. When a book is published,
   move it to window.BOOKS. Each cover has its own edition image (400 x 514). */
window.GHOSTS = [
  {
    id: "aef-comico",
    areas: ["ai"],
    story: { es: "Una remodelación con un maestro de obra, su libreta y una cuadrilla por oficios.", en: "A house remodel run by a site foreman, his logbook and a crew of tradespeople." },
    title: { es: "Lo que pasa es que la ingeniería agéntica", en: "Here’s What’s Actually Going On with Agentic Engineering" },
    short: { es: "Ingeniería agéntica", en: "Agentic Engineering" },
    subtitle: { es: "Guía completa de la ingeniería agéntica en lenguaje sencillo", en: "The complete agentic engineering guide in plain language" },
    cover: { es: "aef-comico-es", en: "aef-comico-en" }
  },
  {
    id: "afcn-comico",
    areas: ["cloud", "ai"],
    story: { es: "La droguería del barrio y el dependiente que prepara solo cada fórmula.", en: "The neighborhood pharmacy and the clerk who fills each prescription on his own." },
    title: { es: "Lo que pasa es que la IA en la nube nativa", en: "Here’s What’s Actually Going On with AI in Cloud Native" },
    short: { es: "IA en la nube nativa", en: "AI in Cloud Native" },
    subtitle: { es: "Guía completa de la IA en la nube nativa en lenguaje sencillo", en: "The complete AI in Cloud Native guide in plain language" },
    cover: { es: "afcn-comico-es", en: "afcn-comico-en" }
  },
  {
    id: "aft-comico",
    areas: ["ai", "telco"],
    story: { es: "Una empresa familiar de buses: el chofer, el copiloto, la radio y el garaje.", en: "A family bus company: the driver, the co-pilot, the radio and the garage." },
    title: { es: "Lo que pasa es que la IA en telco", en: "Here’s What’s Actually Going On with AI in Telco" },
    short: { es: "IA en telco", en: "AI in Telco" },
    subtitle: { es: "Guía completa de la IA en telco en lenguaje sencillo", en: "The complete AI in Telco guide in plain language" },
    cover: { es: "aft-comico-es", en: "aft-comico-en" }
  },
  {
    id: "aiko-comico",
    areas: ["cloud", "ai"],
    story: { es: "Una clínica veterinaria: el paciente que no habla y los auxiliares que lo examinan.", en: "A veterinary clinic: the patient who cannot speak and the assistants who examine it." },
    title: { es: "Lo que pasa es que la IA que opera Kubernetes", en: "Here’s What’s Actually Going On with the AI That Operates Kubernetes" },
    short: { es: "IA que opera Kubernetes", en: "AI That Operates Kubernetes" },
    subtitle: { es: "Guía completa de la IA que opera Kubernetes en lenguaje sencillo", en: "The complete AI That Operates Kubernetes guide in plain language" },
    cover: { es: "aiko-comico-es", en: "aiko-comico-en" }
  },
  {
    id: "atr-comico",
    areas: ["cloud", "ai", "telco"],
    story: { es: "Una panadería de dos sedes y el aprendiz que por fin entiende la receta.", en: "A bakery with two shops and the apprentice who finally understands the recipe." },
    title: { es: "Lo que pasa es que los Agentes Telco", en: "Here’s What’s Actually Going On with Telco Agents" },
    short: { es: "Agentes Telco", en: "Telco Agents" },
    subtitle: { es: "Guía completa de Agentes Telco en lenguaje sencillo", en: "The complete Telco Agents guide in plain language" },
    cover: { es: "atr-comico-es", en: "atr-comico-en" }
  },
  {
    id: "canonical-telco-comico",
    areas: ["cloud", "telco"],
    story: { es: "Un barrio que construye su propio acueducto en vez de pagarle a la ciudad.", en: "A neighborhood that builds its own water system instead of paying the city." },
    title: { es: "Lo que pasa es que la nube privada de telco", en: "Here’s What’s Actually Going On with Telco Private Clouds" },
    short: { es: "Nube privada de telco", en: "Telco Private Clouds" },
    subtitle: { es: "Guía completa de la nube privada de telco en lenguaje sencillo", en: "The complete Telco Private Cloud guide in plain language" },
    cover: { es: "canonical-telco-comico-es", en: "canonical-telco-comico-en" }
  },
  {
    id: "capa-comico",
    areas: ["cloud"],
    story: { es: "La olla comunitaria: una cuadra entera cocinando el mismo sancocho, paso a paso.", en: "The block’s community pot: a whole street cooking one stew, step by step." },
    title: { es: "Lo que pasa es que Argo", en: "Here’s What’s Actually Going On with Argo" },
    short: { es: "Argo", en: "Argo" },
    subtitle: { es: "Guía completa de Argo en lenguaje sencillo", en: "The complete Argo guide in plain language" },
    cover: { es: "capa-comico-es", en: "capa-comico-en" }
  },
  {
    id: "cba-comico",
    areas: ["cloud"],
    story: { es: "La oficina de un edificio y su cartelera única con todo lo que hay adentro.", en: "A building’s front office and its one notice board for everything inside." },
    title: { es: "Lo que pasa es que Backstage", en: "Here’s What’s Actually Going On with Backstage" },
    short: { es: "Backstage", en: "Backstage" },
    subtitle: { es: "Guía completa de Backstage en lenguaje sencillo", en: "The complete Backstage guide in plain language" },
    cover: { es: "cba-comico-es", en: "cba-comico-en" }
  },
  {
    id: "cca-comico",
    areas: ["cloud"],
    story: { es: "La instalación eléctrica de una casa: el cableado invisible dentro de las paredes.", en: "The wiring of a house: cables running unseen inside the walls." },
    title: { es: "Lo que pasa es que Cilium", en: "Here’s What’s Actually Going On with Cilium" },
    short: { es: "Cilium", en: "Cilium" },
    subtitle: { es: "Guía completa de Cilium en lenguaje sencillo", en: "The complete Cilium guide in plain language" },
    cover: { es: "cca-comico-es", en: "cca-comico-en" }
  },
  {
    id: "cgoa-comico",
    areas: ["cloud"],
    story: { es: "Una libreta donde se anota cómo debe quedar cada cuarto de la casa.", en: "A notebook that says how every room of the house should look." },
    title: { es: "Lo que pasa es que GitOps", en: "Here’s What’s Actually Going On with GitOps" },
    short: { es: "GitOps", en: "GitOps" },
    subtitle: { es: "Guía completa de GitOps en lenguaje sencillo", en: "The complete GitOps guide in plain language" },
    cover: { es: "cgoa-comico-es", en: "cgoa-comico-en" }
  },
  {
    id: "iac-comico",
    areas: ["cloud"],
    story: { es: "Un vivero de barrio y su plano de siembra, dibujado antes de tocar la tierra.", en: "A neighborhood plant nursery and its planting plan, drawn before touching the soil." },
    title: { es: "Lo que pasa es que la infraestructura como código", en: "Here’s What’s Actually Going On with Infrastructure as Code" },
    short: { es: "Infraestructura como código", en: "Infrastructure as Code" },
    subtitle: { es: "Guía completa de la infraestructura como código en lenguaje sencillo", en: "The complete Infrastructure as Code guide in plain language" },
    cover: { es: "iac-comico-es", en: "iac-comico-en" }
  },
  {
    id: "ica-comico",
    areas: ["cloud"],
    story: { es: "La central de mototaxis de la esquina: quién despacha y quién maneja.", en: "The corner moto-taxi stand: who dispatches and who drives." },
    title: { es: "Lo que pasa es que Istio", en: "Here’s What’s Actually Going On with Istio" },
    short: { es: "Istio", en: "Istio" },
    subtitle: { es: "Guía completa de Istio en lenguaje sencillo", en: "The complete Istio guide in plain language" },
    cover: { es: "ica-comico-es", en: "ica-comico-en" }
  },
  {
    id: "kca-comico",
    areas: ["cloud"],
    story: { es: "El portero de un evento: mira quién entra y si cumple el reglamento de la casa.", en: "The doorman at an event: he checks who comes in and whether they follow the rules." },
    title: { es: "Lo que pasa es que Kyverno", en: "Here’s What’s Actually Going On with Kyverno" },
    short: { es: "Kyverno", en: "Kyverno" },
    subtitle: { es: "Guía completa de Kyverno en lenguaje sencillo", en: "The complete Kyverno guide in plain language" },
    cover: { es: "kca-comico-es", en: "kca-comico-en" }
  },
  {
    id: "lfcs-comico",
    areas: ["cloud"],
    story: { es: "El celador del edificio, las llaves de cada puerta y la bodega del vecino.", en: "The building caretaker, the key to every door and the neighbor’s storeroom." },
    title: { es: "Lo que pasa es que Linux", en: "Here’s What’s Actually Going On with Linux" },
    short: { es: "Linux", en: "Linux" },
    subtitle: { es: "Guía completa de Linux en lenguaje sencillo", en: "The complete Linux guide in plain language" },
    cover: { es: "lfcs-comico-es", en: "lfcs-comico-en" }
  },
  {
    id: "otca-comico",
    areas: ["cloud"],
    story: { es: "La señora de la tienda, que anota cada chisme, quién lo contó y a qué hora.", en: "The shopkeeper who notes every rumor, who told it and at what time." },
    title: { es: "Lo que pasa es que OpenTelemetry", en: "Here’s What’s Actually Going On with OpenTelemetry" },
    short: { es: "OpenTelemetry", en: "OpenTelemetry" },
    subtitle: { es: "Guía completa de OpenTelemetry en lenguaje sencillo", en: "The complete OpenTelemetry guide in plain language" },
    cover: { es: "otca-comico-es", en: "otca-comico-en" }
  },
  {
    id: "pca-comico",
    areas: ["cloud"],
    story: { es: "El medidor del agua, el diario de reclamos y la cámara del acueducto.", en: "The water meter, the complaints book and the camera at the water plant." },
    title: { es: "Lo que pasa es que Prometheus", en: "Here’s What’s Actually Going On with Prometheus" },
    short: { es: "Prometheus", en: "Prometheus" },
    subtitle: { es: "Guía completa de Prometheus en lenguaje sencillo", en: "The complete Prometheus guide in plain language" },
    cover: { es: "pca-comico-es", en: "pca-comico-en" }
  },
  {
    id: "specialty-coffee-seed-to-cup",
    areas: [],
    title: { es: "Café de especialidad: de la semilla a la taza", en: "Specialty Coffee: From Seed to Cup" },
    short: { es: "Café de especialidad", en: "Specialty Coffee" },
    subtitle: { es: "Historia, planta, procesos, tueste y catación del café de especialidad", en: "History, plant, processing, roasting and cupping of specialty coffee" },
    cover: { es: "specialty-coffee-seed-to-cup-es", en: "specialty-coffee-seed-to-cup-en" }
  }
];

window.COVER_PATH = "/books/assets/covers/";

// IELTS uslubidagi test ma'lumotlari (original, mashq uchun)
window.TEST = {
  reading: {
    title: "Reading — Academic",
    minutes: 20,
    passage: {
      title: "The Return of the Urban Beehive",
      paragraphs: [
        "A. Over the past two decades, cities from London to Tokyo have quietly become home to thousands of honeybee colonies. Rooftops, balconies and even disused railway sidings now host hives, and urban honey is sold at farmers' markets for a premium. Supporters argue that cities, with their parks, gardens and street trees, offer bees a surprisingly varied diet, while the countryside is increasingly dominated by a handful of intensive crops.",
        "B. Yet the trend has attracted criticism from ecologists. Honeybees are a managed species, much like livestock, and they compete for nectar and pollen with the hundreds of wild bee species that live in cities. A 2019 study of one European capital found that in districts with the highest density of hives, wild bees visited fewer flowers and produced fewer offspring. The researchers concluded that adding hives does little to protect biodiversity and may actually harm it.",
        "C. Beekeepers respond that their hobby raises public awareness. People who taste honey from their own neighbourhood begin to notice which plants flower in which season, and many go on to plant bee-friendly gardens. Schools have introduced observation hives to teach children about pollination, and several city councils now fund training courses for new keepers. According to one survey, nearly sixty per cent of urban beekeepers had never thought about wildlife conservation before taking up the practice.",
        "D. A middle path is emerging. Some conservation groups now advise that cities should limit hive numbers according to the amount of flowering vegetation available, and should invest in habitats for wild pollinators, such as bare soil patches, hollow stems and uncut grass. Planners in a few cities have begun to map forage supply street by street, allowing hives only where the data suggest there is enough food to go around."
      ]
    },
    questions: [
      { type: "tfng", q: "Urban honey is usually sold at a lower price than countryside honey.", a: "False" },
      { type: "tfng", q: "Intensive farming has reduced the variety of food available to bees in rural areas.", a: "True" },
      { type: "tfng", q: "The 2019 study was carried out in more than one European capital.", a: "Not Given" },
      { type: "tfng", q: "Wild bees produced fewer offspring where hive density was highest.", a: "True" },
      { type: "mcq", q: "What do ecologists mainly criticise about urban beekeeping?", o: ["It is too expensive for city councils", "It may disadvantage wild bee species", "It reduces the quality of honey", "It encourages people to ignore gardens"], a: 1 },
      { type: "mcq", q: "According to paragraph C, beekeeping can help conservation because it…", o: ["replaces the need for wild pollinators", "provides jobs for trained workers", "makes people more aware of local plants", "increases the number of flowering trees by itself"], a: 2 },
      { type: "mcq", q: "What is the writer's attitude in paragraph D?", o: ["Hopeful about a balanced solution", "Certain that hives should be banned", "Uninterested in the scientific data", "Critical of conservation groups"], a: 0 },
      { type: "gap", q: "Schools use ______ hives to teach children about pollination.", a: ["observation"] },
      { type: "gap", q: "Conservation groups suggest creating habitats such as bare soil, hollow stems and uncut ______.", a: ["grass"] },
      { type: "gap", q: "Some planners map ______ supply street by street before allowing hives.", a: ["forage", "forage supply"] }
    ]
  },

  listening: {
    title: "Listening — Section 1",
    minutes: 10,
    script: [
      ["A", "Good morning, Riverside Language Centre. How can I help you?"],
      ["B", "Hi, I'd like to enrol in an evening English course, please."],
      ["A", "Certainly. Can I take your name first?"],
      ["B", "It's Daniel Hartley. That's H, A, R, T, L, E, Y."],
      ["A", "Thank you, Mr Hartley. And which level are you interested in?"],
      ["B", "I think intermediate. I've been studying for about two years."],
      ["A", "Fine. The intermediate evening class runs on Tuesdays and Thursdays, from half past six until eight fifteen."],
      ["B", "That's perfect. How much does it cost?"],
      ["A", "The fee is two hundred and forty pounds for ten weeks, and that includes all the course books."],
      ["B", "Great. When does the next course start?"],
      ["A", "On the ninth of September. Registration closes on the second of September, so you need to pay before then."],
      ["B", "Can I pay by card over the phone?"],
      ["A", "Yes, of course. We'll also need a contact number."],
      ["B", "It's oh seven seven one, four six two, nine three eight."],
      ["A", "Thank you. And one more thing. The classes are held in Room twelve, on the second floor, next to the library."],
      ["B", "Wonderful. Thank you very much for your help."],
      ["A", "You're welcome. We look forward to seeing you."]
    ],
    questions: [
      { type: "gap", q: "Surname of the student: ______", a: ["hartley"] },
      { type: "mcq", q: "Which level does the student choose?", o: ["Beginner", "Intermediate", "Advanced"], a: 1 },
      { type: "gap", q: "Class days: Tuesday and ______", a: ["thursday", "thursdays"] },
      { type: "gap", q: "Class finishes at: ______ (e.g. 7.30)", a: ["8.15", "8:15", "815", "quarter past eight", "eight fifteen"] },
      { type: "gap", q: "Course fee (in pounds): ______", a: ["240", "£240", "two hundred and forty"] },
      { type: "mcq", q: "The fee includes…", o: ["Exam registration", "Course books", "Evening meals"], a: 1 },
      { type: "gap", q: "Course starts on ______ September", a: ["9", "9th", "ninth", "nine"] },
      { type: "gap", q: "Registration closes on ______ September", a: ["2", "2nd", "second", "two"] },
      { type: "gap", q: "Room number: ______", a: ["12", "twelve"] },
      { type: "mcq", q: "The classroom is next to the…", o: ["Cafeteria", "Reception", "Library"], a: 2 }
    ]
  },

  writing: {
    minutes: 60,
    task1: {
      minutes: 20, min: 150,
      prompt: "The table below shows the percentage of households with internet access in four countries in 2005 and 2020.\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant.",
      table: {
        head: ["Country", "2005", "2020"],
        rows: [["Sweden", "84%", "97%"], ["Brazil", "21%", "81%"], ["India", "6%", "52%"], ["Canada", "72%", "94%"]]
      }
    },
    task2: {
      minutes: 40, min: 250,
      prompt: "Some people believe that university education should be free for everyone, while others think students should pay for it.\n\nDiscuss both views and give your own opinion."
    }
  },

  speaking: {
    part1: ["Let's talk about your hometown. Where are you from?", "What do you like most about living there?", "Do you think your hometown has changed in recent years?", "Now let's talk about food. What kind of food do you enjoy cooking or eating?"],
    part2: {
      cue: "Describe a book you have read that you enjoyed.",
      bullets: ["what the book was", "why you decided to read it", "what it was about", "and explain why you enjoyed it."]
    },
    part3: ["Do you think people read less now than in the past? Why?", "How might technology change the way books are published?", "Should schools make reading compulsory for young children?"]
  }
};

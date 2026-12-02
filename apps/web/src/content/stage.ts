/// What the hero's demo shows: the app as it looks with its sample data, a student called
/// Maya in the Study Space. The numbers, titles and dates are the ones the real app's
/// screenshots show, so the demo and the app read the same.

export type Tone = "red" | "cyan" | "purple" | "indigo" | "orange" | "green";
type TaskStatus = "backlog" | "todo" | "in_progress" | "done";

type Task = {
  key: string;
  title: string;
  due: string;
  left: string;
  /// Today reads in the amber of something due.
  soon?: boolean;
  estimate: string;
  label?: { name: string; tone: Tone };
  repeat?: boolean;
};

type TaskGroup = { status: TaskStatus; name: string; items: Task[] };

type Course = {
  key: string;
  title: string;
  next: string;
  assignments: { done: string; due: string };
  exams: { done: string; next: string };
  sequel?: string;
  /// The cover's gradient, as the app draws it.
  cover: readonly [string, string];
};

type Semester = {
  name: string;
  count: number;
  range: string;
  active?: boolean;
  courses: Course[];
};

type DashboardTask = {
  key: string;
  title: string;
  status: TaskStatus;
  space: string;
  tone: Tone;
  due: string;
};

// Each list is written through one of these, so its rows are checked against the shape the
// pages read, whichever of the optional fields a row leaves out.
const taskGroups = (groups: TaskGroup[]) => groups;
const semesterList = (semesters: Semester[]) => semesters;
const dashboardTasks = (rows: DashboardTask[]) => rows;

export const stageEn = {
  search: "Search",
  commands: "Commands",
  quickOpen: "Quick open",
  /// Kept for the sorting section, which names its three Spaces.
  spaces: { studies: "Studies", work: "Work", personal: "Personal" },
  space: "Study",
  spaceNames: { life: "Life", work: "Library job" },
  clock: "9:41",
  statusDate: "Wed Dec 2",
  mascot: { date: "Wed · 02.12.2026 · Week 49", stat: "3 tasks due or overdue" },
  greeting: "Good evening, Maya!",
  briefing:
    "Your 🎉 **2 sessions** are finished for today, and ✅ **3 tasks** waiting on you today. Also, your assignment 📄 [[Exercise sheet 7: ...]] is **due today**, 🧠 **20 cards** ready to study across **5 decks**, plus 📝 **25 jots** in the queue. All quiet on ✨ **exams**.",
  items: {
    dashboard: "Dashboard",
    calendar: "Calendar",
    tasks: "Tasks",
    assignments: "Assignments",
    pinned: "Pinned",
    jot: "Quick Jot",
  },
  modules: {
    tasks: "Tasks",
    notes: "Notes",
    jots: "Jots",
    courses: "Courses",
    semesters: "Semesters",
    sessions: "Sessions",
    exams: "Exams",
    grades: "Grades",
    decks: "Decks",
    assignments: "Assignments",
    files: "Files",
    bookmarks: "Bookmarks",
  },
  sidebar: {
    assignmentsDue: "0d",
    exams: "31 Jan 2027",
    decks: "20",
    swipe: "Swipe to switch Spaces",
  },
  tasksPage: {
    title: "Tasks",
    presets: "View presets",
    filter: "Filter",
    display: "Display",
    newTask: "New task",
    created: "2 Dec",
    columns: {
      due: "Due date",
      left: "Time left",
      id: "ID",
      title: "Title",
      labels: "Labels",
      created: "Created",
    },
    groups: taskGroups([
      {
        status: "backlog",
        name: "Backlog",
        items: [
          {
            key: "TSK-11",
            title: "Book a library study room for January",
            due: "Tue, 22 Dec",
            left: "in 20 days",
            estimate: "XS",
          },
          {
            key: "TSK-13",
            title: "Learn Python notebooks for statistics",
            due: "Fri, 1 Jan 2027",
            left: "in 30 days",
            estimate: "M",
          },
          {
            key: "TSK-14",
            title: "Plan exam week",
            due: "Thu, 21 Jan 2027",
            left: "in 50 days",
            estimate: "M",
            label: { name: "Exam prep", tone: "red" },
          },
          {
            key: "TSK-15",
            title: "Print the A4 cheat sheet for Algorithms",
            due: "Sat, 6 Feb 2027",
            left: "in 66 days",
            estimate: "XS",
          },
        ],
      },
      {
        status: "todo",
        name: "Todo",
        items: [
          {
            key: "TSK-9",
            title: "Review the 18 flashcards that are due",
            due: "Wed, 2 Dec",
            left: "Today",
            soon: true,
            estimate: "XS",
            repeat: true,
          },
          {
            key: "TSK-8",
            title: "Email Prof. Voss about project extension",
            due: "Thu, 3 Dec",
            left: "Tomorrow",
            estimate: "XS",
          },
          {
            key: "TSK-10",
            title: "Weekly review of the week's notes",
            due: "Sun, 6 Dec",
            left: "in 4 days",
            estimate: "S",
            repeat: true,
          },
          {
            key: "TSK-4",
            title: "Read OS chapter 9 on virtual memory",
            due: "Sun, 6 Dec",
            left: "in 4 days",
            estimate: "M",
            label: { name: "Reading", tone: "cyan" },
          },
          {
            key: "TSK-3",
            title: "Write up the data model for the library project",
            due: "Tue, 8 Dec",
            left: "in 6 days",
            estimate: "L",
            label: { name: "Group project", tone: "purple" },
          },
          {
            key: "TSK-5",
            title: "Prepare the five minute talk outline",
            due: "Wed, 16 Dec",
            left: "in 14 days",
            estimate: "S",
            label: { name: "Exam prep", tone: "red" },
          },
          {
            key: "TSK-12",
            title: "Practice twelve dynamic programming problems",
            due: "Sun, 27 Dec",
            left: "in 25 days",
            estimate: "XL",
            label: { name: "Exam prep", tone: "red" },
          },
        ],
      },
      {
        status: "in_progress",
        name: "In Progress",
        items: [
          {
            key: "TSK-1",
            title: "Finish exercise sheet 7",
            due: "Sat, 5 Dec",
            left: "in 3 days",
            estimate: "L",
            label: { name: "Lecture", tone: "indigo" },
          },
          {
            key: "TSK-2",
            title: "Implement Dijkstra with a binary heap",
            due: "Mon, 14 Dec",
            left: "in 12 days",
            estimate: "XL",
            label: { name: "Group project", tone: "purple" },
          },
        ],
      },
      {
        status: "done",
        name: "Done",
        items: [
          {
            key: "TSK-17",
            title: "Hand in the lab report on hash tables",
            due: "Fri, 23 Oct",
            left: "40 days ago",
            estimate: "S",
          },
          {
            key: "TSK-16",
            title: "Return the library books",
            due: "Mon, 19 Oct",
            left: "44 days ago",
            estimate: "XS",
          },
          {
            key: "TSK-7",
            title: "Register for the exams",
            due: "Fri, 9 Oct",
            left: "54 days ago",
            estimate: "XS",
          },
          {
            key: "TSK-6",
            title: "Set up the study group chat",
            due: "Mon, 5 Oct",
            left: "58 days ago",
            estimate: "XS",
          },
        ],
      },
    ]),
  },
  coursesPage: {
    title: "Courses",
    filter: "Filter",
    sort: "Oldest first",
    newCourse: "New course",
    active: "Active",
    nextLabel: "Next",
    assignments: "Assignments",
    exams: "Exams",
    dueLabel: "due",
    nextExam: "next",
    sequelOf: "sequel of",
    noSessions: "No sessions",
    semesters: semesterList([
      {
        name: "Winter 2026/27",
        count: 5,
        range: "5 Oct to 12 Feb 2027",
        active: true,
        courses: [
          {
            key: "CRS-9",
            title: "Algorithms and Complexity",
            next: "Thu 18:00",
            assignments: { done: "2/6", due: "0d" },
            exams: { done: "1/2", next: "8 Feb 2027" },
            sequel: "Data Structures",
            cover: ["#22d3ee", "#5eead4"],
          },
          {
            key: "CRS-10",
            title: "Operating Systems",
            next: "Thu 10:00",
            assignments: { done: "2/3", due: "16 Dec" },
            exams: { done: "0/1", next: "11 Feb 2027" },
            sequel: "Computer Architecture",
            cover: ["#ddd6fe", "#7dd3fc"],
          },
          {
            key: "CRS-11",
            title: "Databases",
            next: "Thu 14:00",
            assignments: { done: "1/3", due: "6d" },
            exams: { done: "0/1", next: "15 Feb 2027" },
            cover: ["#22d3ee", "#7dd3fc"],
          },
          {
            key: "CRS-12",
            title: "Statistics for Computer Science",
            next: "Fri 10:00",
            assignments: { done: "1/3", due: "1d" },
            exams: { done: "0/1", next: "20 Feb 2027" },
            sequel: "Probability Basics",
            cover: ["#bef264", "#fde047"],
          },
          {
            key: "CRS-13",
            title: "Academic English Writing",
            next: "Wed 16:00",
            assignments: { done: "2/3", due: "19 Dec" },
            exams: { done: "0/1", next: "31 Jan 2027" },
            cover: ["#a7f3d0", "#6ee7b7"],
          },
        ],
      },
      { name: "Summer 2026", count: 4, range: "13 Apr to 24 Jul", courses: [] },
      { name: "Winter 2025/26", count: 4, range: "6 Oct 2025 to 13 Feb", courses: [] },
    ]),
  },
  notePage: {
    key: "NOT-16",
    title: "Sorting algorithms cheat sheet",
    intro: [
      "Everything I need to remember about comparison sorts for the ",
      "Algorithms",
      " exam.",
    ],
    table: {
      head: ["Algorithm", "Best", "Average", "Worst", "Stable"],
      rows: [
        ["Insertion sort", "O(n)", "O(n^2)", "O(n^2)", "yes"],
        ["Merge sort", "O(n log n)", "O(n log n)", "O(n log n)", "yes"],
        ["Quicksort", "O(n log n)", "O(n log n)", "O(n^2)", "no"],
        ["Heap sort", "O(n log n)", "O(n log n)", "O(n log n)", "no"],
      ],
    },
    heading: "Merge sort in Rust",
    codeTitle: "Untitled",
    callout:
      "A lower bound of n log n holds for every comparison sort. Counting sort escapes it because it never compares.",
    details: {
      labels: "Labels",
      label: "Exam prep",
      attachments: "Attachments",
      attach: "Attach file or bookmark...",
      mentioned: "Mentioned",
      file: "File",
      fileName: "growth-comparison.png",
      mentionedIn: "Mentioned in",
      nothing: "Nothing references this yet.",
      relationships: "Relationships",
      link: "Link...",
      course: "Course",
      courseName: "Algorithms...",
      courseRelation: "notes for course",
    },
  },
  dashboard: {
    assignments: {
      title: "Assignments",
      tabs: [
        { label: "For today", count: 0 },
        { label: "Due today", count: 1 },
        { label: "Next 7 days", count: 4 },
      ],
      empty: "Nothing here. Enjoy the calm.",
    },
    tasks: {
      title: "Tasks",
      tabs: [
        { label: "Today", count: 3 },
        { label: "In progress", count: 6 },
        { label: "Upcoming", count: 15 },
        { label: "No date", count: 2 },
      ],
      rows: dashboardTasks([
        {
          key: "TSK-9",
          title: "Review the 18 flashcards that are due",
          status: "todo",
          space: "Study",
          tone: "indigo",
          due: "Today",
        },
        {
          key: "TSK-42",
          title: "Shelve the returns cart",
          status: "todo",
          space: "Library job",
          tone: "orange",
          due: "Today",
        },
        {
          key: "TSK-57",
          title: "Buy groceries",
          status: "backlog",
          space: "Home",
          tone: "green",
          due: "Today",
        },
      ]),
    },
    decks: {
      title: "Decks",
      tab: { label: "Learn today", count: 5 },
      newLabel: "new",
      learning: "learning",
      due: "due",
      cards: [
        {
          count: 5,
          title: "Academic phrases",
          exam: "Essay portfolio hand in in 60 days",
          fresh: 5,
          play: 5,
        },
        {
          count: 12,
          title: "Complexity and sorting",
          exam: "Algorithms final in 68 days",
          fresh: 3,
          play: 3,
        },
        {
          count: 9,
          title: "Operating systems concepts",
          exam: "Operating Systems exam in 71 days",
          fresh: 2,
          play: 2,
        },
        {
          count: 8,
          title: "SQL and normalization",
          exam: "Databases exam in 75 days",
          fresh: 2,
          play: 2,
        },
      ],
    },
    jots: {
      title: "Jots",
      tab: { label: "To be refined", count: 25 },
      more: "Show 21 more",
      rows: [
        { key: "JOT-1", title: "Ask Prof. Voss: is Floyd Warshall in scope for the exam?" },
        { key: "JOT-2", title: "Tutorial tip: always draw the recursion tree first" },
        { key: "JOT-3", title: "OS lab 3 idea: use a two level page table, 4 KB pages" },
        { key: "JOT-4", title: "Remember to bring the laptop charger to the lab" },
      ],
    },
    day: {
      weekday: "Wednesday",
      date: 2,
      events: [
        {
          start: 12.5,
          end: 14,
          title: "Algorithms Tutorial",
          course: "Algorithms and Complexity",
          time: "12:30 to 14:00",
          place: "Seminar 5",
        },
        {
          start: 16,
          end: 17.5,
          title: "Academic English Class",
          course: "Academic English Writing",
          time: "16:00 to 17:30",
          place: "Seminar 2",
        },
      ],
    },
  },
  phone: {
    today: "Wednesday, December 2",
    glance: "At a glance",
    todayTitle: "Today",
    comingUp: "Coming up",
    tiles: [
      { label: "Tasks", count: 3, detail: "Due today" },
      { label: "Assignments", count: 6, detail: "Due in two weeks" },
      { label: "Cards", count: 20, detail: "To learn today" },
      { label: "Jots", count: 25, detail: "To be refined" },
    ],
    session: "Session",
    deadlines: [
      { title: "Exercise sheet 7: shortest paths", detail: "Assignment, due today" },
      { title: "Algorithms final", detail: "Exam, 8 Feb 2027" },
    ],
  },
  moodle: {
    welcome: "Welcome back, Maya",
    site: "Campus Moodle",
    count: "4 courses",
    now: "Now",
    started: "Started",
    done: "done",
    courses: [
      { short: "ALG-26", full: "Algorithms and Complexity", started: "5 Oct", progress: 62 },
      { short: "OS-26", full: "Operating Systems", started: "5 Oct", progress: 45 },
      { short: "DB-26", full: "Databases", started: "6 Oct", progress: 30 },
      { short: "ENG-26", full: "Academic English Writing", started: "7 Oct", progress: 70 },
    ],
  },
  /// What the search lists before anything is typed: the pages opened last.
  palette: {
    note: { type: "note", key: "NOT-16", title: "Sorting algorithms cheat sheet" },
    entities: [
      { type: "note", key: "NOT-16", title: "Sorting algorithms cheat sheet" },
      { type: "task", key: "TSK-2", title: "Implement Dijkstra with a binary heap" },
      {
        type: "jot",
        key: "JOT-21",
        title: "Dijkstra: why the heap holds stale entries, skip them on pop",
      },
      { type: "assignment", key: "ASG-14", title: "Exercise sheet 7: shortest paths" },
      { type: "file", key: "FIL-4", title: "Algorithms Lecture 08 Graphs and BFS.pdf" },
    ],
  },
};

export type StageCopy = typeof stageEn;

export const stageDe: StageCopy = {
  search: "Suchen",
  commands: "Befehle",
  quickOpen: "Schnell öffnen",
  spaces: { studies: "Studium", work: "Arbeit", personal: "Privat" },
  space: "Studium",
  spaceNames: { life: "Leben", work: "Bibliotheksjob" },
  clock: "9:41",
  statusDate: "Mi., 2. Dez.",
  mascot: { date: "Mi · 02.12.2026 · KW 49", stat: "3 Aufgaben fällig oder überfällig" },
  greeting: "Guten Abend, Maya!",
  briefing:
    "Deine 🎉 **2 Termine** sind für heute vorbei, und ✅ **3 Aufgaben** warten heute auf dich. Außerdem: Deine Abgabe 📄 [[Übungsblatt 7: ...]] ist **heute fällig**, 🧠 **20 Karten** sind zum Lernen bereit, verteilt auf **5 Stapel**, dazu 📝 **25 Jots** in der Warteschlange. Bei 📚 **Prüfungen** ist alles ruhig.",
  items: {
    dashboard: "Dashboard",
    calendar: "Kalender",
    tasks: "Aufgaben",
    assignments: "Abgaben",
    pinned: "Angeheftet",
    jot: "Schnell-Jot",
  },
  modules: {
    tasks: "Aufgaben",
    notes: "Notizen",
    jots: "Jots",
    courses: "Kurse",
    semesters: "Semester",
    sessions: "Termine",
    exams: "Prüfungen",
    grades: "Noten",
    decks: "Stapel",
    assignments: "Abgaben",
    files: "Dateien",
    bookmarks: "Lesezeichen",
  },
  sidebar: {
    assignmentsDue: "0T",
    exams: "31. Jan. 2027",
    decks: "20",
    swipe: "Wischen, um den Space zu wechseln",
  },
  tasksPage: {
    title: "Aufgaben",
    presets: "Ansichten",
    filter: "Filter",
    display: "Anzeige",
    newTask: "Neue Aufgabe",
    created: "2. Dez.",
    columns: {
      due: "Fällig",
      left: "Verbleibend",
      id: "ID",
      title: "Titel",
      labels: "Labels",
      created: "Erstellt",
    },
    groups: taskGroups([
      {
        status: "backlog",
        name: "Backlog",
        items: [
          {
            key: "TSK-11",
            title: "Lernraum in der Bibliothek für Januar buchen",
            due: "Di., 22. Dez.",
            left: "in 20 Tagen",
            estimate: "XS",
          },
          {
            key: "TSK-13",
            title: "Python Notebooks für Statistik lernen",
            due: "Fr., 1. Jan. 2027",
            left: "in 30 Tagen",
            estimate: "M",
          },
          {
            key: "TSK-14",
            title: "Prüfungswoche planen",
            due: "Do., 21. Jan. 2027",
            left: "in 50 Tagen",
            estimate: "M",
            label: { name: "Prüfungsvorbereitung", tone: "red" },
          },
          {
            key: "TSK-15",
            title: "A4 Spickzettel für Algorithmen drucken",
            due: "Sa., 6. Feb. 2027",
            left: "in 66 Tagen",
            estimate: "XS",
          },
        ],
      },
      {
        status: "todo",
        name: "Offen",
        items: [
          {
            key: "TSK-9",
            title: "Die 18 fälligen Karteikarten wiederholen",
            due: "Mi., 2. Dez.",
            left: "Heute",
            soon: true,
            estimate: "XS",
            repeat: true,
          },
          {
            key: "TSK-8",
            title: "Prof. Voss wegen Projektverlängerung mailen",
            due: "Do., 3. Dez.",
            left: "Morgen",
            estimate: "XS",
          },
          {
            key: "TSK-10",
            title: "Wöchentliche Durchsicht der Notizen",
            due: "So., 6. Dez.",
            left: "in 4 Tagen",
            estimate: "S",
            repeat: true,
          },
          {
            key: "TSK-4",
            title: "BS Kapitel 9 zu virtuellem Speicher lesen",
            due: "So., 6. Dez.",
            left: "in 4 Tagen",
            estimate: "M",
            label: { name: "Lesen", tone: "cyan" },
          },
          {
            key: "TSK-3",
            title: "Datenmodell für das Bibliotheksprojekt ausarbeiten",
            due: "Di., 8. Dez.",
            left: "in 6 Tagen",
            estimate: "L",
            label: { name: "Gruppenprojekt", tone: "purple" },
          },
          {
            key: "TSK-5",
            title: "Gliederung für den Fünf Minuten Vortrag vorbereiten",
            due: "Mi., 16. Dez.",
            left: "in 14 Tagen",
            estimate: "S",
            label: { name: "Prüfungsvorbereitung", tone: "red" },
          },
          {
            key: "TSK-12",
            title: "Zwölf Aufgaben zur dynamischen Programmierung üben",
            due: "So., 27. Dez.",
            left: "in 25 Tagen",
            estimate: "XL",
            label: { name: "Prüfungsvorbereitung", tone: "red" },
          },
        ],
      },
      {
        status: "in_progress",
        name: "In Arbeit",
        items: [
          {
            key: "TSK-1",
            title: "Übungsblatt 7 fertigstellen",
            due: "Sa., 5. Dez.",
            left: "in 3 Tagen",
            estimate: "L",
            label: { name: "Vorlesung", tone: "indigo" },
          },
          {
            key: "TSK-2",
            title: "Dijkstra mit einem Binärheap implementieren",
            due: "Mo., 14. Dez.",
            left: "in 12 Tagen",
            estimate: "XL",
            label: { name: "Gruppenprojekt", tone: "purple" },
          },
        ],
      },
      {
        status: "done",
        name: "Erledigt",
        items: [
          {
            key: "TSK-17",
            title: "Laborbericht zu Hashtabellen abgeben",
            due: "Fr., 23. Okt.",
            left: "vor 40 Tagen",
            estimate: "S",
          },
          {
            key: "TSK-16",
            title: "Die Bibliotheksbücher zurückgeben",
            due: "Mo., 19. Okt.",
            left: "vor 44 Tagen",
            estimate: "XS",
          },
          {
            key: "TSK-7",
            title: "Für die Prüfungen anmelden",
            due: "Fr., 9. Okt.",
            left: "vor 54 Tagen",
            estimate: "XS",
          },
          {
            key: "TSK-6",
            title: "Den Lerngruppen Chat einrichten",
            due: "Mo., 5. Okt.",
            left: "vor 58 Tagen",
            estimate: "XS",
          },
        ],
      },
    ]),
  },
  coursesPage: {
    title: "Kurse",
    filter: "Filter",
    sort: "Älteste zuerst",
    newCourse: "Neuer Kurs",
    active: "Aktiv",
    nextLabel: "Nächster",
    assignments: "Abgaben",
    exams: "Prüfungen",
    dueLabel: "fällig",
    nextExam: "nächste",
    sequelOf: "Fortsetzung von",
    noSessions: "Keine Termine",
    semesters: semesterList([
      {
        name: "Wintersemester 2026/27",
        count: 5,
        range: "5. Okt. bis 12. Feb. 2027",
        active: true,
        courses: [
          {
            key: "CRS-9",
            title: "Algorithmen und Komplexität",
            next: "Do 18:00",
            assignments: { done: "2/6", due: "0T" },
            exams: { done: "1/2", next: "8. Feb. 2027" },
            sequel: "Datenstrukturen",
            cover: ["#22d3ee", "#5eead4"],
          },
          {
            key: "CRS-10",
            title: "Betriebssysteme",
            next: "Do 10:00",
            assignments: { done: "2/3", due: "16. Dez." },
            exams: { done: "0/1", next: "11. Feb. 2027" },
            sequel: "Rechnerarchitektur",
            cover: ["#ddd6fe", "#7dd3fc"],
          },
          {
            key: "CRS-11",
            title: "Datenbanken",
            next: "Do 14:00",
            assignments: { done: "1/3", due: "6T" },
            exams: { done: "0/1", next: "15. Feb. 2027" },
            cover: ["#22d3ee", "#7dd3fc"],
          },
          {
            key: "CRS-12",
            title: "Statistik für Informatik",
            next: "Fr 10:00",
            assignments: { done: "1/3", due: "1T" },
            exams: { done: "0/1", next: "20. Feb. 2027" },
            sequel: "Grundlagen der Wahrscheinlichkeit",
            cover: ["#bef264", "#fde047"],
          },
          {
            key: "CRS-13",
            title: "Wissenschaftliches Schreiben auf Englisch",
            next: "Mi 16:00",
            assignments: { done: "2/3", due: "19. Dez." },
            exams: { done: "0/1", next: "31. Jan. 2027" },
            cover: ["#a7f3d0", "#6ee7b7"],
          },
        ],
      },
      { name: "Sommersemester 2026", count: 4, range: "13. Apr. bis 24. Jul.", courses: [] },
      { name: "Wintersemester 2025/26", count: 4, range: "6. Okt. 2025 bis 13. Feb.", courses: [] },
    ]),
  },
  notePage: {
    key: "NOT-16",
    title: "Spickzettel Sortieralgorithmen",
    intro: [
      "Alles, was ich über Vergleichssortierungen für die ",
      "Algorithmen",
      " Prüfung wissen muss.",
    ],
    table: {
      head: ["Algorithmus", "Best", "Mittel", "Schlecht", "Stabil"],
      rows: [
        ["Insertion Sort", "O(n)", "O(n^2)", "O(n^2)", "ja"],
        ["Merge Sort", "O(n log n)", "O(n log n)", "O(n log n)", "ja"],
        ["Quicksort", "O(n log n)", "O(n log n)", "O(n^2)", "nein"],
        ["Heap Sort", "O(n log n)", "O(n log n)", "O(n log n)", "nein"],
      ],
    },
    heading: "Merge Sort in Rust",
    codeTitle: "Ohne Titel",
    callout:
      "Eine untere Schranke von n log n gilt für jede Vergleichssortierung. Counting Sort umgeht sie, weil es nie vergleicht.",
    details: {
      labels: "Labels",
      label: "Prüfungsvorbereitung",
      attachments: "Anhänge",
      attach: "Datei oder Lesezeichen anhängen...",
      mentioned: "Erwähnt",
      file: "Datei",
      fileName: "growth-comparison.png",
      mentionedIn: "Erwähnt in",
      nothing: "Bisher verweist nichts hierauf.",
      relationships: "Verknüpfungen",
      link: "Verknüpfen...",
      course: "Kurs",
      courseName: "Algorithmen...",
      courseRelation: "Notizen zum Kurs",
    },
  },
  dashboard: {
    assignments: {
      title: "Abgaben",
      tabs: [
        { label: "Für heute", count: 0 },
        { label: "Heute fällig", count: 1 },
        { label: "Nächste 7 Tage", count: 4 },
      ],
      empty: "Hier ist nichts. Genieß die Ruhe.",
    },
    tasks: {
      title: "Aufgaben",
      tabs: [
        { label: "Heute", count: 3 },
        { label: "In Arbeit", count: 6 },
        { label: "Demnächst", count: 15 },
        { label: "Ohne Datum", count: 2 },
      ],
      rows: dashboardTasks([
        {
          key: "TSK-9",
          title: "Die 18 fälligen Karteikarten wiederholen",
          status: "todo",
          space: "Studium",
          tone: "indigo",
          due: "Heute",
        },
        {
          key: "TSK-42",
          title: "Den Rückgabewagen einräumen",
          status: "todo",
          space: "Bibliotheksjob",
          tone: "orange",
          due: "Heute",
        },
        {
          key: "TSK-57",
          title: "Lebensmittel einkaufen",
          status: "backlog",
          space: "Zuhause",
          tone: "green",
          due: "Heute",
        },
      ]),
    },
    decks: {
      title: "Stapel",
      tab: { label: "Heute lernen", count: 5 },
      newLabel: "neu",
      learning: "lernen",
      due: "fällig",
      cards: [
        {
          count: 5,
          title: "Akademische Wendungen",
          exam: "Essay Portfolio Abgabe in 60 Tagen",
          fresh: 5,
          play: 5,
        },
        {
          count: 12,
          title: "Komplexität und Sortieren",
          exam: "Algorithmen Klausur in 68 Tagen",
          fresh: 3,
          play: 3,
        },
        {
          count: 9,
          title: "Konzepte der Betriebssysteme",
          exam: "Betriebssysteme Klausur in 71 Tagen",
          fresh: 2,
          play: 2,
        },
        {
          count: 8,
          title: "SQL und Normalisierung",
          exam: "Datenbanken Klausur in 75 Tagen",
          fresh: 2,
          play: 2,
        },
      ],
    },
    jots: {
      title: "Jots",
      tab: { label: "Zu verfeinern", count: 25 },
      more: "21 weitere zeigen",
      rows: [
        { key: "JOT-1", title: "Prof. Voss fragen: Ist Floyd Warshall prüfungsrelevant?" },
        { key: "JOT-2", title: "Tutoriums Tipp: Immer zuerst den Rekursionsbaum zeichnen" },
        { key: "JOT-3", title: "BS Labor 3 Idee: zweistufige Seitentabelle, 4 KB Seiten" },
        { key: "JOT-4", title: "Laptop Ladegerät ins Labor mitnehmen" },
      ],
    },
    day: {
      weekday: "Mittwoch",
      date: 2,
      events: [
        {
          start: 12.5,
          end: 14,
          title: "Algorithmen Tutorium",
          course: "Algorithmen und Komplexität",
          time: "12:30 bis 14:00",
          place: "Seminarraum 5",
        },
        {
          start: 16,
          end: 17.5,
          title: "Englischkurs",
          course: "Wissenschaftliches Schreiben auf Englisch",
          time: "16:00 bis 17:30",
          place: "Seminarraum 2",
        },
      ],
    },
  },
  phone: {
    today: "Mittwoch, 2. Dezember",
    glance: "Auf einen Blick",
    todayTitle: "Heute",
    comingUp: "Demnächst",
    tiles: [
      { label: "Aufgaben", count: 3, detail: "Heute fällig" },
      { label: "Abgaben", count: 6, detail: "In zwei Wochen fällig" },
      { label: "Karten", count: 20, detail: "Heute zu lernen" },
      { label: "Jots", count: 25, detail: "Zu verfeinern" },
    ],
    session: "Termin",
    deadlines: [
      { title: "Übungsblatt 7: kürzeste Wege", detail: "Abgabe, heute fällig" },
      { title: "Algorithmen Klausur", detail: "Prüfung, 8. Feb. 2027" },
    ],
  },
  moodle: {
    welcome: "Willkommen zurück, Maya",
    site: "Campus Moodle",
    count: "4 Kurse",
    now: "Aktuell",
    started: "Gestartet",
    done: "erledigt",
    courses: [
      { short: "ALG-26", full: "Algorithmen und Komplexität", started: "5. Okt.", progress: 62 },
      { short: "BS-26", full: "Betriebssysteme", started: "5. Okt.", progress: 45 },
      { short: "DB-26", full: "Datenbanken", started: "6. Okt.", progress: 30 },
      {
        short: "ENG-26",
        full: "Wissenschaftliches Schreiben auf Englisch",
        started: "7. Okt.",
        progress: 70,
      },
    ],
  },
  palette: {
    note: { type: "note", key: "NOT-16", title: "Spickzettel Sortieralgorithmen" },
    entities: [
      { type: "note", key: "NOT-16", title: "Spickzettel Sortieralgorithmen" },
      { type: "task", key: "TSK-2", title: "Dijkstra mit einem Binärheap implementieren" },
      {
        type: "jot",
        key: "JOT-21",
        title: "Dijkstra: warum der Heap veraltete Einträge hält, beim Entnehmen überspringen",
      },
      { type: "assignment", key: "ASG-14", title: "Übungsblatt 7: kürzeste Wege" },
      { type: "file", key: "FIL-4", title: "Algorithmen Vorlesung 08 Graphen und BFS.pdf" },
    ],
  },
};

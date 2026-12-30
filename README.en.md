<!-- prettier-ignore -->
<div align="center">

<img src="./icons/icon128.png" alt="" align="center" height="96" />

# NTHU Course Selection Assistant

*Search every NTHU course, see prerequisites and check past grades, right on the course selection page*

**[Install → Chrome Web Store](https://chromewebstore.google.com/detail/amljcdhkpahlpbfniijlgknmdecajoel?hl=en)**

[![Version](https://img.shields.io/chrome-web-store/v/amljcdhkpahlpbfniijlgknmdecajoel?style=flat-square&color=3d32a0&label=Store%20version)](https://chromewebstore.google.com/detail/amljcdhkpahlpbfniijlgknmdecajoel?hl=en)
[![Users](https://img.shields.io/chrome-web-store/users/amljcdhkpahlpbfniijlgknmdecajoel?style=flat-square&color=3d32a0&label=Users)](https://chromewebstore.google.com/detail/amljcdhkpahlpbfniijlgknmdecajoel?hl=en)
[![Rating](https://img.shields.io/chrome-web-store/rating/amljcdhkpahlpbfniijlgknmdecajoel?style=flat-square&color=ffc83d&label=Rating)](https://chromewebstore.google.com/detail/amljcdhkpahlpbfniijlgknmdecajoel/reviews?hl=en)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285f4?style=flat-square&logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![JavaScript](https://img.shields.io/badge/JavaScript-no_build_step-f7df1e?style=flat-square&logo=javascript&logoColor=black)](#development)
[![License](https://img.shields.io/badge/License-GPL--3.0-3d32a0?style=flat-square)](LICENSE)
[![Support](https://img.shields.io/badge/Support-ko--fi-ff5e5b?style=flat-square&logo=kofi&logoColor=white)](https://kuanhsun.pages.dev/support?lang=en)

[Screenshots](#screenshots) • [Features](#features) • [How it works](#how-it-works) • [Getting started](#getting-started) • [Using it](#using-it) • [FAQ](#faq)

[繁體中文](README.md) · English

</div>

This extension adds course search, filters and course information to the National Tsing Hua
University course selection system. Mark your free periods to list every course offered at those
times, and read prerequisites and live counts in the course list instead of switching between
websites.

It **does not enroll you in anything**. You still press the add button yourself.

> [!TIP]
> Course and syllabus search download public data first and **run on your computer**. What you type
> is not sent anywhere.

---

## Screenshots

<!-- prettier-ignore -->
<div align="center">
  <img src="docs/screenshots/demo-en.gif" alt="Mark free periods, search inside syllabi, then jump to the course" width="800" />
</div>

Mark your free periods → type a keyword and include syllabus text → press **Go to course** to land
on that course in its department's list.

| <img src="docs/screenshots/list-en.png" width="400"/> | <img src="docs/screenshots/filter-en.png" width="400"/> |
|:-:|:-:|
| Prerequisites and live counts | Filter by time, without conflicts |
| <img src="docs/screenshots/ai-en.png" width="400"/> | <img src="docs/screenshots/popup-en.png" width="280"/> |
| AI syllabus summary | Your timetable from the toolbar |

> The student shown is fictional, instructor names are masked, live counts are simulated, and the AI
> summary is a sample written from a real syllabus. The download time of the first syllabus search
> is trimmed out of the animation.

---

## Features

**Finding courses**

- **Course finder** — combine time, title, instructor, course number and department in any way; results update as you change them
- **Syllabus search** — find courses whose syllabus mentions "group project", for example, with the matching text shown in the results
- **Go to course** — switches to the right department, scrolls to the course and highlights it

**Shown in the course list**

- **Prerequisites** — written out above the course limits, no extra click needed
- **Labels** — cancelled courses and courses with no extra selection
- **Live counts** — students enrolled and students waiting for the lottery

**Filters**

- **Hide conflicts** — with optional exceptions for GE/PE and X-Class courses
- **More filters** — time, no 8 a.m. classes, course number, title, instructor, campus and GE category
- **They stay put** — time, campus and other filters survive switching departments; course number, title and instructor are cleared
- **Searchable department menu** — type a Chinese name, an English name or a department code

**Course information**

- **Past grades** — average and standard deviation by semester
- **Past offerings** — every semester since Fall 2019 in which the course was offered, and who taught it
- **Reviews** — search Dcard, NTHU MODS, Opass or Google
- **AI syllabus summary** — grading, assignments, exams, textbooks and AI policy at a glance, for PDF syllabi too (needs your own Gemini API key)
- **PDF syllabus preview** — read it right on the syllabus page, without opening the file
- **Instructor email** — shown directly on the syllabus page

**Timetable and saved courses**

- **Saved courses** — keep the ones you are considering, then add them straight from the list
- **Courses by priority (experimental)** — drag GE and PE courses into order or pick a number for each, then add them all at once or one at a time. Syllabi open from the same list. During the 1st Selection you can also change the order, and it drops and re-adds them after you confirm; in any other stage it never drops a course and only adds new ones. **It is not stable yet: use it only during the 1st Selection, and check your enrolled list afterwards**
- **Timetable** — save it once and open it from the toolbar without logging in
- **English and Chinese** — follows your browser language, or choose one yourself
- **Update notes** — after an update, the panel lists new features and fixes until you press **Got it**; select the version number to see them again

---

## How it works

The university's own system can also look up courses by time. It does that by joining the periods you
clicked, in order, into a string such as `W3W4` and matching on it, which brings some limits. This
extension loads the full course list into your browser and matches it there:

| | Built-in time search | Course finder |
|---|---|---|
| Click order | clicking W4 before W3 finds nothing | does not matter |
| Periods that are not adjacent | finds nothing | can be combined |
| Wrong period clicked | cannot be undone | click again to clear it |
| Each search | 3–4 seconds | updates immediately |
| Your current course list | replaced by the results | left as it was |

The data comes from several places and ends up on the same page:

```
NTHU open data ─────────────► times, instructors, prerequisites, cancellations
Curriculum course search ───► full syllabus text, past offerings
Academic Information System ► live counts, past grades (uses your existing login)
         │
         ▼
   matched in your browser ─► written back to the course selection page
         │
         ▼
   only when you ask for it ► one course's syllabus goes to Gemini
```

Each source is independent. If one is unreachable, only the features that need it stop working. The
course selection page and everything else carry on as usual.

---

## Getting started

Install it from the
[Chrome Web Store](https://chromewebstore.google.com/detail/amljcdhkpahlpbfniijlgknmdecajoel?hl=en),
then open the course selection system as you normally would. The **NTHU COURSE ASSISTANT** panel
appears on the page. It works in both the enrollment system and the pre-selection system.

<details>
<summary><b>Load it manually</b></summary>

```bash
git clone https://github.com/ChiuKuanHsun/NTHUCouresAssistant.git
```

1. Open `chrome://extensions` and turn on **Developer mode**
2. Click **Load unpacked** and choose the folder you just cloned
3. Reload the course selection page

If you have the store version installed, turn it off first, or the panel will appear twice.

</details>

### Turning on the AI summary

This is optional. Everything else works without it.

1. Create an API key in [Google AI Studio](https://aistudio.google.com/apikey); it is free to create
2. Paste it into **Preferences** on the course selection page

The default model is `gemini-3.5-flash-lite`, and you can change it in the same place. Summaries are
kept on your computer for 30 days, so reopening a course does not use your quota again.

---

## Using it

| Action | What happens |
|---|---|
| Click the **magnifying glass** at the bottom right | Opens the course finder |
| **Click or drag** over the time grid | Selects periods; start from a selected one to clear instead |
| **Go to course** in the results | Switches department and scrolls to the course |
| The **three small icons** by a course title | AI summary, past grades, review search |
| The **bookmark** on each row | Adds the course to your saved list |
| **By priority** in the saved list | Drag or pick a number to set priorities, then press **Add all**, or **Add** on a single course (enrollment system only) |
| **Refresh counts** on the panel | Gets the current numbers for every course in the department |
| **Save timetable** on the panel | Makes your timetable available from the toolbar icon |

The time filter has three modes:

- **Any** — shows a course if any of its periods is selected
- **Exact** — shows a course only if its periods are exactly the ones you selected
- **Within** — shows a course only if all of its periods are selected, which suits marking free time

Settings you always want, such as hiding conflicts or leaving out the Nanda campus, can be made the
default in **Preferences**.

---

## FAQ

**Will it enroll me automatically?**
No. You press the button to add or drop, and nothing is sent on a schedule or by itself. **Add all** for courses by priority also runs only when you press it, and any course that has to be dropped and re-added is listed for you to confirm first. This works only while the university page says 1st Selection; if the stage can't be read, nothing is dropped.

**Can it see my account or password?**
No. It runs on the page after you have logged in, does not handle the login, and has no server of its
own. See [Privacy](#privacy).

**Why is a course missing from the course finder?**
Cancelled courses are left out, and so are courses that are not in the university's open data, such
as those of the Chinese Language Center. Courses with no class time listed do not appear when you
search by time.

**Why does the first syllabus search take a moment?**
It downloads the syllabi for the semester first, about 4 MB. Later searches skip that.

**Why does searching for "AI" return so many unrelated courses?**
The university's syllabus template has an "AI usage rules" section, so nearly every syllabus contains
the word. Try "artificial intelligence" or 人工智慧.

**A prerequisite looks different from the university's page.**
Go by the Academic Information System, and please
[report](https://github.com/ChiuKuanHsun/NTHUCouresAssistant/issues) which course it was.

**Why is some text still in Chinese?**
Some course titles and course limits have no official English version, so the original is shown.

---

## Privacy

- Your account, password and personal data are not collected, and the developer receives no usage data
- Saved courses, AI summaries and your API key stay on your computer
- Your timetable and preferences are stored in your own Google account through Chrome sync
- A syllabus is sent to Google Gemini only when you use the AI summary, with your own API key
- The extension asks only for the `storage` permission and access to three sites: the course selection system, a demo page and the Gemini API

---

## Data sources

| Source | Used for |
|---|---|
| NTHU open data (`open_course_data.json`) | All courses, prerequisites, cancellations and extra selection |
| [Division of Curriculum course search](https://curricul.site.nthu.edu.tw/p/404-1208-318709.php) | Syllabus text and offerings since Fall 2019 |
| NTHU Academic Information System | Live counts, past grades and syllabi |
| [Google Gemini API](https://ai.google.dev/) | AI syllabus summary |

---

## Development

Plain JavaScript, with no framework and no build step. After a change, reload the extension in
`chrome://extensions` and refresh the course selection page.

| File | Contents |
|---|---|
| `scripts/content.js` | Entry point; connects the modules to the page |
| `scripts/courseFinder.js` | Course finder |
| `scripts/filter.js`, `filterState.js` | Filtering, and restoring filters after a department change |
| `scripts/openData.js`, `courseArchive.js` | Open data and the curriculum course search |
| `scripts/parser.js` | Page HTML, time codes and live counts |
| `scripts/gradeStats.js` | Past grades |
| `scripts/syllabusAI.js`, `background.js` | AI summary and Gemini requests |
| `scripts/ui.js`, `modal.js` | Panel, buttons and dialogs |
| `scripts/i18n.js`, `locales/en.js` | English and Chinese interface |
| `scripts/releaseNotes.js` | Update notes; add an entry for each release |
| `popup/` | Toolbar timetable and settings |
| `store/` | Store listing text and images, not part of the extension package |

Issues and pull requests are welcome. Two things worth knowing first:

- **Wrap interface text in `t()`.** Write the Chinese text in the code and add the English to
  `scripts/locales/en.js`, using the Chinese text as the key. Anything untranslated falls back to
  Chinese instead of going blank.
- **The university's HTML can change at any time.** If parsing fails, the original page must keep
  working so nobody is stopped from choosing courses.

When you report a problem, include the department, the course number and whether you were in the
enrollment or the pre-selection system. Cover your student ID and name in screenshots, and do not
paste the page's URL, because it contains your login token.

---

## Disclaimer

This is a personal project and not an official NTHU product. Course information, prerequisites and
enrollment results are subject to the Academic Information System.

---

## License

[GPL-3.0](LICENSE) · Copyright © 2025–2026 KuanHsun

The gear icon in the toolbar popup is from [Lucide](https://lucide.dev), under the ISC License.

---

## Support

NTHU Course Selection Assistant is free and open source, with no ads. If it saved you some time, you
can buy me a coffee.

<!-- prettier-ignore -->
<div align="center">
  <a href="https://kuanhsun.pages.dev/support?lang=en" title="Go to the support page">
    <img src="docs/support.jpg" alt="Support KuanHsun" width="520" />
  </a>
</div>

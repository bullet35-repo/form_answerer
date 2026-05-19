# Google Form Auto-Answerer

A Node.js automation tool that fills and submits Google Forms automatically. Built for survey research, it handles all common Google Form question types — Likert scale radio buttons, checkboxes, dropdowns, linear scales, date pickers, time pickers, and text fields. Supports multiple submissions with randomized human-like behavior.

Random respondent profiles (name, email, position) are generated using the [randomuser.me](https://randomuser.me) API on every run, so each submission looks like a unique person.

---

## Features

- Fills **radio button** and **checkbox** Likert scale questions
- Fills **dropdown** menus (both native `<select>` and Google's custom listbox)
- Fills **linear scale** questions (1–5, 1–10 rows)
- Fills **date** and **time** picker questions with random realistic values
- Auto-fills **name**, **email**, and **position/role** text fields
- Fetches **real random identities** from randomuser.me (no hardcoded fake names)
- Supports **multiple submissions** in one command
- Random **human-like delay** between submissions to avoid bot detection
- Works with **multi-page** Google Forms (auto-clicks Next)
- Optional `--noname` flag to leave the name field blank (since it's optional in most forms)
- 5 answer modes: `agree`, `strongagree`, `neutral`, `random`, `custom`

---

## Requirements

- [Node.js](https://nodejs.org) v14 or higher
- Internet connection (for randomuser.me API and Puppeteer browser)

---

## Setup

Clone the repo and install dependencies:

```bash
git clone https://github.com/YOUR_USERNAME/ai_formanswerer.git
cd ai_formanswerer
npm install
```

---

## Usage

```bash
node formAnswerer.js "<google-form-url>" [mode] [times] [--noname]
```

### Arguments

| Argument   | Required | Description |
|------------|----------|-------------|
| `url`      | Yes      | The full Google Form URL |
| `mode`     | No       | How to answer Likert questions (default: `agree`) |
| `times`    | No       | Number of submissions (default: `1`) |
| `--noname` | No       | Skip filling the name field |

### Modes

| Mode          | What it selects                                        |
|---------------|--------------------------------------------------------|
| `agree`       | **Agree** on every question                            |
| `strongagree` | **Strongly Agree** on every question                   |
| `neutral`     | **Neutral** on every question                          |
| `random`      | Random answer per question, weighted toward positive   |
| `custom`      | Uses the `CUSTOM_ANSWERS` map defined in the script    |

### Examples

```bash
# Single submission, all "Agree"
node formAnswerer.js "https://docs.google.com/forms/d/e/YOUR_FORM_ID/viewform" agree

# 10 submissions with random answers
node formAnswerer.js "https://docs.google.com/forms/d/e/YOUR_FORM_ID/viewform" random 10

# 20 submissions, all "Strongly Agree", skip name field
node formAnswerer.js "https://docs.google.com/forms/d/e/YOUR_FORM_ID/viewform" strongagree 20 --noname

# Use custom per-question answers
node formAnswerer.js "https://docs.google.com/forms/d/e/YOUR_FORM_ID/viewform" custom 1
```

---

## Configuration

All config is at the top of `formAnswerer.js`.

### Answer delay (looks more human)

```js
const BETWEEN_RUNS_MIN_SEC = 5;   // minimum seconds between submissions
const BETWEEN_RUNS_MAX_SEC = 15;  // maximum seconds between submissions
```

### Show or hide the browser window

```js
const HEADLESS = false; // false = visible browser, true = runs silently
```

### Custom answers per question

Used when mode is `custom`. Map each question number to a Likert value:

```js
const CUSTOM_ANSWERS = {
  1:  LIKERT.AGREE,
  2:  LIKERT.STRONGLY_AGREE,
  3:  LIKERT.NEUTRAL,
  // ...up to question 15
};
```

### Likert scale values

```
0 = Strongly Disagree
1 = Disagree
2 = Neutral
3 = Agree
4 = Strongly Agree
```

---

## How It Works

1. Opens the Google Form in a Puppeteer-controlled browser
2. Fetches a random person (name + email) from the randomuser.me API
3. Fills in text fields (name, email, position) by detecting the question label
4. Detects each Likert question and clicks the correct radio button or checkbox
5. Clicks Submit and waits a random delay before the next run

---

## Disclaimer

This tool is intended for **personal research and testing purposes only**. Do not use it to manipulate real surveys, academic research, or any form that requires honest responses. The author is not responsible for any misuse.

---

## License

MIT

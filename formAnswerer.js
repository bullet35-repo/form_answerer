/**
 * Google Form Auto-Answerer
 * Fills text fields (name, email, position) AND Likert scale radio buttons.
 *
 * Usage:
 *   node formAnswerer.js <google-form-url> [mode] [times]
 *
 * Modes:
 *   agree       → always picks "Agree"          (4th option, index 3)
 *   strongagree → always picks "Strongly Agree" (5th option, index 4)
 *   neutral     → always picks "Neutral"         (3rd option, index 2)
 *   random      → picks a random option per question (weighted toward positive)
 *   custom      → uses the CUSTOM_ANSWERS array below
 *
 * times: how many times to submit the form (default: 1)
 *
 * Examples:
 *   node formAnswerer.js "https://docs.google.com/forms/d/e/xxx/viewform" agree 1
 *   node formAnswerer.js "https://docs.google.com/forms/d/e/xxx/viewform" random 5
 */

const puppeteer = require('puppeteer');
const https     = require('https');

// ─── CONFIG ──────────────────────────────────────────────────────────────────

const POSITIONS = [
  'HR Staff', 'HR Officer', 'HR Manager', 'Recruitment Specialist',
  'Payroll Officer', 'Training Coordinator', 'HR Assistant',
  'Compensation Analyst', 'Employee Relations Officer', 'HR Supervisor',
];

function randomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

const EMAIL_DOMAINS = [
  'gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com',
];

// Fetch a real random person from randomuser.me API
function fetchRandomPerson() {
  return new Promise((resolve, reject) => {
    https.get('https://randomuser.me/api/?nat=ph&inc=name', (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json   = JSON.parse(data);
          const person = json.results[0];
          const first  = person.name.first.toLowerCase().replace(/\s/g, '');
          const last   = person.name.last.toLowerCase().replace(/\s/g, '');
          const num    = Math.floor(Math.random() * 900) + 10;
          const domain = EMAIL_DOMAINS[Math.floor(Math.random() * EMAIL_DOMAINS.length)];
          resolve({
            name:  `${person.name.first} ${person.name.last}`,
            email: `${first}.${last}${num}@${domain}`,
          });
        } catch (e) {
          reject(e);
        }
      });
    }).on('error', reject);
  });
}

async function generateRandomProfile() {
  try {
    const person   = await fetchRandomPerson();
    return {
      name:     person.name,
      email:    person.email,
      position: randomItem(POSITIONS),
    };
  } catch {
    // Fallback if API is unreachable
    console.warn('  ⚠️  randomuser.me unreachable, using fallback name.');
    const fallbackNames = ['Alex Rivera','Sam Torres','Jordan Cruz','Casey Reyes','Morgan Santos'];
    const fallbackEmails = ['alex.r@gmail.com','sam.t@yahoo.com','jordan.c@outlook.com','casey.r@gmail.com','morgan.s@hotmail.com'];
    const i = Math.floor(Math.random() * fallbackNames.length);
    return {
      name:     fallbackNames[i],
      email:    fallbackEmails[i],
      position: randomItem(POSITIONS),
    };
  }
}

// ── Text field config — keywords only, values are generated per run ────────
const TEXT_FIELD_KEYWORDS = {
  name:     ['name'],
  email:    ['email', 'e-mail'],
  position: ['position', 'role', 'job'],
};

// Likert scale positions (0-indexed):
// 0 = Strongly Disagree
// 1 = Disagree
// 2 = Neutral
// 3 = Agree
// 4 = Strongly Agree
const LIKERT = {
  STRONGLY_DISAGREE: 0,
  DISAGREE: 1,
  NEUTRAL: 2,
  AGREE: 3,
  STRONGLY_AGREE: 4,
};

// Used only when mode = "custom"
// Map question number (1-based) to a LIKERT value above.
const CUSTOM_ANSWERS = {
  1:  LIKERT.AGREE,
  2:  LIKERT.STRONGLY_AGREE,
  3:  LIKERT.AGREE,
  4:  LIKERT.AGREE,
  5:  LIKERT.STRONGLY_AGREE,
  6:  LIKERT.AGREE,
  7:  LIKERT.AGREE,
  8:  LIKERT.STRONGLY_AGREE,
  9:  LIKERT.STRONGLY_AGREE,
  10: LIKERT.AGREE,
  11: LIKERT.AGREE,
  12: LIKERT.AGREE,
  13: LIKERT.AGREE,
  14: LIKERT.STRONGLY_AGREE,
  15: LIKERT.NEUTRAL,
};

// Delay between actions (ms) — increase if form loads slowly
const DELAY_MS = 800;

// Show browser window? Set to false for headless (invisible) mode
const HEADLESS = false;

// ── Delay between submissions (anti-bot) ──────────────────────────────────
// Random wait between MIN and MAX seconds before each new submission.
// Mimics human behaviour and avoids triggering rate limits.
const BETWEEN_RUNS_MIN_SEC = 5;   // minimum seconds to wait
const BETWEEN_RUNS_MAX_SEC = 15;  // maximum seconds to wait

// ─── HELPERS ─────────────────────────────────────────────────────────────────

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────

async function fillForm(url, mode, runNumber, skipName) {
  // Fetch a real random person from randomuser.me
  const profile = await generateRandomProfile();
  if (skipName) delete profile.name;

  const nameDisplay = skipName ? '(skipped)' : `"${profile.name}"`;
  console.log(`\n[Run ${runNumber}] Profile → Name: ${nameDisplay} | Email: "${profile.email}" | Position: "${profile.position}"`);
  console.log(`[Run ${runNumber}] Opening form in ${HEADLESS ? 'headless' : 'visible'} mode...`);

  const browser = await puppeteer.launch({
    headless: HEADLESS,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  try {
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
    await sleep(DELAY_MS);

    // ── Handle multi-page forms (loop until submit button found) ──────────────
    let pageNum = 1;
    let questionCounter = 0;

    while (true) {
      console.log(`  [Page ${pageNum}] Scanning for text fields and Likert scale questions...`);

      // ── Fill text / short-answer fields (name, email, position, age, etc.) ──
      const filledText = await page.evaluate((keywords, profile) => {
        const results = [];

        // ── Smart fallback: guess a value based on the question label ────────
        function smartFallback(label) {
          // Age
          if (/\bage\b|how old|years old/i.test(label))
            return String(Math.floor(Math.random() * 22) + 22); // 22–43

          // Number / quantity
          if (/number|count|how many|quantity|total/i.test(label))
            return String(Math.floor(Math.random() * 10) + 1);

          // Years of experience
          if (/experience|years? (of|in|working)|tenure/i.test(label))
            return String(Math.floor(Math.random() * 10) + 1);

          // Department
          if (/department|dept|division|unit/i.test(label))
            return ['Human Resources', 'Finance', 'Operations', 'IT', 'Administration'][
              Math.floor(Math.random() * 5)
            ];

          // Organization / company
          if (/company|organization|institution|employer|workplace/i.test(label))
            return ['ABC Corporation', 'XYZ Inc.', 'Global Solutions', 'Metro Services'][
              Math.floor(Math.random() * 4)
            ];

          // Address / location
          if (/address|city|municipality|province|location|place/i.test(label))
            return ['Manila', 'Quezon City', 'Cebu City', 'Davao City', 'Makati'][
              Math.floor(Math.random() * 5)
            ];

          // Phone / contact
          if (/phone|mobile|contact|number|tel/i.test(label))
            return '09' + String(Math.floor(Math.random() * 900000000) + 100000000);

          // Comment / feedback / suggestion / opinion
          if (/comment|feedback|suggestion|opinion|describe|explain|reason|other/i.test(label))
            return 'The system has been very helpful in improving our workflow and overall efficiency.';

          // Generic short text fallback
          return 'N/A';
        }

        const inputs = Array.from(document.querySelectorAll('input[type="text"], input[type="email"], input[type="number"], textarea'));

        inputs.forEach(input => {
          // Walk up to find the question label
          let labelText = '';
          let el = input;
          for (let i = 0; i < 6; i++) {
            el = el.parentElement;
            if (!el) break;
            const heading = el.querySelector('[role="heading"], .freebirdFormviewerComponentsQuestionBaseTitle');
            if (heading) { labelText = heading.innerText; break; }
          }

          // Skip if already filled
          if (input.value && input.value.trim() !== '') return;

          const labelLower = labelText.toLowerCase();

          // Try known keyword matches first (name, email, position)
          let valueToType = null;
          let matchedKey  = 'auto';
          for (const [fieldKey, kws] of Object.entries(keywords)) {
            if (kws.some(kw => labelLower.includes(kw))) {
              valueToType = profile[fieldKey];
              matchedKey  = fieldKey;
              break;
            }
          }

          // If no keyword matched, use smart fallback
          if (!valueToType) {
            valueToType = smartFallback(labelText);
            matchedKey  = 'auto';
          }

          // Skip name field if profile.name was deleted (--noname flag)
          if (matchedKey === 'name' && !profile.name) return;
          if (!valueToType) return;

          input.focus();
          const nativeSetter =
            Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,  'value') ||
            Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value');
          if (nativeSetter && nativeSetter.set) {
            nativeSetter.set.call(input, valueToType);
          } else {
            input.value = valueToType;
          }
          input.dispatchEvent(new Event('input',  { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          results.push({ field: matchedKey, label: labelText.trim() || '(unlabeled)', value: valueToType });
        });

        return results;
      }, TEXT_FIELD_KEYWORDS, profile);

      filledText.forEach(f => {
        console.log(`  TextField [${f.field}]: typed "${f.value}" into "${f.label || '(unlabeled)'}"`);
      });

      await sleep(DELAY_MS / 2);

      // ── Fill ALL question types ────────────────────────────────────────────
      const answered = await page.evaluate((mode, customAnswers, questionOffset) => {
        const results = [];

        // ── Helper: pick an index based on mode ───────────────────────────
        function pickIdx(mode, qIndex, optionCount) {
          let idx;
          if (mode === 'strongagree')      idx = 4;
          else if (mode === 'neutral')     idx = 2;
          else if (mode === 'custom')      idx = customAnswers[qIndex + 1] ?? 3;
          else if (mode === 'random') {
            const weights = [5, 10, 15, 40, 30];
            const total   = weights.reduce((a, b) => a + b, 0);
            let r = Math.random() * total;
            for (let i = 0; i < weights.length; i++) {
              r -= weights[i];
              if (r <= 0) { idx = i; break; }
            }
            if (idx === undefined) idx = 3;
          } else {
            idx = 3; // agree
          }
          return Math.min(idx, optionCount - 1);
        }

        // ── Collect question containers ───────────────────────────────────
        const containers = Array.from(document.querySelectorAll(
          '[role="listitem"], .freebirdFormviewerViewItemsItemItem'
        ));

        const questionBlocks = containers.filter(c => {
          const hasAny = c.querySelector(
            '[role="radio"], [role="checkbox"], select, [role="listbox"], ' +
            '.freebirdFormviewerComponentsQuestionScaleLabel, ' +
            'input[type="date"], input[type="time"]'
          ) !== null;
          const parentHasAny = c.parentElement &&
            c.parentElement.closest('[role="listitem"], .freebirdFormviewerViewItemsItemItem') &&
            c.parentElement.closest('[role="listitem"], .freebirdFormviewerViewItemsItemItem')
              .querySelector(
                '[role="radio"], [role="checkbox"], select, [role="listbox"], ' +
                '.freebirdFormviewerComponentsQuestionScaleLabel, ' +
                'input[type="date"], input[type="time"]'
              ) !== null;
          return hasAny && !parentHasAny;
        });

        questionBlocks.forEach((block, blockIdx) => {
          const qIndex = questionOffset + blockIdx;

          // ── 1. RADIO buttons (circles) ──────────────────────────────────
          const radios = Array.from(block.querySelectorAll('[role="radio"]'));
          if (radios.length > 0) {
            const idx    = pickIdx(mode, qIndex, radios.length);
            const target = radios[idx];
            if (target) {
              target.click();
              const label = target.getAttribute('aria-label') ||
                            target.closest('[data-value]')?.getAttribute('data-value') ||
                            `Option ${idx + 1}`;
              results.push({ question: qIndex + 1, type: 'radio', selected: label, index: idx });
            }
            return;
          }

          // ── 2. CHECKBOX (squares) ───────────────────────────────────────
          const checkboxes = Array.from(block.querySelectorAll('[role="checkbox"]'));
          if (checkboxes.length > 0) {
            const idx    = pickIdx(mode, qIndex, checkboxes.length);
            const target = checkboxes[idx];
            if (target) {
              const isChecked = target.getAttribute('aria-checked') === 'true';
              if (!isChecked) target.click();
              const label = target.getAttribute('aria-label') ||
                            target.closest('[data-value]')?.getAttribute('data-value') ||
                            `Option ${idx + 1}`;
              results.push({ question: qIndex + 1, type: 'checkbox', selected: label, index: idx });
            }
            return;
          }

          // ── 3. DROPDOWN (select or Google's custom listbox) ─────────────
          // Native <select>
          const select = block.querySelector('select');
          if (select) {
            const options = Array.from(select.options).filter(o => o.value !== '');
            if (options.length > 0) {
              const idx = pickIdx(mode, qIndex, options.length);
              select.value = options[idx].value;
              select.dispatchEvent(new Event('change', { bubbles: true }));
              results.push({ question: qIndex + 1, type: 'dropdown', selected: options[idx].text, index: idx });
            }
            return;
          }
          // Google Forms custom listbox (div-based dropdown)
          const listbox = block.querySelector('[role="listbox"]');
          if (listbox) {
            listbox.click(); // open the dropdown
            // options appear after click — handled in a separate pass below
            results.push({ question: qIndex + 1, type: 'dropdown-custom', selected: '(pending)', index: -1 });
            return;
          }

          // ── 4. LINEAR SCALE (1–5 or 1–10 row of radio-like spans) ───────
          // Google Forms linear scale uses [role="radio"] inside a scale container
          // but they may also appear as plain clickable cells with data-value
          const scaleCells = Array.from(block.querySelectorAll(
            '.freebirdFormviewerComponentsQuestionScaleCell, [data-value]'
          )).filter(el => el.closest('[role="group"]') || el.getAttribute('data-value'));
          if (scaleCells.length > 0) {
            const idx    = pickIdx(mode, qIndex, scaleCells.length);
            const target = scaleCells[idx];
            if (target) {
              target.click();
              const val = target.getAttribute('data-value') || `${idx + 1}`;
              results.push({ question: qIndex + 1, type: 'linear-scale', selected: val, index: idx });
            }
            return;
          }

          // ── 5. DATE picker ───────────────────────────────────────────────
          const dateInput = block.querySelector('input[type="date"]');
          if (dateInput) {
            // Pick a random recent date (within last 2 years)
            const now      = new Date();
            const daysBack = Math.floor(Math.random() * 730);
            now.setDate(now.getDate() - daysBack);
            const yyyy = now.getFullYear();
            const mm   = String(now.getMonth() + 1).padStart(2, '0');
            const dd   = String(now.getDate()).padStart(2, '0');
            const val  = `${yyyy}-${mm}-${dd}`;
            dateInput.value = val;
            dateInput.dispatchEvent(new Event('input',  { bubbles: true }));
            dateInput.dispatchEvent(new Event('change', { bubbles: true }));
            results.push({ question: qIndex + 1, type: 'date', selected: val, index: 0 });
            return;
          }

          // ── 6. TIME picker ───────────────────────────────────────────────
          const timeInput = block.querySelector('input[type="time"]');
          if (timeInput) {
            const hh  = String(Math.floor(Math.random() * 12) + 8).padStart(2, '0'); // 08–19
            const min = ['00', '15', '30', '45'][Math.floor(Math.random() * 4)];
            const val = `${hh}:${min}`;
            timeInput.value = val;
            timeInput.dispatchEvent(new Event('input',  { bubbles: true }));
            timeInput.dispatchEvent(new Event('change', { bubbles: true }));
            results.push({ question: qIndex + 1, type: 'time', selected: val, index: 0 });
            return;
          }
        });

        return results;
      }, mode, CUSTOM_ANSWERS, questionCounter);

      // ── Handle custom listbox dropdowns (need a second pass after opening) ─
      for (const a of answered.filter(a => a.type === 'dropdown-custom')) {
        await sleep(300);
        const optionEls = await page.$$('[role="option"]');
        if (optionEls.length > 0) {
          // skip index 0 if it's a placeholder "Choose"
          const validOptions = [];
          for (const el of optionEls) {
            const txt = await page.evaluate(e => e.innerText, el);
            if (txt && !/choose|select/i.test(txt)) validOptions.push(el);
          }
          if (validOptions.length > 0) {
            const idx    = Math.floor(Math.random() * validOptions.length);
            const label  = await page.evaluate(e => e.innerText, validOptions[idx]);
            await validOptions[idx].click();
            a.selected = label;
            a.index    = idx;
          }
        }
      }

      questionCounter += answered.length;

      answered.forEach(a => {
        const icons = { radio: '◉', checkbox: '☑', dropdown: '▾', 'dropdown-custom': '▾', 'linear-scale': '▬', date: '📅', time: '🕐' };
        const icon  = icons[a.type] || '?';
        console.log(`  Q${a.question} [${a.type}] ${icon} "${a.selected}"`);
      });

      if (answered.length === 0) {
        console.log('  No answerable questions found on this page.');
      }

      await sleep(DELAY_MS);

      // ── Check for Next / Submit button ────────────────────────────────────
      const submitBtn = await page.$('[aria-label="Submit"], button[type="submit"]');
      const nextBtn   = await page.$('[aria-label="Next"]');

      if (submitBtn) {
        console.log('  Submitting form...');
        await submitBtn.click();
        await sleep(2000);

        // Confirm submission
        const bodyText = await page.evaluate(() => document.body.innerText);
        if (
          bodyText.includes('Your response has been recorded') ||
          bodyText.includes('response has been recorded') ||
          bodyText.includes('submitted') ||
          bodyText.includes('Thank you')
        ) {
          console.log(`  ✅ Form submitted successfully!`);
        } else {
          console.log(`  ⚠️  Submission may have completed (could not confirm message).`);
        }
        break;

      } else if (nextBtn) {
        console.log('  Clicking Next...');
        await nextBtn.click();
        await sleep(DELAY_MS * 2);
        pageNum++;

      } else {
        // Try finding any button with "Submit" or "Next" text
        const buttons = await page.$$('div[role="button"], button');
        let clicked = false;
        for (const btn of buttons) {
          const text = await page.evaluate(el => el.innerText || el.textContent, btn);
          if (/submit/i.test(text)) {
            console.log('  Submitting form (text match)...');
            await btn.click();
            await sleep(2000);
            clicked = true;
            console.log(`  ✅ Form submitted!`);
            break;
          } else if (/next/i.test(text)) {
            console.log('  Clicking Next (text match)...');
            await btn.click();
            await sleep(DELAY_MS * 2);
            clicked = true;
            pageNum++;
            break;
          }
        }
        if (!clicked) {
          console.log('  ⚠️  Could not find Next or Submit button. Stopping.');
          break;
        }
      }
    }

  } catch (err) {
    console.error(`  ❌ Error: ${err.message}`);
  } finally {
    await browser.close();
  }
}

// ─── ENTRY POINT ─────────────────────────────────────────────────────────────

(async () => {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.log(`
╔══════════════════════════════════════════════════════════════╗
║           Google Form Auto-Answerer (Likert Scale)           ║
╚══════════════════════════════════════════════════════════════╝

Usage:
  node formAnswerer.js <url> [mode] [times] [--noname]

Modes:
  agree        → Always select "Agree"          (default)
  strongagree  → Always select "Strongly Agree"
  neutral      → Always select "Neutral"
  random       → Random answers (weighted positive)
  custom       → Use CUSTOM_ANSWERS map in the script

Flags:
  --noname     → Leave the Name field blank (it's optional)

Examples:
  node formAnswerer.js "https://docs.google.com/forms/..." agree
  node formAnswerer.js "https://docs.google.com/forms/..." random 3
  node formAnswerer.js "https://docs.google.com/forms/..." random 10 --noname
`);
    process.exit(0);
  }

  const url    = args[0];
  const mode   = (args[1] || 'agree').toLowerCase();
  const times  = parseInt(args[2] || '1', 10);
  // Pass --noname anywhere in the arguments to skip filling the name field
  const skipName = args.includes('--noname');

  const validModes = ['agree', 'strongagree', 'neutral', 'random', 'custom'];
  if (!validModes.includes(mode)) {
    console.error(`Invalid mode "${mode}". Choose from: ${validModes.join(', ')}`);
    process.exit(1);
  }

  console.log(`
╔══════════════════════════════════════════════════════════════╗
║           Google Form Auto-Answerer (Likert Scale)           ║
╚══════════════════════════════════════════════════════════════╝
  URL      : ${url}
  Mode     : ${mode}
  Times    : ${times}
  Name     : ${skipName ? 'skipped (--noname)' : 'random'}
`);

  for (let i = 1; i <= times; i++) {
    await fillForm(url, mode, i, skipName);
    if (i < times) {
      const waitSec = Math.floor(
        Math.random() * (BETWEEN_RUNS_MAX_SEC - BETWEEN_RUNS_MIN_SEC + 1)
      ) + BETWEEN_RUNS_MIN_SEC;
      console.log(`\n  ⏳ Waiting ${waitSec}s before next run... (${i}/${times} done)\n`);
      await sleep(waitSec * 1000);
    }
  }

  console.log('\nAll done!');
})();

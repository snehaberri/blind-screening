# Blind Desk — JavaScript Application Documentation

## 1. Problem Analysis
First-round resume screening frequently suffers from unconscious bias (candidate name, gender, photo, age, and college/alma mater) and inconsistent scoring across reviewers. Additionally, even when UI elements hide PII, reviewer feedback notes or premature identity reveals can reintroduce bias if access control is not modeled and audited.

**Blind Desk** solves this by:
- Stripping identifying fields asynchronously on upload and isolating them in a separate sealed `piiVault` (`Map`).
- Enforcing stage-based and role-based identity sealing (`First-Round Screener` vs. `Lead HR (Audit Officer)`).
- Providing structured 5-criterion rubric scoring, live search/filtering, talent-pool skill-gap insights, and an immutable-style audit log.

---

## 2. Data Modelling (`Objects`, `Arrays`, `Sets`, `Maps`)
- **Objects:** Each application (`{ id, jobId, stage, experienceYears, skills, rubric, totalScore, feedback, leakCount, createdOrder }`), rubric breakdown (`{ problemSolving, technicalCraft, roleFit, securityHygiene, clarity }`), and audit log entry (`{ id, category, severity, time, action, detail }`) is modeled as a structured JavaScript object.
- **Arrays:** `STAGES`, `applications`, and `auditLog` are managed as arrays and processed non-destructively using `.filter()`, `.map()`, `.reduce()`, `.sort()`, `.find()`, and `.every()`.
- **`Set`:**
  - `job.requiredSkills` & `candidate.skills` (`Set<string>`) compute exact skill intersections and missing skills without duplicates.
  - `SEALED_STAGES` (`Set`) and `ALLOWED_EXTENSIONS` (`Set`) provide O(1) validation lookups.
  - `revealedIds` (`Set`) tracks which candidates have had their PII unsealed; `uploadedFilenames` (`Set`) prevents duplicate uploads in a session.
- **`Map`:**
  - `jobsById` (`Map<jobId, jobObject>`) provides O(1) job lookup.
  - `piiVault` (`Map<candidateId, sealedIdentityObject>`) physically isolates PII from the screener-facing `applications` array.
  - `buildStageCountsMap()` and `buildMissingSkillsMap()` use `Map` instances to aggregate pipeline counts and talent-pool skill gaps dynamically.

---

## 3. Data Processing
- **`computeSkillMatch(candidateSkills, requiredSkills)`:** Uses `Set.has()` to calculate matched skills, missing skills, and match percentage.
- **`buildStageCountsMap()` & `buildMissingSkillsMap()`:** Aggregates pipeline stage counts and identifies the top missing skill across the applicant pool.
- **`filterAndSortApplications()`:** Combines search queries (ID, role, stage, or skill), job filters, stage filters, and sorting (`newest`, `score-desc`, `match-desc`) without mutating source state.
- **`evaluateRubricScores()`:** Validates integer bounds (`1–5`), computes totals (`0–25`), and flags high-variance scoring (`max - min >= 3`).

---

## 4. Interactive Functionality & Event Handling
- **Upload & Drag-and-Drop (`change`, `dragenter`, `dragover`, `dragleave`, `drop`, `submit`):** Accepts `.pdf`, `.doc`, `.docx`, `.txt` files or a 1-click sample `.txt` resume.
- **Live Queue Filtering & Event Delegation (`input`, `change`, `click`):** Instant search, role/stage filtering, sorting, and delegated table row actions (`Score`, `Review`, `Shortlist`).
- **Role-Based Plugin Access Control (`change` on `#role-select` and `#audit-view`):** Blocks screeners from revealing PII in sealed stages (`Received`, `Redacted`, `Scored`), shows an access-denied alert, and logs `ACCESS_DENIED` in the audit feed.
- **Validation & Edge Cases:** Handles missing files, empty (`0`-byte) files, oversized (`> 5 MB`) files, duplicate filenames, out-of-range rubric values, short feedback (`< 10` chars), and shortlisting unscored candidates.

---

## 5. Asynchronous Behaviour & Error Handling
- **`processResumeAsync(file, options, onProgress)`:** Uses `async` / `await`, `Promise` delays, and `file.text()` (for `.txt` files) to validate, scan for PII, and extract identity fields without blocking the UI thread, updating a live progress bar (`25% -> 55% -> 85% -> 100%`).
- **`try / catch / finally`:** Catches validation errors, duplicate uploads, and simulated scanner timeouts (`Simulate async scanner error` checkbox), displays a clear recovery banner, logs `UPLOAD_ERROR`, and re-enables the submit button in `finally`.

---

## 6. Intelligent Enhancement
1. **Live PII Bias-Leak Scanner & Auto-Redactor (`detectPiiLeaks`):** Scans both uploaded resume text and screener feedback notes in real time for accidental identity leaks (emails, phone numbers, university/college keywords, gendered pronouns, and age mentions). Prevents saving biased feedback and offers a 1-click **Auto-redact PII** action.
2. **Rubric Variance & Pool Skill-Gap Analyzer:** Automatically detects inconsistent scoring spreads (`>= 3` points) and aggregates missing job skills across the pool via `Map` + `Set`.

---

## 7. Critical Evaluation (AI-Assisted Development)
See [aiLog_md](file:///Users/snehasinha/resume/aiLog_md) for the full prompt history, AI-generated suggestions, identified limitations (such as client-side-only `piiVault` vs. real backend API access control, and regex-based vs. NLP name detection), and modifications made.

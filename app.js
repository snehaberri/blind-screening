/**
 * Blind Desk — Blind-Screening Applicant Tracking System
 * Demonstrates: Objects, Arrays, Sets, Maps, Event Handling, and Async/Await + Error Handling.
 */

const STAGES = ["Received", "Redacted", "Scored", "Shortlisted", "Interview"];
const SEALED_STAGES = new Set(["Received", "Redacted", "Scored"]);
const ALLOWED_EXTENSIONS = new Set(["pdf", "doc", "docx", "txt"]);
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Job posts indexed in a Map for O(1) lookup; requiredSkills stored as a Set.
 */
function createInitialJobsMap() {
  return new Map([
    [
      "backend",
      {
        id: "backend",
        title: "Backend Engineer",
        team: "Platform team",
        shortlistMin: 20,
        requiredSkills: new Set(["python", "fastapi", "sql", "docker", "apis"]),
      },
    ],
    [
      "analyst",
      {
        id: "analyst",
        title: "Data Analyst",
        team: "People Operations",
        shortlistMin: 19,
        requiredSkills: new Set(["sql", "python", "tableau", "statistics", "excel"]),
      },
    ],
    [
      "qa",
      {
        id: "qa",
        title: "QA Engineer",
        team: "Payments",
        shortlistMin: 20,
        requiredSkills: new Set(["playwright", "javascript", "sql", "ci/cd", "testing"]),
      },
    ],
  ]);
}

/**
 * Sealed PII vault stored completely separate from screener-facing candidate records.
 */
function createInitialPiiVault() {
  return new Map([
    ["#A-1042", { name: "Rohan Kulkarni", photo: "headshot_1042.jpg", ageGender: "29, male", college: "NIT Surathkal" }],
    ["#A-1038", { name: "Meera Nair", photo: "headshot_1038.png", ageGender: "25, female", college: "Christ University" }],
    ["#A-1031", { name: "Asha Verma", photo: "headshot_1031.jpg", ageGender: "27, female", college: "Sample Institute of Technology" }],
    ["#A-1027", { name: "Kabir Sen", photo: "headshot_1027.jpg", ageGender: "31, male", college: "Jadavpur University" }],
  ]);
}

function createInitialApplications() {
  return [
    {
      id: "#A-1042",
      jobId: "backend",
      stage: "Redacted",
      experienceYears: 4,
      skills: new Set(["python", "fastapi", "sql", "redis"]),
      rubric: null,
      totalScore: null,
      feedback: "",
      leakCount: 0,
      createdOrder: 4,
    },
    {
      id: "#A-1038",
      jobId: "analyst",
      stage: "Redacted",
      experienceYears: 2,
      skills: new Set(["sql", "excel", "tableau"]),
      rubric: null,
      totalScore: null,
      feedback: "",
      leakCount: 0,
      createdOrder: 3,
    },
    {
      id: "#A-1031",
      jobId: "backend",
      stage: "Scored",
      experienceYears: 3,
      skills: new Set(["python", "fastapi", "sql", "docker", "apis"]),
      rubric: { problemSolving: 4, technicalCraft: 5, roleFit: 4, securityHygiene: 4, clarity: 4 },
      totalScore: 21,
      feedback: "Strong API design and RBAC separation; ready for shortlist review.",
      leakCount: 0,
      createdOrder: 2,
    },
    {
      id: "#A-1027",
      jobId: "qa",
      stage: "Shortlisted",
      experienceYears: 5,
      skills: new Set(["playwright", "javascript", "sql", "ci/cd", "testing"]),
      rubric: { problemSolving: 5, technicalCraft: 5, roleFit: 4, securityHygiene: 5, clarity: 4 },
      totalScore: 23,
      feedback: "Comprehensive end-to-end payment regression coverage.",
      leakCount: 0,
      createdOrder: 1,
    },
  ];
}

/* ==========================================================================
   CORE DATA PROCESSING HELPERS (Objects, Arrays, Sets, Maps)
   ========================================================================== */

/**
 * Computes Set intersection & difference between candidate skills and job requirements.
 */
function computeSkillMatch(candidateSkills, requiredSkills) {
  if (!requiredSkills || requiredSkills.size === 0) {
    return { matched: [], missing: [], percent: 0 };
  }
  const matched = [];
  const missing = [];
  for (const reqSkill of requiredSkills) {
    if (candidateSkills.has(reqSkill)) {
      matched.push(reqSkill);
    } else {
      missing.push(reqSkill);
    }
  }
  const percent = Math.round((matched.length / requiredSkills.size) * 100);
  return { matched, missing, percent };
}

/**
 * Aggregates live candidate counts per pipeline stage using a Map.
 */
function buildStageCountsMap(applications) {
  const counts = new Map(STAGES.map((stage) => [stage, 0]));
  for (const app of applications) {
    counts.set(app.stage, (counts.get(app.stage) || 0) + 1);
  }
  return counts;
}

/**
 * Identifies the most frequently missing skills across all applications using Map + Set.
 */
function buildMissingSkillsMap(applications, jobsById) {
  const gapFrequency = new Map();
  for (const app of applications) {
    const job = jobsById.get(app.jobId);
    if (!job) continue;
    const { missing } = computeSkillMatch(app.skills, job.requiredSkills);
    for (const skill of missing) {
      gapFrequency.set(skill, (gapFrequency.get(skill) || 0) + 1);
    }
  }
  return gapFrequency;
}

/**
 * Intelligent Enhancement: Detects accidental PII leakage in resume text or reviewer notes.
 */
const PII_RULES = [
  { type: "Email", regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi },
  { type: "Phone", regex: /(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g },
  { type: "College/University", regex: /\b(?:university|college|institute|iit|nit|bits|mit|stanford|harvard)\b/gi },
  { type: "Gender/Pronoun", regex: /\b(?:he|she|him|her|his|hers|male|female|mr\.|ms\.|mrs\.)\b/gi },
  { type: "Age/DOB", regex: /\b(?:age\s*:?\s*\d{2}|\d{2}\s*years?\s*old)\b/gi },
];

function detectPiiLeaks(text) {
  if (!text || typeof text !== "string") {
    return { hasLeaks: false, findings: [], redactedText: "" };
  }
  const findings = [];
  let redactedText = text;
  const seenMatches = new Set();

  for (const rule of PII_RULES) {
    const matches = text.match(rule.regex);
    if (matches) {
      for (const m of matches) {
        const key = `${rule.type}:${m.toLowerCase()}`;
        if (!seenMatches.has(key)) {
          seenMatches.add(key);
          findings.push({ type: rule.type, match: m });
        }
      }
      redactedText = redactedText.replace(rule.regex, `[REDACTED:${rule.type.toUpperCase()}]`);
    }
  }

  return {
    hasLeaks: findings.length > 0,
    findings,
    redactedText,
  };
}

/**
 * Validates and computes rubric totals and variance across the 5 scoring criteria.
 */
function evaluateRubricScores(scores) {
  const values = [
    scores.problemSolving,
    scores.technicalCraft,
    scores.roleFit,
    scores.securityHygiene,
    scores.clarity,
  ];
  const allValid = values.every((v) => Number.isInteger(v) && v >= 1 && v <= 5);
  if (!allValid) {
    return { valid: false, total: 0, variance: 0, highVariance: false };
  }
  const total = values.reduce((sum, v) => sum + v, 0);
  const variance = Math.max(...values) - Math.min(...values);
  return {
    valid: true,
    total,
    variance,
    highVariance: variance >= 3,
  };
}

/**
 * Extracts technical skills from text or optional user input using a Set.
 */
function extractSkillsSet(text, extraSkillsText, jobRequiredSkills) {
  const knownVocab = new Set([
    "python", "fastapi", "sql", "docker", "apis", "redis", "tableau",
    "statistics", "excel", "playwright", "javascript", "ci/cd", "testing", "react", "node",
  ]);
  if (jobRequiredSkills) {
    for (const s of jobRequiredSkills) knownVocab.add(s);
  }
  const found = new Set();
  const normalized = (text || "").toLowerCase();
  for (const skill of knownVocab) {
    if (normalized.includes(skill)) {
      found.add(skill);
    }
  }
  if (extraSkillsText) {
    extraSkillsText
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .forEach((s) => found.add(s));
  }
  return found;
}

/**
 * Filters and sorts applications without mutating the source array.
 */
function filterAndSortApplications(applications, filters, jobsById) {
  const query = (filters.searchQuery || "").trim().toLowerCase();

  const filtered = applications.filter((app) => {
    if (filters.filterJob !== "all" && app.jobId !== filters.filterJob) return false;
    if (filters.filterStage !== "all" && app.stage !== filters.filterStage) return false;
    if (!query) return true;

    const job = jobsById.get(app.jobId);
    const skillStr = Array.from(app.skills).join(" ");
    const searchable = `${app.id} ${job ? job.title : ""} ${app.stage} ${skillStr}`.toLowerCase();
    return searchable.includes(query);
  });

  return [...filtered].sort((a, b) => {
    if (filters.sortBy === "score-desc") {
      return (b.totalScore ?? -1) - (a.totalScore ?? -1);
    }
    if (filters.sortBy === "match-desc") {
      const jobA = jobsById.get(a.jobId);
      const jobB = jobsById.get(b.jobId);
      const matchA = jobA ? computeSkillMatch(a.skills, jobA.requiredSkills).percent : 0;
      const matchB = jobB ? computeSkillMatch(b.skills, jobB.requiredSkills).percent : 0;
      return matchB - matchA;
    }
    return b.createdOrder - a.createdOrder;
  });
}

/* ==========================================================================
   ASYNCHRONOUS FILE REDACTION & SCANNER PIPELINE
   ========================================================================== */

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getFileExtension(fileName) {
  const parts = String(fileName || "").split(".");
  return parts.length > 1 ? parts.pop().toLowerCase() : "";
}

/**
 * Non-blocking async resume ingestion: validates, reads, scans PII, and separates identity.
 */
async function processResumeAsync(file, options, onProgress) {
  const progress = typeof onProgress === "function" ? onProgress : () => {};

  if (!file) {
    throw new Error("No file selected. Choose or drop a PDF, Word, or TXT resume.");
  }
  const ext = getFileExtension(file.name);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file ".${ext || "unknown"}". Allowed formats: PDF, DOC, DOCX, TXT.`);
  }
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes). Please upload a valid resume.`);
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`"${file.name}" exceeds the 5 MB limit.`);
  }

  progress(25, `Validating "${file.name}"...`);
  await delay(180);

  if (options.simulateError) {
    throw new Error("Async redaction service timed out while isolating document metadata. Please retry.");
  }

  progress(55, "Scanning for PII (name, photo, gender, college, email)...");
  let rawText = "";
  if (ext === "txt" && typeof file.text === "function") {
    rawText = await file.text();
  } else {
    // Non-blocking simulated extraction for binary PDF/Word containers in static browser mode
    await delay(220);
    rawText = `Candidate resume ${file.name}. Skills: python, sql, apis, docker. University graduate.`;
  }

  const leakScan = detectPiiLeaks(rawText);
  progress(85, "Separating identity into sealed piiVault (Map)...");
  await delay(160);

  const nameMatch = rawText.match(/Name\s*:\s*([^\n]+)/i);
  const collegeMatch = rawText.match(/College\s*:\s*([^\n]+)/i);
  const genderMatch = rawText.match(/(?:Age\s*&\s*Gender|Gender)\s*:\s*([^\n]+)/i);
  const expMatch = rawText.match(/(\d+)\s*\+?\s*years?/i);

  const sealedIdentity = {
    name: nameMatch ? nameMatch[1].trim() : `Applicant (${file.name.replace(/\.[^.]+$/, "")})`,
    photo: ext === "txt" ? "None embedded" : `Embedded photo stripped (${ext.toUpperCase()})`,
    ageGender: genderMatch ? genderMatch[1].trim() : "Masked from header",
    college: collegeMatch ? collegeMatch[1].trim() : "Masked institution",
  };

  progress(100, "Redaction complete.");
  return {
    rawText,
    leakScan,
    sealedIdentity,
    experienceYears: expMatch ? Number(expMatch[1]) : 2,
  };
}

/* ==========================================================================
   BROWSER UI CONTROLLER
   ========================================================================== */

if (typeof document !== "undefined") {
  (() => {
    const jobsById = createInitialJobsMap();
    const piiVault = createInitialPiiVault();
    const applications = createInitialApplications();
    const revealedIds = new Set(["#A-1027"]);
    const uploadedFilenames = new Set();

    const state = {
      selectedId: "#A-1042",
      role: "screener",
      searchQuery: "",
      filterJob: "all",
      filterStage: "all",
      sortBy: "newest",
      auditFilter: "all",
      nextIdNum: 1043,
      nextOrder: 5,
      leaksBlocked: 2,
    };

    const auditLog = [
      {
        id: 3,
        category: "access",
        severity: "pass",
        time: "07:50",
        action: "PII_REVEALED",
        detail: "Shortlisted candidate #A-1027 opened by Lead HR.",
      },
      {
        id: 2,
        category: "scoring",
        severity: "normal",
        time: "07:38",
        action: "RUBRIC_SCORED",
        detail: "#A-1031 scored 21/25 on Backend Engineer rubric.",
      },
      {
        id: 1,
        category: "redaction",
        severity: "normal",
        time: "07:15",
        action: "UPLOAD_REDACTED",
        detail: "#A-1042 ingested; 4 identity fields moved to piiVault.",
      },
    ];

    // DOM references
    const roleSelect = document.getElementById("role-select");
    const headerSealChip = document.getElementById("header-seal-chip");
    const uploadForm = document.getElementById("upload-form");
    const jobSelect = document.getElementById("job-select");
    const skillsInput = document.getElementById("candidate-skills-input");
    const fileInput = document.getElementById("resume");
    const dropzone = document.getElementById("dropzone");
    const fileNamesEl = document.getElementById("file-names");
    const sampleBtn = document.getElementById("sample-resume-btn");
    const simulateErrorToggle = document.getElementById("simulate-error-toggle");
    const uploadSubmitBtn = document.getElementById("upload-submit-btn");
    const uploadFeedback = document.getElementById("upload-feedback");
    const uploadStatusTitle = document.getElementById("upload-status-title");
    const uploadStatusPct = document.getElementById("upload-status-pct");
    const uploadProgressFill = document.getElementById("upload-progress-fill");
    const uploadStatusMsg = document.getElementById("upload-status-msg");

    const pipelineList = document.getElementById("pipeline-list");
    const insightsGrid = document.getElementById("insights-grid");
    const searchInput = document.getElementById("search-input");
    const filterJob = document.getElementById("filter-job");
    const filterStage = document.getElementById("filter-stage");
    const sortSelect = document.getElementById("sort-select");
    const queueBody = document.getElementById("queue-body");
    const queueEmpty = document.getElementById("queue-empty");
    const queueCountLabel = document.getElementById("queue-count-label");

    const rubricForm = document.getElementById("rubric-form");
    const rubricCandidateLabel = document.getElementById("rubric-candidate-label");
    const rubricTotalChip = document.getElementById("rubric-total-chip");
    const scoreInputs = {
      problemSolving: document.getElementById("score-problem"),
      technicalCraft: document.getElementById("score-craft"),
      roleFit: document.getElementById("score-fit"),
      securityHygiene: document.getElementById("score-security"),
      clarity: document.getElementById("score-clarity"),
    };
    const varianceAlert = document.getElementById("variance-alert");
    const feedbackNotes = document.getElementById("feedback-notes");
    const leakAlert = document.getElementById("leak-alert");
    const leakAlertText = document.getElementById("leak-alert-text");
    const autoRedactBtn = document.getElementById("auto-redact-feedback-btn");
    const rubricError = document.getElementById("rubric-error");
    const rubricSuccess = document.getElementById("rubric-success");
    const promoteBtn = document.getElementById("promote-shortlist-btn");

    const jobsGrid = document.getElementById("jobs-grid");
    const auditFilter = document.getElementById("audit-filter");
    const auditFeed = document.getElementById("audit-feed");

    const auditToggle = document.getElementById("audit-view");
    const pluginCandidateId = document.getElementById("plugin-candidate-id");
    const pluginStageLabel = document.getElementById("plugin-stage-label");
    const pluginAccessError = document.getElementById("plugin-access-error");
    const pluginFields = {
      name: document.getElementById("plugin-field-name"),
      photo: document.getElementById("plugin-field-photo"),
      ageGender: document.getElementById("plugin-field-age-gender"),
      college: document.getElementById("plugin-field-college"),
      skills: document.getElementById("plugin-field-skills"),
      experience: document.getElementById("plugin-field-experience"),
      match: document.getElementById("plugin-field-match"),
    };

    function addAuditEvent(category, action, detail, severity = "normal") {
      const now = new Date().toTimeString().slice(0, 5);
      auditLog.unshift({
        id: auditLog.length + 1,
        category,
        severity,
        time: now,
        action,
        detail,
      });
      renderAuditFeed();
    }

    function getSelectedApplication() {
      return applications.find((a) => a.id === state.selectedId) || applications[0] || null;
    }

    function getStageChipClass(stage) {
      if (stage === "Shortlisted" || stage === "Interview") return "chip-pass";
      if (stage === "Scored") return "chip-seal";
      return "chip-wait";
    }

    function setUploadBanner(mode, title, pct, message) {
      uploadFeedback.hidden = false;
      uploadFeedback.classList.remove("is-success", "is-error");
      if (mode === "success") uploadFeedback.classList.add("is-success");
      if (mode === "error") uploadFeedback.classList.add("is-error");
      uploadStatusTitle.textContent = title;
      uploadStatusPct.textContent = `${pct}%`;
      uploadProgressFill.style.width = `${pct}%`;
      uploadStatusMsg.textContent = message;
    }

    function renderPipeline() {
      const countsMap = buildStageCountsMap(applications);
      pipelineList.innerHTML = "";
      for (const [stage, count] of countsMap.entries()) {
        const li = document.createElement("li");
        const isOpen = !SEALED_STAGES.has(stage);
        li.className = `stage ${isOpen ? "is-open" : "is-sealed"}`;

        const countSpan = document.createElement("span");
        countSpan.className = "stage-count";
        countSpan.textContent = String(count);

        const nameSpan = document.createElement("span");
        nameSpan.className = "stage-name";
        nameSpan.textContent = stage;

        const idSpan = document.createElement("span");
        idSpan.className = "stage-id";
        idSpan.textContent = isOpen ? "Identity opens" : "Identity sealed";

        li.append(countSpan, nameSpan, idSpan);
        pipelineList.appendChild(li);
      }
    }

    function renderInsights() {
      const scored = applications.filter((a) => a.totalScore !== null);
      const avgScore = scored.length
        ? (scored.reduce((sum, a) => sum + a.totalScore, 0) / scored.length).toFixed(1)
        : "—";

      const shortlistReady = applications.filter((a) => {
        const job = jobsById.get(a.jobId);
        return job && a.totalScore !== null && a.totalScore >= job.shortlistMin && SEALED_STAGES.has(a.stage);
      }).length;

      const missingMap = buildMissingSkillsMap(applications, jobsById);
      let topGap = "None";
      let topGapCount = 0;
      for (const [skill, cnt] of missingMap.entries()) {
        if (cnt > topGapCount) {
          topGap = skill;
          topGapCount = cnt;
        }
      }

      const cards = [
        { label: "Total applicants", value: String(applications.length), sub: `${scored.length} scored so far` },
        { label: "Avg rubric score", value: scored.length ? `${avgScore} / 25` : "—", sub: `${shortlistReady} ready to shortlist` },
        { label: "Top skill gap (Map)", value: topGap, sub: topGapCount ? `Missing in ${topGapCount} resumes` : "100% coverage" },
        { label: "PII leaks blocked", value: String(state.leaksBlocked), sub: `${revealedIds.size} revealed (Set)` },
      ];

      insightsGrid.innerHTML = "";
      for (const item of cards) {
        const card = document.createElement("div");
        card.className = "insight-card";
        const lbl = document.createElement("span");
        lbl.className = "insight-label";
        lbl.textContent = item.label;
        const val = document.createElement("strong");
        val.className = "insight-value";
        val.textContent = item.value;
        const sub = document.createElement("span");
        sub.className = "insight-sub";
        sub.textContent = item.sub;
        card.append(lbl, val, sub);
        insightsGrid.appendChild(card);
      }
    }

    function renderQueue() {
      const visibleApps = filterAndSortApplications(applications, state, jobsById);
      queueCountLabel.textContent = `${visibleApps.length} of ${applications.length} shown`;
      queueBody.innerHTML = "";
      queueEmpty.hidden = visibleApps.length > 0;

      for (const app of visibleApps) {
        const job = jobsById.get(app.jobId);
        const match = job ? computeSkillMatch(app.skills, job.requiredSkills) : { percent: 0 };

        const tr = document.createElement("tr");
        tr.dataset.id = app.id;
        if (app.id === state.selectedId) {
          tr.classList.add("is-selected");
        }

        const th = document.createElement("th");
        th.scope = "row";
        th.setAttribute("data-label", "Candidate");
        th.textContent = app.id;

        const tdRole = document.createElement("td");
        tdRole.setAttribute("data-label", "Role");
        tdRole.textContent = job ? job.title : app.jobId;

        const tdStage = document.createElement("td");
        tdStage.setAttribute("data-label", "Stage");
        const stageChip = document.createElement("span");
        stageChip.className = `chip ${getStageChipClass(app.stage)}`;
        stageChip.textContent = app.stage;
        tdStage.appendChild(stageChip);

        const tdMatch = document.createElement("td");
        tdMatch.setAttribute("data-label", "Skill match");
        tdMatch.textContent = `${match.percent}%`;

        const tdScore = document.createElement("td");
        tdScore.setAttribute("data-label", "Rubric score");
        tdScore.textContent = app.totalScore !== null ? `${app.totalScore} of 25` : "Not scored";

        const tdAction = document.createElement("td");
        tdAction.setAttribute("data-label", "Actions");
        const btnWrap = document.createElement("div");
        btnWrap.className = "action-group";

        const scoreBtn = document.createElement("button");
        scoreBtn.type = "button";
        scoreBtn.className = "btn btn-small";
        scoreBtn.dataset.action = "select";
        scoreBtn.dataset.id = app.id;
        scoreBtn.textContent = app.totalScore !== null ? "Review" : "Score";
        btnWrap.appendChild(scoreBtn);

        if (SEALED_STAGES.has(app.stage) && app.totalScore !== null) {
          const promBtn = document.createElement("button");
          promBtn.type = "button";
          promBtn.className = "btn btn-small btn-primary";
          promBtn.dataset.action = "promote";
          promBtn.dataset.id = app.id;
          promBtn.textContent = "Shortlist";
          btnWrap.appendChild(promBtn);
        }

        tdAction.appendChild(btnWrap);
        tr.append(th, tdRole, tdStage, tdMatch, tdScore, tdAction);
        queueBody.appendChild(tr);
      }
    }

    function renderRubricForm() {
      const app = getSelectedApplication();
      if (!app) return;

      const job = jobsById.get(app.jobId);
      rubricCandidateLabel.textContent = `Selected candidate: ${app.id} (${job ? job.title : app.jobId})`;

      const defaults = app.rubric || {
        problemSolving: 3,
        technicalCraft: 3,
        roleFit: 3,
        securityHygiene: 3,
        clarity: 3,
      };
      for (const key of Object.keys(scoreInputs)) {
        scoreInputs[key].value = String(defaults[key]);
      }
      feedbackNotes.value = app.feedback || "";
      updateLiveRubricPreview();
      checkFeedbackLeaks();
    }

    function updateLiveRubricPreview() {
      const parsed = {
        problemSolving: Number(scoreInputs.problemSolving.value),
        technicalCraft: Number(scoreInputs.technicalCraft.value),
        roleFit: Number(scoreInputs.roleFit.value),
        securityHygiene: Number(scoreInputs.securityHygiene.value),
        clarity: Number(scoreInputs.clarity.value),
      };
      const result = evaluateRubricScores(parsed);
      if (!result.valid) {
        rubricTotalChip.textContent = "Invalid (1–5)";
        rubricTotalChip.className = "chip chip-danger";
        varianceAlert.hidden = true;
        return result;
      }

      rubricTotalChip.textContent = `Total: ${result.total} / 25`;
      rubricTotalChip.className = result.total >= 20 ? "chip chip-pass" : "chip chip-seal";
      if (result.highVariance) {
        varianceAlert.hidden = false;
        varianceAlert.textContent = `Score variance alert (${result.variance}-point spread across criteria). Consider adding justification or a second reviewer.`;
      } else {
        varianceAlert.hidden = true;
      }
      return result;
    }

    function checkFeedbackLeaks() {
      const scan = detectPiiLeaks(feedbackNotes.value);
      if (scan.hasLeaks) {
        const types = [...new Set(scan.findings.map((f) => f.type))].join(", ");
        leakAlert.hidden = false;
        leakAlertText.textContent = `PII bias-leak detected (${types}). Blind feedback must not contain identity clues.`;
      } else {
        leakAlert.hidden = true;
      }
      return scan;
    }

    function renderJobs() {
      jobsGrid.innerHTML = "";
      for (const job of jobsById.values()) {
        const card = document.createElement("article");
        card.className = "job-card";

        const title = document.createElement("h3");
        title.textContent = `${job.title} — ${job.team}`;

        const meta = document.createElement("p");
        meta.className = "muted-meta";
        const count = applications.filter((a) => a.jobId === job.id).length;
        meta.textContent = `Shortlist threshold: ${job.shortlistMin}/25 • ${count} applicant(s)`;

        const tags = document.createElement("div");
        tags.className = "skill-tags";
        for (const skill of job.requiredSkills) {
          const tag = document.createElement("span");
          tag.className = "skill-tag";
          tag.textContent = skill;
          tags.appendChild(tag);
        }

        const filterBtn = document.createElement("button");
        filterBtn.type = "button";
        filterBtn.className = "btn btn-small";
        filterBtn.textContent = "Filter queue by role";
        filterBtn.addEventListener("click", () => {
          state.filterJob = job.id;
          filterJob.value = job.id;
          renderQueue();
          document.getElementById("applications").scrollIntoView({ behavior: "smooth" });
        });

        card.append(title, meta, tags, filterBtn);
        jobsGrid.appendChild(card);
      }
    }

    function renderAuditFeed() {
      const visible = auditLog.filter((item) => state.auditFilter === "all" || item.category === state.auditFilter);
      auditFeed.innerHTML = "";
      for (const item of visible) {
        const li = document.createElement("li");
        li.className = `audit-item ${item.severity === "alert" ? "is-alert" : item.severity === "pass" ? "is-pass" : ""}`;

        const left = document.createElement("span");
        const strong = document.createElement("strong");
        strong.textContent = item.action;
        left.append(strong, ` — ${item.detail}`);

        const time = document.createElement("span");
        time.className = "audit-time";
        time.textContent = item.time;

        li.append(left, time);
        auditFeed.appendChild(li);
      }
    }

    function renderMaskedValue(container, isRevealed, realValue) {
      container.innerHTML = "";
      if (isRevealed) {
        container.textContent = realValue || "—";
        return;
      }
      const bar = document.createElement("span");
      bar.className = "redact";
      bar.setAttribute("aria-hidden", "true");
      const sr = document.createElement("span");
      sr.className = "visually-hidden";
      sr.textContent = "Hidden";
      container.append(bar, sr);
    }

    function renderPlugin() {
      const app = getSelectedApplication();
      if (!app) return;

      pluginCandidateId.textContent = app.id;
      pluginStageLabel.textContent = app.stage;

      const job = jobsById.get(app.jobId);
      const match = job ? computeSkillMatch(app.skills, job.requiredSkills) : { percent: 0, missing: [] };
      const vaultRecord = piiVault.get(app.id) || {};

      const canViewIdentity = !SEALED_STAGES.has(app.stage) || state.role === "hr";
      const showUnsealed = auditToggle.checked && canViewIdentity;

      renderMaskedValue(pluginFields.name, showUnsealed, vaultRecord.name);
      renderMaskedValue(pluginFields.photo, showUnsealed, vaultRecord.photo);
      renderMaskedValue(pluginFields.ageGender, showUnsealed, vaultRecord.ageGender);
      renderMaskedValue(pluginFields.college, showUnsealed, vaultRecord.college);

      pluginFields.skills.textContent = app.skills.size ? Array.from(app.skills).join(", ") : "None listed";
      pluginFields.experience.textContent = `${app.experienceYears} years`;
      pluginFields.match.textContent = match.missing.length
        ? `${match.percent}% (missing: ${match.missing.join(", ")})`
        : `${match.percent}% (all required skills met)`;
    }

    function renderAll() {
      renderPipeline();
      renderInsights();
      renderQueue();
      renderJobs();
      renderAuditFeed();
      renderPlugin();
    }

    /* ---------------- Event Listeners ---------------- */

    roleSelect.addEventListener("change", () => {
      state.role = roleSelect.value;
      if (state.role === "hr") {
        headerSealChip.textContent = "Audit Officer Access";
        headerSealChip.className = "chip chip-pass";
      } else {
        headerSealChip.textContent = "Identities sealed";
        headerSealChip.className = "chip chip-seal";
        auditToggle.checked = false;
      }
      pluginAccessError.hidden = true;
      renderPlugin();
    });

    auditToggle.addEventListener("change", () => {
      const app = getSelectedApplication();
      if (!app) return;

      if (auditToggle.checked) {
        const isSealedStage = SEALED_STAGES.has(app.stage);
        if (isSealedStage && state.role !== "hr") {
          auditToggle.checked = false;
          pluginAccessError.hidden = false;
          pluginAccessError.textContent = `Access denied: ${app.id} is in "${app.stage}". Only Lead HR or Shortlisted candidates can unseal PII.`;
          addAuditEvent("access", "ACCESS_DENIED", `Screener blocked from revealing ${app.id} during ${app.stage}.`, "alert");
          renderPlugin();
          return;
        }
        pluginAccessError.hidden = true;
        revealedIds.add(app.id);
        addAuditEvent("access", "PII_REVEALED", `${app.id} identity unsealed via Audit Officer view (${state.role}).`, "pass");
        renderInsights();
      } else {
        pluginAccessError.hidden = true;
      }
      renderPlugin();
    });

    fileInput.addEventListener("change", () => {
      const names = Array.from(fileInput.files || []).map((f) => f.name);
      fileNamesEl.textContent = names.length ? `Selected: ${names.join(", ")}` : "";
    });

    ["dragenter", "dragover"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add("is-over");
      });
    });

    ["dragleave", "drop"].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove("is-over");
      });
    });

    dropzone.addEventListener("drop", (e) => {
      if (e.dataTransfer && e.dataTransfer.files.length > 0) {
        fileInput.files = e.dataTransfer.files;
        const names = Array.from(e.dataTransfer.files).map((f) => f.name);
        fileNamesEl.textContent = `Selected: ${names.join(", ")}`;
      }
    });

    sampleBtn.addEventListener("click", () => {
      const sampleContent = [
        "Name: Priya Deshmukh",
        "Email: priya.deshmukh@example.com",
        "Phone: +91-9876543210",
        "Age & Gender: 28, female",
        "College: Pune Institute of Computer Technology",
        "Experience: 4 years building Python, FastAPI, SQL, Docker microservices and REST APIs.",
      ].join("\n");

      const sampleFile = new File([sampleContent], "sample_priya_resume.txt", { type: "text/plain" });
      if (typeof DataTransfer !== "undefined") {
        const dt = new DataTransfer();
        dt.items.add(sampleFile);
        fileInput.files = dt.files;
      }
      fileNamesEl.textContent = `Selected: ${sampleFile.name} (sample ready — click Redact and add to queue)`;
      skillsInput.value = "python, fastapi, sql, docker, apis";
    });

    uploadForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const files = Array.from(fileInput.files || []);
      const simulateError = simulateErrorToggle.checked;

      if (files.length === 0) {
        setUploadBanner("error", "Missing file", 0, "Choose or drop at least one resume file (or click Load sample resume).");
        return;
      }

      uploadSubmitBtn.disabled = true;
      const selectedJobId = jobSelect.value;
      const job = jobsById.get(selectedJobId);
      let addedCount = 0;

      try {
        for (const file of files) {
          if (uploadedFilenames.has(file.name.toLowerCase())) {
            throw new Error(`Duplicate upload blocked: "${file.name}" has already been redacted in this session.`);
          }

          const result = await processResumeAsync(
            file,
            { simulateError },
            (pct, msg) => setUploadBanner("working", `Processing ${file.name}`, pct, msg)
          );

          const newId = `#A-${state.nextIdNum++}`;
          const extractedSkills = extractSkillsSet(
            result.rawText,
            skillsInput.value,
            job ? job.requiredSkills : null
          );

          piiVault.set(newId, result.sealedIdentity);
          applications.unshift({
            id: newId,
            jobId: selectedJobId,
            stage: "Redacted",
            experienceYears: result.experienceYears,
            skills: extractedSkills,
            rubric: null,
            totalScore: null,
            feedback: "",
            leakCount: result.leakScan.findings.length,
            createdOrder: state.nextOrder++,
          });
          uploadedFilenames.add(file.name.toLowerCase());
          state.selectedId = newId;
          addedCount += 1;

          if (result.leakScan.hasLeaks) {
            state.leaksBlocked += result.leakScan.findings.length;
            addAuditEvent(
              "redaction",
              "UPLOAD_REDACTED",
              `${newId} ingested from "${file.name}"; stripped ${result.leakScan.findings.length} PII item(s) into piiVault.`,
              "pass"
            );
          } else {
            addAuditEvent("redaction", "UPLOAD_REDACTED", `${newId} ingested from "${file.name}" into Redacted queue.`);
          }
        }

        setUploadBanner(
          "success",
          "Redaction complete",
          100,
          `${addedCount} resume(s) added to the blind queue as ${state.selectedId}. Identity fields moved to piiVault.`
        );
        uploadForm.reset();
        fileNamesEl.textContent = "";
        renderAll();
        renderRubricForm();
      } catch (err) {
        setUploadBanner("error", "Upload blocked / failed", 0, err.message || "Unexpected redaction error.");
        addAuditEvent("redaction", "UPLOAD_ERROR", err.message || "Unknown async upload failure.", "alert");
      } finally {
        uploadSubmitBtn.disabled = false;
      }
    });

    searchInput.addEventListener("input", () => {
      state.searchQuery = searchInput.value;
      renderQueue();
    });

    filterJob.addEventListener("change", () => {
      state.filterJob = filterJob.value;
      renderQueue();
    });

    filterStage.addEventListener("change", () => {
      state.filterStage = filterStage.value;
      renderQueue();
    });

    sortSelect.addEventListener("change", () => {
      state.sortBy = sortSelect.value;
      renderQueue();
    });

    queueBody.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const { action, id } = btn.dataset;
      const app = applications.find((a) => a.id === id);
      if (!app) return;

      state.selectedId = id;
      pluginAccessError.hidden = true;
      if (state.role !== "hr" && SEALED_STAGES.has(app.stage)) {
        auditToggle.checked = false;
      }

      if (action === "promote") {
        app.stage = "Shortlisted";
        addAuditEvent("scoring", "STAGE_PROMOTED", `${app.id} promoted to Shortlisted.`, "pass");
      }

      renderAll();
      renderRubricForm();
      if (action === "select") {
        document.getElementById("rubric").scrollIntoView({ behavior: "smooth" });
      }
    });

    Object.values(scoreInputs).forEach((input) => {
      input.addEventListener("input", updateLiveRubricPreview);
    });

    feedbackNotes.addEventListener("input", checkFeedbackLeaks);

    autoRedactBtn.addEventListener("click", () => {
      const scan = detectPiiLeaks(feedbackNotes.value);
      if (scan.hasLeaks) {
        feedbackNotes.value = scan.redactedText;
        state.leaksBlocked += scan.findings.length;
        addAuditEvent(
          "access",
          "PII_LEAK_PREVENTED",
          `Auto-redacted ${scan.findings.length} PII marker(s) in feedback for ${state.selectedId}.`,
          "pass"
        );
        checkFeedbackLeaks();
        renderInsights();
      }
    });

    rubricForm.addEventListener("submit", (e) => {
      e.preventDefault();
      rubricError.hidden = true;
      rubricSuccess.hidden = true;

      const app = getSelectedApplication();
      if (!app) {
        rubricError.hidden = false;
        rubricError.textContent = "Select an application from the queue first.";
        return;
      }

      const scores = {
        problemSolving: Number(scoreInputs.problemSolving.value),
        technicalCraft: Number(scoreInputs.technicalCraft.value),
        roleFit: Number(scoreInputs.roleFit.value),
        securityHygiene: Number(scoreInputs.securityHygiene.value),
        clarity: Number(scoreInputs.clarity.value),
      };
      const evalResult = evaluateRubricScores(scores);
      if (!evalResult.valid) {
        rubricError.hidden = false;
        rubricError.textContent = "All 5 rubric criteria must be whole numbers between 1 and 5.";
        return;
      }

      const note = feedbackNotes.value.trim();
      if (note.length < 10) {
        rubricError.hidden = false;
        rubricError.textContent = "Please provide at least 10 characters of evidence-based blind feedback.";
        return;
      }

      const leakScan = checkFeedbackLeaks();
      if (leakScan.hasLeaks) {
        rubricError.hidden = false;
        rubricError.textContent = "Cannot save feedback while PII bias-leaks remain. Click Auto-redact PII or remove them.";
        addAuditEvent("access", "FEEDBACK_BLOCKED", `Blocked PII leak in feedback for ${app.id}.`, "alert");
        return;
      }

      app.rubric = scores;
      app.totalScore = evalResult.total;
      app.feedback = note;
      if (app.stage === "Received" || app.stage === "Redacted") {
        app.stage = "Scored";
      }

      const job = jobsById.get(app.jobId);
      const shortlistHint = job && evalResult.total >= job.shortlistMin
        ? " Meets shortlist threshold!"
        : "";

      rubricSuccess.hidden = false;
      rubricSuccess.textContent = `Saved ${evalResult.total}/25 for ${app.id}.${shortlistHint}`;
      addAuditEvent("scoring", "RUBRIC_SCORED", `${app.id} scored ${evalResult.total}/25 (stage: ${app.stage}).`);
      renderAll();
    });

    promoteBtn.addEventListener("click", () => {
      const app = getSelectedApplication();
      rubricError.hidden = true;
      rubricSuccess.hidden = true;

      if (!app) return;
      if (app.totalScore === null) {
        rubricError.hidden = false;
        rubricError.textContent = `Save a structured rubric score for ${app.id} before advancing to Shortlisted.`;
        return;
      }
      if (!SEALED_STAGES.has(app.stage)) {
        rubricSuccess.hidden = false;
        rubricSuccess.textContent = `${app.id} is already in "${app.stage}".`;
        return;
      }
      app.stage = "Shortlisted";
      rubricSuccess.hidden = false;
      rubricSuccess.textContent = `${app.id} advanced to Shortlisted. Identity can now be unsealed in the Audit log.`;
      addAuditEvent("scoring", "STAGE_PROMOTED", `${app.id} promoted to Shortlisted (score: ${app.totalScore}/25).`, "pass");
      renderAll();
    });

    auditFilter.addEventListener("change", () => {
      state.auditFilter = auditFilter.value;
      renderAuditFeed();
    });

    // Initial render
    renderAll();
    renderRubricForm();
  })();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    STAGES,
    SEALED_STAGES,
    createInitialJobsMap,
    createInitialPiiVault,
    createInitialApplications,
    computeSkillMatch,
    buildStageCountsMap,
    buildMissingSkillsMap,
    detectPiiLeaks,
    evaluateRubricScores,
    extractSkillsSet,
    filterAndSortApplications,
    processResumeAsync,
  };
}

# AI Usage Log

**Project:** Blind-screening applicant tracking system (Lab 2: responsive webpage layout)
**Student:** Sneha Sinha
**AI tool:** Claude (Anthropic), via claude.ai

Fill in the "My changes" and "Verification" columns yourself before submitting. They should describe what you actually did.

| # | Date | Task given to the AI | What the AI produced | My changes | Verification |
|---|------|----------------------|----------------------|------------|--------------|
| 1 | 2026-12-03 | Responsive layout in CSS for the blind-screening ATS, with header, navigation bar, main content, footer and a plugin. Main page must have a file upload. | `index.html` (structure, upload form, stage pipeline, application queue, redaction preview plugin), `style.css` (responsive layout, mobile menu, stacked table on small screens), and this log. | _(write what you edited, renamed or removed)_ | _(for example: resized the browser from 360px to 1400px; tabbed through with the keyboard; uploaded a sample file and checked the file name shows)_ |

## What the AI was and was not used for

- **Used for:** first draft of the HTML structure, CSS layout (grid, flexbox, media queries), the CSS-only mobile menu and audit toggle, and a small script that shows chosen file names.
- **Not used for:** the choice of domain, the idea that identity stays sealed until the Shortlisted stage, or the rubric content. Those come from the assignment brief and my own design.

## Features worth checking by hand

- Layout at three widths: phone (under 768px), tablet (768px and up), desktop (1024px and up).
- Menu button appears only on phone and opens the links.
- Table turns into stacked cards on phone.
- Plugin sits below the main content on small screens and beside it on desktop.
- The upload form has no backend yet. Pressing "Redact and add to queue" does nothing until a server is added.
- All names in the plugin and queue are made-up sample data.

## Known limits

- Fonts load from Google Fonts. Offline, the page falls back to system fonts.
- Dragging a file onto the drop area highlights it and the file picker works, but nothing is sent anywhere.
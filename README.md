**Blind-screening applicant tracking system**
Domain mix: HR + ethics + access control
• Scenario: A company wants to reduce bias in first-round resume screening.
• Build: Job posts, applications, structured scoring rubric, stage pipeline, interviewer feedback,
audit log.
• Hard part: Field-level access control: screeners must not see name, gender, photo or college
until shortlisting. The API, not only the UI, must hide them.
• Acceptance test: Direct API calls by a screener never return hidden fields; every reveal is logged.


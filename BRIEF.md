# Label Check: brief

Run `/greenfield` in AUTONOMOUS mode in this folder (it includes the `/new-project` repo setup).

## Idea
A supplement label checker for nutrition-store customers and staff. A person scans a label with the camera, or types its ingredients. The phone checks them against that person's own medication list, which is stored ONLY on the phone, and flags known interactions with a plain "ask your pharmacist about…" note. It never diagnoses and never says something is safe. The on-device model (Gemini Nano through Firebase AI Logic hybrid inference) reads the label and does the matching, so the medication list never leaves the phone. The cloud is used only for de-identified ingredient lookups. Every AI result shows where it ran.

**Settle this first:** it is health information. Interaction flags must come from a cited, trustworthy, licensable data source, such as a public NIH/NLM or ODS dataset, never from the model's own judgment. The model only extracts and matches. Show clear disclaimers. If no usable data source exists, tell the owner before building.

Platform: Android (the demo phone is a Galaxy S26 Ultra with Gemini Nano 4); Chrome web is optional.
Firebase: AI Logic hybrid inference (called at runtime), App Check (debug tokens accepted), Remote Config, and Auth and Firestore only where they fit without storing medication data.

## Contest (Firebase #BuildHybridAI, Devpost)
- Due 2026-11-30 at 2:00 PM PT (4:00 PM CST).
- Judges score four equal criteria: technical implementation, design, potential impact, and quality of the idea. They may judge from the video alone.
- Required: a public GitHub repo with an OSI license (Apache-2.0 preferred), Firebase AI Logic called in the code, App Check, free to use, and a YouTube demo of 3 minutes or less. No secrets or PII in the repo.
- The owner runs a nutrition/supplement shop, so this comes from their own industry.
- Must be substantially different from Pocket Builder (`C:\Users\peter\pocket-builder`). Its `modules/pocket-ai` and App Check setup are working references; do not copy the product.

## Rules
- Its own Firebase project (the owner creates it).
- Light theme by default.
- Caps: 400 code lines per file, 100 per function.
- Phone builds use the EAS `preview` profile only.
- Keep the interview short.
- Never deploy, push or make the repo public.

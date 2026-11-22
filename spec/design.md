# Design

Feel: a calm, clean pharmacy counter. Trustworthy and plain, never alarming, never cheerful about safety.

- **Theme:** light by default (white `#FFFFFF` background, very light grey `#F5F7F8` surfaces); dark
  follows the system setting.
- **One accent:** teal `#0F766E` for primary actions, links and focus.
- **Flags:** amber. Card background `#FFF7E6`, border `#F59E0B`, an outline "info" icon (not a warning
  triangle). Text stays dark grey for contrast (WCAG AA at least).
- **Forbidden:** green check marks, green "safe" states, red/green pairs, emoji, exclamation marks in
  results, any wording that reassures.
- **Type:** system font; body 17 sp, headings 22-28 sp; line height 1.4. Respect the system font scale.
- **Density:** roomy. One primary action per screen, full-width buttons at least 48 dp tall, 16 dp gutters.
- **Home:** three big actions (Scan label, Scan barcode, Type ingredients), a "My medications" row
  showing the count, a smaller "Quick check for someone else" entry, and Sources / Settings in the header.
- **Badges:** small pill under each AI or lookup step: phone icon + "Read on this phone", cloud icon +
  "Read in Google's cloud", "Matched by text search (no AI)", "From NIH label database".
- **Disclaimer footer** on every result: one line, always visible, links to the full disclaimer.
- **Tone:** plain English, short sentences, second person ("your medications"). "Ask your pharmacist
  about …" is the app's only call to action in a flag. A quoted source sentence may contain the source's own
  advice; it stays unchanged (constitution 2), inside quotation marks and attributed.
- **Quick check** uses a distinct banner (light blue `#EFF6FF`) saying "Not saved. Cleared when you leave."
- Phone-first (Galaxy S26 Ultra, portrait). Web is a centred 480 px column.

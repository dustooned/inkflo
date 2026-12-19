# inkflo accessibility

Two parts: the public **accessibility statement**, then the **conformance report** (a plain VPAT-style
table) that a college can attach to a procurement review.

Product: inkflo, a browser app for making comics and illustrated books (no account, no server).
Report date: 2026-12-18. Evaluated: the build on `main` after the 2026-12-18 accessibility pass, in Chromium.
Standard: **WCAG 2.2 Level A and AA**. This also covers WCAG 2.1 AA, the level named by the revised
ADA Title II rule.

---

## Accessibility statement

inkflo aims to meet WCAG 2.2 Level AA. We test every build automatically and fix what we find.
inkflo is a drawing tool, so some parts of it depend on pointer or pen drawing. We list the gaps
below instead of claiming full conformance.

**What works**
- The whole interface, apart from drawing itself, can be used with a keyboard. Focus is always visible.
- Text and controls meet AA contrast. The names screen readers announce include the words on screen.
- Menus and dialogs have names, and Escape closes them.
- Motion respects the "reduce motion" setting.
- Each page can carry a description of its art (**Alt** on the page card in the book view). It is written into
  tagged PDFs and into the web publish kit, followed by the page's lettering.

**Known gaps**
- Drawing, painting, and moving art on the canvas need a pointer, pen or touch. There is no keyboard way to draw a stroke.
- The canvas itself is not described to screen readers while you work. Page structure is exposed only in
  the book view and in exports.
- Exported PDFs are made of page images with alt text. They are tagged, but their text is not live text.
  The web publish kit (an HTML reader) is the more accessible format.
- The interface is in English, and exported PDFs are marked `en-US`.
- Screen-reader testing of the interface has not been done by a person yet. See "How this was tested".

**Tell us about a problem.** Contact: _add a contact address before this is sent to a college_.
We aim to reply within 5 business days.

---

## Conformance report (WCAG 2.2 A and AA)

Levels: **Supports**, **Partially Supports**, **Does Not Support**, **Not Evaluated**, **Not Applicable**.
"Supports" is claimed only where automated testing passes and nothing known contradicts it.

### How this was tested
- axe-core 4 with the `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa` rules, run on the book
  view and on all five desks, closed and with every menu and popover open. Zero violations. The test is
  `e2e/a11y.e2e.mjs` and runs on every pull request.
- One-time deep crawl (2026-12-18): menus inside menus, dialogs, tool settings, right-click menus, export formats and page templates, in all four interface layouts, at phone width and on the example comic. Zero violations after fixes.
- Automated check (2026-12-18) that closing a menu or dialog, or choosing from one, returns keyboard focus to what opened it. The test is
  `e2e/keyboard-focus.e2e.mjs` and runs on every pull request.
- Automated keyboard walk of each desk: every Tab stop is visible, named and shows focus. The export
  dialog keeps focus and closes on Escape.
- The library, this statement and the manual get the same axe rules in light and dark, plus a check that no heading level is skipped.
- Each desk is checked for a title, one main landmark, a working skip button, and that desk tabs stay reachable with no sideways page
  scroll at 640 px and 320 px (a 1280 px window at 200% and 400% zoom).
- Unit tests for the PDF structure (tags, alt text, language).
- **Not done:** testing with NVDA, JAWS or VoiceOver; testing PDFs in Acrobat or PAC; testing by disabled users.
  Automated tools find roughly a third of WCAG issues, so entries marked "Supports" on that evidence alone
  are a good-faith claim, not a guarantee.

### Principle 1: Perceivable
| Criterion | Level | Notes |
|---|---|---|
| 1.1.1 Non-text Content | Partially Supports | Controls are named. Page art has author-written alt text in exports; it is optional and empty by default. The live canvas has no text alternative. |
| 1.2.1–1.2.5 Time-based media | Not Applicable | inkflo plays and exports no video or audio files. Motion comics are handed to 2Dope as project files. |
| 1.3.1 Info and Relationships | Supports | Landmarks, headings, labels, roles and states pass axe. Canvas excluded (see 1.1.1). |
| 1.3.2 Meaningful Sequence | Supports | DOM order matches visual order in the interface. |
| 1.3.3 Sensory Characteristics | Supports | Controls are named, not described by shape or position alone. |
| 1.3.4 Orientation | Supports | No orientation lock. |
| 1.3.5 Identify Input Purpose | Not Applicable | No personal-data forms. |
| 1.4.1 Use of Color | Partially Supports | Tool and layer state also uses text or shape. Not every art-tool swatch has a text name. |
| 1.4.2 Audio Control | Not Applicable | No autoplaying audio. |
| 1.4.3 Contrast (Minimum) | Supports | axe: no failures after the 2026-12 token changes. |
| 1.4.4 Resize Text | Supports | Browser zoom to 200% keeps every desk usable (tested). On the canvas desks Ctrl/Cmd with + and - zoom the canvas; Display > Accessibility > "Zoom keys enlarge the whole app" gives them back to the browser. |
| 1.4.5 Images of Text | Not Applicable | The app's own interface uses live text. Exported art may contain lettering the user draws. |
| 1.4.10 Reflow | Partially Supports | At 320 px the page does not scroll sideways and all desk tabs stay reachable (tested). Tool bars scroll within themselves, and the canvas is two-dimensional by nature. |
| 1.4.11 Non-text Contrast | Supports | Controls and focus indicators pass axe. Art content excluded. |
| 1.4.12 Text Spacing | Supports | Checked on all five desks with the WCAG spacing values: no controls cut off or pushed off-screen. |
| 1.4.13 Content on Hover or Focus | Partially Supports | Tooltips are dismissible with Escape and do not block input. Hover persistence not fully verified. |

### Principle 2: Operable
| Criterion | Level | Notes |
|---|---|---|
| 2.1.1 Keyboard | Partially Supports | Interface, menus, dialogs and export are keyboard-operable. Drawing and direct canvas manipulation are not. |
| 2.1.2 No Keyboard Trap | Supports | Tab walk and dialog test pass. |
| 2.1.4 Character Key Shortcuts | Supports | Display > Accessibility > "Single-key shortcuts" turns them off. |
| 2.2.1 Timing Adjustable | Supports | No time limits. |
| 2.2.2 Pause, Stop, Hide | Supports | Motion respects reduced-motion. |
| 2.3.1 Three Flashes | Not Evaluated | The app adds no flashing UI. Exported animation is the author's own content. |
| 2.4.1 Bypass Blocks | Supports | Each desk has a "Skip to the page" button first in Tab order, a main landmark and headings. |
| 2.4.2 Page Titled | Supports | The title names the screen, desk and page. |
| 2.4.3 Focus Order | Supports | Fixed 2026-12-18: closing a window or choosing from a menu could drop focus at the top of the page. |
| 2.4.4 Link Purpose (In Context) | Supports | |
| 2.4.5 Multiple Ways | Not Applicable | Single-page app. |
| 2.4.6 Headings and Labels | Supports | |
| 2.4.7 Focus Visible | Supports | Checked on every Tab stop of every desk. |
| 2.4.11 Focus Not Obscured (Minimum) | Not Evaluated | |
| 2.5.1 Pointer Gestures | Partially Supports | Canvas pan and zoom have keyboard and button alternatives. Pinch and twist also exist. |
| 2.5.2 Pointer Cancellation | Not Evaluated | |
| 2.5.3 Label in Name | Supports | Fixed 2026-12; axe passes. |
| 2.5.4 Motion Actuation | Supports | No device-motion input. |
| 2.5.7 Dragging Movements | Partially Supports | Panel cutting, resizing and layer reordering have drag as the main route. Keyboard routes exist for some, not all. |
| 2.5.8 Target Size (Minimum) | Supports | axe `target-size`, closed desks. Open menus overlap controls behind them by design. |

### Principle 3: Understandable
| Criterion | Level | Notes |
|---|---|---|
| 3.1.1 Language of Page | Supports | |
| 3.1.2 Language of Parts | Not Applicable | |
| 3.2.1 On Focus | Supports | |
| 3.2.2 On Input | Supports | |
| 3.2.3 Consistent Navigation | Supports | The five desks share one frame. |
| 3.2.4 Consistent Identification | Supports | |
| 3.2.6 Consistent Help | Not Applicable | |
| 3.3.1 Error Identification | Supports | Errors are shown as text. |
| 3.3.2 Labels or Instructions | Supports | |
| 3.3.3 Error Suggestion | Partially Supports | Most export and import errors say what to change. |
| 3.3.4 Error Prevention | Supports | Deletes are undoable or confirmed. There is one undo stack per book. |
| 3.3.7 Redundant Entry | Supports | |
| 3.3.8 Accessible Authentication (Minimum) | Not Applicable | No accounts or sign-in. |

### Principle 4: Robust
| Criterion | Level | Notes |
|---|---|---|
| 4.1.2 Name, Role, Value | Supports | axe passes on all screens tested. Fixed 2026-12-18: names of two dialogs, roles of the gestures table. |
| 4.1.3 Status Messages | Partially Supports | Save state and toasts use live regions. Not every status change is announced. |

(WCAG 2.2 removed 4.1.1 Parsing.)

### Exported documents
| Output | Level | Notes |
|---|---|---|
| Web publish kit (HTML reader) | Partially Supports | Page images have alt text (title, author description, lettering). Alt text is only as good as what the author writes. Reader controls were not manually tested with a screen reader. |
| PDF (print, booklet, spreads, publishing) | Partially Supports | Tagged figures with alt text, structure tree, document language and title. Pages are images; text is not live. Not verified in Acrobat or PAC. |
| PSD, PNG and image exports | Not Applicable | Image files carry no alt text. |

### Next steps we are tracking
1. Screen-reader testing (NVDA and VoiceOver) of the interface and of the web kit.
2. PDF check in Acrobat or PAC.
3. Keyboard routes for panel cutting and layer reordering (2.5.7, 2.1.1).
4. Focus-not-obscured and pointer-cancellation checks.

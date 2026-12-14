# Grades

**Engine — `lib/grades.ts`** (pure, no React). It mirrors how Canvas computes a course total:

- *Current grade* counts **graded work only**; *final grade* counts **ungraded work as 0**.
- Weighted course: `Σ(weight × group %) / Σ(weights of groups that have counted work)`.
  Plain course: `Σ points earned / Σ points possible`. A "weighted" course whose weights are all 0 falls back to the
  plain total.
- Per group: **drop rules** (lowest N, highest N, never-drop list) apply by *percentage*; the last remaining item is
  never dropped. Excused and "omit from final grade" items are ignored. Extra credit (0-point assignment with a score)
  adds to earned only.
- Functions: `toModel` (Canvas JSON → model), `computeGrade` (current, final, per-group stats, supports what-if
  `overrides` and `onlyGraded`), `gradeTrend` (replays the grade assignment by assignment in grading order),
  `neededAverage` (binary search for the average score needed on remaining work to reach a target; not on the page
  since Oct 31, 2026, kept tested), `medianComparison` (your graded work re-scored at each assignment's class median),
  `classPercentile` (your estimated percentile; see below), `classGradeEstimate` (the same re-scoring at each
  assignment's min, mean, median and max, for the grade card's track) and `groupShares` (each group's share of the
  total: its weight in a weighted course, its share of the points possible otherwise; empty groups included).

**Page — `CourseGradesPage.tsx`:** on top, grade over time (`GradeTrendChart`, two thirds wide) with the grade card
(`CourseGradeCard` in `components/GradeCard.tsx`: current grade ring, letter, estimated class percentile, and the class's
estimated low/mean/median/high on a track) and the work status card beside it; below, the assignment table with filters
and per-row what-if inputs (the what-if bar also shows "if the rest were zero"). Each category heads its rows in a
rounded band with its share of the grade (`groupShares`) and your current percent in it; in the **All** view empty
categories show too ("Nothing in this category yet."). The table uses separate borders (`border-separate
border-spacing-0`) so cells can be rounded: backgrounds and row lines are on the cells. A hovered row gets rounded outer corners, and the
lines above and below it are hidden while it is hovered (`[tr:hover+tr>&]:border-transparent`) so they do not cut across
the rounded ends. The assignment's name is a link to
the assignment (underlined on hover); a click anywhere else on the row (the arrow before the name included, but not the
what-if box) opens `GradeRowDetails` under it, one row at a time; the open row and its panel share one background
(`OPEN_BG`: `bg-surface-2`, opaque so the fade band can blend into it: lighter than the card in dark mode so it reads
as raised rather than a hole, the page's gray in light mode) with rounded outer corners and the cards' `edge` around the
two (`OPEN_BORDER`: a faint line in dark mode, none in light; set per side so a row line's color does not tint a cell's
other sides; every row's first and last cells carry a transparent side border so opening one does not shift the
columns): `SubmissionCard` and `FeedbackCard` side by side in a box at
most 28rem high that never scrolls: what does not fit is cut off, and **View assignment** leads to the rest. Every
panel ends the same way (the owner's call, Nov 23, 2026): a band at the bottom (`h-16`) that fades the content out and
is that link, its text centered at its foot; on hover the band darkens in both themes (`hover:brightness-95`, `dark:hover:brightness-75`). The box keeps the band's height free under
its content (`pb-16`), so when everything fits the band lies over that empty space only (nothing faded, the reply
button still clickable); when it does not, the band lies over the cut-off part, which is what you click to read on (what
lies under it, such as a cut-off reply box, cannot be clicked there). No measuring is needed to draw the band. The box is
`overflow-clip`, not `overflow-hidden`, so nothing can scroll it (focus moving into a hidden reply box, a drag that
selects text, a script), which used to slide cut-off content up under the band where it could be clicked; and
`useInertBelow` makes every control that is cut off or under the band `inert`, so Tab skips it too (re-checked when the
box or its content changes size or content). The reply box (with a token) is
always rendered, by the owner's choice (Nov 19, 2026), even when the panel's height cuts it off partly or completely.
(Showing it only when it fit was tried first and dropped.) `w-0 min-w-full` keeps it from
widening the table's columns when it opens. Opening it is reading the feedback (`useOpenFeedback`). Rows with unread feedback have a dot and
say what is new (`useNewFeedbackKind`): **New grade**, **New feedback** (comments from someone else) or both; each filter
holding one has a dot. With Canvas's read state, comments are new when Canvas counts unread ones and the grade when the
submission is unread and graded with no unread comments (a rubric score alone shows as the grade); graded with unread
comments, the row loads the submission's comments (`ResolvedGradeLabel`, the same cached request the panel uses) and
decides as the assignment page does (`newFeedbackFromCanvas`). With the record kept here only grades can be new: a
list's submissions carry no comments. The "if the rest were zero", points,
group breakdown and goal cards were dropped on Oct 31, 2026 (the owner's layout). **The current grade is Canvas's own**
(`computed_current_score`); our engine is used for everything else. If our current grade differs from Canvas's by more than 0.6 points, the page shows a
"Rebuilt here from your scores: X%" note rather than hiding the discrepancy. In extension mode the totals are Canvas's
own when the captured course data carried them or the Grades page showed its total (`extension-edition` only); otherwise
`extensionApi/` works them out with this same engine from the captured scores and sets `estimated: true` on the
enrollment. The page then treats them as not Canvas's (no mismatch note, which would compare the engine with itself)
and says "Worked out by Courseline from the scores it has seen" under the current grade. Token mode never sets
`estimated`. What-if scores live only in component
state — they are never sent to Canvas.

**Class percentile (estimate).** When any graded assignment has `score_statistics`, the grade card shows your
estimated percentile in the class (`classPercentile`: the class's grade at the lowest, lower quartile, median, upper
quartile and highest score of every assignment, each worked out like the median below, with your grade placed between
them; the quartiles only when every assignment has them; as if students kept the same rank on every assignment, so it
spreads the class out more than it really is). Under it the track shows the class's estimated low, mean, median and
high course grade (`classGradeEstimate`: the grade you would have if every graded assignment had scored exactly that
statistic) and how many points you are above or below the median. The assignment table then also gets a **Class median** column (wide screens) with
each median and your difference. With a token the statistics come from `include[]=score_statistics` (absent when the
instructor hides distributions or the school's Canvas rejects the include). With the extension they are read from the
Grades page's statistics table and kept only when `sensibleStatistics(stats, points)` accepts them (every number in
order, the mean in range, and when the assignment has points, the median at most 5 times them and the high at most
10 times them: a misread is off by a factor of 10, 100 or 1000, while real extra credit on a small bonus item is not). Canvas publishes no course-level median, so this is the median *of each assignment*, not of the students'
totals: an estimate, labelled as one. In extension mode a median can differ slightly from the token version's,
because the Grades page shows statistics rounded to two decimals; that rounding cannot be undone. Both numbers use only the graded assignments that have statistics (the tile
says "Based on N of M" when some do not), so the comparison is like for like.

**Chart — `GradeTrendChart.tsx`:** hand-written SVG (no chart library). One series, 2 px line, 10% area wash, end
label, crosshair that snaps to the nearest point, keyboard (arrow keys / Home / End), and a screen-reader-only table of the same data (no visible table button). The x axis
is time: each grade sits at its date (`gradedAt`, else `dueAt`), the axis runs from the first one to today (`now`), and
its date ticks are evenly spaced in time; undated grades sit at the first dated one, and with no dates at all the points
are spaced by order. The line is a step line (the grade holds flat until the next one is graded, then on to today). The
y axis is always 0-100% (higher only when extra credit passes 100). It is drawn to the size of its card (`useSize`;
the card stretches to the tiles beside it), never under 240 px tall. Tested in `GradeTrendChart.test.tsx`.

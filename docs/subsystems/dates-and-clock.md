# Dates, times and the computer's clock

Dates follow the app language (`getLocale()`); the 12/24-hour clock and the first weekday follow the computer
(`lib/systemClock.ts`), or what the student picks in Settings → General → **Date and time**. No browser API tells a page
about those settings: `Intl` in Chrome on a Mac says 12-hour for English (US) with the 24-hour switch on.

Each setting comes from the first of these that has it:

1. **The student's choice**, `courseline.clock` (`loadClockChoice` / `saveClockChoice`; exported with the settings). It
   applies at once.
2. **The dev server**, `npm run dev` on macOS only: the `courseline-system-clock` plugin in `vite.config.ts` calls
   `readSystemClock()` (`lib/systemClockServer.ts`: `defaults read -g` for `AppleLocale`, `AppleICUForce24HourTime`,
   `AppleICUForce12HourTime` and `AppleFirstWeekday`; 2 s per read) on every page load and writes
   `<meta name="courseline-clock" content="{locale, hourCycle, firstDay}">` into `index.html`. A built app has no tag.
   `parseClock` drops anything malformed.
3. **The browser's own time field**, for the 12/24-hour clock, when there is no tag (the hosted site):
   `measuredHourCycle()` draws an `<input type="time">` out of sight (`.clock-probe` in `index.css`), because the browser
   draws that the way the computer is set, and tells from its width whether it has AM/PM (`hourCycleFromWidth`: about 5
   characters or 8 and more). It works in Chrome on a Mac (Dec 19, 2026). Not used in Safari, which draws the region's
   clock whatever the Mac is set to (Dec 20, 2026: the time field in any page language, `Intl` and the rest all said
   12-hour on a Mac set to 24-hour), nor in Firefox (it draws other things inside the field). Nothing like it exists for
   the first weekday.
4. **The time zone**, for the clock in browsers that do not tell: 24-hour in Europe (`zoneUses24h`; not Greece, Cyprus or
   Albania), so a browser in US English in Spain gets 24-hour. This and the region are guesses: `clockIsGuessed()` is
   true, and Settings says so under the picker.
5. **The region**: the tag's `locale`, else `navigator.language`, through `Intl`.

What the computer says is read once per page load and cached (`resetClock()` for tests), so a change in System Settings
shows after a reload.

**Using them.** `withClock(options)` adds the `hourCycle` to any format that shows the hour (`formatDue` in
`lib/format.ts`, the Messages times); pass every new format with `hour` through it. `weekStartDay(fallback)` sets the
calendar's first column; `CalendarPage` passes Monday for Spanish and Sunday otherwise, used only when nothing above
knows. The browser's own date and time fields (adding a calendar event) always follow the computer, not the choice.

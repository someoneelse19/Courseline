# Dates, times and the computer's clock

Dates follow the app language (`getLocale()`); the 12/24-hour clock and the first weekday follow the computer
(`lib/systemClock.ts`), because browsers do not expose those settings (Chrome on a Mac shows "3:06 PM" with the
24-hour switch on).

- **Where the settings come from.** Only `npm run dev`: the `courseline-system-clock` plugin in `vite.config.ts` calls
  `readSystemClock()` (`lib/systemClockServer.ts`: `defaults read -g` for `AppleLocale`, `AppleICUForce24HourTime`,
  `AppleICUForce12HourTime` and `AppleFirstWeekday`; macOS only, 2 s per read) on every page load and writes
  `<meta name="courseline-clock" content="{locale, hourCycle, firstDay}">` into `index.html`. A built app (either
  edition) has no tag.
- **Reading them.** `parseClock` drops anything malformed. What the tag does not say comes from the region (the tag's
  `locale`, else `navigator.language`) through `Intl`. Read once per page load and cached (`resetClock()` for tests).
- **Using them.** `withClock(options)` adds the `hourCycle` to any format that shows the hour (`formatDue` in
  `lib/format.ts`, the Messages times); pass every new format with `hour` through it. `weekStartDay(fallback)` sets the
  calendar's first column; `CalendarPage` passes Monday for Spanish and Sunday otherwise, used only when neither the
  tag nor the browser knows.

const TODAY_FILL = 'bg-accent-600 font-semibold text-white dark:bg-accent-300 dark:text-black';

/**
 * How a day's number is marked, on phone and computer alike. `clicked` is the clicked day, or null when there is none.
 * The shape tells the two apart, not only the color, as any color can be the accent: a filled circle is the clicked day,
 * a ring in the accent color is today, and today clicked is filled in the accent color with a ring inside. With no
 * clicked day, today is filled (`TODAY_ALONE`), as nothing else is. In dark mode the fill is the light accent with a dark
 * number: a dark accent would not be seen on the black page, and only the ring would be left, as on a day that is not clicked.
 */
export function dayMark(day: string, today: string, clicked: string | null): string {
  if (day === today) {
    if (!clicked) return TODAY_ALONE;
    if (day === clicked) return `${TODAY_FILL} shadow-[inset_0_0_0_1.5px_var(--color-accent-600),inset_0_0_0_3px_white] dark:shadow-[inset_0_0_0_1.5px_var(--color-accent-300),inset_0_0_0_3px_black]`;
    return 'font-bold text-accent-700 inset-ring-2 inset-ring-accent-600 dark:text-accent-300 dark:inset-ring-accent-300';
  }
  return day === clicked ? 'bg-label font-semibold text-page' : '';
}

/** Today where no day is clicked: filled, as nothing else is. */
export const TODAY_ALONE = TODAY_FILL;

/**
 * The band behind days that are on screen together (the small month's week, the phone's two days). Gray, never the
 * accent, which is today's; with high contrast it has an outline too, as the gray alone is faint.
 */
export const DAYS_BAND = 'rounded-full bg-fill in-data-[contrast=more]:inset-ring in-data-[contrast=more]:inset-ring-separator';

/** The name of today's day, month or year, as text. */
export const TODAY_TEXT = 'text-accent-700 dark:text-accent-300';

const TODAY_FILL = 'bg-accent-600 font-semibold text-white dark:bg-accent-300 dark:text-black';

/**
 * How a day's number is marked, on phone and computer alike. The shape tells the two apart, not only the color, as any
 * color can be the accent: a filled circle is the selected day, a ring in the accent color is today, and today selected
 * is filled in the accent color with a ring inside. In dark mode the fill is the light accent with a dark number: a dark
 * accent would not be seen on the black page, and only the ring would be left, as on a day that is not selected.
 */
export function dayMark(today: boolean, selected: boolean): string {
  if (today && selected) return `${TODAY_FILL} shadow-[inset_0_0_0_1.5px_var(--color-accent-600),inset_0_0_0_3px_white] dark:shadow-[inset_0_0_0_1.5px_var(--color-accent-300),inset_0_0_0_3px_black]`;
  if (selected) return 'bg-label font-semibold text-page';
  if (today) return 'font-bold text-accent-700 inset-ring-2 inset-ring-accent-600 dark:text-accent-300 dark:inset-ring-accent-300';
  return '';
}

/** Today where no day is selected (a year, the phone's months without a list): filled, as nothing else is. */
export const TODAY_ALONE = TODAY_FILL;

/** The name of today's day, month or year, as text. */
export const TODAY_TEXT = 'text-accent-700 dark:text-accent-300';

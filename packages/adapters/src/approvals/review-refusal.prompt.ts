/**
 * What the bot reads when Auto Review does not allow a call. Nobody was asked, so the bot may look
 * for a safer way. `reason` is the checker's own sentence, and a checker may give none.
 */
export function reviewRefusalError(reason: string | undefined): string {
  const stated = reason?.trim();
  const why = stated ? ` Reason: ${/[.!?]$/.test(stated) ? stated : `${stated}.`}` : "";
  return `The approval check did not allow this action.${why} Try a safer way if one would do the job, or tell the user what you need.`;
}

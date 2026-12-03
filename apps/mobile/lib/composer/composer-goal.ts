import type { ComposerMentionBinding, ComposerMentionQuery } from "@rakazo/core";
import { removeComposerSlashQuery } from "@rakazo/core";

const GOAL_COMMAND = "/goal ";

/** The draft with `/goal ` in place of its `/query` and the caret after it, for the condition to follow. */
export function composerGoalDraft(
  text: string,
  query: ComposerMentionQuery,
  bindings: readonly ComposerMentionBinding[],
) {
  const removed = removeComposerSlashQuery(text, query, bindings);
  const at = removed.caret;
  const shift = GOAL_COMMAND.length;
  return {
    text: removed.text.slice(0, at) + GOAL_COMMAND + removed.text.slice(at),
    // The query sat outside every mention, so each one is wholly before or after the insert.
    bindings: removed.bindings.map((binding) =>
      binding.start < at
        ? binding
        : { ...binding, start: binding.start + shift, end: binding.end + shift },
    ),
    caret: at + shift,
  };
}

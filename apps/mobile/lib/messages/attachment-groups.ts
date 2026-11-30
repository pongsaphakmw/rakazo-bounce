import type { MessageBlock } from "@rakazo/contracts";
import { consecutiveImageRun } from "@rakazo/contracts";
import { chartPicture, isInlineImageBlock } from "./inline-image";

type InlineImageBlock = Extract<MessageBlock, { kind: "image" }>;

/** The blocks a bubble draws as attachments: pictures and files. */
type AttachmentBlock = InlineImageBlock | Extract<MessageBlock, { kind: "file" }>;

type AttachmentGroup =
  | { kind: "single"; attachment: AttachmentBlock; index: number }
  | { kind: "pictures"; pictures: InlineImageBlock[]; index: number };

/**
 * The message's attachments in order, with each run of consecutive inline pictures gathered into
 * one group so the bubble draws them as one stack. A lone picture stays single. A chart stored as
 * a picture is a single attachment of its own, never part of a stack, which would crop it.
 */
export function attachmentGroups(blocks: readonly MessageBlock[]): AttachmentGroup[] {
  const groups: AttachmentGroup[] = [];
  blocks.forEach((block, index) => {
    if (block.kind === "chart") {
      const picture = chartPicture(block);
      if (picture) groups.push({ kind: "single", attachment: picture, index });
      return;
    }
    if (block.kind !== "image" && block.kind !== "file") return;
    if (!isInlineImageBlock(block)) {
      groups.push({ kind: "single", attachment: block, index });
      return;
    }
    // The later pictures of a run are drawn with its first.
    const run = consecutiveImageRun(blocks, index, isInlineImageBlock);
    if (!run) return;
    groups.push(
      run.length > 1
        ? { kind: "pictures", pictures: run, index }
        : { kind: "single", attachment: block, index },
    );
  });
  return groups;
}

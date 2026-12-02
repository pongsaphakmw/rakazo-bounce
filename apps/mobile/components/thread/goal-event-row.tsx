import { Pressable, StyleSheet, Text } from "react-native";
import { mobileTokens } from "../../lib/appearance/appearance";
import type { GoalEventBlock } from "../../lib/messages/goal-event-label";
import { goalEventLabel } from "../../lib/messages/goal-event-label";
import { useThemedStyles } from "../../lib/native/native";
import type { MessageActionProps } from "./message-bubble";

/** The one-line chat rows for a goal that was set, paused, resumed, met, not possible or cleared. */
export function GoalEventRows({
  blocks,
  actionProps,
}: {
  blocks: GoalEventBlock[];
  actionProps: MessageActionProps;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable {...actionProps} style={styles.rows}>
      {blocks.map((block, index) => (
        <Text key={`${block.change}-${index}`} style={styles.label}>
          {goalEventLabel(block)}
        </Text>
      ))}
    </Pressable>
  );
}

function createStyles() {
  const tokens = mobileTokens();
  return StyleSheet.create({
    rows: { width: "100%", paddingVertical: 4, alignItems: "center" },
    label: { color: tokens.mutedForeground, fontSize: 13.5, textAlign: "center" },
  });
}

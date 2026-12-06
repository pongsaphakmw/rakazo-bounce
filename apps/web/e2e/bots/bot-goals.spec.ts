import { expect, test } from "@playwright/test";
import { asSystem, createDb, setGoal } from "@rakazo/db";
import {
  activeBotId,
  captureScreenshot,
  completeOnboarding,
  openBotPanel,
  rpc,
  signup,
} from "../helpers/helpers";

test("the bot panel lists its goal and its helpers' goals with where each stands", async ({
  page,
}, testInfo) => {
  await signup(page, `goals-${Date.now()}@rakazo.test`, "password12", "Goals");
  await completeOnboarding(page);
  const leadId = activeBotId(page);
  const me = await rpc<{ spaceId: string; userId: string }>(page, "me", {});
  const researcher = await rpc<{ id: string }>(page, "bots/create", {
    name: "Researcher",
    description: "",
    computerMode: "team",
  });
  const writer = await rpc<{ id: string }>(page, "bots/create", {
    name: "Writer",
    description: "",
    computerMode: "team",
  });

  const { prisma, pool } = createDb(process.env.DATABASE_URL!);
  const system = asSystem(prisma);
  try {
    // Bots the lead created; their goals show in its panel.
    await system.bot.updateMany({
      where: { id: { in: [researcher.id, writer.id] } },
      data: { parentBotId: leadId },
    });
    const seed = async (
      botId: string,
      condition: string,
      change: Parameters<typeof system.goal.update>[0]["data"],
    ) => {
      const thread = await system.thread.findUniqueOrThrow({ where: { botId } });
      const { goal } = await system.$transaction((tx) =>
        setGoal(tx, {
          spaceId: me.spaceId,
          userId: me.userId,
          botId,
          threadId: thread.id,
          sourceMessageId: null,
          condition,
          setBy: "user",
          maxTurns: 50,
        }),
      );
      await system.goal.update({ where: { id: goal.id }, data: change });
    };
    await seed(leadId, "Every page of the docs site loads without errors", {
      turns: 4,
      planDone: 2,
      planTotal: 5,
      planStep: "Check the pricing page links",
    });
    // Nothing has moved it for longer than a stall takes.
    await seed(researcher.id, "Collect three sources for each claim in the report", {
      turns: 7,
      updatedAt: new Date(Date.now() - 25 * 60_000),
    });
    await seed(writer.id, "Draft the launch notes from the merged changes", {
      status: "paused",
      pauseReason: "turn_limit",
      turns: 50,
    });
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }

  await page.reload();
  await openBotPanel(page);
  const panel = page.getByTestId("bot-settings");
  // Copy may not be in the translation catalogs yet, so rows are read by their goals and states.
  // The bot's own goal first, then a stuck goal ahead of a paused one.
  await expect(panel.getByRole("listitem")).toHaveText(
    [/Every page of the docs site/, /Collect three sources/, /Draft the launch notes/],
    { timeout: 15_000 },
  );
  await expect(panel.locator('[data-state="waiting"]')).toContainText(
    "Every page of the docs site",
  );
  await expect(panel.locator('[data-state="stalled"]')).toContainText("Collect three sources");
  await expect(panel.locator('[data-state="paused"]')).toContainText("Draft the launch notes");
  await captureScreenshot(page, testInfo, "bot-goals-panel");

  await panel.getByRole("button", { name: /Collect three sources/ }).click();
  await expect(page).toHaveURL(new RegExp(`/app/${researcher.id}`));
});

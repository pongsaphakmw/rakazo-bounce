import type { PrismaClient } from "../database/client.js";

type SearchProviderDbClient = Pick<
  PrismaClient,
  "userSearchCredential" | "userSearchProviderChoice"
>;

export function listUserSearchCredentials(
  prisma: Pick<PrismaClient, "userSearchCredential">,
  userId: string,
) {
  return prisma.userSearchCredential.findMany({
    where: { userId },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
}

export async function getUserSearchProviderChoices(
  prisma: Pick<PrismaClient, "userSearchProviderChoice">,
  userId: string,
) {
  const rows = await prisma.userSearchProviderChoice.findMany({
    where: { userId },
    orderBy: { position: "asc" },
  });
  return {
    primary: rows[0]?.provider ?? null,
    fallbacks: rows.slice(1).map((row) => row.provider),
  };
}

export async function writeUserSearchProviderChoices(
  tx: Pick<SearchProviderDbClient, "userSearchProviderChoice">,
  userId: string,
  orderedProviders: readonly string[],
) {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const provider of orderedProviders) {
    if (!provider || seen.has(provider)) continue;
    seen.add(provider);
    unique.push(provider);
  }
  await tx.userSearchProviderChoice.deleteMany({ where: { userId } });
  if (unique.length === 0) return;
  await tx.userSearchProviderChoice.createMany({
    data: unique.map((provider, position) => ({ userId, position, provider })),
  });
}

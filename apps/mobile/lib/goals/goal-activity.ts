import type { GoalActivity, GoalActivityCursor } from "@rakazo/contracts";
import { errorCode } from "@rakazo/core";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useFocusEffect, useIsFocused } from "expo-router";
import { useCallback } from "react";
import { useSpaceChanges } from "../api/roster-signals";
import { queryClient, rpcQuery } from "../query/query";

/**
 * A goal's activity log, newest first, a page at a time: read on focus and whenever the goal or
 * the runs in its chat change. `gone` once the goal was met, cleared or replaced.
 */
export function useGoalActivity(goalId: string) {
  const query = useInfiniteQuery(
    {
      queryKey: rpcQuery("goals/activity", { goalId }).queryKey,
      queryFn: (context) =>
        rpcQuery("goals/activity", {
          goalId,
          ...(context.pageParam ? { before: context.pageParam } : {}),
        }).queryFn(context as never) as Promise<GoalActivity>,
      initialPageParam: null as GoalActivityCursor | null,
      getNextPageParam: (page: GoalActivity) => page.nextCursor,
      enabled: false,
    },
    queryClient,
  );
  const { refetch } = query;
  useFocusEffect(
    useCallback(() => {
      if (goalId) void refetch();
    }, [goalId, refetch]),
  );
  const live = useIsFocused() && Boolean(goalId);
  useSpaceChanges("goals", refetch, live);
  useSpaceChanges("runs", refetch, live);
  const pages = query.data?.pages;
  return {
    goal: pages?.[0]?.goal ?? null,
    entries: pages?.flatMap((page) => page.entries) ?? null,
    error: query.error,
    gone: errorCode(query.error) === "NOT_FOUND",
    hasOlder: query.hasNextPage,
    loadingOlder: query.isFetchingNextPage,
    loadOlder: () => void query.fetchNextPage(),
  };
}

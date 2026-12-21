"use client";

import { useCallback, useSyncExternalStore } from "react";

const FAVORITES_KEY = "nocap_favorites_v1";
const RECENTS_KEY = "nocap_recent_v1";
const MAX_RECENTS = 16;

export interface RecentToolRecord {
  id: string;
  lastOpenedAt: number;
  count: number;
}

interface Snapshot {
  favorites: string[];
  recents: RecentToolRecord[];
}

const listeners = new Set<() => void>();
let cachedRawFavs = "";
let cachedRawRecs = "";
let cachedSnapshot: Snapshot = { favorites: [], recents: [] };
const SERVER_SNAPSHOT: Snapshot = { favorites: [], recents: [] };

function emitChange() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === FAVORITES_KEY || e.key === RECENTS_KEY || e.key === null) {
      emitChange();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

function readSnapshot(): Snapshot {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  try {
    const rawFavs = window.localStorage.getItem(FAVORITES_KEY) ?? "[]";
    const rawRecs = window.localStorage.getItem(RECENTS_KEY) ?? "[]";
    if (rawFavs === cachedRawFavs && rawRecs === cachedRawRecs) {
      return cachedSnapshot;
    }
    const parsedFavs = JSON.parse(rawFavs);
    const parsedRecs = JSON.parse(rawRecs);
    cachedRawFavs = rawFavs;
    cachedRawRecs = rawRecs;
    cachedSnapshot = {
      favorites: Array.isArray(parsedFavs)
        ? parsedFavs.filter((x): x is string => typeof x === "string")
        : [],
      recents: Array.isArray(parsedRecs)
        ? parsedRecs.filter(
            (x): x is RecentToolRecord =>
              Boolean(x) &&
              typeof x === "object" &&
              typeof x.id === "string" &&
              typeof x.lastOpenedAt === "number" &&
              typeof x.count === "number"
          )
        : [],
    };
    return cachedSnapshot;
  } catch {
    return SERVER_SNAPSHOT;
  }
}

export function toggleFavoriteTool(toolId: string): void {
  if (typeof window === "undefined") return;
  try {
    const { favorites } = readSnapshot();
    const next = favorites.includes(toolId)
      ? favorites.filter((id) => id !== toolId)
      : [toolId, ...favorites];
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
    emitChange();
  } catch {
    // ignore quota/private-mode storage errors
  }
}

export function recordToolVisit(toolId: string): void {
  if (typeof window === "undefined") return;
  try {
    const { recents } = readSnapshot();
    const existing = recents.find((r) => r.id === toolId);
    const next: RecentToolRecord[] = [
      { id: toolId, lastOpenedAt: Date.now(), count: (existing?.count ?? 0) + 1 },
      ...recents.filter((r) => r.id !== toolId),
    ].slice(0, MAX_RECENTS);
    window.localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
    emitChange();
  } catch {
    // ignore storage errors
  }
}

export function clearLocalToolkitData(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(FAVORITES_KEY);
    window.localStorage.removeItem(RECENTS_KEY);
    emitChange();
  } catch {
    // ignore
  }
}

export function useLocalToolkitState() {
  const snapshot = useSyncExternalStore(
    subscribe,
    readSnapshot,
    () => SERVER_SNAPSHOT
  );

  const isFavorite = useCallback(
    (id: string) => snapshot.favorites.includes(id),
    [snapshot.favorites]
  );

  return {
    favorites: snapshot.favorites,
    recents: snapshot.recents,
    isFavorite,
    toggleFavorite: toggleFavoriteTool,
    recordVisit: recordToolVisit,
    clearLocalData: clearLocalToolkitData,
  };
}

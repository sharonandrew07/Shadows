"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  DEFAULT_PREFS,
  loadIdentity,
  loadPrefs,
  saveIdentity,
  savePrefs,
  type Identity,
  type Prefs,
} from "@/lib/identity";

type Listener = () => void;

/** Minimal external store so localStorage-backed state hydrates without effects. */
function createStore<T>(load: () => T) {
  let value: T | undefined;
  let loaded = false;
  const listeners = new Set<Listener>();
  return {
    get(): T {
      if (!loaded) {
        value = load();
        loaded = true;
      }
      return value as T;
    },
    set(next: T) {
      value = next;
      loaded = true;
      listeners.forEach((l) => l());
    },
    subscribe(l: Listener) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

const identityStore = createStore<Identity>(loadIdentity);
const prefsStore = createStore<Prefs>(loadPrefs);

const serverIdentity = (): Identity | null => null;
const serverPrefs = (): Prefs => DEFAULT_PREFS;
const serverFalse = () => false;

/** The player's persistent identity (null during server render / hydration). */
export function useIdentity(): [Identity | null, (next: Identity) => void] {
  const identity = useSyncExternalStore<Identity | null>(identityStore.subscribe, identityStore.get, serverIdentity);
  const update = useCallback((next: Identity) => {
    saveIdentity(next);
    identityStore.set(next);
  }, []);
  return [identity, update];
}

/** Sound / minimap / control preferences, shared by the menu and the game. */
export function usePrefs(): [Prefs, (patch: Partial<Prefs>) => void] {
  const prefs = useSyncExternalStore(prefsStore.subscribe, prefsStore.get, serverPrefs);
  const update = useCallback((patch: Partial<Prefs>) => {
    const next = { ...prefsStore.get(), ...patch };
    savePrefs(next);
    prefsStore.set(next);
  }, []);
  return [prefs, update];
}

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (cb: Listener) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    [query],
  );
  const get = useCallback(() => window.matchMedia(query).matches, [query]);
  return useSyncExternalStore(subscribe, get, serverFalse);
}

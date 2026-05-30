"use server";

import {
  getCounterValue,
  incrementCounter,
  setCounterValue,
} from "@repo/db";

export async function getPersistedCounter() {
  return getCounterValue();
}

export async function decrementPersistedCounter() {
  return incrementCounter(-1);
}

export async function incrementPersistedCounter() {
  return incrementCounter(1);
}

export async function resetPersistedCounter() {
  return setCounterValue(0);
}

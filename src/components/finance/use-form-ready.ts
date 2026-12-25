"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

// Forms that depend on onSubmit must stay disabled until handlers are attached.
export function useFormReady() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

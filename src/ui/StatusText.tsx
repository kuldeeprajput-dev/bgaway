import { useSyncExternalStore } from "react";
import { createViewStore } from "../state/viewStore";

export type StatusKind = "" | "error" | "success";

export function createStatusView() {
  const store = createViewStore<{ message: string; kind: StatusKind }>({ message: "", kind: "" });
  return {
    ...store,
    show(message: string, kind: StatusKind = "") {
      store.setSnapshot({ message, kind });
    },
  };
}

export function StatusText({ id, view, as: Element = "span", className = "" }: {
  id: string;
  view: ReturnType<typeof createStatusView>;
  as?: "span" | "p";
  className?: string;
}) {
  const { message, kind } = useSyncExternalStore(view.subscribe, view.getSnapshot);
  return <Element id={id} className={["status-text", kind, className].filter(Boolean).join(" ")} role="status">{message}</Element>;
}

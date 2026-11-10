import { Fragment, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { KeyboardEvent } from "react";
import { createViewStore } from "../../state/viewStore";

export interface DropdownOption {
  key: string;
  label: string;
  description?: string;
  group?: string;
}

export function createDropdown(name: string, select: (key: string) => void) {
  const state = createViewStore<{ options: DropdownOption[]; selectedKey: string | null }>({
    options: [],
    selectedKey: null,
  });
  return {
    name,
    select,
    ...state,
    render(options: DropdownOption[], selectedKey: string | null) {
      state.setSnapshot({ options, selectedKey });
    },
  };
}

interface DropdownProps {
  id: string;
  className: string;
  triggerId?: string;
  listLabel: string;
  placeholder: string;
  controller: ReturnType<typeof createDropdown>;
}

export function Dropdown({ id, className, triggerId, listLabel, placeholder, controller }: DropdownProps) {
  const { options, selectedKey } = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const selected = options.find((option) => option.key === selectedKey);
  const [openDirection, setOpenDirection] = useState<"start" | "end" | null>(null);
  const open = selected !== undefined && openDirection !== null;
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

  function close(restoreFocus = false) {
    setOpenDirection(null);
    if (restoreFocus) trigger.current?.focus();
  }

  useLayoutEffect(() => {
    if (!open) {
      if (!selected) setOpenDirection(null);
      return;
    }
    const buttons = list.current?.querySelectorAll<HTMLButtonElement>("button");
    const active = list.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    (active ?? buttons?.[openDirection === "end" ? buttons.length - 1 : 0])?.focus();
  }, [open, openDirection, selected]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpenDirection(null);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    const { key } = event;
    if (!open && key !== "ArrowDown" && key !== "ArrowUp") return;
    if (!["ArrowDown", "ArrowUp", "Home", "End", "Escape"].includes(key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (key === "Escape") {
      close(true);
    } else if (!open) {
      setOpenDirection(key === "ArrowUp" ? "end" : "start");
    } else {
      const buttons = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = key === "Home" ? 0
        : key === "End" ? buttons.length - 1
        : key === "ArrowDown" ? Math.min(current + 1, buttons.length - 1)
        : Math.max(current - 1, 0);
      buttons[next]?.focus();
    }
  }

  const sections: { group?: string; items: DropdownOption[] }[] = [];
  for (const option of options) {
    const previous = sections[sections.length - 1];
    if (previous && previous.group === option.group) previous.items.push(option);
    else sections.push({ group: option.group, items: [option] });
  }
  const label = selected?.label ?? placeholder;
  const listId = id + "Options";

  return (
    <div
      id={id}
      className={className}
      ref={root}
      onKeyDown={handleKeys}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close();
      }}
    >
      <button
        ref={trigger}
        id={triggerId}
        className="model-select dropdown-trigger"
        type="button"
        aria-label={controller.name + ": " + label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        title={selected?.description ?? ""}
        disabled={!selected}
        onClick={() => setOpenDirection(open ? null : "start")}
      >
        <span>{label}</span><svg className="icon" aria-hidden="true"><use href="#icon-chevron" /></svg>
      </button>
      <div ref={list} id={listId} className={open ? "dropdown-options" : "dropdown-options hidden"} role="listbox" aria-label={listLabel}>
        {sections.map(({ group, items }, index) => {
          const buttons = items.map((option) => (
            <button
              key={option.key}
              type="button"
              tabIndex={-1}
              role="option"
              aria-selected={option.key === selectedKey}
              title={option.description || undefined}
              onClick={() => {
                close(true);
                controller.select(option.key);
              }}
            >
              {option.label}
            </button>
          ));
          return group ? (
            <div key={index} role="group" aria-label={group}>
              <span className="dropdown-group-heading" aria-hidden="true">{group}</span>
              {buttons}
            </div>
          ) : <Fragment key={index}>{buttons}</Fragment>;
        })}
      </div>
    </div>
  );
}

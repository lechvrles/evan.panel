import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import {
  filterMentionEmployees,
  formatMentionName,
  getMentionQuery,
  isCompletedMention,
} from "@/lib/mentions";

/**
 * ورودی متنی (input یا textarea) که با تایپ @ لیست همکاران را نشان می‌دهد.
 * onChange هم مثل input معمولی یک رویدادمانند { target: { value } } می‌گیرد
 * تا استفاده‌ی قبلی با set("notes") یا (e) => setX(e.target.value) بدون تغییر کار کند.
 */
export default function MentionField({
  value = "",
  onChange,
  employees = [],
  multiline = false,
  rows = 3,
  inputRef: externalRef,
  className,
  dropdownPlacement = "auto",
  onKeyDown,
  onClick,
  onKeyUp,
  ...rest
}) {
  const innerRef = useRef(null);
  const dropdownRef = useRef(null);
  const listId = useId();
  const [panel, setPanel] = useState(null);
  const [rect, setRect] = useState(null);
  const isOpen = !!panel;

  const assignRef = useCallback(
    (node) => {
      innerRef.current = node;
      if (typeof externalRef === "function") externalRef(node);
      else if (externalRef) externalRef.current = node;
    },
    [externalRef]
  );

  const syncQuery = useCallback(
    (el, text) => {
      if (!el || !employees.length) {
        setPanel(null);
        return;
      }
      const q = getMentionQuery(text, el.selectionStart ?? text.length);
      if (!q) {
        setPanel(null);
        return;
      }
      if (isCompletedMention(q.query, employees)) {
        setPanel(null);
        return;
      }
      const matches = filterMentionEmployees(employees, q.query);
      if (!matches.length) {
        setPanel(null);
        return;
      }
      setPanel((prev) => {
        const same = prev && prev.start === q.start && prev.end === q.end && prev.query === q.query;
        if (same && prev.matches.length === matches.length && prev.matches[0]?.id === matches[0]?.id) {
          return prev;
        }
        return {
          ...q,
          matches,
          activeIndex: same ? Math.min(prev.activeIndex, matches.length - 1) : 0,
        };
      });
    },
    [employees]
  );

  const handleChange = (e) => {
    onChange?.(e);
    syncQuery(e.target, e.target.value);
  };

  const handleClick = (e) => {
    onClick?.(e);
    syncQuery(e.target, e.target.value);
  };

  const handleKeyUp = (e) => {
    onKeyUp?.(e);
    if (["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key)) return;
    syncQuery(e.target, e.target.value);
  };

  const selectEmployee = (employee) => {
    const el = innerRef.current;
    const text = el ? el.value : String(value ?? "");
    const caret = el?.selectionStart ?? text.length;
    const q = getMentionQuery(text, caret) || panel;
    if (!q) return;
    const name = formatMentionName(employee);
    if (!name) return;
    const insertion = `@${name} `;
    const next = text.slice(0, q.start) + insertion + text.slice(q.end);
    onChange?.({ target: { value: next } });
    setPanel(null);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = q.start + insertion.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleKeyDown = (e) => {
    onKeyDown?.(e);
    if (!panel || e.defaultPrevented) return;
    if (e.nativeEvent?.isComposing) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setPanel((prev) =>
        prev ? { ...prev, activeIndex: (prev.activeIndex + 1) % prev.matches.length } : prev
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setPanel((prev) =>
        prev
          ? {
              ...prev,
              activeIndex: (prev.activeIndex - 1 + prev.matches.length) % prev.matches.length,
            }
          : prev
      );
    } else if (e.key === "Escape") {
      e.preventDefault();
      setPanel(null);
    } else if (e.key === "Enter" || e.key === "Tab") {
      if (e.key === "Tab" && e.shiftKey) return;
      e.preventDefault();
      const employee = panel.matches[panel.activeIndex] || panel.matches[0];
      if (employee) selectEmployee(employee);
    }
  };

  const updateRect = useCallback(() => {
    const el = innerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width });
  }, []);

  useLayoutEffect(() => {
    if (isOpen) updateRect();
    else setRect(null);
  }, [isOpen, updateRect]);

  useEffect(() => {
    if (!isOpen) return;
    const onScrollOrResize = () => updateRect();
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    const onPointerDown = (e) => {
      if (innerRef.current === e.target) return;
      if (dropdownRef.current?.contains(e.target)) return;
      setPanel(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [isOpen, updateRect]);

  let dropdownStyle = null;
  if (panel && rect && typeof window !== "undefined") {
    const width = Math.min(Math.max(rect.width, 240), 320, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const estimatedHeight = Math.min(260, 42 + panel.matches.length * 48);
    let top;
    if (dropdownPlacement === "top") {
      top = rect.top - estimatedHeight - 6;
      if (top < 8) top = rect.bottom + 6;
    } else if (dropdownPlacement === "bottom") {
      top = rect.bottom + 6;
    } else {
      const below = window.innerHeight - rect.bottom;
      top = below >= estimatedHeight + 8 ? rect.bottom + 6 : rect.top - estimatedHeight - 6;
    }
    top = Math.max(8, Math.min(top, window.innerHeight - estimatedHeight - 8));
    dropdownStyle = { top, left, width };
  }

  const commonProps = {
    ...rest,
    ref: assignRef,
    value,
    onChange: handleChange,
    onClick: handleClick,
    onKeyDown: handleKeyDown,
    onKeyUp: handleKeyUp,
    className,
    autoComplete: "off",
    "aria-autocomplete": "list",
    "aria-expanded": isOpen,
    "aria-controls": isOpen ? listId : undefined,
  };

  return (
    <>
      {multiline ? (
        <textarea {...commonProps} rows={rows} />
      ) : (
        <input {...commonProps} type="text" />
      )}

      {panel &&
        dropdownStyle &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={dropdownRef}
            id={listId}
            role="listbox"
            dir="rtl"
            style={dropdownStyle}
            className="fixed z-[100] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-xl"
          >
            <p className="px-3 pb-1 pt-2 text-[11px] text-muted-foreground">
              انتخاب همکار برای تگ کردن
            </p>
            <div className="max-h-56 overflow-y-auto p-1">
              {panel.matches.map((employee, index) => {
                const label = formatMentionName(employee);
                const active = index === panel.activeIndex;
                return (
                  <button
                    key={employee.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() =>
                      setPanel((prev) => (prev ? { ...prev, activeIndex: index } : prev))
                    }
                    onClick={() => selectEmployee(employee)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-right text-sm transition-colors",
                      active ? "bg-accent text-accent-foreground" : "hover:bg-accent/60"
                    )}
                  >
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                      {label.trim().charAt(0) || "?"}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{label}</span>
                      {(employee.position || employee.username) && (
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {employee.position || `@${employee.username}`}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

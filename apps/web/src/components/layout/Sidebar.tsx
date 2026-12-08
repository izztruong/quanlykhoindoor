"use client";

import { cn } from "@/lib/cn";
import { hasPermission } from "@/lib/permissions";
import type { AuthUser } from "@/types";
import { ChevronDown, Home, PanelLeftClose, PanelLeftOpen, Store, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { navSections, type NavItem, type NavSection } from "./nav-config";

interface SidebarProps {
  user: AuthUser;
  open: boolean;
  onClose: () => void;
}

// Độ rộng menu trên màn hình máy tính. Kéo mép phải tới dưới COLLAPSE_AT thì thu thành dải icon,
// kéo ra quá mốc đó thì mở lại. Bản điện thoại (< md) vẫn là ngăn trượt rộng cố định, không đọc mấy số này.
const RAIL_WIDTH = 64;
const MIN_WIDTH = 200;
const MAX_WIDTH = 400;
const DEFAULT_WIDTH = 256;
const COLLAPSE_AT = 140;
const STORAGE_KEY = "sidebar:v1";

interface StoredLayout {
  collapsed: boolean;
  width: number;
}

const clampWidth = (w: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(w)));

function readStoredLayout(): StoredLayout {
  const fallback = { collapsed: false, width: DEFAULT_WIDTH };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<StoredLayout> | null;
    if (!raw) return fallback;
    return {
      collapsed: raw.collapsed === true,
      width: typeof raw.width === "number" && Number.isFinite(raw.width) ? clampWidth(raw.width) : DEFAULT_WIDTH,
    };
  } catch {
    return fallback;
  }
}

// Dải icon chỉ có nghĩa trên màn hình rộng: ngăn trượt của điện thoại luôn hiện đủ chữ dù máy tính
// đang lưu trạng thái thu gọn.
const DESKTOP_QUERY = "(min-width: 48rem)";
function subscribeDesktop(onChange: () => void) {
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}
function useIsDesktop() {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

interface Flyout {
  label: string;
  top: number;
}

export function Sidebar({ user, open, onClose }: SidebarProps) {
  const pathname = usePathname();
  const isDesktop = useIsDesktop();
  // Ẩn từng mục thiếu quyền, rồi ẩn luôn nhóm không còn mục nào.
  const visibleSections = navSections
    .map((section) => ({ ...section, items: section.items.filter((item) => hasPermission(user, item.permission)) }))
    .filter((section) => section.items.length > 0);

  const [layout, setLayout] = useState<StoredLayout>(readStoredLayout);
  const [dragging, setDragging] = useState(false);
  const [flyout, setFlyout] = useState<Flyout | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  const railRef = useRef<HTMLElement | null>(null);

  const rail = isDesktop && layout.collapsed;

  // Nhóm nào chứa trang đang xem thì mở, bấm vào tiêu đề thì ghi đè, và mỗi lần đổi route thì
  // xoá hết ghi đè để nhóm của trang mới luôn hiện ra — nếu không, một nhóm đã thu tay sẽ giấu
  // mất chính mục vừa điều hướng tới. Cố tình so sánh lastPath ngay trong thân component chứ
  // không dùng useEffect: repo bật rule react-hooks/set-state-in-effect, và đây đúng là mẫu
  // React khuyến nghị để chỉnh state theo giá trị thay đổi.
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOverrides({});
    setFlyout(null);
  }

  const matches = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  // Chỉ tô MỘT mục: mục có href là tiền tố dài nhất. Không thì đang ở /orders/new cả "Danh sách đơn
  // hàng" (/orders) lẫn "Tạo đơn hàng" cùng sáng.
  const activeHref = visibleSections
    .flatMap((section) => section.items)
    .filter((item) => matches(item.href))
    .reduce<string | null>((best, item) => (!best || item.href.length > best.length ? item.href : best), null);

  const hasActiveItem = (section: NavSection) => section.items.some((item) => matches(item.href));
  const isOpen = (section: NavSection) => overrides[section.label] ?? hasActiveItem(section);

  function toggleSection(section: NavSection) {
    setOverrides((prev) => ({ ...prev, [section.label]: !isOpen(section) }));
  }

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Ghi lại sau khi thả chuột, không ghi theo từng pixel lúc đang kéo.
  useEffect(() => {
    if (dragging) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // Chế độ ẩn danh / hết dung lượng: chỉ mất phần ghi nhớ, menu vẫn chạy.
    }
  }, [layout, dragging]);

  // Bảng nổi của dải icon: Esc hoặc chạm ra ngoài thì đóng (máy cảm ứng không có mouseleave).
  useEffect(() => {
    if (!flyout) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFlyout(null);
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (flyoutRef.current?.contains(target) || railRef.current?.contains(target)) return;
      setFlyout(null);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [flyout]);

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  function toggleCollapsed() {
    setFlyout(null);
    setLayout((prev) => ({ ...prev, collapsed: !prev.collapsed }));
  }

  // Menu luôn bám mép trái màn hình nên độ rộng chính là toạ độ X của con trỏ.
  function startResize(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    setDragging(true);
    setFlyout(null);
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: PointerEvent) => {
      const x = ev.clientX;
      setLayout((prev) =>
        x < COLLAPSE_AT ? (prev.collapsed ? prev : { ...prev, collapsed: true }) : { collapsed: false, width: clampWidth(x) },
      );
    };
    const onUp = () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setDragging(false);
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
  }

  function cancelClose() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }
  function scheduleClose() {
    cancelClose();
    closeTimer.current = setTimeout(() => setFlyout(null), 150);
  }
  function openFlyout(section: NavSection, button: HTMLElement) {
    cancelClose();
    const rect = button.getBoundingClientRect();
    // Ước lượng chiều cao bảng để không tràn đáy màn hình; dài quá thì bảng tự cuộn (max-h).
    const estimated = 44 + section.items.length * 34;
    const top = Math.max(8, Math.min(rect.top, window.innerHeight - estimated - 8));
    setFlyout({ label: section.label, top });
  }

  const flyoutSection = flyout ? visibleSections.find((s) => s.label === flyout.label) : undefined;
  const sidebarWidth = layout.collapsed ? RAIL_WIDTH : layout.width;

  return (
    <>
      {open && <div className="fixed inset-0 z-40 animate-fade-in bg-slate-900/50 backdrop-blur-[2px] md:hidden" onClick={onClose} />}

      <aside
        ref={railRef}
        style={{ "--sidebar-w": `${sidebarWidth}px` } as React.CSSProperties}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col bg-slate-900 text-slate-300 md:relative md:z-20 md:w-(--sidebar-w) md:translate-x-0",
          dragging ? "transition-none" : "transition-[translate,width] duration-200",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className={cn("flex h-16 shrink-0 items-center gap-2", rail ? "justify-center px-2" : "justify-between px-5")}>
          <Link href="/" className="flex min-w-0 items-center gap-2.5" title={rail ? "Quản lý kho" : undefined}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-900/40">
              <Store size={18} />
            </div>
            {!rail && <span className="truncate text-[17px] font-semibold tracking-tight text-white">Quản lý kho</span>}
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng menu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white md:hidden"
          >
            <X size={18} />
          </button>
        </div>

        {rail ? (
          <nav className="flex-1 space-y-1 overflow-x-hidden overflow-y-auto px-2 pt-2 pb-6 [scrollbar-width:none]">
            <Link
              href="/"
              title="Trang chủ"
              aria-label="Trang chủ"
              className={cn(
                "mb-3 flex h-10 items-center justify-center rounded-lg transition-colors",
                pathname === "/" ? "bg-indigo-500/15 text-indigo-300" : "text-slate-400 hover:bg-white/5 hover:text-white",
              )}
            >
              <Home size={18} />
            </Link>

            {visibleSections.map((section) => {
              const sectionActive = hasActiveItem(section);
              const shown = flyout?.label === section.label;
              return (
                <button
                  key={section.label}
                  type="button"
                  aria-label={section.label}
                  aria-expanded={shown}
                  onMouseEnter={(e) => openFlyout(section, e.currentTarget)}
                  onMouseLeave={scheduleClose}
                  onClick={(e) => (shown ? setFlyout(null) : openFlyout(section, e.currentTarget))}
                  className={cn(
                    "flex h-10 w-full items-center justify-center rounded-lg transition-colors",
                    sectionActive ? "bg-indigo-500/15 text-indigo-300" : "text-slate-400 hover:bg-white/5 hover:text-white",
                    shown && !sectionActive && "bg-white/5 text-white",
                  )}
                >
                  <section.icon size={18} />
                </button>
              );
            })}
          </nav>
        ) : (
          <nav className="flex-1 space-y-1 overflow-y-auto px-3 pt-2 pb-6 [scrollbar-color:#334155_transparent]">
            {/* Đứng ngoài navSections: trang chủ không cần quyền, và nav-config còn dùng để chặn trang. */}
            <Link
              href="/"
              className={cn(
                "mb-3 flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                pathname === "/" ? "bg-indigo-500/15 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white",
              )}
            >
              <Home size={16} className={pathname === "/" ? "text-indigo-300" : "text-slate-400"} />
              Trang chủ
            </Link>

            {visibleSections.map((section) => {
              const sectionOpen = isOpen(section);
              const sectionActive = hasActiveItem(section);
              return (
                <div key={section.label}>
                  <button
                    type="button"
                    onClick={() => toggleSection(section)}
                    aria-expanded={sectionOpen}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[11px] font-semibold tracking-wider uppercase transition-colors hover:bg-white/5",
                      sectionActive ? "text-slate-200" : "text-slate-500 hover:text-slate-300",
                    )}
                  >
                    <section.icon size={15} className={cn("shrink-0", sectionActive && "text-indigo-300")} />
                    <span className="flex-1 truncate text-left">{section.label}</span>
                    <ChevronDown size={14} className={cn("shrink-0 transition-transform duration-200", sectionOpen && "rotate-180")} />
                  </button>

                  {sectionOpen && (
                    <div className="relative mt-0.5 mb-2 ml-[19px] space-y-0.5 border-l border-slate-700/70 pl-3">
                      <NavLinks items={section.items} activeHref={activeHref} />
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        )}

        {/* Nút thu/mở chỉ có trên máy tính; điện thoại đóng ngăn trượt bằng nút X. */}
        <div className={cn("hidden shrink-0 border-t border-white/5 py-2 md:block", rail ? "px-2" : "px-3")}>
          <button
            type="button"
            onClick={toggleCollapsed}
            title={rail ? "Mở rộng menu" : "Thu gọn menu"}
            aria-label={rail ? "Mở rộng menu" : "Thu gọn menu"}
            className={cn(
              "flex h-9 w-full items-center gap-2.5 rounded-lg text-[13px] text-slate-400 transition-colors hover:bg-white/5 hover:text-white",
              rail ? "justify-center" : "px-3",
            )}
          >
            {rail ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={16} />}
            {!rail && "Thu gọn"}
          </button>
        </div>

        {/* Mép kéo: kéo để đổi độ rộng, kéo hẳn vào trong để thu thành dải icon, nhấp đúp để thu/mở. */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Kéo để đổi độ rộng menu"
          title="Kéo để đổi độ rộng · nhấp đúp để thu/mở"
          onPointerDown={startResize}
          onDoubleClick={toggleCollapsed}
          className="group absolute inset-y-0 -right-1.5 z-10 hidden w-3 cursor-col-resize md:block"
        >
          <div
            className={cn(
              "mx-auto h-full w-0.5 transition-colors",
              dragging ? "bg-indigo-400" : "bg-transparent group-hover:bg-indigo-400/70",
            )}
          />
        </div>
      </aside>

      {rail &&
        flyout &&
        flyoutSection &&
        createPortal(
          <div
            ref={flyoutRef}
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            style={{ top: flyout.top, left: RAIL_WIDTH + 6, maxHeight: `calc(100vh - ${flyout.top + 8}px)` }}
            className="fixed z-60 w-60 animate-fade-in overflow-y-auto rounded-xl border border-white/10 bg-slate-900 p-2 text-slate-300 shadow-2xl shadow-slate-900/40"
          >
            <div className="px-3 pt-1 pb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">{flyoutSection.label}</div>
            <div className="space-y-0.5">
              <NavLinks items={flyoutSection.items} activeHref={activeHref} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

function NavLinks({ items, activeHref }: { items: NavItem[]; activeHref: string | null }) {
  return items.map((item) => {
    const active = item.href === activeHref;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative block rounded-lg px-3 py-1.5 text-[13.5px] transition-colors",
          active
            ? "bg-indigo-500/15 font-medium text-white before:absolute before:top-1/2 before:-left-[13px] before:h-5 before:w-0.5 before:-translate-y-1/2 before:rounded-full before:bg-indigo-400"
            : "text-slate-400 hover:bg-white/5 hover:text-slate-100",
        )}
      >
        {item.label}
      </Link>
    );
  });
}

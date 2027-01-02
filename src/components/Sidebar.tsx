import {
  Home, Calendar, BarChart3, CheckSquare, FileText, Bell, User, BookOpen,
  Compass, GraduationCap, Sparkles, Layers, GripVertical, Users, Presentation, Lightbulb,
  ClipboardCheck, Minus, Pencil, Check, MoreHorizontal, Search, Settings, X, type LucideIcon,
} from 'lucide-react';
import { AnimatePresence, motion, Reorder, useDragControls } from 'framer-motion';
import { useLocation } from 'react-router-dom';
import { NavLink } from './NavLink';
import gruttoLogo from '@/assets/grutto-logo.png';
import gruttoIcon from '@/assets/grutto-icon.png';
import { useState, useRef, useEffect, useMemo } from 'react';
import { useSidebarState } from '@/contexts/SidebarContext';
import { NotificationBadge } from './NotificationBadge';
import { useAuth } from '@/hooks/useAuth';
import { useUnreadStudyGroupPosts } from '@/hooks/useUnreadStudyGroupPosts';
import { useSidebarOrder } from '@/contexts/SidebarOrderContext';
import { toast } from 'sonner';

const EXPANDED_WIDTH = 256;
const COLLAPSED_WIDTH = 72;

interface SidebarMenuItem {
  id: string;
  to: string;
  label: string;
  Icon: LucideIcon;
  pinnedOnly?: boolean;
}

const SIDEBAR_ITEMS: SidebarMenuItem[] = [
  { id: 'home', to: '/dashboard', label: 'Home', Icon: Home },
  { id: 'insights', to: '/inzicht', label: 'Inzicht', Icon: Lightbulb },
  { id: 'agenda', to: '/agenda', label: 'Agenda', Icon: Calendar },
  { id: 'study', to: '/studie', label: 'Studie', Icon: GraduationCap },
  { id: 'grades', to: '/cijfers', label: 'Cijfers', Icon: BarChart3 },
  { id: 'tasks', to: '/taken', label: 'Taken', Icon: CheckSquare },
  { id: 'flashcards', to: '/studiesets', label: 'Flashcards', Icon: Layers },
  { id: 'files', to: '/bestanden', label: 'Bestanden', Icon: FileText },
  { id: 'lesmateriaal', to: '/lesmateriaal', label: 'Lesmateriaal', Icon: BookOpen, pinnedOnly: true },
  { id: 'notes', to: '/notities', label: 'Notities', Icon: BookOpen },
  { id: 'whiteboard', to: '/whiteboard', label: 'Whiteboard', Icon: Presentation },
  { id: 'discover', to: '/ontdekken', label: 'Ontdekken', Icon: Compass },
  { id: 'examentrainer', to: '/examentraining', label: 'Examentrainer', Icon: ClipboardCheck },
  { id: 'communities', to: '/communities', label: 'Communities', Icon: Users },
  { id: 'ai', to: '/grutto-ai', label: 'Grutto AI', Icon: Sparkles },
];

const MOBILE_EXTRA_ITEMS: SidebarMenuItem[] = [
  { id: 'search', to: '/zoeken', label: 'Zoeken', Icon: Search },
  { id: 'settings', to: '/instellingen', label: 'Instellingen', Icon: Settings },
];

function SidebarReorderItem({
  item,
  textOpacity,
  isDraggingSidebar,
  canReorder,
  hasUnreadGroupPosts,
  onUnpin,
}: {
  item: SidebarMenuItem;
  textOpacity: number;
  isDraggingSidebar: boolean;
  canReorder: boolean;
  hasUnreadGroupPosts: boolean;
  onUnpin: (id: string) => void;
}) {
  const controls = useDragControls();
  const Icon = item.Icon;
  const [handleHovered, setHandleHovered] = useState(false);
  const [handlePressed, setHandlePressed] = useState(false);
  const [hideHandleUntilLeave, setHideHandleUntilLeave] = useState(false);

  useEffect(() => {
    if (!handlePressed) return;

    const hideAfterRelease = () => {
      setHandlePressed(false);
      setHideHandleUntilLeave(true);
    };

    window.addEventListener('pointerup', hideAfterRelease);
    window.addEventListener('pointercancel', hideAfterRelease);
    return () => {
      window.removeEventListener('pointerup', hideAfterRelease);
      window.removeEventListener('pointercancel', hideAfterRelease);
    };
  }, [handlePressed]);

  const showHandle = canReorder || (handleHovered && !hideHandleUntilLeave);

  return (
    <Reorder.Item
      as="div"
      value={item.id}
      drag="y"
      dragListener={false}
      dragControls={controls}
      dragMomentum={false}
      dragElastic={0.04}
      whileDrag={{
        scale: 1.015,
        zIndex: 30,
        backgroundColor: 'hsl(var(--sidebar-accent))',
        boxShadow: '0 10px 24px rgba(15, 23, 42, 0.16)',
      }}
      transition={{
        layout: { type: 'spring', stiffness: 520, damping: 42, mass: 0.75 },
      }}
      className="relative list-none rounded-lg"
      style={{ borderRadius: 10 }}
    >
      <NavLink
        to={item.to}
        className={"group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sidebar-foreground transition-colors hover:bg-sidebar-accent " + (canReorder ? "pr-16" : "pr-7")}
        activeClassName="bg-sidebar-accent text-sidebar-accent-foreground font-medium"
      >
        <span className="relative flex-shrink-0">
          <Icon className="h-5 w-5" />
          {item.id === 'study' && hasUnreadGroupPosts && (
            <span
              className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-sidebar"
              style={{ opacity: 1 - textOpacity }}
            />
          )}
        </span>
        <span
          className="whitespace-nowrap overflow-hidden"
          style={{
            opacity: textOpacity,
            transition: isDraggingSidebar ? 'none' : 'opacity 0.3s ease-out',
          }}
        >
          {item.label}
          {item.id === 'study' && hasUnreadGroupPosts && (
            <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-red-500 align-middle" />
          )}
        </span>
      </NavLink>

      {canReorder && (
        <>
          {item.id !== 'discover' && (
          <button
            type="button"
            aria-label={`Maak ${item.label} los van de menubalk`}
            title={`Maak ${item.label} los van de menubalk`}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onUnpin(item.id);
            }}
            className="absolute right-8 top-1/2 z-10 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-sidebar-foreground/55 transition-colors hover:bg-red-500/10 hover:text-red-600 hover:ring-1 hover:ring-red-500/35 dark:hover:bg-red-500/15 dark:hover:text-red-400"
          >
            <Minus className="h-4 w-4" />
          </button>
          )}
          <button
            type="button"
            aria-label={`Verplaats ${item.label}`}
            title="Sleep om te verplaatsen"
            data-sidebar-reorder-handle
            onPointerEnter={() => setHandleHovered(true)}
            onPointerLeave={() => {
              setHandleHovered(false);
              setHideHandleUntilLeave(false);
            }}
            onPointerDown={(event) => {
              setHandlePressed(true);
              setHideHandleUntilLeave(false);
              controls.start(event);
            }}
            className={"absolute right-1 top-1/2 z-10 flex h-6 w-6 -translate-y-1/2 cursor-grab items-center justify-center rounded-md text-sidebar-foreground/60 transition-opacity hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:opacity-100 active:cursor-grabbing " + (showHandle ? "opacity-100" : "opacity-0")}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        </>
      )}
    </Reorder.Item>
  );
}

export function Sidebar() {
  const location = useLocation();
  const { isCollapsed, setIsCollapsed } = useSidebarState();
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const { user } = useAuth();
  const { unreadGroupIds } = useUnreadStudyGroupPosts(user?.id);
  const {
    itemOrder,
    orderLoaded,
    updateOrder,
    saveSidebarSettings,
  } = useSidebarOrder();
  const [isDragging, setIsDragging] = useState(false);
  const [currentWidth, setCurrentWidth] = useState(isCollapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH);
  const dragStartXRef = useRef(0);
  const dragStartWidthRef = useRef(EXPANDED_WIDTH);
  const [isEditingMenu, setIsEditingMenu] = useState(false);
  const [draftOrder, setDraftOrder] = useState<string[]>([]);
  const [savingMenu, setSavingMenu] = useState(false);
  const menuNavRef = useRef<HTMLElement | null>(null);
  const [menuCanScrollFurther, setMenuCanScrollFurther] = useState(false);
  const [menuHasScrolledAbove, setMenuHasScrolledAbove] = useState(false);

  const activeOrder = isEditingMenu ? draftOrder : itemOrder;

  const visibleItems = useMemo(
    () => activeOrder
      .map((id) => SIDEBAR_ITEMS.find((item) => item.id === id))
      .filter((item): item is SidebarMenuItem => !!item
        && (!item.pinnedOnly || activeOrder.includes(item.id))),
    [activeOrder],
  );

  // Show the fade only while the menu has more items below the visible viewport.
  useEffect(() => {
    const nav = menuNavRef.current;
    if (!nav) return;

    const updateScrollAffordance = () => {
      // The editor control overlays the bottom 64px of the scroll viewport.
      // Exclude that reserved area so short menus never show a false fade.
      const reservedBottomSpace = isCollapsed ? 8 : 64;
      const visibleMenuHeight = Math.max(0, nav.clientHeight - reservedBottomSpace);
      const menuContentHeight = Math.max(0, nav.scrollHeight - reservedBottomSpace);
      const hasMoreBelow = menuContentHeight > visibleMenuHeight + 1
        && nav.scrollTop + visibleMenuHeight < menuContentHeight - 1;
      const hasItemsAbove = !isCollapsed && nav.scrollTop > 1;
      setMenuCanScrollFurther((current) => current === hasMoreBelow ? current : hasMoreBelow);
      setMenuHasScrolledAbove((current) => current === hasItemsAbove ? current : hasItemsAbove);
    };

    updateScrollAffordance();
    const observer = new ResizeObserver(updateScrollAffordance);
    observer.observe(nav);
    Array.from(nav.children).forEach((child) => observer.observe(child));
    nav.addEventListener('scroll', updateScrollAffordance, { passive: true });
    window.addEventListener('resize', updateScrollAffordance);

    return () => {
      observer.disconnect();
      nav.removeEventListener('scroll', updateScrollAffordance);
      window.removeEventListener('resize', updateScrollAffordance);
    };
  }, [orderLoaded, visibleItems.length, currentWidth, isCollapsed, isEditingMenu]);

  const mobileItems = visibleItems.length > 0
    ? visibleItems
    : SIDEBAR_ITEMS.filter((item) => !item.pinnedOnly);
  const mobilePrimaryItems = mobileItems.slice(0, 4);
  const mobileMoreItems = mobileItems.slice(4);
  const mobileMoreActive = mobileMoreItems.some((item) =>
    location.pathname === item.to || location.pathname.startsWith(item.to + '/')
  ) || location.pathname === '/meldingen' || location.pathname === '/account'
    || location.pathname === '/zoeken' || location.pathname === '/instellingen';

  useEffect(() => {
    setMobileMoreOpen(false);
  }, [location.pathname]);

  const handleReorder = (newVisibleOrder: string[]) => {
    const visibleIds = new Set(visibleItems.map((item) => item.id));
    let visibleIndex = 0;
    const mergedOrder = activeOrder.map((id) =>
      visibleIds.has(id) ? (newVisibleOrder[visibleIndex++] ?? id) : id,
    );

    if (isEditingMenu) {
      setDraftOrder(mergedOrder);
    } else {
      updateOrder(mergedOrder);
    }
  };

  const beginMenuEditing = () => {
    setIsCollapsed(false);
    setCurrentWidth(EXPANDED_WIDTH);
    setDraftOrder(itemOrder);
    setIsEditingMenu(true);
  };

  const saveMenuEditing = async () => {
    if (savingMenu) return;
    setSavingMenu(true);
    try {
      const saveResult = await saveSidebarSettings(draftOrder, []);
      setIsEditingMenu(false);
      if (saveResult.cloudSynced) {
        toast.success('Je menu-instellingen zijn opgeslagen.');
      } else {
        toast.success('Je menu-instellingen zijn lokaal opgeslagen.', {
          description: `Account-synchronisatie mislukt: ${saveResult.syncError || 'onbekende fout'}`,
          duration: 9000,
        });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Je menu-instellingen konden niet lokaal worden opgeslagen.');
    } finally {
      setSavingMenu(false);
    }
  };

  const unpinMenuItem = (id: string) => {
    // Remove it immediately from the editable menu. Saving commits the new pin list.
    setDraftOrder((current) => current.filter((itemId) => itemId !== id));
  };

  // Sync currentWidth with isCollapsed state.
  useEffect(() => {
    if (!isDragging) {
      setCurrentWidth(isCollapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH);
    }
  }, [isCollapsed, isDragging]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (isEditingMenu) return;
    const target = e.target as HTMLElement;
    if (target.closest('a, button, [data-sidebar-reorder-handle]')) return;

    setIsDragging(true);
    dragStartXRef.current = e.clientX;
    dragStartWidthRef.current = currentWidth;
    e.preventDefault();
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      const delta = e.clientX - dragStartXRef.current;
      const newWidth = Math.max(COLLAPSED_WIDTH, Math.min(EXPANDED_WIDTH, dragStartWidthRef.current + delta));
      setCurrentWidth(newWidth);
    };

    const handleMouseUp = () => {
      if (!isDragging) return;
      setIsDragging(false);
      const dragDelta = dragStartWidthRef.current - currentWidth;
      const threshold = 30;

      if (dragDelta > threshold) {
        setCurrentWidth(COLLAPSED_WIDTH);
        setIsCollapsed(true);
      } else if (dragDelta < -threshold) {
        setCurrentWidth(EXPANDED_WIDTH);
        setIsCollapsed(false);
      } else {
        setCurrentWidth(dragStartWidthRef.current);
      }
    };

    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, currentWidth, setIsCollapsed]);

  const handleClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('a, button') || isDragging || isEditingMenu) return;

    setIsCollapsed(!isCollapsed);
    setCurrentWidth(isCollapsed ? EXPANDED_WIDTH : COLLAPSED_WIDTH);
  };

  const textOpacity = Math.max(0, (currentWidth - COLLAPSED_WIDTH) / (EXPANDED_WIDTH - COLLAPSED_WIDTH));
  const iconOpacity = 1 - textOpacity;
  // 64px fade: start at the upper third of the last visible menu item.
  // The top edge uses the exact same mask mirrored vertically.
  const menuMask = !isCollapsed && (menuHasScrolledAbove || menuCanScrollFurther)
    ? [
        menuHasScrolledAbove ? "transparent 0px, transparent 26px, #000 90px" : "#000 0px",
        menuCanScrollFurther
          ? "#000 calc(100% - 90px), transparent calc(100% - 26px), transparent 100%"
          : "#000 100%",
      ].join(", ")
    : undefined;

  return (
    <>
    <aside
      className="hidden md:flex h-screen sticky top-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar cursor-ew-resize select-none"
      style={{
        width: currentWidth,
        transition: isDragging ? 'none' : 'width 0.3s ease-out',
      }}
      onMouseDown={handleMouseDown}
      onClick={handleClick}
    >
      {/* Logo */}
      <div className="relative h-[68px] p-6 pl-[22px]">
        <span
          role="img"
          aria-label="Grutto"
          className="absolute h-8 w-[180px] bg-primary"
          style={{
            maskImage: `url(${gruttoLogo})`,
            WebkitMaskImage: `url(${gruttoLogo})`,
            maskRepeat: 'no-repeat',
            WebkitMaskRepeat: 'no-repeat',
            maskPosition: 'left center',
            WebkitMaskPosition: 'left center',
            maskSize: 'contain',
            WebkitMaskSize: 'contain',
            opacity: textOpacity,
            transition: isDragging ? 'none' : 'opacity 0.3s ease-out',
          }}
        />
        <span
          role="img"
          aria-label="Grutto"
          className="absolute h-8 w-8 bg-primary"
          style={{
            maskImage: `url(${gruttoIcon})`,
            WebkitMaskImage: `url(${gruttoIcon})`,
            maskRepeat: 'no-repeat',
            WebkitMaskRepeat: 'no-repeat',
            maskPosition: 'center',
            WebkitMaskPosition: 'center',
            maskSize: 'contain',
            WebkitMaskSize: 'contain',
            opacity: iconOpacity,
            transition: isDragging ? 'none' : 'opacity 0.3s ease-out',
          }}
        />
      </div>

      {/* Main menu and editor control share one viewport so the fade can extend behind the button. */}
      <div className="relative min-h-0 flex-1">
      <nav
        ref={menuNavRef}
        className={"absolute inset-0 overflow-y-auto px-3 " + (isCollapsed ? "pb-2" : "pb-16")}
        style={{
          // Mask the menu items themselves; the editor button remains sharp above this layer.
          maskImage: menuMask ? `linear-gradient(to bottom, ${menuMask})` : undefined,
          WebkitMaskImage: menuMask ? `linear-gradient(to bottom, ${menuMask})` : undefined,
        }}
        aria-busy={!orderLoaded}
      >
        <div className="mb-2 h-6" />
        {orderLoaded ? (
          <>
            <Reorder.Group
              axis="y"
              as="div"
              values={visibleItems.map((item) => item.id)}
              onReorder={handleReorder}
              className="space-y-1"
            >
              {visibleItems.map((item) => (
                <SidebarReorderItem
                  key={item.id}
                  item={item}
                  textOpacity={textOpacity}
                  isDraggingSidebar={isDragging}
                  canReorder={isEditingMenu && !isCollapsed}
                  hasUnreadGroupPosts={item.id === 'study' && unreadGroupIds.size > 0}
                  onUnpin={unpinMenuItem}
                />
              ))}
            </Reorder.Group>


          </>
        ) : (
          <div className="space-y-1" aria-hidden="true">
            {SIDEBAR_ITEMS.filter((item) => !item.pinnedOnly).map((item) => (
              <div key={item.id} className="h-10 rounded-lg bg-sidebar-accent/25" />
            ))}
          </div>
        )}
      </nav>

      {/* The editor button sits above the masked scroll content and stays fully sharp. */}
      <div className={"group absolute inset-x-0 bottom-0 z-10 flex w-full items-center justify-center " + (isCollapsed ? "h-2" : "h-16")}>
        {!isCollapsed && (
          <button
            type="button"
            onClick={isEditingMenu ? saveMenuEditing : beginMenuEditing}
            disabled={savingMenu}
            className={
              "relative z-10 inline-flex h-7 items-center gap-1.5 rounded-full bg-muted px-3 text-[11px] font-medium text-muted-foreground shadow-sm transition-all duration-150 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground disabled:cursor-wait " +
              (isEditingMenu ? "opacity-100" : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100")
            }
          >
            {isEditingMenu ? <Check className="h-3.5 w-3.5" /> : <Pencil className="h-3 w-3" />}
            {isEditingMenu ? (savingMenu ? 'Opslaan…' : 'Opslaan') : 'Bewerken'}
          </button>
        )}
      </div>
      </div>

      {/* Bottom Section stays fixed, separate from the reorderable main menu. */}
      <div className="space-y-1 border-t border-sidebar-border p-3">
        <NavLink
          to="/meldingen"
          className="relative flex items-center gap-3 rounded-lg px-3 py-2 text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
          activeClassName="bg-sidebar-accent text-sidebar-accent-foreground font-medium"
        >
          <div className="relative flex-shrink-0">
            <Bell className="h-5 w-5" />
            <div style={{
              opacity: iconOpacity,
              transition: isDragging ? 'none' : 'opacity 0.3s ease-out',
            }}>
              <NotificationBadge collapsed />
            </div>
          </div>
          <span
            className="whitespace-nowrap overflow-hidden"
            style={{
              opacity: textOpacity,
              transition: isDragging ? 'none' : 'opacity 0.3s ease-out',
            }}
          >
            Meldingen
          </span>
          <div style={{
            opacity: textOpacity,
            transition: isDragging ? 'none' : 'opacity 0.3s ease-out',
          }}>
            <NotificationBadge />
          </div>
        </NavLink>

        <NavLink
          to="/account"
          className="flex items-center gap-3 rounded-lg px-3 py-2 text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
          activeClassName="bg-sidebar-accent text-sidebar-accent-foreground font-medium"
        >
          <User className="h-5 w-5 flex-shrink-0" />
          <span
            className="whitespace-nowrap overflow-hidden"
            style={{
              opacity: textOpacity,
              transition: isDragging ? 'none' : 'opacity 0.3s ease-out',
            }}
          >
            Account
          </span>
        </NavLink>
      </div>
    </aside>

    {/* Native-feeling mobile navigation. The first four pinned destinations stay visible;
        every other pinned route remains reachable from the animated More sheet. */}
    <nav
      aria-label="Hoofdnavigatie"
      className="fixed inset-x-0 bottom-0 z-[60] border-t border-[#e6e9e6] bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(15,23,42,0.07)] backdrop-blur-xl md:hidden"
    >
      <div className="mx-auto flex h-[64px] max-w-xl items-stretch justify-around px-1">
        {mobilePrimaryItems.map((item) => {
          const Icon = item.Icon;
          return (
            <NavLink
              key={item.id}
              to={item.to}
              onClick={() => setMobileMoreOpen(false)}
              className="relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-medium text-sidebar-foreground transition-colors active:bg-primary/10"
              activeClassName="text-primary"
              aria-label={item.label}
            >
              <span className="relative flex h-6 items-center justify-center">
                <Icon className="h-[21px] w-[21px]" strokeWidth={2.1} />
                {item.id === 'study' && unreadGroupIds.size > 0 && (
                  <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" />
                )}
                {item.id === 'home' && <span className="sr-only">Startpagina</span>}
              </span>
              <span className="max-w-full truncate leading-3">{item.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen((open) => !open)}
          aria-label="Meer navigatie-opties"
          aria-expanded={mobileMoreOpen}
          className={"flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-medium transition-colors hover:bg-sidebar-accent active:bg-sidebar-accent " + (mobileMoreOpen || mobileMoreActive ? "text-primary" : "text-[#747b75]")}
        >
          <MoreHorizontal className="h-[22px] w-[22px]" strokeWidth={2.1} />
          <span className="leading-3">Meer</span>
        </button>
      </div>
    </nav>

    <AnimatePresence>
      {mobileMoreOpen && (
        <>
          <motion.button
            type="button"
            aria-label="Sluit menu"
            className="fixed inset-0 z-[70] bg-black/20 backdrop-blur-[2px] md:hidden"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setMobileMoreOpen(false)}
          />
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label="Meer pagina's"
            className="fixed inset-x-2 bottom-[calc(72px+env(safe-area-inset-bottom))] z-[71] max-h-[min(70vh,620px)] overflow-y-auto rounded-[28px] border border-white/80 bg-white p-3 shadow-[0_18px_60px_rgba(15,23,42,0.22)] md:hidden"
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.985 }}
            transition={{ type: 'spring', stiffness: 440, damping: 36 }}
          >
            <div className="mb-2 flex items-center justify-between px-2 py-1">
              <h2 className="text-sm font-semibold text-[#202820]">Meer in Grutto</h2>
              <button type="button" onClick={() => setMobileMoreOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted" aria-label="Sluiten">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[...mobileMoreItems, ...MOBILE_EXTRA_ITEMS].map((item) => {
                const Icon = item.Icon;
                return (
                  <NavLink
                    key={item.id}
                    to={item.to}
                    onClick={() => setMobileMoreOpen(false)}
                    className="relative flex min-h-[78px] flex-col items-center justify-center gap-2 rounded-2xl bg-sidebar-accent/25 px-2 py-3 text-center text-xs font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent active:bg-sidebar-accent"
                    activeClassName="bg-sidebar-accent text-sidebar-accent-foreground ring-1 ring-sidebar-primary/25"
                  >
                    <Icon className="h-5 w-5" />
                    <span className="max-w-full truncate">{item.label}</span>
                  </NavLink>
                );
              })}
              <NavLink
                to="/meldingen"
                onClick={() => setMobileMoreOpen(false)}
                className="relative flex min-h-[78px] flex-col items-center justify-center gap-2 rounded-2xl bg-primary/5 px-2 py-3 text-center text-xs font-medium text-sidebar-foreground transition-colors hover:bg-primary/10 active:bg-primary/15"
                activeClassName="bg-primary/15 text-primary ring-1 ring-primary/25"
              >
                <span className="relative"><Bell className="h-5 w-5" /><NotificationBadge collapsed /></span>
                <span>Meldingen</span>
              </NavLink>
              <NavLink
                to="/account"
                onClick={() => setMobileMoreOpen(false)}
                className="relative flex min-h-[78px] flex-col items-center justify-center gap-2 rounded-2xl bg-sidebar-accent/25 px-2 py-3 text-center text-xs font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent active:bg-sidebar-accent"
                activeClassName="bg-sidebar-accent text-sidebar-accent-foreground ring-1 ring-sidebar-primary/25"
              >
                <User className="h-5 w-5" />
                <span>Account</span>
              </NavLink>
            </div>
          </motion.section>
        </>
      )}
    </AnimatePresence>
    </>
  );
}

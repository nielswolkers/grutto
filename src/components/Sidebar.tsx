import {
  Home, Calendar, BarChart3, CheckSquare, FileText, Bell, User, BookOpen,
  Compass, GraduationCap, Sparkles, Layers, GripVertical, Users, Presentation,
  ClipboardCheck, type LucideIcon,
} from 'lucide-react';
import { Reorder, useDragControls } from 'framer-motion';
import { NavLink } from './NavLink';
import gruttoLogo from '@/assets/grutto-logo.png';
import gruttoIcon from '@/assets/grutto-icon.png';
import { useState, useRef, useEffect, useMemo } from 'react';
import { useSidebarState } from '@/contexts/SidebarContext';
import { NotificationBadge } from './NotificationBadge';
import { useGruttoPlus } from '@/contexts/GruttoPlusContext';
import { useAuth } from '@/hooks/useAuth';
import { useUnreadStudyGroupPosts } from '@/hooks/useUnreadStudyGroupPosts';
import { useSidebarOrder } from '@/contexts/SidebarOrderContext';

const EXPANDED_WIDTH = 256;
const COLLAPSED_WIDTH = 72;

interface SidebarMenuItem {
  id: string;
  to: string;
  label: string;
  Icon: LucideIcon;
  plusOnly?: boolean;
  pinnedOnly?: boolean;
}

const SIDEBAR_ITEMS: SidebarMenuItem[] = [
  { id: 'home', to: '/dashboard', label: 'Home', Icon: Home },
  { id: 'agenda', to: '/agenda', label: 'Agenda', Icon: Calendar },
  { id: 'study', to: '/studie', label: 'Studie', Icon: GraduationCap },
  { id: 'grades', to: '/cijfers', label: 'Cijfers', Icon: BarChart3, plusOnly: true },
  { id: 'tasks', to: '/taken', label: 'Taken', Icon: CheckSquare, plusOnly: true },
  { id: 'flashcards', to: '/studiesets', label: 'Flashcards', Icon: Layers },
  { id: 'files', to: '/bestanden', label: 'Bestanden', Icon: FileText },
  { id: 'notes', to: '/notities', label: 'Notities', Icon: BookOpen, plusOnly: true },
  { id: 'whiteboard', to: '/whiteboard', label: 'Whiteboard', Icon: Presentation, plusOnly: true },
  { id: 'discover', to: '/ontdekken', label: 'Ontdekken', Icon: Compass, plusOnly: true },
  { id: 'examentrainer', to: '/ontdekken', label: 'Examentrainer', Icon: ClipboardCheck, plusOnly: true, pinnedOnly: true },
  { id: 'communities', to: '/communities', label: 'Communities', Icon: Users, plusOnly: true },
  { id: 'ai', to: '/grutto-ai', label: 'Grutto AI', Icon: Sparkles, plusOnly: true },
];

function SidebarReorderItem({
  item,
  textOpacity,
  isDraggingSidebar,
  canReorder,
  hasUnreadGroupPosts,
  onDragEnd,
}: {
  item: SidebarMenuItem;
  textOpacity: number;
  isDraggingSidebar: boolean;
  canReorder: boolean;
  hasUnreadGroupPosts: boolean;
  onDragEnd: () => void;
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

  const showHandle = handleHovered && !hideHandleUntilLeave;

  return (
    <Reorder.Item
      as="div"
      value={item.id}
      drag="y"
      dragListener={false}
      dragControls={controls}
      dragMomentum={false}
      dragElastic={0.04}
      onDragEnd={onDragEnd}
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
        className="group flex w-full items-center gap-3 rounded-lg px-3 py-2 pr-7 text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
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
      )}
    </Reorder.Item>
  );
}

export function Sidebar() {
  const { isCollapsed, setIsCollapsed } = useSidebarState();
  const { enabled: plusEnabled } = useGruttoPlus();
  const { user } = useAuth();
  const { unreadGroupIds } = useUnreadStudyGroupPosts(user?.id);
  const {
    itemOrder,
    orderLoaded,
    updateOrder,
    persistCurrentOrder,
  } = useSidebarOrder();
  const [isDragging, setIsDragging] = useState(false);
  const [currentWidth, setCurrentWidth] = useState(isCollapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH);
  const sidebarRef = useRef<HTMLElement>(null);
  const dragStartXRef = useRef(0);
  const dragStartWidthRef = useRef(EXPANDED_WIDTH);

  const visibleItems = useMemo(
    () => itemOrder
      .map((id) => SIDEBAR_ITEMS.find((item) => item.id === id))
      .filter((item): item is SidebarMenuItem => !!item
        && (!item.plusOnly || plusEnabled)
        && (!item.pinnedOnly || itemOrder.includes(item.id))),
    [itemOrder, plusEnabled],
  );

  const handleReorder = (newVisibleOrder: string[]) => {
    const visibleIds = new Set(visibleItems.map((item) => item.id));
    let visibleIndex = 0;
    const mergedOrder = itemOrder.map((id) =>
      visibleIds.has(id) ? (newVisibleOrder[visibleIndex++] ?? id) : id,
    );
    updateOrder(mergedOrder);
  };

  // Sync currentWidth with isCollapsed state
  useEffect(() => {
    if (!isDragging) {
      setCurrentWidth(isCollapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH);
    }
  }, [isCollapsed, isDragging]);

  const handleMouseDown = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('a, [data-sidebar-reorder-handle]')) return;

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
    if (target.closest('a, button') || isDragging) return;

    setIsCollapsed(!isCollapsed);
    setCurrentWidth(isCollapsed ? EXPANDED_WIDTH : COLLAPSED_WIDTH);
  };

  const textOpacity = Math.max(0, (currentWidth - COLLAPSED_WIDTH) / (EXPANDED_WIDTH - COLLAPSED_WIDTH));
  const iconOpacity = 1 - textOpacity;

  return (
    <aside
      ref={sidebarRef}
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
        <img
          src={gruttoLogo}
          alt="Grutto"
          className="absolute h-8 w-auto"
          style={{
            opacity: textOpacity,
            transition: isDragging ? 'none' : 'opacity 0.3s ease-out',
          }}
        />
        <img
          src={gruttoIcon}
          alt="Grutto"
          className="absolute h-8 w-auto"
          style={{
            opacity: iconOpacity,
            transition: isDragging ? 'none' : 'opacity 0.3s ease-out',
          }}
        />
      </div>

      {/* Main menu: items slide into their new position instead of swapping places. */}
      <nav className="min-h-0 flex-1 overflow-y-auto px-3" aria-busy={!orderLoaded}>
        <div className="mb-2 h-6" />
        {orderLoaded ? (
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
                canReorder={orderLoaded && !isCollapsed}
                hasUnreadGroupPosts={item.id === 'study' && unreadGroupIds.size > 0}
                onDragEnd={() => { void persistCurrentOrder().catch(() => undefined); }}
              />
            ))}
          </Reorder.Group>
        ) : (
          <div className="space-y-1" aria-hidden="true">
            {SIDEBAR_ITEMS.filter((item) => (!item.plusOnly || plusEnabled) && !item.pinnedOnly).map((item) => (
              <div key={item.id} className="h-10 rounded-lg bg-sidebar-accent/25" />
            ))}
          </div>
        )}
      </nav>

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
  );
}

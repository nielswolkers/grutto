import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

const SIDEBAR_ORDER_STORAGE_KEY = 'grutto-sidebar-order';
const SIDEBAR_HIDDEN_STORAGE_KEY = 'grutto-sidebar-hidden';
const HIDDEN_ITEM_PREFIX = '__grutto_hidden__:';
const HIDDEN_ITEMS_MARKER = '__grutto_hidden_items_v1__';
export const EXAMENTRAINER_ITEM_ID = 'examentrainer';

export const SIDEBAR_ITEM_IDS = [
  'home',
  'agenda',
  'study',
  'grades',
  'tasks',
  'flashcards',
  'files',
  'notes',
  'whiteboard',
  'discover',
  'communities',
  'ai',
  EXAMENTRAINER_ITEM_ID,
] as const;

export const DEFAULT_ITEM_ORDER = SIDEBAR_ITEM_IDS.filter((id) => id !== EXAMENTRAINER_ITEM_ID);
const VALID_ITEM_IDS = new Set<string>(SIDEBAR_ITEM_IDS);

function normalizeItemOrder(value: unknown): string[] {
  const saved = Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string' && VALID_ITEM_IDS.has(id))
    : [];
  const uniqueSaved = [...new Set(saved)];
  return [...uniqueSaved, ...DEFAULT_ITEM_ORDER.filter((id) => !uniqueSaved.includes(id))];
}

function normalizeHiddenItems(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && VALID_ITEM_IDS.has(id)))];
}

/** Keep hidden-item preferences inside the existing sidebar_order text[] column. */
function splitStoredSidebarOrder(value: unknown): { order: unknown; hidden: string[]; hasHiddenState: boolean } {
  if (!Array.isArray(value)) return { order: value, hidden: [], hasHiddenState: false };
  const entries = value.filter((id): id is string => typeof id === 'string');
  return {
    order: entries.filter((id) => id !== HIDDEN_ITEMS_MARKER && !id.startsWith(HIDDEN_ITEM_PREFIX)),
    hidden: entries
      .filter((id) => id.startsWith(HIDDEN_ITEM_PREFIX))
      .map((id) => id.slice(HIDDEN_ITEM_PREFIX.length)),
    hasHiddenState: entries.includes(HIDDEN_ITEMS_MARKER),
  };
}

function encodeStoredSidebarOrder(order: string[], hiddenIds: string[]): string[] {
  return [
    ...normalizeItemOrder(order),
    HIDDEN_ITEMS_MARKER,
    ...normalizeHiddenItems(hiddenIds).map((id) => HIDDEN_ITEM_PREFIX + id),
  ];
}

function readLocalValue(storageKey: string): unknown {
  try {
    const saved = localStorage.getItem(storageKey);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

interface SidebarOrderContextValue {
  itemOrder: string[];
  hiddenItemIds: string[];
  orderLoaded: boolean;
  isExamentrainerPinned: boolean;
  pinSaving: boolean;
  updateOrder: (order: string[], persist?: boolean) => void;
  updateHiddenItems: (hiddenIds: string[], persist?: boolean) => void;
  persistCurrentOrder: () => Promise<void>;
  saveSidebarSettings: (order: string[], hiddenIds: string[]) => Promise<void>;
  setExamentrainerPinned: (pinned: boolean) => Promise<void>;
}

const SidebarOrderContext = createContext<SidebarOrderContextValue | undefined>(undefined);

export function SidebarOrderProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [itemOrder, setItemOrder] = useState<string[]>([...DEFAULT_ITEM_ORDER]);
  const [hiddenItemIds, setHiddenItemIds] = useState<string[]>([]);
  const [orderLoaded, setOrderLoaded] = useState(false);
  const [pinSaving, setPinSaving] = useState(false);
  const itemOrderRef = useRef<string[]>([...DEFAULT_ITEM_ORDER]);
  const hiddenItemIdsRef = useRef<string[]>([]);
  const saveOrderTimerRef = useRef<number | null>(null);

  const storageKey = user?.id
    ? `${SIDEBAR_ORDER_STORAGE_KEY}:${user.id}`
    : `${SIDEBAR_ORDER_STORAGE_KEY}:guest`;
  const hiddenStorageKey = user?.id
    ? `${SIDEBAR_HIDDEN_STORAGE_KEY}:${user.id}`
    : `${SIDEBAR_HIDDEN_STORAGE_KEY}:guest`;

  const persistSettings = useCallback(async (order: string[], hiddenIds: string[]) => {
    if (!user?.id) return;

    const { error } = await supabase
      .from('profiles')
      .update({
        // sidebar_order already exists for users; the reserved suffix entries
        // persist hidden IDs without requiring a second database column.
        sidebar_order: encodeStoredSidebarOrder(order, hiddenIds),
      } as any)
      .eq('user_id', user.id);

    if (error) throw error;
  }, [user?.id]);

  const clearPendingSave = useCallback(() => {
    if (saveOrderTimerRef.current !== null) {
      window.clearTimeout(saveOrderTimerRef.current);
      saveOrderTimerRef.current = null;
    }
  }, []);

  const writeLocalSettings = useCallback((order: string[], hiddenIds: string[]) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(order));
      localStorage.setItem(hiddenStorageKey, JSON.stringify(hiddenIds));
    } catch (error) {
      console.warn('Kon de Grutto-menu-instellingen niet lokaal bewaren:', error);
    }
  }, [hiddenStorageKey, storageKey]);

  const schedulePersist = useCallback(() => {
    if (!user?.id) return;
    clearPendingSave();
    saveOrderTimerRef.current = window.setTimeout(() => {
      void persistSettings(itemOrderRef.current, hiddenItemIdsRef.current)
        .catch((error) => {
          console.warn('Kon de Grutto-menu-instellingen niet opslaan; de lokale instellingen blijven bewaard:', error);
        })
        .finally(() => {
          saveOrderTimerRef.current = null;
        });
    }, 450);
  }, [clearPendingSave, persistSettings, user?.id]);

  const updateOrder = useCallback((order: string[], persist = true) => {
    const nextOrder = normalizeItemOrder(order);
    itemOrderRef.current = nextOrder;
    setItemOrder(nextOrder);
    writeLocalSettings(nextOrder, hiddenItemIdsRef.current);
    if (persist) schedulePersist();
  }, [schedulePersist, writeLocalSettings]);

  const updateHiddenItems = useCallback((hiddenIds: string[], persist = true) => {
    const nextHidden = normalizeHiddenItems(hiddenIds);
    hiddenItemIdsRef.current = nextHidden;
    setHiddenItemIds(nextHidden);
    writeLocalSettings(itemOrderRef.current, nextHidden);
    if (persist) schedulePersist();
  }, [schedulePersist, writeLocalSettings]);

  useEffect(() => {
    let cancelled = false;
    clearPendingSave();

    if (authLoading) {
      setOrderLoaded(false);
      return;
    }

    setOrderLoaded(false);
    const loadOrder = async () => {
      let savedOrder: unknown = readLocalValue(storageKey);
      let savedHidden: unknown = readLocalValue(hiddenStorageKey);

      if (user?.id) {
        try {
          const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('user_id', user.id)
            .maybeSingle();

          if (error) throw error;
          const profile = data as { sidebar_order?: unknown; sidebar_hidden_items?: unknown } | null;
          let hasCloudHiddenState = false;
          if (Array.isArray(profile?.sidebar_order)) {
            const decoded = splitStoredSidebarOrder(profile.sidebar_order);
            savedOrder = decoded.order;
            hasCloudHiddenState = decoded.hasHiddenState;
            if (decoded.hasHiddenState) savedHidden = decoded.hidden;
          }
          // Read the optional legacy column only for profiles saved by the
          // intermediate version; the encoded sidebar_order value wins.
          if (!hasCloudHiddenState && Array.isArray(profile?.sidebar_hidden_items)) {
            savedHidden = profile.sidebar_hidden_items;
          }
        } catch (error) {
          console.warn('Kon de Grutto-menu-instellingen niet uit het profiel laden; lokale instellingen worden gebruikt:', error);
        }
      }

      if (cancelled) return;
      const nextOrder = normalizeItemOrder(savedOrder);
      const nextHidden = normalizeHiddenItems(savedHidden);
      itemOrderRef.current = nextOrder;
      hiddenItemIdsRef.current = nextHidden;
      setItemOrder(nextOrder);
      setHiddenItemIds(nextHidden);
      setOrderLoaded(true);
    };

    void loadOrder();
    return () => {
      cancelled = true;
    };
  }, [authLoading, clearPendingSave, hiddenStorageKey, storageKey, user?.id]);

  useEffect(() => clearPendingSave, [clearPendingSave]);

  const persistCurrentOrder = useCallback(async () => {
    clearPendingSave();
    await persistSettings(itemOrderRef.current, hiddenItemIdsRef.current);
  }, [clearPendingSave, persistSettings]);

  const saveSidebarSettings = useCallback(async (order: string[], hiddenIds: string[]) => {
    const nextOrder = normalizeItemOrder(order);
    const nextHidden = normalizeHiddenItems(hiddenIds);
    clearPendingSave();
    itemOrderRef.current = nextOrder;
    hiddenItemIdsRef.current = nextHidden;
    setItemOrder(nextOrder);
    setHiddenItemIds(nextHidden);
    writeLocalSettings(nextOrder, nextHidden);
    await persistSettings(nextOrder, nextHidden);
  }, [clearPendingSave, persistSettings, writeLocalSettings]);

  const setExamentrainerPinned = useCallback(async (pinned: boolean) => {
    if (pinSaving) return;

    const previousOrder = itemOrderRef.current;
    const withoutShortcut = previousOrder.filter((id) => id !== EXAMENTRAINER_ITEM_ID);
    let nextOrder = withoutShortcut;

    if (pinned) {
      const discoverIndex = withoutShortcut.indexOf('discover');
      nextOrder = [...withoutShortcut];
      nextOrder.splice(discoverIndex >= 0 ? discoverIndex + 1 : nextOrder.length, 0, EXAMENTRAINER_ITEM_ID);
    }

    updateOrder(nextOrder, false);
    setPinSaving(true);
    try {
      await persistSettings(normalizeItemOrder(nextOrder), hiddenItemIdsRef.current);
    } catch (error) {
      updateOrder(previousOrder, false);
      throw error;
    } finally {
      setPinSaving(false);
    }
  }, [pinSaving, persistSettings, updateOrder]);

  const value = useMemo<SidebarOrderContextValue>(() => ({
    itemOrder,
    hiddenItemIds,
    orderLoaded,
    isExamentrainerPinned: itemOrder.includes(EXAMENTRAINER_ITEM_ID),
    pinSaving,
    updateOrder,
    updateHiddenItems,
    persistCurrentOrder,
    saveSidebarSettings,
    setExamentrainerPinned,
  }), [itemOrder, hiddenItemIds, orderLoaded, pinSaving, updateOrder, updateHiddenItems, persistCurrentOrder, saveSidebarSettings, setExamentrainerPinned]);

  return <SidebarOrderContext.Provider value={value}>{children}</SidebarOrderContext.Provider>;
}

export function useSidebarOrder() {
  const context = useContext(SidebarOrderContext);
  if (!context) throw new Error('useSidebarOrder must be used within a SidebarOrderProvider');
  return context;
}

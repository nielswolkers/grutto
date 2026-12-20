import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

const SIDEBAR_ORDER_STORAGE_KEY = 'grutto-sidebar-order';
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

function readLocalItemOrder(storageKey: string): unknown {
  try {
    const saved = localStorage.getItem(storageKey);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

interface SidebarOrderContextValue {
  itemOrder: string[];
  orderLoaded: boolean;
  isExamentrainerPinned: boolean;
  pinSaving: boolean;
  updateOrder: (order: string[], persist?: boolean) => void;
  persistCurrentOrder: () => Promise<void>;
  setExamentrainerPinned: (pinned: boolean) => Promise<void>;
}

const SidebarOrderContext = createContext<SidebarOrderContextValue | undefined>(undefined);

export function SidebarOrderProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [itemOrder, setItemOrder] = useState<string[]>([...DEFAULT_ITEM_ORDER]);
  const [orderLoaded, setOrderLoaded] = useState(false);
  const [pinSaving, setPinSaving] = useState(false);
  const itemOrderRef = useRef<string[]>([...DEFAULT_ITEM_ORDER]);
  const saveOrderTimerRef = useRef<number | null>(null);

  const storageKey = user?.id
    ? `${SIDEBAR_ORDER_STORAGE_KEY}:${user.id}`
    : `${SIDEBAR_ORDER_STORAGE_KEY}:guest`;

  const persistOrder = useCallback(async (order: string[]) => {
    if (!user?.id) return;

    const { error } = await supabase
      .from('profiles')
      .update({ sidebar_order: order } as any)
      .eq('user_id', user.id);

    if (error) throw error;
  }, [user?.id]);

  const clearPendingSave = useCallback(() => {
    if (saveOrderTimerRef.current !== null) {
      window.clearTimeout(saveOrderTimerRef.current);
      saveOrderTimerRef.current = null;
    }
  }, []);

  const updateOrder = useCallback((order: string[], persist = true) => {
    const nextOrder = normalizeItemOrder(order);
    itemOrderRef.current = nextOrder;
    setItemOrder(nextOrder);

    try {
      localStorage.setItem(storageKey, JSON.stringify(nextOrder));
    } catch (error) {
      console.warn('Kon de Grutto-menuvolgorde niet lokaal bewaren:', error);
    }

    if (!persist || !user?.id) return;

    clearPendingSave();
    saveOrderTimerRef.current = window.setTimeout(() => {
      void persistOrder(itemOrderRef.current)
        .catch((error) => {
          console.warn('Kon de Grutto-menuvolgorde niet opslaan; de lokale volgorde blijft bewaard:', error);
        })
        .finally(() => {
          saveOrderTimerRef.current = null;
        });
    }, 450);
  }, [clearPendingSave, persistOrder, storageKey, user?.id]);

  useEffect(() => {
    let cancelled = false;
    clearPendingSave();

    if (authLoading) {
      setOrderLoaded(false);
      return;
    }

    setOrderLoaded(false);
    const loadOrder = async () => {
      let savedOrder: unknown = readLocalItemOrder(storageKey);

      if (user?.id) {
        try {
          const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('user_id', user.id)
            .maybeSingle();

          if (error) throw error;
          const cloudOrder = (data as { sidebar_order?: unknown } | null)?.sidebar_order;
          if (Array.isArray(cloudOrder)) savedOrder = cloudOrder;
        } catch (error) {
          console.warn('Kon de Grutto-menuvolgorde niet uit het profiel laden; lokale volgorde wordt gebruikt:', error);
        }
      }

      if (cancelled) return;
      const nextOrder = normalizeItemOrder(savedOrder);
      itemOrderRef.current = nextOrder;
      setItemOrder(nextOrder);
      setOrderLoaded(true);
    };

    void loadOrder();
    return () => {
      cancelled = true;
    };
  }, [authLoading, clearPendingSave, storageKey, user?.id]);

  useEffect(() => clearPendingSave, [clearPendingSave]);

  const persistCurrentOrder = useCallback(async () => {
    clearPendingSave();
    try {
      await persistOrder(itemOrderRef.current);
    } catch (error) {
      console.warn('Kon de Grutto-menuvolgorde niet opslaan; de lokale volgorde blijft bewaard:', error);
      throw error;
    }
  }, [clearPendingSave, persistOrder]);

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
      await persistOrder(normalizeItemOrder(nextOrder));
    } catch (error) {
      updateOrder(previousOrder, false);
      throw error;
    } finally {
      setPinSaving(false);
    }
  }, [pinSaving, persistOrder, updateOrder]);

  const value = useMemo<SidebarOrderContextValue>(() => ({
    itemOrder,
    orderLoaded,
    isExamentrainerPinned: itemOrder.includes(EXAMENTRAINER_ITEM_ID),
    pinSaving,
    updateOrder,
    persistCurrentOrder,
    setExamentrainerPinned,
  }), [itemOrder, orderLoaded, pinSaving, updateOrder, persistCurrentOrder, setExamentrainerPinned]);

  return <SidebarOrderContext.Provider value={value}>{children}</SidebarOrderContext.Provider>;
}

export function useSidebarOrder() {
  const context = useContext(SidebarOrderContext);
  if (!context) throw new Error('useSidebarOrder must be used within a SidebarOrderProvider');
  return context;
}

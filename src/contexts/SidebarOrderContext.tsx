import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

const SIDEBAR_ORDER_STORAGE_KEY = 'grutto-sidebar-order';
const SIDEBAR_HIDDEN_STORAGE_KEY = 'grutto-sidebar-hidden';
const HIDDEN_ITEM_PREFIX = '__grutto_hidden__:';
const HIDDEN_ITEMS_MARKER = '__grutto_hidden_items_v1__';
const LOCAL_SETTINGS_META_SUFFIX = ':meta';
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

function formatSyncError(error: unknown): string {
  if (typeof error === 'string') return error;
  if (typeof error === 'number' || typeof error === 'boolean') return String(error);

  if (error && typeof error === 'object') {
    const value = error as Record<string, unknown>;
    const parts: string[] = [];
    const message = value.message ?? value.error_description ?? value.msg;
    const details = value.details ?? value.detail;
    const hint = value.hint;
    const code = value.code;
    const status = value.status ?? value.statusCode;

    if (typeof message === 'string' && message.trim()) parts.push(message.trim());
    if (typeof code === 'string' && code.trim()) parts.push(`Code: ${code.trim()}`);
    if (typeof status === 'number' || typeof status === 'string') parts.push(`Status: ${status}`);
    if (typeof details === 'string' && details.trim()) parts.push(`Details: ${details.trim()}`);
    if (typeof hint === 'string' && hint.trim()) parts.push(`Hint: ${hint.trim()}`);

    if (parts.length > 0) return parts.join(' · ');

    try {
      return JSON.stringify(error);
    } catch {
      return 'Onbekende fout bij account-synchronisatie.';
    }
  }

  return formatSyncError(error);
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
  saveSidebarSettings: (order: string[], hiddenIds: string[]) => Promise<{ cloudSynced: boolean; syncError?: string }>;
  setExamentrainerPinned: (pinned: boolean) => Promise<{ cloudSynced: boolean; syncError?: string }>;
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
  const localMetaKey = hiddenStorageKey + LOCAL_SETTINGS_META_SUFFIX;

  const persistSettings = useCallback(async (order: string[], hiddenIds: string[]) => {
    if (!user?.id) throw new Error('Je bent niet ingelogd; alleen lokale opslag is beschikbaar.');

    const { data, error } = await supabase
      .from('profiles')
      .update({
        // Use only the original sidebar_order column. Hidden IDs are encoded
        // as reserved entries so no additional database column is required.
        sidebar_order: encodeStoredSidebarOrder(order, hiddenIds),
      } as any)
      .eq('user_id', user.id)
      .select('user_id')
      .maybeSingle();

    if (error) throw new Error(formatSyncError(error));
    if (!data) {
      throw new Error('Je profiel is niet bijgewerkt. Controleer of de sidebar_order-kolom in Supabase bestaat en of je profiel toestemming heeft om te wijzigen.');
    }
  }, [user?.id]);

  const clearPendingSave = useCallback(() => {
    if (saveOrderTimerRef.current !== null) {
      window.clearTimeout(saveOrderTimerRef.current);
      saveOrderTimerRef.current = null;
    }
  }, []);

  const writeLocalSettings = useCallback((order: string[], hiddenIds: string[], cloudSynced = false) => {
    try {
      // Local storage is the immediate source of truth for this browser. Cloud
      // sync is best-effort so a missing column/RLS issue cannot discard edits.
      localStorage.setItem(storageKey, JSON.stringify(encodeStoredSidebarOrder(order, hiddenIds)));
      localStorage.setItem(hiddenStorageKey, JSON.stringify(hiddenIds));
      localStorage.setItem(localMetaKey, JSON.stringify({ cloudSynced, savedAt: Date.now() }));
    } catch (error) {
      console.warn('Kon de Grutto-menu-instellingen niet lokaal bewaren:', error);
      throw new Error('De menu-instellingen konden niet lokaal worden opgeslagen: ' + (error instanceof Error ? error.message : String(error)));
    }
  }, [hiddenStorageKey, localMetaKey, storageKey]);

  const schedulePersist = useCallback(() => {
    if (!user?.id) return;
    clearPendingSave();
    saveOrderTimerRef.current = window.setTimeout(async () => {
      try {
        await persistSettings(itemOrderRef.current, hiddenItemIdsRef.current);
        writeLocalSettings(itemOrderRef.current, hiddenItemIdsRef.current, true);
      } catch (error) {
        writeLocalSettings(itemOrderRef.current, hiddenItemIdsRef.current, false);
        console.warn('Menu lokaal opgeslagen; synchronisatie met het account is mislukt:', error);
      } finally {
        saveOrderTimerRef.current = null;
      }
    }, 450);
  }, [clearPendingSave, persistSettings, user?.id, writeLocalSettings]);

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
      let localHasEncodedSettings = false;
      let localCloudSynced = false;
      try {
        const decodedLocal = splitStoredSidebarOrder(savedOrder);
        if (decodedLocal.hasHiddenState) {
          savedOrder = decodedLocal.order;
          savedHidden = decodedLocal.hidden;
          localHasEncodedSettings = true;
        }
        const localMeta = JSON.parse(localStorage.getItem(localMetaKey) || 'null');
        localCloudSynced = localMeta?.cloudSynced === true;
      } catch {
        // Invalid local metadata is ignored; the profile remains the fallback.
      }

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
            hasCloudHiddenState = decoded.hasHiddenState;
            // Keep unsynced local edits; otherwise prefer the account's latest
            // encoded settings so the menu follows the user across devices.
            if (decoded.hasHiddenState && (!localHasEncodedSettings || localCloudSynced)) {
              savedOrder = decoded.order;
              savedHidden = decoded.hidden;
            } else if (!decoded.hasHiddenState && !localHasEncodedSettings) {
              savedOrder = profile.sidebar_order;
            }
          }
          if (!hasCloudHiddenState && !localHasEncodedSettings && Array.isArray(profile?.sidebar_hidden_items)) {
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
  }, [authLoading, clearPendingSave, hiddenStorageKey, localMetaKey, storageKey, user?.id]);

  useEffect(() => clearPendingSave, [clearPendingSave]);

  const persistCurrentOrder = useCallback(async () => {
    clearPendingSave();
    try {
      await persistSettings(itemOrderRef.current, hiddenItemIdsRef.current);
      writeLocalSettings(itemOrderRef.current, hiddenItemIdsRef.current, true);
    } catch (error) {
      writeLocalSettings(itemOrderRef.current, hiddenItemIdsRef.current, false);
      console.warn('Menu lokaal opgeslagen; synchronisatie met het account is mislukt:', error);
    }
  }, [clearPendingSave, persistSettings, writeLocalSettings]);

  const saveSidebarSettings = useCallback(async (order: string[], hiddenIds: string[]): Promise<{ cloudSynced: boolean; syncError?: string }> => {
    const nextOrder = normalizeItemOrder(order);
    const nextHidden = normalizeHiddenItems(hiddenIds);
    clearPendingSave();
    itemOrderRef.current = nextOrder;
    hiddenItemIdsRef.current = nextHidden;
    setItemOrder(nextOrder);
    setHiddenItemIds(nextHidden);
    writeLocalSettings(nextOrder, nextHidden, false);
    try {
      await persistSettings(nextOrder, nextHidden);
      writeLocalSettings(nextOrder, nextHidden, true);
      return { cloudSynced: true };
    } catch (error) {
      writeLocalSettings(nextOrder, nextHidden, false);
      const syncError = error instanceof Error ? error.message : String(error);
      console.warn('Menu lokaal opgeslagen; synchronisatie met het account is mislukt:', error);
      return { cloudSynced: false, syncError };
    }
  }, [clearPendingSave, persistSettings, writeLocalSettings]);

  const setExamentrainerPinned = useCallback(async (pinned: boolean): Promise<{ cloudSynced: boolean; syncError?: string }> => {
    if (pinSaving) return { cloudSynced: false, syncError: 'Er wordt al een wijziging opgeslagen.' };

    const withoutShortcut = itemOrderRef.current.filter((id) => id !== EXAMENTRAINER_ITEM_ID);
    let nextOrder = withoutShortcut;
    if (pinned) {
      const discoverIndex = withoutShortcut.indexOf('discover');
      nextOrder = [...withoutShortcut];
      nextOrder.splice(discoverIndex >= 0 ? discoverIndex + 1 : nextOrder.length, 0, EXAMENTRAINER_ITEM_ID);
    }

    updateOrder(nextOrder, false);
    writeLocalSettings(itemOrderRef.current, hiddenItemIdsRef.current, false);
    setPinSaving(true);
    try {
      await persistSettings(itemOrderRef.current, hiddenItemIdsRef.current);
      writeLocalSettings(itemOrderRef.current, hiddenItemIdsRef.current, true);
      return { cloudSynced: true };
    } catch (error) {
      writeLocalSettings(itemOrderRef.current, hiddenItemIdsRef.current, false);
      const syncError = error instanceof Error ? error.message : String(error);
      console.warn('Examentrainer lokaal vastgezet; account-synchronisatie is mislukt:', error);
      return { cloudSynced: false, syncError };
    } finally {
      setPinSaving(false);
    }
  }, [pinSaving, persistSettings, updateOrder, writeLocalSettings]);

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

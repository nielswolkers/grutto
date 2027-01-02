import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

const SIDEBAR_ORDER_STORAGE_KEY = 'grutto-sidebar-order';
const SIDEBAR_HIDDEN_STORAGE_KEY = 'grutto-sidebar-hidden';
const HIDDEN_ITEM_PREFIX = '__grutto_hidden__:';
const HIDDEN_ITEMS_MARKER = '__grutto_hidden_items_v1__';
const LOCAL_SETTINGS_META_SUFFIX = ':meta';
const AUTH_SIDEBAR_SETTINGS_KEY = 'grutto_sidebar_settings';
const SIDEBAR_SETTINGS_VERSION = 2;
export const EXAMENTRAINER_ITEM_ID = 'examentrainer';

export const SIDEBAR_ITEM_IDS = [
  'home',
  'insights',
  'agenda',
  'study',
  'grades',
  'tasks',
  'flashcards',
  'files',
  'lesmateriaal',
  'notes',
  'whiteboard',
  'discover',
  'communities',
  'ai',
  EXAMENTRAINER_ITEM_ID,
] as const;

export const DEFAULT_ITEM_ORDER = SIDEBAR_ITEM_IDS.filter((id) => id !== EXAMENTRAINER_ITEM_ID && id !== 'lesmateriaal');
const VALID_ITEM_IDS = new Set<string>(SIDEBAR_ITEM_IDS);

function normalizeItemOrder(value: unknown): string[] {
  // Discover is permanent in the navigation: it can be reordered, never unpinned.
  const saved = Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string' && VALID_ITEM_IDS.has(id))
    : [...DEFAULT_ITEM_ORDER];
  const unique = [...new Set(saved)];
  if (!unique.includes('discover')) {
    const defaultIndex = DEFAULT_ITEM_ORDER.indexOf('discover');
    unique.splice(Math.min(defaultIndex, unique.length), 0, 'discover');
  }
  return unique;
}

function normalizeHiddenItems(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && VALID_ITEM_IDS.has(id) && id !== 'discover'))];
}

/** Decode the compact local representation used for browser-side fallback. */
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
  // Store only pinned apps. The decoder still understands the legacy hidden
  // marker so existing accounts migrate cleanly on their next load/save.
  const unpinned = new Set(normalizeHiddenItems(hiddenIds));
  return normalizeItemOrder(order).filter((id) => !unpinned.has(id));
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
      return JSON.stringify(error) || 'Onbekende fout bij account-synchronisatie.';
    } catch {
      return 'Onbekende fout bij account-synchronisatie.';
    }
  }

  return String(error);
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

    // Store personal UI preferences in the authenticated user's own metadata.
    // This uses Supabase Auth directly and does not require a profiles column,
    // a database migration, an Edge Function, or a new RLS policy.
    const existingMetadata = user.user_metadata && typeof user.user_metadata === 'object'
      ? user.user_metadata
      : {};
    const { error } = await supabase.auth.updateUser({
      data: {
        ...existingMetadata,
        [AUTH_SIDEBAR_SETTINGS_KEY]: {
          version: SIDEBAR_SETTINGS_VERSION,
          order: encodeStoredSidebarOrder(order, hiddenIds),
          hidden: [],
        },
      },
    });

    if (error) throw new Error(formatSyncError(error));
  }, [user?.id, user?.user_metadata]);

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
      localStorage.setItem(localMetaKey, JSON.stringify({ cloudSynced, savedAt: Date.now(), settingsVersion: SIDEBAR_SETTINGS_VERSION }));
    } catch (error) {
      console.warn('Kon de Grutto-menu-instellingen niet lokaal bewaren:', error);
      throw new Error('De menu-instellingen konden niet lokaal worden opgeslagen: ' + (formatSyncError(error)));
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
    // Backward-compatible API: legacy "hidden" now means unpinned.
    const unpinned = new Set(normalizeHiddenItems(hiddenIds));
    const nextOrder = normalizeItemOrder(itemOrderRef.current).filter((id) => !unpinned.has(id));
    itemOrderRef.current = nextOrder;
    hiddenItemIdsRef.current = [];
    setItemOrder(nextOrder);
    setHiddenItemIds([]);
    writeLocalSettings(nextOrder, []);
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
      let hasLocalOrder = Array.isArray(savedOrder);
      let localCloudSynced = false;
      let localSettingsVersion = 0;
      try {
        const decodedLocal = splitStoredSidebarOrder(savedOrder);
        if (Array.isArray(savedOrder)) {
          savedOrder = decodedLocal.order;
          if (decodedLocal.hasHiddenState) savedHidden = decodedLocal.hidden;
          hasLocalOrder = true;
        }
        const localMeta = JSON.parse(localStorage.getItem(localMetaKey) || 'null');
        localCloudSynced = localMeta?.cloudSynced === true;
        localSettingsVersion = Number(localMeta?.settingsVersion) || 0;
      } catch {
        // Invalid local metadata is ignored; the profile remains the fallback.
      }

      const accountSettings = user?.user_metadata?.[AUTH_SIDEBAR_SETTINGS_KEY];
      let hasAccountSettings = false;
      let accountSettingsVersion = 0;
      let selectedSettingsVersion = hasLocalOrder ? localSettingsVersion : 0;
      if (accountSettings && typeof accountSettings === 'object') {
        const remote = accountSettings as { version?: unknown; order?: unknown; hidden?: unknown };
        const remoteVersion = Number(remote.version) || 0;
        if ((remoteVersion === 1 || remoteVersion === SIDEBAR_SETTINGS_VERSION) && Array.isArray(remote.order) && Array.isArray(remote.hidden)) {
          hasAccountSettings = true;
          accountSettingsVersion = remoteVersion;
          // Pending local edits win. A newer local settings version also wins
          // over an older remote copy, preserving a locally unpinned Insights item.
          if (!hasLocalOrder || (localCloudSynced && localSettingsVersion <= remoteVersion)) {
            savedOrder = remote.order;
            savedHidden = remote.hidden;
            selectedSettingsVersion = remoteVersion;
          }
        }
      }

      if (cancelled) return;
      const legacyHiddenIds = new Set(normalizeHiddenItems(savedHidden));
      const nextOrder = normalizeItemOrder(savedOrder).filter((id) => !legacyHiddenIds.has(id));
      const needsInsightsMigration = Array.isArray(savedOrder)
        && selectedSettingsVersion < SIDEBAR_SETTINGS_VERSION
        && !nextOrder.includes('insights');
      if (needsInsightsMigration) {
        const defaultIndex = DEFAULT_ITEM_ORDER.indexOf('insights');
        nextOrder.splice(defaultIndex >= 0 ? Math.min(defaultIndex, nextOrder.length) : nextOrder.length, 0, 'insights');
      }
      itemOrderRef.current = nextOrder;
      hiddenItemIdsRef.current = [];
      setItemOrder(nextOrder);
      setHiddenItemIds([]);
      setOrderLoaded(true);

      // Upgrade existing saved menu layouts once. After version 2 is stored,
      // users can unpin Insights without it being reinserted on later loads.
      if (user?.id && ((hasLocalOrder && (!localCloudSynced || !hasAccountSettings || legacyHiddenIds.size > 0))
        || needsInsightsMigration || (hasAccountSettings && accountSettingsVersion < SIDEBAR_SETTINGS_VERSION))) {
        try {
          await persistSettings(nextOrder, []);
          if (!cancelled) writeLocalSettings(nextOrder, [], true);
        } catch (error) {
          console.warn('Lokale menu-instellingen blijven bewaard; migratie naar accountmetadata is mislukt:', error);
        }
      }
    };

    void loadOrder();
    return () => {
      cancelled = true;
    };
  }, [authLoading, clearPendingSave, hiddenStorageKey, localMetaKey, persistSettings, storageKey, user?.id, user?.user_metadata, writeLocalSettings]);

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
    const unpinned = new Set(normalizeHiddenItems(hiddenIds));
    const nextOrder = normalizeItemOrder(order).filter((id) => !unpinned.has(id));
    const nextHidden: string[] = [];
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
      const syncError = formatSyncError(error);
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
      const syncError = formatSyncError(error);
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

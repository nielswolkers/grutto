import { createContext, useContext, ReactNode } from 'react';
/** Backward-compatible shim: Grutto Plus was retired; all app functionality is available. */
interface GruttoPlusContextType { enabled: boolean; loading: boolean; setEnabled: (value: boolean) => Promise<void>; }
const GruttoPlusContext = createContext<GruttoPlusContextType>({ enabled: true, loading: false, setEnabled: async () => {} });
export function GruttoPlusProvider({ children }: { children: ReactNode }) {
  return <GruttoPlusContext.Provider value={{ enabled: true, loading: false, setEnabled: async () => {} }}>{children}</GruttoPlusContext.Provider>;
}
export function useGruttoPlus() { return useContext(GruttoPlusContext); }
export function isPlusRoute(_pathname: string) { return false; }

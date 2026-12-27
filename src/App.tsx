import { useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import Notities from "./pages/Notities";
import Whiteboard from "./pages/Whiteboard";
import Discover from "./pages/Discover";
import Lesmateriaal from "./pages/Lesmateriaal";
import Communities from "./pages/Ontdekken";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { SidebarProvider } from "./contexts/SidebarContext";
import DashboardLayout from "./pages/DashboardLayout";
import Dashboard from "./pages/Dashboard";
import Settings from "./pages/Settings";
import Materialen from "./pages/Materialen";
import Scholar from "./pages/Scholar";
import Examentraining from "./pages/Examentraining";
import StudySetView from "./pages/StudySetView";
import StudySetCopyView from "./pages/StudySetCopyView";
import SharedResource from "./pages/SharedResource";
import FolderView from "./pages/FolderView";
import FilePreview from "./pages/FilePreview";
import Meldingen from "./pages/Meldingen";
import Account from "./pages/Account";
import Taken from "./pages/Taken";
import Agenda from "./pages/Agenda";
import PlaceholderPage from "./pages/PlaceholderPage";
import Cijfers from "./pages/Cijfers";
import CijfersVak from "./pages/CijfersVak";
import Studie from "./pages/Studie";
import UserProfile from "./pages/UserProfile";
import GroupProfile from "./pages/GroupProfile";
import CommunityPage from "./pages/CommunityPage";
import Callback from "./pages/Callback";
import GoogleCallback from "./pages/GoogleCallback";
import NotFound from "./pages/NotFound";
import Auth from "./pages/Auth";
import ResetPassword from "./pages/ResetPassword";
import AuthConfirm from "./pages/AuthConfirm";
import OAuthConsent from "./pages/OAuthConsent";
import SearchResults from "./pages/SearchResults";
import LandingPage from "./pages/LandingPage";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import { useAuth } from "./hooks/useAuth";
import { GruttoPlusProvider, useGruttoPlus } from "./contexts/GruttoPlusContext";
import { SidebarOrderProvider } from "./contexts/SidebarOrderContext";
import { GlobalAppErrorBoundary, GlobalAppErrorDialog } from "@/components/GlobalAppErrorDialog";

const queryClient = new QueryClient();

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  
  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">Laden...</div>
      </div>
    );
  }
  
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  
  return <>{children}</>;
}

/**
 * Keep the requested route mounted while Grutto Plus state is restored.
 * A redirect to /dashboard here breaks hard refreshes on Plus pages (for
 * example /cijfers and /taken) whenever the profile flag is briefly false
 * or unavailable. Access decisions must not discard the user's current URL.
 */
function PlusRoute({ children }: { children: React.ReactNode }) {
  const { loading } = useGruttoPlus();
  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">Laden...</div>
      </div>
    );
  }
  return <>{children}</>;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/privacy" element={<PrivacyPolicy />} />
      <Route path="/auth" element={<Auth />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/auth/confirm" element={<AuthConfirm />} />
      <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
      <Route path="/callback" element={<Callback />} />
      <Route path="/callback/google" element={<GoogleCallback />} />

      <Route element={
        <ProtectedRoute>
          <DashboardLayout />
        </ProtectedRoute>
      }>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/agenda" element={<Agenda />} />
        <Route path="/studie" element={<Studie />} />
        <Route path="/cijfers" element={<PlusRoute><Cijfers /></PlusRoute>} />
        <Route path="/cijfers/vak/:course" element={<PlusRoute><CijfersVak /></PlusRoute>} />
        <Route path="/taken" element={<PlusRoute><Taken /></PlusRoute>} />
        <Route path="/studiesets" element={<Materialen section="recent" />} />
        <Route path="/bestanden" element={<Materialen section="bestanden" />} />
        <Route path="/materialen" element={<Navigate to="/bestanden" replace />} />
        <Route path="/materialen/folder/:folderId" element={<FolderView />} />
        <Route path="/materialen/preview/:fileId" element={<FilePreview />} />
        <Route path="/bestanden/folder/:folderId" element={<Navigate to="/bestanden" replace />} />
        <Route path="/bestanden/preview/:fileId" element={<Navigate to="/bestanden" replace />} />
        <Route path="/notities" element={<PlusRoute><Notities /></PlusRoute>} />
        <Route path="/whiteboard" element={<PlusRoute><Whiteboard /></PlusRoute>} />
        <Route path="/ontdekken" element={<Discover />} />
        <Route path="/lesmateriaal" element={<Lesmateriaal />} />
        <Route path="/video/:videoId/:channelSlug" element={<Lesmateriaal />} />
        <Route path="/examentraining" element={<Examentraining />} />
        <Route path="/communities" element={<PlusRoute><Communities /></PlusRoute>} />
        <Route path="/zoeken" element={<SearchResults />} />
        <Route path="/hashtag/:hashtag" element={<SearchResults />} />
        <Route path="/meldingen" element={<Meldingen />} />
        <Route path="/account" element={<Account />} />
        <Route path="/profiel/:username" element={<UserProfile />} />
        <Route path="/groep/:groupId" element={<GroupProfile />} />
        <Route path="/community/:communityId" element={<PlusRoute><CommunityPage /></PlusRoute>} />
        <Route path="/instellingen" element={<Settings />} />
        <Route path="/grutto-ai" element={<PlusRoute><Scholar /></PlusRoute>} />
        <Route path="/apps" element={<Navigate to="/grutto-ai" replace />} />
        <Route path="/apps/scholar" element={<Navigate to="/grutto-ai" replace />} />
        <Route path="/studieset/:setId" element={<StudySetView />} />
        <Route path="/studieset-kopie/:shareId" element={<StudySetCopyView />} />
        <Route path="/delen/:shareId" element={<SharedResource />} />
        <Route path="/:channelSlug" element={<Lesmateriaal />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

const ThemeColorSync = () => {
  useEffect(() => {
    const applyThemeColor = (color?: string) => {
      const allowed = ["green", "red", "pink", "blue", "purple", "yellow", "orange"];
      const stored = color || localStorage.getItem("grutto_theme_color") || "green";
      document.documentElement.dataset.themeColor = allowed.includes(stored) ? stored : "green";
    };
    applyThemeColor();
    const handleChange = (event: Event) => {
      const customEvent = event as CustomEvent<{ color?: string }>;
      applyThemeColor(customEvent.detail?.color);
    };
    window.addEventListener("grutto-theme-color-change", handleChange);
    return () => window.removeEventListener("grutto-theme-color-change", handleChange);
  }, []);
  return null;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <SidebarProvider>
        <GruttoPlusProvider>
          <SidebarOrderProvider>
            <Toaster />
            <Sonner />
            <GlobalAppErrorDialog />
            <GlobalAppErrorBoundary>
              <BrowserRouter>
                <ThemeColorSync />
                <AppRoutes />
              </BrowserRouter>
            </GlobalAppErrorBoundary>
          </SidebarOrderProvider>
        </GruttoPlusProvider>
      </SidebarProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;

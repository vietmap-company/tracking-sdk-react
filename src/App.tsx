import { useState } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { FleetworkProvider } from "@/provider/FleetworkProvider";
import { AppShell } from "@/example/AppShell";
import { SdkKeyGate } from "@/example/SdkKeyGate";
import { PageDashboard } from "@/example/pages/PageDashboard";
import { PageLiveMap } from "@/example/pages/PageLiveMap";
import { PageReport } from "@/example/pages/PageReport";
import { PageController } from "@/example/pages/PageController";

const API_KEY = import.meta.env.VITE_API_KEY ?? "demo-key";
// baseUrl không cần set — mặc định là https://app.fleetwork.vn/api/v1
const BASE_URL = import.meta.env.VITE_BASE_URL;
// Key trong metadata dùng làm team. Không nhân viên nào có key này thì SDK tự ẩn phần team.
const TEAM_KEY = import.meta.env.VITE_TEAM_KEY ?? "teamName";

function App() {
  const [teamKey, setTeamKey] = useState<string>(TEAM_KEY);

  return (
    <SdkKeyGate apiKey={API_KEY} baseUrl={BASE_URL ?? ""}>
      {({ apiKey, baseUrl }) => (
        <FleetworkProvider
          memberNameKey="userName"
          teamKey={teamKey || undefined}
          apiKey={apiKey}
          baseUrl={baseUrl || undefined}
          locale="vi"
        >
          <AppShell>
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<PageDashboard />} />
              <Route path="/livemap" element={<PageLiveMap teamKey={teamKey} onTeamKeyChange={setTeamKey} />} />
              <Route path="/report" element={<PageReport teamKey={teamKey} onTeamKeyChange={setTeamKey} />} />
              <Route path="/controller" element={<PageController />} />
            </Routes>
          </AppShell>
        </FleetworkProvider>
      )}
    </SdkKeyGate>
  );
}

export default App;

import { Suspense } from "react";
import UpgradeClient from "./UpgradeClient";

export default function UpgradePage() {
  return (
    <main className="app-screen">
      <Suspense>
        <UpgradeClient />
      </Suspense>
    </main>
  );
}

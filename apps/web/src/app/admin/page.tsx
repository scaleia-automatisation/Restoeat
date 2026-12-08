import type { Metadata } from "next";
import { Alerte } from "@/components/ui";

export const metadata: Metadata = { title: "Administration" };

export default function PageAdmin() {
  return (
    <>
      <h1 className="text-2xl font-bold">Administration Restoeat</h1>
      <Alerte ton="info">
        Accès Super Admin vérifié (double authentification active). Le tableau de bord, la gestion
        des restaurants et le journal d&apos;activité arrivent au bloc B3.
      </Alerte>
    </>
  );
}

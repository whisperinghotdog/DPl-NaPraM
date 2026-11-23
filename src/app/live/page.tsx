import { PageHeader } from "@/components/ui";
import { PlannedFeatures } from "@/components/placeholder";

export default function LivePage() {
  return (
    <>
      <PageHeader title="Live & Auswertung" description="Tagesgeschehen und Kennzahlen." />
      <PlannedFeatures
        sprint="einen späteren Sprint"
        items={[
          "Live-Sicht: wer ist laut Stempel anwesend, welcher Saal ist besetzt",
          "Besetzungsquote und Lücken je Woche, Standort und Berufsgruppe",
          "Soll-/Ist-Stunden je Person (ohne Lohnabrechnung)",
        ]}
      />
    </>
  );
}

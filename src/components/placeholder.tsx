import { Construction } from "lucide-react";
import { Card } from "./ui";

export function PlannedFeatures({ sprint, items }: { sprint: string; items: string[] }) {
  return (
    <Card>
      <div className="flex items-start gap-3">
        <div className="rounded-md bg-slate-100 p-2">
          <Construction className="size-5 text-slate-500" aria-hidden />
        </div>
        <div>
          <div className="text-sm font-medium text-slate-800">Geplant für {sprint}</div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
            {items.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}

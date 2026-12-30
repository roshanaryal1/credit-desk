import { Segmented } from "@/components/segmented";

const TABS = [
  { href: "/trust", label: "Agreement" },
  { href: "/trust/evaluation", label: "Evaluation" },
  { href: "/trust/replay", label: "Replay" },
];

export function TrustTabs({ current }: { current: string }) {
  return (
    <Segmented
      label="Trust Panel"
      items={TABS.map((tab) => ({ ...tab, current: tab.href === current }))}
    />
  );
}

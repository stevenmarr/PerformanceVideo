import { Button } from "@/components/ui/kit";
import { REVIEW_TABS, type ReviewTab } from "@/lib/layout/workspace";

export function ReviewTabs({ active, onChange }: { active: ReviewTab; onChange: (tab: ReviewTab) => void }) {
  return (
    <div role="tablist" aria-label="Review" className="flex shrink-0 gap-1 overflow-x-auto border-t border-line bg-panel px-2 py-1.5">
      {REVIEW_TABS.map((tab) => (
        <Button
          key={tab.id}
          role="tab"
          pressed={active === tab.id}
          title={`${tab.hint} (${tab.key})`}
          aria-selected={active === tab.id}
          className="shrink-0"
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </Button>
      ))}
    </div>
  );
}

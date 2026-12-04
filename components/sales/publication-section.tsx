import { PlanSectionPanel } from "@/components/dashboard/plan-section-panel";
import { UnitGallery } from "@/components/sales/promo-gallery";
import type { PlanSectionBlocks, PromoImageRow } from "@/lib/dashboard-data";

/**
 * Publication — the merged Magazine + Media/PR block. Three parts (Email
 * Marketing, Magazine, Public Relations), each a content-managed narrative
 * (text + "Generate with AI" summary) PLUS its own image attachments. Magazine
 * and Public Relations reuse the existing MAGAZINE / PR narrative sections, so
 * anything already written stays put; Email Marketing is the new EMAIL_MARKETING
 * section. Images reuse the promotion-image store under namespaced units.
 */
const PARTS = [
  {
    section: "EMAIL_MARKETING",
    unit: "PUBLICATION_EMAIL",
    label: "Email Marketing",
    desc: "Campaigns sent — audience, offers, performance",
    empty: "No email marketing recorded for this period yet.",
  },
  {
    section: "MAGAZINE",
    unit: "PUBLICATION_MAGAZINE",
    label: "Magazine",
    desc: "Print & digital magazine features",
    empty: "No magazine features recorded for this period yet.",
  },
  {
    section: "PR",
    unit: "PUBLICATION_PR",
    label: "Public Relations",
    desc: "Press coverage — outlet + link",
    empty: "No media features recorded for this period yet.",
  },
] as const;

export function PublicationSection({
  property,
  period,
  sections,
  promoImages,
  canEdit,
}: {
  property: string;
  period: string;
  sections: Record<string, PlanSectionBlocks>;
  promoImages: Record<string, PromoImageRow[]>;
  canEdit: boolean;
}) {
  return (
    <div className="space-y-8">
      {PARTS.map((part, i) => (
        <div
          key={part.section}
          className={
            i > 0 ? "space-y-4 border-t border-border pt-8" : "space-y-4"
          }
        >
          <div>
            <h3 className="text-base font-semibold text-foreground">
              {part.label}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">{part.desc}</p>
          </div>

          {/* Text + AI summary */}
          <PlanSectionPanel
            blocks={sections[part.section]!}
            section={part.section}
            property={property}
            period={period}
            emptyText={part.empty}
          />

          {/* Image attachments */}
          <UnitGallery
            property={property}
            period={period}
            unit={part.unit}
            label="Images"
            items={promoImages[part.unit] ?? []}
            canEdit={canEdit}
            noun="image"
            emptyText="No images attached"
          />
        </div>
      ))}
    </div>
  );
}

import type { ReactNode } from "react";
import { storeInfo } from "@/lib/store-info";

export function PolicyPage({ eyebrow, title, intro, children }: { eyebrow: string; title: string; intro: string; children: ReactNode }) {
  return <div className="shell page-wrap policy-page"><header className="policy-header"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{intro}</p><div className="draft-notice" role="note"><strong>Development draft</strong><span>{storeInfo.draftNotice}</span></div></header><div className="policy-content">{children}</div></div>;
}

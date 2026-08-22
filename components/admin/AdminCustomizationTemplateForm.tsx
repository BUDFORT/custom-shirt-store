"use client";

import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  csrfToken: string;
};

type PrintAreaInput = {
  printAreaKey: string;
  displayName: string;
  surfaceKey: string;
  physicalWidthMm: string;
  physicalHeightMm: string;
  sortOrder: string;
};

const defaultArea = (printAreaKey: string, displayName: string, surfaceKey: string, sortOrder: number): PrintAreaInput => ({
  printAreaKey,
  displayName,
  surfaceKey,
  physicalWidthMm: "",
  physicalHeightMm: "",
  sortOrder: String(sortOrder),
});

export function AdminCustomizationTemplateForm({ csrfToken }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [templateKey, setTemplateKey] = useState("CUSTOM-MYLAR-BAG");
  const [displayName, setDisplayName] = useState("Custom Mylar Bag");
  const [productFamily, setProductFamily] = useState("APPAREL");
  const [orientation, setOrientation] = useState("PORTRAIT");
  const [physicalWidthMm, setPhysicalWidthMm] = useState("127");
  const [physicalHeightMm, setPhysicalHeightMm] = useState("203");
  const [decorationMethod, setDecorationMethod] = useState("DTF");
  const [printAreas, setPrintAreas] = useState<PrintAreaInput[]>([
    defaultArea("front", "Front Print Area", "FRONT", 0),
    defaultArea("back", "Back Print Area", "BACK", 1),
  ]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const response = await fetch("/api/admin/customization/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        csrfToken,
        templateKey,
        displayName,
        productFamily,
        orientation,
        physicalWidthMm,
        physicalHeightMm,
        decorationMethod,
        printAreas,
      }),
    });
    const payload = await response.json().catch(() => null);
    if (response.ok) {
      router.push(`/admin/customization/templates/${payload.template.id}`);
      router.refresh();
      return;
    }
    setError(payload?.error?.message ?? "The customization template could not be created.");
    setPending(false);
  }

  return (
    <form className="admin-detail-section" onSubmit={submit}>
      <h2>Create template version 1</h2>
      <label>
        Template key
        <input value={templateKey} onChange={(event) => setTemplateKey(event.target.value)} required maxLength={80} />
      </label>
      <label>
        Display name
        <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} required maxLength={160} />
      </label>
      <label>
        Product family
        <select value={productFamily} onChange={(event) => setProductFamily(event.target.value)}>
          <option value="APPAREL">APPAREL</option>
          <option value="PRINTED_PACKAGING">PRINTED_PACKAGING</option>
          <option value="BANNER">BANNER</option>
          <option value="STICKER">STICKER</option>
          <option value="DTF_TRANSFER">DTF_TRANSFER</option>
        </select>
      </label>
      <label>
        Orientation
        <select value={orientation} onChange={(event) => setOrientation(event.target.value)}>
          <option value="PORTRAIT">PORTRAIT</option>
          <option value="LANDSCAPE">LANDSCAPE</option>
          <option value="SQUARE">SQUARE</option>
        </select>
      </label>
      <label>
        Physical width mm
        <input value={physicalWidthMm} onChange={(event) => setPhysicalWidthMm(event.target.value)} required inputMode="decimal" />
      </label>
      <label>
        Physical height mm
        <input value={physicalHeightMm} onChange={(event) => setPhysicalHeightMm(event.target.value)} required inputMode="decimal" />
      </label>
      <label>
        Decoration method
        <input value={decorationMethod} onChange={(event) => setDecorationMethod(event.target.value)} required maxLength={160} />
      </label>
      <section className="admin-detail-section">
        <h3>Print areas</h3>
        {printAreas.map((area, index) => (
          <div key={area.printAreaKey} className="admin-detail-section">
            <h4>Area {index + 1}</h4>
            <label>
              Print area key
            <input value={area.printAreaKey} onChange={(event) => setPrintAreas((prev) => prev.map((item, idx) => idx === index ? { ...item, printAreaKey: event.target.value } : item))} required />
            </label>
            <label>
              Display name
              <input value={area.displayName} onChange={(event) => setPrintAreas((prev) => prev.map((item, idx) => idx === index ? { ...item, displayName: event.target.value } : item))} required />
            </label>
            <label>
              Surface key
              <input value={area.surfaceKey} onChange={(event) => setPrintAreas((prev) => prev.map((item, idx) => idx === index ? { ...item, surfaceKey: event.target.value } : item))} required />
            </label>
            <label>
              Width mm
              <input value={area.physicalWidthMm} onChange={(event) => setPrintAreas((prev) => prev.map((item, idx) => idx === index ? { ...item, physicalWidthMm: event.target.value } : item))} required inputMode="decimal" />
            </label>
            <label>
              Height mm
              <input value={area.physicalHeightMm} onChange={(event) => setPrintAreas((prev) => prev.map((item, idx) => idx === index ? { ...item, physicalHeightMm: event.target.value } : item))} required inputMode="decimal" />
            </label>
            <label>
              Sort order
              <input value={area.sortOrder} onChange={(event) => setPrintAreas((prev) => prev.map((item, idx) => idx === index ? { ...item, sortOrder: event.target.value } : item))} required inputMode="numeric" />
            </label>
          </div>
        ))}
      </section>
      <div className="admin-actions">
        <button className="button" type="submit" disabled={pending}>{pending ? "Saving…" : "Create template"}</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

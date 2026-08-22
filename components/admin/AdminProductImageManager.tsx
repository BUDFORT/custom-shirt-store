"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

type Image = { id:string; role:string; url:string; altText:string; position:number; productVariantId:string|null };
type Props = { csrfToken:string; productId:string; images:ReadonlyArray<Image> };

async function parseJson(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message ?? "Request failed.");
  return body;
}

export function AdminProductImageManager({ csrfToken, productId, images }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reordering, startTransition] = useTransition();
  const [altText, setAltText] = useState("");
  const [role, setRole] = useState("GALLERY");
  const [currentImages, setCurrentImages] = useState<ReadonlyArray<Image>>(images);
  const sortedImages = useMemo(() => [...currentImages].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)), [currentImages]);
  async function submit(formData: FormData) {
    setBusy(true); setError(null);
    try {
      const result = await parseJson(await fetch(`/api/admin/catalog/${productId}/images`, { method: "POST", body: formData }));
      if (result?.image) setCurrentImages((previous) => [...previous, result.image].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)));
      router.refresh();
    }
    catch (err) { setError(err instanceof Error ? err.message : "Request failed."); }
    finally { setBusy(false); }
  }
  return <section className="admin-detail-section"><h2>Images</h2>{error?<p className="error">{error}</p>:null}<form onSubmit={(event)=>{event.preventDefault(); const data=new FormData(event.currentTarget); data.set("csrfToken", csrfToken); void submit(data);}} className="stack"><input type="file" name="file" accept="image/png,image/jpeg,image/webp" required /><label>Role<select name="role" value={role} onChange={(event)=>setRole(event.target.value)}><option value="CARD">CARD</option><option value="GALLERY">GALLERY</option><option value="FRONT">FRONT</option><option value="BACK">BACK</option><option value="DETAIL">DETAIL</option></select></label><label>Alt text<input name="altText" value={altText} onChange={(event)=>setAltText(event.target.value)} maxLength={240} /></label><input type="hidden" name="csrfToken" value={csrfToken} /><button className="button" disabled={busy} type="submit">Upload image</button></form>{sortedImages.length?<div className="admin-table-wrap"><table className="admin-orders-table"><thead><tr><th>Preview</th><th>Role</th><th>Alt text</th><th>Position</th><th>Actions</th></tr></thead><tbody>{sortedImages.map((image, index)=> <tr key={image.id}><td><a href={image.url} target="_blank" rel="noreferrer"><Image className="admin-product-image-thumb" src={image.url} alt={image.altText || "Product image preview"} width={120} height={120} unoptimized /></a></td><td>{image.role}</td><td>{image.altText}</td><td>{image.position}</td><td><ImageRowActions csrfToken={csrfToken} productId={productId} image={image} canMoveUp={index>0} canMoveDown={index<sortedImages.length-1} reordering={reordering} startTransition={startTransition} onChange={setCurrentImages} /></td></tr>)}</tbody></table></div>:<p className="admin-empty">No product images assigned.</p>}</section>;
}

function ImageRowActions({ csrfToken, productId, image, canMoveUp, canMoveDown, reordering, startTransition, onChange }: { csrfToken:string; productId:string; image:Image; canMoveUp:boolean; canMoveDown:boolean; reordering:boolean; startTransition: ReturnType<typeof useTransition>[1]; onChange: React.Dispatch<React.SetStateAction<ReadonlyArray<Image>>> }) {
  const [altText, setAltText] = useState(image.altText);
  const update = async () => { const result = await parseJson(await fetch(`/api/admin/catalog/${productId}/images/${image.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrfToken, altText, position: image.position, role: image.role }) })); onChange((previous) => previous.map((item) => item.id === image.id && result?.image ? result.image : item)); };
  const remove = async () => { if (!confirm("Remove this image?")) return; await parseJson(await fetch(`/api/admin/catalog/${productId}/images/${image.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrfToken }) })); onChange((previous) => previous.filter((item) => item.id !== image.id).map((item, position) => ({ ...item, position }))); };
  const move = (direction: "up" | "down") => startTransition(() => void (async () => { await parseJson(await fetch(`/api/admin/catalog/${productId}/images/${image.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csrfToken, direction }) })); onChange((previous) => { const next = [...previous].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)); const index = next.findIndex((item) => item.id === image.id); const swap = direction === "up" ? index - 1 : index + 1; if (index < 0 || swap < 0 || swap >= next.length) return previous; [next[index], next[swap]] = [next[swap], next[index]]; return next.map((item, position) => ({ ...item, position })); }); })());
  return <div className="inline-actions"><button className="button button-light" type="button" onClick={()=>void update()}>Save</button><button className="button button-light" type="button" disabled={!canMoveUp || reordering} onClick={()=>move("up")}>Move Up</button><button className="button button-light" type="button" disabled={!canMoveDown || reordering} onClick={()=>move("down")}>Move Down</button><button className="button button-light" type="button" onClick={()=>void remove()}>Delete</button><input aria-label="Alt text" value={altText} onChange={(event)=>setAltText(event.target.value)} /></div>;
}

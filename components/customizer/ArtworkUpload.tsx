"use client";
import { useId,useRef,useState } from "react";

export function ArtworkUpload({onUpload,message,onMessage}:{onUpload:(file:File)=>Promise<boolean>;message:string;onMessage:(value:string)=>void}){
  const input=useRef<HTMLInputElement>(null);const[pending,setPending]=useState(false);const statusId=useId();
  async function change(file:File|undefined){if(!file)return;setPending(true);onMessage("");await onUpload(file);setPending(false);if(input.current)input.current.value="";}
  return <section className="customizer-panel" aria-labelledby="upload-heading" aria-busy={pending}><p className="customizer-step">01</p><div><h2 id="upload-heading">Upload artwork</h2><p>PNG, JPG, JPEG, or SVG. Maximum 10 MB.</p><label className="button button-dark customizer-upload-button" aria-describedby={statusId}><span>{pending?"Loading artwork…":"Choose artwork"}</span><input ref={input} type="file" accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml" disabled={pending} onChange={(event)=>void change(event.target.files?.[0])}/></label><p id={statusId} className="customizer-message" role={message.toLowerCase().includes("added")?"status":"alert"} aria-live="polite">{message}</p></div></section>;
}

"use client";
import { useState } from "react";
export function AdminLogoutButton({csrfToken}:{csrfToken:string}){const[pending,setPending]=useState(false);async function logout(){if(pending)return;setPending(true);try{await fetch("/api/admin/session",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({csrfToken}),cache:"no-store"});}finally{window.location.assign("/admin/login");}}return <button className="admin-logout" type="button" onClick={()=>void logout()} disabled={pending}>{pending?"Signing out…":"Sign out"}</button>}

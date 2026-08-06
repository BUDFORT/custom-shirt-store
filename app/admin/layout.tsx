import type { Metadata } from "next";
export const metadata:Metadata={title:{default:"Admin",template:"%s — Admin"},robots:{index:false,follow:false,noarchive:true,nocache:true}};
export const dynamic="force-dynamic";export const revalidate=0;
export default function AdminLayout({children}:{children:React.ReactNode}){return <section className="admin-shell">{children}</section>}

import ConfirmationClient from "./ConfirmationClient";

export const dynamic="force-dynamic";
export default async function CheckoutSuccessPage({searchParams}:{searchParams:Promise<{session_id?:string}>}){return <ConfirmationClient sessionId={(await searchParams).session_id??""}/>;}

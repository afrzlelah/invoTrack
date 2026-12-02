import { Suspense } from "react";
import BillingWorkspace from "@/components/billing-workspace";
import { StateMessage } from "@/components/management";
export default function TagihanPage() { return <Suspense fallback={<StateMessage kind="loading" message="Menyiapkan ringkasan tagihan." />}><BillingWorkspace /></Suspense>; }

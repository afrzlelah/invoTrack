import { Suspense } from "react";
import { ClientManagement } from "@/components/management";
import { StateMessage } from "@/components/management";
export default function KlienPage() { return <Suspense fallback={<StateMessage kind="loading" message="Menyiapkan data klien." />}><ClientManagement /></Suspense>; }

import { Suspense } from "react";
import ProjectDetailWorkspace from "@/components/project-detail-workspace";
import { StateMessage } from "@/components/management";

export default function ProjectDetailPage() {
  return <Suspense fallback={<StateMessage kind="loading" message="Menyiapkan ruang kerja proyek." />}><ProjectDetailWorkspace /></Suspense>;
}

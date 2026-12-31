import { Suspense } from "react";
import DoctorLoading from "./loading";

export default function DoctorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <Suspense fallback={<DoctorLoading />}>{children}</Suspense>;
}

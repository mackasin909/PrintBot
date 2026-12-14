import PrintQr from "@/components/PrintQr/PrintQr";
import PrintStatus from "@/components/PrintStatus/PrintStatus";
import { QR_PICKUP } from "@/config/features";

export const metadata = { title: "Печать · PrintBot" };

export default async function Page({ searchParams }) {
  const { job } = await searchParams;
  // QR_PICKUP выключен: тестовый принтер без экрана, печать начинается сразу.
  return QR_PICKUP ? <PrintQr /> : <PrintStatus jobId={job ? Number(job) : null} />;
}

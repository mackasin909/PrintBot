import PrintSettings from "@/components/PrintSettings/PrintSettings";

export const metadata = { title: "Настройки печати · PrintBot" };

export default async function Page({ searchParams }) {
  const { file } = await searchParams;
  return <PrintSettings fileId={file ? Number(file) : null} />;
}

import { eq, schema } from "@poker/db";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ImportForm } from "@/components/ImportForm";
import { HomeHead } from "@/components/home/HomeHead";
import { withUser } from "@/lib/session";

export default async function ImportPage({ params }: { params: Promise<{ homeId: string }> }) {
  const { homeId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(homeId)) notFound();
  const t = await getTranslations("import");
  const home = await withUser(async (tx) => (await tx.select().from(schema.homes).where(eq(schema.homes.id, homeId)))[0]);
  if (!home) notFound();
  return (
    <>
      <HomeHead homeId={home.id} active="more" />
      <h1>{t("title")}</h1>
      <p className="muted">{t("intro")}</p>
      <ImportForm homeId={home.id} divisor={home.unitDivisor} suffix={home.unitSuffix} />
    </>
  );
}

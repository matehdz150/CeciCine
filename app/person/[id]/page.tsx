import { notFound } from "next/navigation";
import { getPerson } from "@/lib/catalog";
import PersonPageClient from "./PersonPageClient";

type PageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params;
  const data = await getPerson(id).catch(() => null);

  if (!data) return { title: "Ceci+" };

  return {
    title: data.person.name,
    description: data.person.biography?.slice(0, 200),
  };
}

/** Ficha de una persona: quien es y todo lo suyo que la app puede reproducir. */
export default async function Page({ params }: PageProps) {
  const { id } = await params;
  const data = await getPerson(id).catch(() => null);

  if (!data) notFound();

  return <PersonPageClient person={data.person} credits={data.credits} />;
}

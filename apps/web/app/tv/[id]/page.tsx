import type { Metadata } from "next";
import { TitleRoute, titleMetadata } from "../../components/titleRoute";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return titleMetadata("tv", (await params).id);
}

export default async function ShowPage({ params }: Props) {
  return <TitleRoute mediaType="tv" param={(await params).id} />;
}

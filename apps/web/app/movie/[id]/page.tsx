import type { Metadata } from "next";
import { TitleRoute, titleMetadata } from "../../components/titleRoute";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return titleMetadata("movie", (await params).id);
}

export default async function MoviePage({ params }: Props) {
  return <TitleRoute mediaType="movie" param={(await params).id} />;
}

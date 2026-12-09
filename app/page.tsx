import TournamentApp from "@/components/TournamentApp";
import { getFeaturedPhotos } from "@/lib/featured-gallery";

export const dynamic = "force-dynamic";

export default async function Home() {
  const featuredPhotos = await getFeaturedPhotos().catch(() => []);
  return <TournamentApp featuredPhotos={featuredPhotos} />;
}

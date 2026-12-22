import { getDb } from "@/db/client";
import { getReviewOverview } from "@/db/queries/reviews";
import { can } from "@/lib/rules/permissions";
import { averageRating } from "@/lib/rules/review";
import { requireNavAccess } from "@/lib/staff-session";

import { ReviewsView } from "./reviews-view";

/** Avis vérifiés (maquette Avis) : modération des avis en attente, publiés, rejetés et masqués. */
export async function ReviewsPage() {
  const session = await requireNavAccess("reviews");
  const overview = await getReviewOverview(getDb());
  return (
    <ReviewsView
      reviews={overview.reviews}
      counts={overview.counts}
      average={averageRating(overview.ratings)}
      publishedReviews={overview.publishedReviews}
      fits={overview.fits}
      forbiddenWords={overview.forbiddenWords}
      canModerate={can(session.role, "reviews.moderate")}
    />
  );
}

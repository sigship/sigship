type Review = { author: string; body: string };

function buildReview(r: Review): string {
  return `<p><strong>${r.author}</strong></p><p>${r.body}</p>`;
}

export function ReviewCard({ review }: { review: Review }) {
  return <article dangerouslySetInnerHTML={{ __html: buildReview(review) }} />;
}

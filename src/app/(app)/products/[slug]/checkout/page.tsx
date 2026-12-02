import { Suspense } from "react";
import { ProductCheckoutView } from "@/features/products/ProductCheckoutView";

export default async function ProductCheckoutPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-[var(--pf-text-muted)]">Loading checkout...</div>}>
      <ProductCheckoutView slug={slug} />
    </Suspense>
  );
}

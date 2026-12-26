import { notFound } from "next/navigation";
import { DeleteProductDialog } from "@/components/products/delete-product-dialog";
import { ProductForm } from "@/components/products/product-form";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { stockValue } from "@/lib/inventory-value";
import { getProduct, listComponentCandidates } from "@/server/services/products.service";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [dict, product] = await Promise.all([getDict(), getProduct(id)]);
  if (!product) notFound();
  const t = dict.products;
  // A part that was switched off is still on the parts list.
  const candidates = await listComponentCandidates(
    product.id,
    product.components.map((c) => c.componentId)
  );
  const stock = stockValue(product);
  const cost = formatIDR(stock.unitCost);
  const quantity = stock.quantity.toLocaleString("id-ID");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.editProduct}</h1>
        <p className="text-sm text-muted-foreground">
          {stock.ckd
            ? `${fill(t.canBuild, { n: quantity })} · ${t.unitCost}: ${cost}`
            : fill(t.currentStock, { qty: quantity, cost })}
        </p>
      </div>
      <ProductForm
        productId={product.id}
        componentOptions={candidates.map((p) => ({ id: p.id, label: `${p.sku} — ${p.name}` }))}
        defaultValues={{
          sku: product.sku,
          name: product.name,
          description: product.description ?? "",
          category: product.category,
          unitPrice: Number(product.unitPrice),
          isActive: product.isActive,
          minStock: product.minStock === null ? undefined : Number(product.minStock),
          components: product.components.map((c) => ({
            componentId: c.componentId,
            quantity: Number(c.quantity),
          })),
          assembled: product.assembled,
          assemblyCommission: Number(product.assemblyCommission),
        }}
      />
      <DeleteProductDialog productId={product.id} sku={product.sku} />
    </div>
  );
}

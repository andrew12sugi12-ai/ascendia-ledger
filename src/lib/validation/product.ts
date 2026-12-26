import { z } from "zod";
import { quantityField } from "@/lib/validation/quantity";

export const PRODUCT_CATEGORIES = ["SPAREPART", "COMPONENT", "BICYCLE", "PACKAGING"] as const;

export const productComponentSchema = z.object({
  componentId: z.string().min(1, "Component is required"),
  quantity: quantityField,
});

export const productSchema = z
  .object({
    sku: z.string().min(1, "SKU is required").max(40),
    name: z.string().min(1, "Name is required").max(160),
    description: z.string().optional(),
    category: z.enum(PRODUCT_CATEGORIES),
    unitPrice: z.number().min(0, "Price must be zero or more").optional(),
    isActive: z.boolean(),
    // Buy again before the stock drops below this. Empty: go by sales speed only.
    minStock: z.number().min(0, "Quantity must be zero or more").optional(),
    openingQuantity: z.number().min(0, "Quantity must be zero or more").optional(),
    openingUnitCost: z.number().min(0, "Unit cost must be zero or more").optional(),
    // Bill of materials. When present (non-empty) this product is a bike: its
    // BOM is either exploded at sale (CKD, assembled=false) or consumed by a
    // Perakitan build into the bike's own stock (make-to-stock, assembled=true).
    components: z.array(productComponentSchema).optional(),
    // Make-to-stock assembled bike: holds its own stock, built via Perakitan.
    assembled: z.boolean().optional(),
    // Per-unit assembly labor (commission) capitalized on each build.
    assemblyCommission: z.number().min(0, "Commission must be zero or more").optional(),
  })
  .refine(
    (p) => {
      const ids = (p.components ?? []).map((c) => c.componentId);
      return ids.length === new Set(ids).size;
    },
    { message: "A component is listed more than once", path: ["components"] }
  );

export type ProductInput = z.infer<typeof productSchema>;

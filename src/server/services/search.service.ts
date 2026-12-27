import { prisma } from "@/lib/prisma";
import type { Prisma, Role } from "@/generated/prisma";
import { amountIn } from "@/lib/list-params";
import { POSTED } from "@/server/sale-status";
import { getSalesmanForUser } from "@/server/services/salesmen.service";

export type SearchKind =
  | "customers"
  | "invoices"
  | "products"
  | "suppliers"
  | "purchases"
  | "purchaseOrders"
  | "deliveries";

export type SearchHit = { id: string; title: string; sub: string; href: string };
export type SearchGroup = { kind: SearchKind; hits: SearchHit[] };

const TAKE = 6;
const day = (date: Date) => date.toLocaleDateString("id-ID");
const line = (...parts: (string | null | undefined | false)[]) =>
  parts.filter(Boolean).join(" · ");
const contains = (word: string) => ({ contains: word, mode: "insensitive" }) as const;

/**
 * Find a record by a part of its name or number. Every word has to match, in any
 * order. What somebody finds, and where it leads, are only the pages they may open.
 */
export async function searchAll(
  user: { id: string; role: Role },
  typed: string
): Promise<SearchGroup[]> {
  const q = typed.trim().slice(0, 100);
  if (q.length < 2) return [];
  const words = q.split(/\s+/);
  const amount = amountIn(q);

  const products = (where: Prisma.ProductWhereInput, href: (p: { id: string; sku: string }) => string) =>
    prisma.product
      .findMany({
        where: {
          ...where,
          AND: words.map((w) => ({ OR: [{ sku: contains(w) }, { name: contains(w) }] })),
        },
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        take: TAKE,
        select: { id: true, sku: true, name: true },
      })
      .then((rows) => rows.map((p) => ({ id: p.id, title: p.name, sub: p.sku, href: href(p) })));

  const customers = (where: Prisma.CustomerWhereInput, base: string) =>
    prisma.customer
      .findMany({
        where: {
          ...where,
          AND: words.map((w) => ({
            OR: [
              { name: contains(w) },
              { city: contains(w) },
              { contactName: contains(w) },
              { phone: contains(w) },
            ],
          })),
        },
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        take: TAKE,
        select: { id: true, name: true, city: true, phone: true },
      })
      .then((rows) =>
        rows.map((c) => ({
          id: c.id,
          title: c.name,
          sub: line(c.city, c.phone),
          href: `${base}/${c.id}`,
        }))
      );

  const invoices = (where: Prisma.SaleWhereInput, href: (id: string) => string) =>
    prisma.sale
      .findMany({
        where: {
          ...where,
          status: { in: POSTED },
          OR: [
            {
              AND: words.map((w) => ({
                OR: [
                  { reference: contains(w) },
                  { customerPo: contains(w) },
                  { customer: { name: contains(w) } },
                ],
              })),
            },
            { id: { startsWith: q.toLowerCase() } },
            ...(amount ? [{ totalAmount: amount }] : []),
          ],
        },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: TAKE,
        select: {
          id: true,
          reference: true,
          customerPo: true,
          date: true,
          customer: { select: { name: true } },
        },
      })
      .then((rows) =>
        rows.map((s) => ({
          id: s.id,
          title: s.reference || s.id.slice(0, 8).toUpperCase(),
          sub: line(s.customer.name, day(s.date), s.customerPo && `PO ${s.customerPo}`),
          href: href(s.id),
        }))
      );

  const deliveries = (href: (d: { id: string; saleId: string }) => string) =>
    prisma.deliveryNote
      .findMany({
        where: {
          AND: words.map((w) => ({
            OR: [{ number: contains(w) }, { sale: { customer: { name: contains(w) } } }],
          })),
        },
        orderBy: { createdAt: "desc" },
        take: TAKE,
        select: {
          id: true,
          number: true,
          date: true,
          saleId: true,
          sale: { select: { customer: { select: { name: true } } } },
        },
      })
      .then((rows) =>
        rows.map((d) => ({
          id: d.id,
          title: d.number,
          sub: line(d.sale.customer.name, day(d.date)),
          href: href(d),
        }))
      );

  const inStock = (page: string) => (p: { sku: string }) =>
    `${page}?q=${encodeURIComponent(p.sku)}`;

  if (user.role === "WAREHOUSE") {
    const [goods, notes] = await Promise.all([
      products({ isActive: true }, inStock("/warehouse/stock")),
      deliveries((d) => `/warehouse/deliveries/${d.id}/print`),
    ]);
    return found({ products: goods, deliveries: notes });
  }

  if (user.role === "SALESMAN") {
    const salesman = await getSalesmanForUser(user.id);
    const [toko, orders, goods] = await Promise.all([
      salesman ? customers({ salesmanId: salesman.id }, "/salesman/customers") : [],
      invoices({ createdById: user.id }, (id) => `/salesman/orders#${id}`),
      products({ isActive: true }, inStock("/salesman/stock")),
    ]);
    return found({ customers: toko, invoices: orders, products: goods });
  }

  const [toko, sales, goods, suppliers, purchases, purchaseOrders, notes] = await Promise.all([
    customers({}, "/customers"),
    invoices({}, (id) => `/sales/${id}`),
    products({}, (p) => `/products/${p.id}/edit`),
    prisma.supplier.findMany({
      where: { AND: words.map((w) => ({ name: contains(w) })) },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      take: TAKE,
    }),
    prisma.purchase.findMany({
      where: {
        OR: [
          {
            AND: words.map((w) => ({
              OR: [{ reference: contains(w) }, { supplier: { name: contains(w) } }],
            })),
          },
          ...(amount ? [{ totalAmount: amount }] : []),
        ],
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: TAKE,
      include: { supplier: { select: { name: true } } },
    }),
    prisma.purchaseOrder.findMany({
      where: {
        AND: words.map((w) => ({
          OR: [{ number: contains(w) }, { supplier: { name: contains(w) } }],
        })),
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: TAKE,
      include: { supplier: { select: { name: true } } },
    }),
    deliveries((d) => `/sales/${d.saleId}`),
  ]);
  return found({
    customers: toko,
    invoices: sales,
    products: goods,
    suppliers: suppliers.map((s) => ({
      id: s.id,
      title: s.name,
      sub: line(s.contactName, s.phone),
      href: `/suppliers/${s.id}`,
    })),
    purchases: purchases.map((p) => ({
      id: p.id,
      title: p.supplier.name,
      sub: line(p.reference, day(p.date)),
      href: `/purchases/${p.id}`,
    })),
    purchaseOrders: purchaseOrders.map((o) => ({
      id: o.id,
      title: o.number,
      sub: line(o.supplier.name, day(o.date)),
      href: `/purchases/orders/${o.id}`,
    })),
    deliveries: notes,
  });
}

const found = (groups: Partial<Record<SearchKind, SearchHit[]>>): SearchGroup[] =>
  Object.entries(groups)
    .filter(([, hits]) => hits.length > 0)
    .map(([kind, hits]) => ({ kind: kind as SearchKind, hits }));

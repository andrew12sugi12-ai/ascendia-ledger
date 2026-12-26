"use client";

import {
  LayoutDashboard,
  BookOpen,
  NotebookPen,
  Package,
  PackagePlus,
  ShoppingCart,
  Receipt,
  Undo2,
  Wallet,
  Banknote,
  Users,
  Factory,
  UserRound,
  BarChart3,
  Scale,
  TrendingUp,
  FileSpreadsheet,
  ArrowLeftRight,
  ClipboardList,
  CalendarRange,
  UserCog,
  ScrollText,
  Lock,
  KeyRound,
  RotateCcw,
  ShieldCheck,
  Truck,
  PackageCheck,
  Boxes,
  ClipboardCheck,
  MessageCircle,
  Landmark,
  HandCoins,
  Building2,
  Hammer,
  ListChecks,
  DatabaseBackup,
  type LucideIcon,
} from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { Role } from "@/generated/prisma";

export type NavLink = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Another part of the app that belongs under this link. */
  also?: string;
};
export type NavSection = { label: string; links: NavLink[] };

/**
 * The link of the page that is open: the most specific one, so that /salesman isn't
 * also marked on /salesman/customers.
 */
export function activeLink(sections: NavSection[], pathname: string): NavLink | undefined {
  const under = (href?: string) =>
    href !== undefined && (pathname === href || pathname.startsWith(`${href}/`));
  return sections
    .flatMap((section) => section.links)
    .filter(({ href, also }) => under(href) || under(also))
    .sort((a, b) => b.href.length - a.href.length)[0];
}

/**
 * The navigation sections for the current role, shared by the desktop sidebar
 * and the mobile drawer so both stay in sync.
 */
export function useNavSections(role: Role | undefined): NavSection[] {
  const { dict } = useI18n();
  const t = dict.nav;

  // Warehouse staff see ONLY the warehouse — accounting and sales are walled off
  // (middleware also blocks the routes, this just hides the nav).
  if (role === "WAREHOUSE") {
    return [
      {
        label: t.warehouse,
        links: [
          { href: "/warehouse", label: t.warehouseHome, icon: LayoutDashboard },
          { href: "/warehouse/receiving", label: t.receiving, icon: PackageCheck },
          { href: "/warehouse/assembly", label: dict.assembly.title, icon: Hammer },
          { href: "/warehouse/deliveries", label: t.deliveries, icon: Truck },
          { href: "/warehouse/returns", label: t.warehouseReturns, icon: Undo2 },
          { href: "/warehouse/stock", label: t.stock, icon: Boxes },
          { href: "/warehouse/expenses", label: dict.expenseReq.title, icon: Wallet },
        ],
      },
      {
        label: t.account,
        links: [{ href: "/security", label: t.security, icon: ShieldCheck }],
      },
    ];
  }

  // Salesmen see ONLY the sales front — accounting is walled off at the route.
  if (role === "SALESMAN") {
    return [
      {
        label: t.sales,
        links: [
          { href: "/salesman", label: t.salesmanHome, icon: LayoutDashboard },
          { href: "/salesman/orders", label: t.newOrder, icon: Receipt },
          { href: "/salesman/customers", label: dict.myToko.title, icon: Users },
          { href: "/salesman/stock", label: t.stockCatalog, icon: Boxes },
          { href: "/salesman/expenses", label: dict.expenseReq.title, icon: Wallet },
          { href: "/communication", label: t.communication, icon: MessageCircle },
        ],
      },
      {
        label: t.account,
        links: [{ href: "/security", label: t.security, icon: ShieldCheck }],
      },
    ];
  }

  return [
    {
      label: t.overview,
      links: [{ href: "/dashboard", label: t.dashboard, icon: LayoutDashboard }],
    },
    {
      label: t.ledger,
      links: [
        { href: "/accounts", label: t.chartOfAccounts, icon: BookOpen },
        { href: "/journal-entries", label: t.journalEntries, icon: NotebookPen },
      ],
    },
    {
      label: t.inventory,
      links: [
        { href: "/products", label: t.products, icon: Package },
        { href: "/products/reorder", label: dict.reorder.title, icon: PackagePlus },
        { href: "/warehouse/assembly", label: dict.assembly.title, icon: Hammer },
      ],
    },
    {
      label: t.transactions,
      links: [
        { href: "/approvals", label: t.approvals, icon: ClipboardCheck },
        { href: "/purchases", label: t.purchases, icon: ShoppingCart },
        { href: "/sales", label: t.sales, icon: Receipt },
        { href: "/returns", label: dict.returns.newReturn, icon: Undo2 },
        { href: "/expenses", label: t.expenses, icon: Wallet },
        { href: "/payments", label: t.payments, icon: Banknote },
        { href: "/bank", label: dict.bank.title, icon: ListChecks },
      ],
    },
    {
      label: t.assets,
      links: [{ href: "/assets", label: t.fixedAssets, icon: Building2 }],
    },
    {
      label: t.liabilities,
      links: [
        { href: "/liabilities/loans", label: t.loans, icon: Landmark },
        {
          href: "/liabilities/payroll",
          label: t.payroll,
          icon: HandCoins,
          also: "/liabilities/employees",
        },
      ],
    },
    {
      label: t.contacts,
      links: [
        { href: "/customers", label: t.customers, icon: Users },
        { href: "/communication", label: t.communication, icon: MessageCircle },
        { href: "/suppliers", label: t.suppliers, icon: Factory },
        { href: "/salesmen", label: t.salesmen, icon: UserRound },
      ],
    },
    {
      label: t.reports,
      links: [
        { href: "/reports/analytics", label: t.analytics, icon: BarChart3 },
        // Monthly reports are hidden from bookkeepers (also blocked at the route).
        ...(role !== "BOOKKEEPER"
          ? [
              {
                href: "/reports/monthly",
                label: t.monthlyReports,
                icon: CalendarRange,
                also: "/reports/performance",
              },
            ]
          : []),
        { href: "/reports/trial-balance", label: t.trialBalance, icon: Scale },
        { href: "/reports/income-statement", label: t.incomeStatement, icon: TrendingUp },
        { href: "/reports/balance-sheet", label: t.balanceSheet, icon: FileSpreadsheet },
        { href: "/reports/cash-flow", label: t.cashFlow, icon: ArrowLeftRight },
        { href: "/reports/inventory/sparepart", label: t.inventorySparepart, icon: ClipboardList },
        { href: "/reports/inventory/bicycle", label: t.inventoryBicycle, icon: ClipboardList },
        { href: "/reports/tax", label: t.taxReport, icon: Receipt },
      ],
    },
    {
      label: t.account,
      links: [{ href: "/security", label: t.security, icon: ShieldCheck }],
    },
    ...(role === "ADMIN"
      ? [
          {
            label: t.admin,
            links: [
              { href: "/users", label: t.users, icon: UserCog },
              { href: "/notes", label: dict.notes.title, icon: KeyRound },
              { href: "/audit-log", label: dict.admin.auditLog, icon: ScrollText },
              { href: "/period-lock", label: dict.admin.periodLock, icon: Lock },
              { href: "/backup", label: dict.backup.title, icon: DatabaseBackup },
              { href: "/reset-data", label: dict.reset.title, icon: RotateCcw },
            ],
          },
        ]
      : []),
  ];
}

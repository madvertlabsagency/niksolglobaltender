import type { Permission } from "@/lib/rbac";

export type NavItem = { label: string; href: string; perm?: Permission; platformAdmin?: boolean };
export type NavSection = { key: string; label: string; icon: string; items: NavItem[] };

export const NAV: NavSection[] = [
  {
    key: "command", label: "Command Center", icon: "LayoutDashboard",
    items: [
      { label: "Executive overview", href: "/dashboard" },
      { label: "Today's opportunities", href: "/dashboard/today" },
      { label: "Priority matches", href: "/dashboard/priority" },
      { label: "New contract awards", href: "/dashboard/new-awards" },
      { label: "Upcoming deadlines", href: "/dashboard/deadlines" },
      { label: "Watchlist activity", href: "/dashboard/watchlist-activity" },
      { label: "Regional distribution", href: "/dashboard/regions" },
      { label: "Pipeline value", href: "/dashboard/pipeline" },
      { label: "Recommended actions", href: "/dashboard/actions" },
      { label: "Data source health", href: "/dashboard/source-health" },
      { label: "Daily intelligence briefing", href: "/briefing" },
    ],
  },
  {
    key: "market", label: "Market Intelligence", icon: "Globe2",
    items: [
      { label: "Global tender explorer", href: "/tenders" },
      { label: "Private tenders", href: "/tenders/private" },
      { label: "Upcoming projects", href: "/projects" },
      { label: "Procurement plans", href: "/plans" },
      { label: "Contract award explorer", href: "/awards" },
      { label: "Country intelligence", href: "/countries" },
      { label: "Buyer intelligence", href: "/buyers" },
      { label: "Contractor intelligence", href: "/contractors" },
      { label: "Funding organizations", href: "/funders" },
      { label: "Competitor analysis", href: "/competitors" },
    ],
  },
  {
    key: "opportunity", label: "Opportunity Engine", icon: "Target",
    items: [
      { label: "NIKSOL matches", href: "/opportunities" },
      { label: "Direct bidding", href: "/opportunities/direct" },
      { label: "Subcontracting", href: "/opportunities/subcontracting" },
      { label: "Joint ventures", href: "/opportunities/joint-ventures" },
      { label: "Supply", href: "/opportunities/supply" },
      { label: "Consultancy", href: "/opportunities/consultancy" },
      { label: "Operations & maintenance", href: "/opportunities/om" },
      { label: "Tender applications", href: "/opportunities/applications" },
      { label: "Saved opportunities", href: "/opportunities/saved" },
    ],
  },
  {
    key: "bd", label: "Business Development", icon: "Handshake",
    items: [
      { label: "Residential leads", href: "/bd/residential" },
      { label: "Company directory", href: "/bd/companies" },
      { label: "Contacts", href: "/bd/contacts" },
      { label: "Partner finder", href: "/bd/partners" },
      { label: "CRM pipeline", href: "/bd/pipeline" },
      { label: "Outreach center", href: "/bd/outreach" },
      { label: "Meetings", href: "/bd/meetings" },
      { label: "Follow-ups", href: "/bd/follow-ups" },
      { label: "Tasks", href: "/bd/tasks" },
      { label: "Proposals", href: "/bd/proposals" },
      { label: "Revenue tracking", href: "/bd/revenue" },
    ],
  },
  {
    key: "tools", label: "Intelligence Tools", icon: "Sparkles",
    items: [
      { label: "Tender analyst", href: "/tools/tender-analyst" },
      { label: "Bid/no-bid advisor", href: "/tools/bid-advisor" },
      { label: "Document analyzer", href: "/tools/documents" },
      { label: "Eligibility checker", href: "/tools/eligibility" },
      { label: "Market researcher", href: "/tools/market-research" },
      { label: "BD assistant", href: "/tools/bd-assistant" },
      { label: "Company capability profile", href: "/tools/company-profile" },
      { label: "Reports", href: "/tools/reports" },
    ],
  },
  {
    key: "admin", label: "Administration", icon: "Settings",
    items: [
      { label: "Source management", href: "/admin/sources" },
      { label: "Collection jobs", href: "/admin/jobs" },
      { label: "AI settings", href: "/admin/ai" },
      { label: "User management", href: "/admin/users" },
      { label: "Integrations", href: "/admin/integrations" },
      { label: "Notifications", href: "/admin/notifications" },
      { label: "Audit logs", href: "/admin/audit" },
      { label: "Data quality", href: "/admin/data-quality" },
      { label: "Application settings", href: "/admin/settings" },
    ],
  },
];

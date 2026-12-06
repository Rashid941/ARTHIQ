# Phase 3.2 — Stitch-to-React Native Dashboard Component Mapping

**Status:** Planning document only. No dashboard implementation is included here.

## Data and fidelity rules

- ARTHIQ has no verified genuine business transaction dataset for this work. Existing database records were manually entered for API testing and are not evidence of real business activity.
- Use explicitly synthetic fixtures for dashboard UI development, interaction testing and visual validation. Do not read current MongoDB values as real sales, payments, GST or operating performance, and do not edit or remove those records.
- Synthetic mode must be visibly identified. A future API adapter can replace the fixture source without changing dashboard presentation components.
- Preserve the selected Stitch reference’s content, order, visual hierarchy and interaction intent. Do not merge unrelated variant sections or remove sections because their backend behavior is unavailable.
- Do not display fabricated AI recommendations, causal elasticity estimates, price predictions, payment-provider results or real-world performance claims.
- Existing backend contracts and research methodology are outside this plan and remain unchanged.

## 1. Authoritative Stitch references

Each named reference folder contains exactly **code.html** and **screen.png**. The recursive folder listing showed no DESIGN.md, local font file, icon font or other bundled asset in these four folders. The HTML references load Google Fonts and Material Symbols remotely and use Tailwind CDN classes. These are design exports, not React Native code.

| Role | Export | Source evidence and use |
|---|---|---|
| **Primary structural reference / Dark appearance** | **design-reference/arthiq_executive_business_dashboard/code.html**, **screen.png** | Root HTML explicitly uses dark mode; screenshot is the dark Executive Business Dashboard. It defines the broadest executive-operational hierarchy: executive/store header, sample notice, period selector, sales hero and trend, settled/catalog strip, collection and payment split, khata, GST, Speed Ops, safety-stock module, recent transactions and five-item bottom navigation. Use this export as structural authority. |
| **Closest Light appearance reference** | **design-reference/arthiq_executive_dashboard_light/code.html**, **screen.png** | Light palette, fixed store header, executive status/sample indicator, welcome and quick operation card, period selector, sales chart, realized/collection card, outstanding, GST, recent invoices and bottom navigation. Related composition, but it lacks the primary export’s full Speed Ops and low-stock sections. It is the closest light counterpart, not a one-to-one light skin. |
| **Related redesigned light variant** | **design-reference/arthiq_executive_dashboard_redesigned/code.html**, **screen.png** | More compact welcome/action composition, period tabs, sales card, collection, outstanding, GST and exactly three recent invoice rows. Its script switches fixed illustrative sales values by period and simulates reminder delivery in the browser. Those are mock interactions/data, not product facts. Do not use its reduced section set to replace the primary hierarchy. |
| **Related business-overview variant** | **design-reference/arthiq_dashboard_business_overview_intelligence/code.html**, **screen.png** | Light business header with QR/notification controls, executive/demo status, welcome/quick action, period tabs, sales, amount collected/channel split, khata, GST, recent transactions, terminal-status footer and bottom navigation. Separate variant with its own sample content; do not combine its sections into the primary export. |

### Variant differences and pairing decision

No export metadata declares one-to-one theme pairing. The primary dark reference contains operational panels not present in either light candidate. The light executive_dashboard_light export is selected as the closest appearance match because it shares business identity, period selector, sales, collections, outstanding, GST and recent-invoice sequence. When rendering the primary design in Light Mode, keep the primary section inventory and order and map its color treatment to approved semantic tokens. Do not add sections solely because a different light variant contains them.

All four exports are phone-oriented: they declare mobile viewport settings and use a fixed bottom tab bar. The business-overview export constrains main content to max-w-md; the redesigned export also uses a narrow centered mobile column. The primary export has a small-screen conditional for the theme label and a small breakpoint grid for paired cards/actions, but none defines the product’s tablet/desktop sidebar behavior. Expanded layouts must use the existing ARTHIQ AppShell while retaining the Stitch hierarchy.

## 2. Current ARTHIQ implementation inspected

- The dashboard route is **frontend/app/(tabs)/index.tsx**, exported as DashboardScreen. It currently owns fetching, date ranges, translations, view-model state, chart logic and all dashboard sections.
- SalesTrendChart is colocated in that route. It uses react-native-svg, touch responder events and web pointer events. It is the most cohesive existing dashboard subcomponent and a candidate for extraction if the split stays focused.
- Shared UI primitives in frontend/components/ui include AppText, Button, Card, TextField, Badge, FeedbackState and ScreenContainer. Card, AppText, Button, Badge and FeedbackState are relevant and reusable. The dashboard mostly uses inline Text, View and Pressable, so adoption needs visual checking against Stitch.
- Navigation components in frontend/components/navigation include AppShell, AppSidebar, PageHeader and ProfileMenu. Keep the route inside the current Expo Router group; do not copy the HTML bottom bar or create a second router.
- Theme tokens are in frontend/theme/colors.ts, typography.ts, spacing.ts and index.ts. ThemeContext exposes system/light/dark preference, resolved theme, semantic colors, setTheme and toggleTheme. Reuse them; do not add another provider or palette.
- useWindowClass() in frontend/hooks/useWindowClass.ts provides compact, medium and expanded classes. frontend/app/(tabs)/_layout.tsx shows Expo Router tabs on compact/medium widths; AppShell adds AppSidebar at expanded widths.
- Existing services include frontend/services/api.ts, auth.ts and session.ts. During this UI-development phase, fixture loading should not call sales/product/inventory/business APIs. Leave the API client and existing screens untouched.
- Icons use @expo/vector-icons / MaterialCommunityIcons; SVG charts use installed react-native-svg. The exports use Material Symbols. Map to closest installed glyphs and verify visually; no second icon package is proposed.
- Exports reference Inter and Space Grotesk, loaded remotely. The active app has no verified local font files and uses safe platform font fallbacks. Keep that constraint and match the hierarchy with existing typography tokens until font assets are verified.

## 3. Primary design component inventory

This inventory describes the primary dark export in source order. Carry dimensions from Tailwind configuration/classes into React Native and compare against screenshots; do not assume CSS pixels and native density-independent units match without visual QA.

| Section and purpose | Stitch construction and visual hierarchy | React Native mapping, interactions and data contract |
|---|---|---|
| 1. Executive header and store context | Fixed top header with safe-area padding; business name and GSTIN; status dot; theme pill; profile image/avatar. Compact single-row composition and truncation. | DashboardHeader within safe-area handling. Use business name/GSTIN fixture fields and owner profile only when present. Theme control uses ThemeContext; profile may navigate to existing Settings. Business chevron must not imply switching until switching exists. Map to surface/background, text, textSecondary, primary and border tokens. Existing QR and notification handlers are empty. |
| 2. Executive welcome/context | Executive Cockpit • Live Sync, welcome name, illustrative business label, time, period selector and prominent Sample Demo Data disclosure. | DashboardContextHeader, PeriodSelector and DemoDataNotice. In synthetic mode show persistent SAMPLE DEMO DATA wording. Do not claim Live Sync or latency unless measured. Owner/store/time are optional fields. Existing dashboard has greeting and period controls but no equivalent provenance disclosure. |
| 3. Gross sales hero | Dominant sales amount, heading/info affordance, positive/negative comparison badge and copy, SVG sparkline, settled invoice/catalog facts. Elevated dark card with rounded corners and soft glow. | SalesSummaryCard containing PeriodComparison, SalesTrendChart and SalesSummaryFacts. Needs amount, period, comparison state, chart points, settled count and active product count. Preserve grouping and hierarchy. Synthetic amounts must be tagged/labeled synthetic. |
| 4. Amount collected and channel split | Collection amount and segmented bar, then three channel rows (UPI, Cash, Card/POS) with icon, amount and share. | CollectionCard with PaymentMethodBreakdown. Current summary has aggregate total_paid, not method totals. Fixtures may provide illustrative splits; future API mapper must show split unavailable until supported. No fabricated real payment events/provider status. |
| 5. Khata / outstanding dues | Outstanding amount, account-count badge, pending merchant-credit copy and prominent reminder action. | OutstandingCard and optional ReminderAction. Existing summary represents invoice balances/counts, not necessarily distinct customer ledgers. “4 Accounts” must not be mapped to invoice count without defined semantics. HTML reminder success is a browser simulation, not proof of WhatsApp integration. Keep section geometry with unavailable/demo state as needed. |
| 6. GST accrued and split | GST amount, icon, accrual copy and compact CGST/SGST halves. | GstSummaryCard with TaxSplit. Current summary returns total tax only, not the split. Fixtures can render a synthetic split; future API adapter reports unavailable until supported. Do not imply filing-ready reconciliation. |
| 7. Speed Ops / terminal actions | Section label and terminal/barcode status; primary Quick Sale/New POS Bill; secondary Add Stock-In and Process Return; Price Check & Margin Elasticity action with ARTHIQ AI badge. | QuickOperationsSection with presentational action buttons. Existing app has Inventory but no verified POS, return or pricing dashboard destination. Preserve visual slots, but unsupported actions must not navigate to invented routes or claim readiness. Show unavailable/disabled explanation. AI badge is a label only; no estimates/recommendations. |
| 8. Safety-stock warning | Warning icon/heading, critical SKU count, operational copy, three product rows with name/context/MRP/current/minimum stock and draft purchase-order CTA. | LowStockSection, LowStockItemRow and RestockAction. Fields: product identity, quantity, minimum, optional price/category/velocity, severity/count. Existing low-stock API returns balance name, quantity, minimum and stock status; not velocity, MRP, supplier or purchase-order data. Synthetic details can demonstrate layout, clearly labeled. Do not infer stock velocity/supplier availability. |
| 9. Recent store transactions | View All affordance and three compact invoice/transaction rows with ID, payment method/status, age/counter/customer, amount and settled/pending status. | RecentTransactionsSection and TransactionRow. Distinguish invoice status from payment status; support optional customer/payment method/created time. Existing sales list supplies recent invoice fields/status, not payment channel settlement, counter terminal IDs or payment event timing. HTML View All is a placeholder. Use a verified sales destination only; do not route to Products. |
| 10. Persistent bottom tabs | Fixed translucent bottom surface with five tabs: Dashboard, Billing POS, Inventory, AI Pricing and Settings/Researcher depending on variant. | Use Expo Router Tabs and AppShell, not a duplicate footer. Current app exposes Home, Products, Inventory and Settings; GST calculator is hidden. Stitch POS/AI tabs do not authorize routes in this task. Preserve safe area and existing touch target behavior. |

### Variant-specific sections (not additions to the primary hierarchy)

- **executive_dashboard_light:** Light theme chip; ARTHIQ/AI POS identity; QR, notification and profile controls; cockpit/live-sync status; welcome and quick action card; Today/7D/MTD; sales/chart with target and settled/active counts; collection split; Khata/WhatsApp reminder; GST split; recent invoices; five-tab navigation.
- **executive_dashboard_redesigned:** Store header; cockpit and demo status; greeting/store context; quick operations; period tabs; gross sales with static period-swapped values; realized amount/channel split; outstanding and simulated reminder; GST split; three fixed invoices; bottom navigation.
- **dashboard_business_overview_intelligence:** Store header with QR/notification/profile; executive/demo status; greeting/store/GSTIN; quick action; period filter; sales with invoice/catalog counts; amount realized/channel split; khata; GST Central/State split; recent invoices; terminal sync/build footer; bottom navigation.

These are alternative compositions. Their static figures, terminal status, channel allocations, AI labels, reminder outcomes and purchase-order details are illustrative prototype content, not backend or research evidence.

## 4. Stitch-to-React Native mapping and proposed hierarchy

Keep route and state ownership in frontend/app/(tabs)/index.tsx; avoid fragmenting every text row into a file. Proposed focused hierarchy:

- app/(tabs)/index.tsx — DashboardScreen composition and source selection.
- frontend/components/dashboard/DashboardHeader.tsx
- frontend/components/dashboard/DashboardContextHeader.tsx — welcome, period and demo notice.
- frontend/components/dashboard/SalesSummaryCard.tsx — comparison, chart and invoice/catalog strip.
- frontend/components/dashboard/SalesTrendChart.tsx — extracted current chart.
- frontend/components/dashboard/CollectionCard.tsx — collection and channel rows.
- frontend/components/dashboard/OutstandingCard.tsx
- frontend/components/dashboard/GstSummaryCard.tsx
- frontend/components/dashboard/QuickOperationsSection.tsx
- frontend/components/dashboard/LowStockSection.tsx
- frontend/components/dashboard/RecentTransactionsSection.tsx
- frontend/services/dashboard/types.ts — presentation/data-source contract.
- frontend/services/dashboard/demoDashboardFixtures.ts — synthetic scenarios only.
- frontend/services/dashboard/demoDashboardRepository.ts — fixture scenario selection and states.
- frontend/services/dashboard/apiDashboardRepository.ts — future mapper for existing API contracts.

This is a proposal, not a requirement to create every file if a smaller grouping matches component boundaries. Keep small row/pill components local unless another screen needs them. Reuse AppText, Card, Button, Badge, FeedbackState, ScreenContainer and existing navigation/theme.

## 5. Synthetic presentation contract

Fixtures are the only dashboard source during this phase. A repository boundary lets the screen consume one normalized contract from fixtures now or an API mapper later.

| Type | Proposed fields |
|---|---|
| DashboardPeriod | today, 7d, mtd |
| DashboardDataProvenance | kind: synthetic or api; visible label; optional generatedAt |
| MetricValue | amount, currency: INR, displayLabel |
| TrendPoint | label, amount, optional invoiceCount |
| PaymentMethodShare | method: upi/cash/card, amount, sharePercent |
| DashboardInvoice | id, invoiceNumber, optional customer/payment method labels, createdAtLabel, amount, invoiceStatus: completed/cancelled, paymentStatus: paid/partially_paid/unpaid |
| DashboardStockItem | id, name, quantity, minimumStock, status: low_stock/out_of_stock, optional detailLabel (synthetic-only velocity/MRP copy) |
| DashboardPresentation | provenance; business name/GSTIN/owner; period; sales gross/comparison/target/settled count/active product count/trend; collection amount/optional realization/methods; outstanding amount/optional account and invoice counts; tax total/optional central/state values; stock qualifying count/items; invoices; operation status/actions |
| DashboardLoadState | discriminated loading, error, ready(data), and empty(data) states |

Contract notes:

- Synthetic provenance drives a persistent “SAMPLE DEMO DATA” indicator and “Illustrative data — not a live business ledger” copy. Never label manually inserted API-testing records as real.
- Optional fields mean unavailable source data, not fabricated defaults. Synthetic fixtures may provide illustrative targets, method splits, account counts, GST splits, stock details and invoice rows for layout validation.
- Keep named scenario fixtures such as populated, zero sales, no invoices, high outstanding, low stock, long names, large amounts, mixed payment statuses, loading and error. These are test states, not model outputs or financial claims.
- No elasticity, recommendation, prediction or causal-effect fields.
- Empty state preserves card/section geometry with section-specific copy rather than removing reference sections.
- Components consume the normalized contract. Fixtures and the future API mapper remain separate from presentation; avoid scattered fixture/API conditionals.

## 6. Interaction mapping

| Reference interaction | Existing app behavior | Mapping decision |
|---|---|---|
| Today / 7D / MTD | Current dashboard changes period and reloads summary using India-local dates. | Keep stateful selector and selected/accessibility state. Demo repository provides corresponding fixture periods. The redesigned export’s hardcoded value swap is mock-only; component values must come from selected source data. |
| Chart hover/touch and tooltip | Current SalesTrendChart supports touch responders and web pointer selection. | Reuse/extract and match curve, baseline, fill and tooltip. Use deterministic points; preserve touch and pointer interaction; verify Android and web. |
| Quick Sale / Add Stock-In / Process Return / Price Check | Primary HTML buttons have no destination handlers. Current app quick action navigates to Inventory only. | Preserve visual slots. Wire only verified routes/actions. POS, returns and pricing remain unavailable/disabled with explanation; no new routes. |
| Khata reminder | HTML scripts mutate DOM and time out to simulate “sent/delivered.” | Do not copy DOM script or claim delivery. A native demo-only press-feedback state may be used for UI testing, visibly marked and resettable; real sending requires a verified service. |
| Recent invoices “View All” | Current handler routes to Products; HTML links are placeholders. | Keep visual affordance, but do not use Products as final destination. Leave unavailable until a sales destination is verified. |
| Low-stock navigation/restock | Dashboard displays low-stock rows; primary restock CTA has no real destination. Quick action routes to Inventory. | Link to existing Inventory only for a clear “view inventory” action. Draft purchase order remains unavailable until verified. |
| Header QR/notification/profile | QR and notification handlers are no-ops; profile opens Settings. HTML controls are mostly inert. | Preserve appearance. Profile can retain existing Settings behavior; QR/notifications visibly unavailable or non-actionable. No fake events. |
| Theme | Header currently toggles Light/Dark; ThemeContext supports persisted System/Light/Dark. | Use existing ThemeContext and tokens. Preserve system preference semantics; do not add another theme system. |
| Sidebar/bottom navigation | AppShell and Expo Router handle navigation; routes currently Home, Products, Inventory and Settings; GST calculator hidden. | Keep route names, tabs, deep links and sidebar. POS/AI tabs in the reference do not authorize route creation. |

## 7. Responsive layout mapping

- **Compact:** phone composition, single-column scroll, full-width cards, fixed Expo Router bottom tabs, safe-area padding, unchanged vertical order, truncation for long names and chart across the sales card.
- **Medium/tablet:** use useWindowClass() instead of a separate threshold. Preserve sections/order. Side-by-side cards may be considered only if the relationships remain clear: sales first, then collection/dues/tax, then operations and lists.
- **Expanded:** use AppShell/AppSidebar and existing tab-bar hiding. Constrain content to a readable width and use space for grouped cards only without changing hierarchy. Keep an accessible top-to-bottom reading order.
- Current DashboardScreen independently checks width >= 768; useWindowClass uses compact/medium/expanded at 768/1024. Consolidate onto the shared hook when implementation begins. Exports do not specify tablet/desktop dimensions or a desktop column map; exact values remain subject to visual QA.
- Respect native safe areas and scroll gestures. Avoid browser DOM/media-query APIs. Approximate fixed/backdrop-blur HTML effects with platform-safe native primitives while preserving visual hierarchy.

## 8. Theme and visual token mapping

Use ThemeContext resolved colors and frontend/theme/colors.ts in System, Light and Dark. No parallel provider or hardcoded palette is proposed.

| Stitch visual role | Existing token |
|---|---|
| Page canvas | colors.background |
| Card/header/tab surfaces | colors.surface, colors.surfaceRaised, colors.surfaceSecondary |
| Main/secondary/muted text | colors.text, colors.textSecondary, colors.muted |
| Accent/selected period/chart | colors.primary, colors.primaryPressed, colors.primarySoft |
| Positive/collection | colors.success, colors.successSoft |
| Low stock | colors.warning, colors.warningSoft |
| Overdue/out of stock | colors.danger, colors.dangerSoft |
| Demo notice | colors.info, colors.infoSoft; body uses text/textSecondary |
| Card boundaries | colors.border, colors.borderStrong |
| Text/icons on primary fill | colors.textOnPrimary |
| Focus/selection | colors.focus |

The exports define variant-specific Tailwind color/radius/spacing scales; map roles into semantic tokens, not raw CSS palette values. Existing typography tokens are display 32/40, headline 24/32, title 18/26, body 16/24, bodySmall 14/20, label 13/18 and caption 12/16. Preserve hierarchy/weights using safe fallbacks. Inter/Space Grotesk are remote imports, not verified local assets.

The primary export’s micro-sparkline is SVG; installed react-native-svg is already used by the active dashboard. Verify installed version and platform behavior before any dependency recommendation. Use a token-derived chart fill, not component-specific literal colors.

## 9. Future API adapter strategy

1. Keep presentation props shaped as DashboardPresentation and DashboardLoadState; components do not fetch or know paths.
2. During this phase select DemoDashboardRepository explicitly. It must not silently appear as fallback after API failure.
3. Later add an API mapper that uses existing apiRequest, auth session and verified business identity. Map only returned fields; channel split, GST split, targets or supplier details remain unavailable unless their fields are supported.
4. Keep provenance visible. Switching from synthetic to API mode must not mix fixture and API values or make synthetic figures look live.
5. When an API lacks a reference field, preserve card geometry with an explicit unavailable state. Backend contract extensions require separate approval and source review.

Current dashboard API calls in frontend/app/(tabs)/index.tsx are sales summary, product count, low-stock list, sales list and business details. They inform a future adapter only; do not use current database values as genuine data in this phase. Existing contracts do not substantiate payment-method collections, payment-date realization, customer-ledger count, CGST/SGST split, terminal sync, supplier order or AI pricing content.

## 10. Implementation sequence (when separately authorized)

1. Confirm reference selection and explicitly select fixture mode; retain current route, AppShell and ThemeContext. Do not change backend.
2. Define normalized presentation types and named synthetic scenarios for populated, empty, loading/error and edge cases. Ensure all fixture views carry the demo label.
3. Build header/context/sample notice and period selector with current tokens and shared primitives.
4. Build sales hero, comparison, chart and settled/catalog strip; compare compact screenshot to primary reference.
5. Build collection/channel, outstanding/khata and GST sections in primary order; unavailable fields retain their card geometry.
6. Build all Speed Ops actions and safety-stock alert/list/restock affordance. Use only verified actions; unsupported destinations remain clearly unavailable while preserving visual slots.
7. Build recent transaction rows and existing navigation integration; preserve Expo Router routes and AppShell. Do not add POS/AI tabs.
8. Verify Light/Dark/System screenshots, accessibility states, safe areas, long content and fixture scenarios; compare captures to selected references.
9. Later, after separate approval, add API mapping through the same contract. No backend/schema changes in this sequence without separate approval.

## 11. Risks and unresolved design decisions

- **Theme-pair mismatch:** no explicit paired export metadata; primary dark has more sections than the light candidate. Primary dark defines structure; light export supplies the closest appearance treatment only.
- **Prototype actions:** primary quick actions have no handlers; reminder feedback is browser DOM simulation; links are placeholders. Visual fidelity must not imply backend capability.
- **Payment/GST semantics:** Stitch shows channel splits and central/state GST breakdowns absent from the current dashboard summary. Use fixture-only display until an approved source exists.
- **Business data provenance:** generated demo sales carry tags, but current summary/list contracts do not expose them; existing database records are unverified. Use fixture-only data now.
- **Typography assets:** remote reference font imports are not verified local font files. Keep system fallbacks until assets are verified.
- **Icon mapping:** Material Symbols do not map one-to-one to installed MaterialCommunityIcons. Verify closest glyph visually; no new dependency is implied.
- **Responsive expansion:** exports are mobile-oriented and do not define full desktop layout. Retain AppShell and validate any expanded composition without changing compact identity.
- **Synthetic edge scenarios:** large amounts, long names and empty/error states may alter card height; include fixtures for them.
- **Research integrity:** AI Pricing action is a reference visual only. No estimator, recommendation, prediction or research result is proposed.

## 12. Source path index

### Design exports

- design-reference/arthiq_executive_business_dashboard/code.html and screen.png
- design-reference/arthiq_executive_dashboard_light/code.html and screen.png
- design-reference/arthiq_executive_dashboard_redesigned/code.html and screen.png
- design-reference/arthiq_dashboard_business_overview_intelligence/code.html and screen.png

### Active frontend

- frontend/app/(tabs)/index.tsx — DashboardScreen, SalesTrendChart, getSalesDateRange, getWelcomeGreeting, createStyles
- frontend/app/(tabs)/_layout.tsx — Expo Router tabs and hidden GST calculator route
- frontend/components/navigation/AppShell.tsx, AppSidebar.tsx, ProfileMenu.tsx, PageHeader.tsx
- frontend/components/ui/AppText.tsx, Button.tsx, Card.tsx, Badge.tsx, FeedbackState.tsx, ScreenContainer.tsx
- frontend/contexts/ThemeContext.tsx; frontend/theme/colors.ts, typography.ts, spacing.ts, index.ts
- frontend/hooks/useWindowClass.ts
- frontend/services/api.ts, auth.ts, session.ts

### Backend source references (read for contract context only)

- backend/app/api/sales.py; backend/app/services/sales_service.py; backend/app/schemas/sales.py
- backend/app/api/products.py; backend/app/services/product_service.py
- backend/app/api/inventory.py; backend/app/services/inventory_service.py
- backend/app/api/businesses.py; backend/app/services/business_service.py
- backend/scripts/generate_demo_sales.py; backend/scripts/seed_demo_clothing_products.py


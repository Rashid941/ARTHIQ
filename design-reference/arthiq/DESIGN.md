---
name: ARTHIQ
colors:
  surface: '#0e1321'
  surface-dim: '#0e1321'
  surface-bright: '#343948'
  surface-container-lowest: '#090e1c'
  surface-container-low: '#161b2a'
  surface-container: '#1a1f2e'
  surface-container-high: '#252a39'
  surface-container-highest: '#303444'
  on-surface: '#dee2f6'
  on-surface-variant: '#c7c4d7'
  inverse-surface: '#dee2f6'
  inverse-on-surface: '#2b303f'
  outline: '#908fa0'
  outline-variant: '#464554'
  surface-tint: '#c0c1ff'
  primary: '#c0c1ff'
  on-primary: '#1000a9'
  primary-container: '#8083ff'
  on-primary-container: '#0d0096'
  inverse-primary: '#494bd6'
  secondary: '#bdc2ff'
  on-secondary: '#131e8c'
  secondary-container: '#2f3aa3'
  on-secondary-container: '#a8afff'
  tertiary: '#89ceff'
  on-tertiary: '#00344d'
  tertiary-container: '#009ada'
  on-tertiary-container: '#002d43'
  error: '#ffb4ab'
  on-error: '#690005'
  error-container: '#93000a'
  on-error-container: '#ffdad6'
  primary-fixed: '#e1e0ff'
  primary-fixed-dim: '#c0c1ff'
  on-primary-fixed: '#07006c'
  on-primary-fixed-variant: '#2f2ebe'
  secondary-fixed: '#e0e0ff'
  secondary-fixed-dim: '#bdc2ff'
  on-secondary-fixed: '#000767'
  on-secondary-fixed-variant: '#2f3aa3'
  tertiary-fixed: '#c9e6ff'
  tertiary-fixed-dim: '#89ceff'
  on-tertiary-fixed: '#001e2f'
  on-tertiary-fixed-variant: '#004c6e'
  background: '#0e1321'
  on-background: '#dee2f6'
  surface-variant: '#303444'
typography:
  display-lg:
    fontFamily: Space Grotesk
    fontSize: 36px
    fontWeight: '600'
    lineHeight: 44px
    letterSpacing: -0.03em
  headline-lg:
    fontFamily: Space Grotesk
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Space Grotesk
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: Space Grotesk
    fontSize: 18px
    fontWeight: '500'
    lineHeight: 24px
    letterSpacing: -0.01em
  title-md:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 22px
    letterSpacing: -0.005em
  title-sm:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: 0em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: 0em
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: 0em
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
    letterSpacing: 0.01em
  label-lg:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '600'
    lineHeight: 18px
    letterSpacing: 0.02em
  label-md:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 14px
    letterSpacing: 0.04em
  label-sm:
    fontFamily: Inter
    fontSize: 10px
    fontWeight: '500'
    lineHeight: 12px
    letterSpacing: 0.05em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 0.75rem
  gutter-sm: 0.5rem
  margin: 1rem
  margin-sm: 0.75rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

This design system delivers an executive-tier, mobile-first intelligence cockpit tailored for decision-makers managing revenue, pricing models, and operational inventory. The aesthetic balances analytical rigor with enterprise refinement—eliminating visual noise, speculative crypto aesthetics, and exaggerated gradients in favor of sharp legibility, dense information design, and precise micro-interactions.

The visual direction draws from high-precision data tools: deep obsidian-slate backdrops, razor-sharp boundary lines, architectural typography, and restrained indigo-violet focal points reserved strictly for computational insight and primary user progression. The emotional response is focused, commanding, and impeccably reliable.

## Colors

The palette leverages a calibrated dark-mode hierarchy designed specifically for OLED mobile displays to conserve power and reduce cognitive fatigue under intensive daily review.

### Surface Hierarchy
- **Canvas Base:** `#0A0F1D` provides the foundational depth for all root views.
- **Surface Level 1 (Default Containers):** `#0F172A` defines structural panels, viewports, and primary canvas blocks.
- **Surface Level 2 (Cards & Active Groups):** `#151E32` elevates distinct data cards and interactive modules above the canvas.
- **Surface Level 3 (Modals & Sticky Sheets):** `#1E293B` powers bottom sheets, dropdown menus, and popovers.

### Borders & Delimiters
- **Subtle Partition:** `#27354F` applies to internal table rows, separators, and inactive input borders.
- **Structural Stroke:** `#334155` frames interactive cards, primary touch containers, and key metric cells.

### Typography & Icons
- **Headings & Primary Values:** `#F8FAFC` yields maximum contrast and structural clarity.
- **Body & Secondary Meta:** `#E2E8F0` ensures long-form reading comfort without harsh glare.
- **Muted Labels & Timestamps:** `#94A3B8` anchors secondary axis labels, caption rows, and inactive tabs.

### Accent & Semantic Feedback
- **AI Synthesis & Primary Accent:** `#6366F1` (with `#818CF8` for pressed/highlight states) denotes algorithm-driven recommendations, dynamic pricing triggers, and primary CTAs.
- **Yield & Positive Delta:** Emerald `#10B981` signals revenue expansion, collected balances, and optimal margin thresholds.
- **Threshold & Cautionary Delta:** Amber `#F59E0B` flags stock warnings, awaiting reconciliations, and variance anomalies.
- **Deficit & Critical Delta:** Rose `#EF4444` conveys depleted stock units, bad debt, and margin erosion.
- **Informational & Regulatory:** Sky `#0EA5E9` provides context for GST tiers, fiscal notes, and neutral audits.

## Typography

The pairing between Space Grotesk and Inter delivers an exact, engineered voice suited for numerical intelligence and executive reporting.

- **Space Grotesk** is applied to primary statistics, executive dashboards, tabular performance summaries, and section headers. Its geometric construction reinforces machine intelligence without becoming decorative or illegible.
- **Inter** handles high-density data parsing, transactional rows, form fields, and secondary metrics. Its structural clarity and balanced x-height guarantee effortless scanning across varying handheld ambient lighting.
- All monetary and percentage indices should utilize tabular figures (`tnum`) to ensure aligned vertical scanning within ledger cards and pricing matrix grids.
- Uppercase transformations must be paired with positive letter spacing (`0.04em` to `0.05em`) and restricted to `label-md` or `label-sm` tiers for statuses, badges, and table column titles.

## Layout & Spacing

This design system is built around an analytical 4-column fluid layout for standard mobile viewports (360dp–428dp width) with strict conformance to an 8dp vertical baseline and a 4dp micro-spacing step.

### Mobile Grid Construction
- **Canvas Margins:** `1rem` (16dp) on standard devices, tightening to `0.75rem` (12dp) on compact screens (<375dp width).
- **Column Gutter:** `0.75rem` (12dp) between adjacent metric modules.
- **Card Padding:** `space-md` (16dp) standard across high-level KPI cards; `space-sm` (8dp) for dense sub-metric modules.

### Touch Target Standard
All interactive elements—including filter pills, menu toggles, table actions, and pagination selectors—must conform to a minimum bounding box of 48dp × 48dp, even when visual badge surfaces measure smaller.

## Elevation & Depth

To avoid synthetic, diffuse gradients and muddy shadows common in unvetted interfaces, this design system uses structured surface contrast, luminance steps, and architectural borders to manifest visual hierarchy.

- **Base Layer (Level 0):** Pure background canvas `#0A0F1D`. No border, no elevation.
- **Primary Modules (Level 1):** Solid `#151E32` fill bounded by a crisp 1px `#27354F` border. These hold metrics, chart frames, and pricing tables.
- **Active & Highlighted States (Level 2):** Solid `#1E293B` fill framed by `#334155`. Used for active filters, focused inputs, and selected card nodes.
- **Overlays & Floating Modals (Level 3):** Solid `#1E293B` with a subtle top boundary stroke (`#334155`) paired with an ultra-subtle grounding shadow: `0px 12px 32px rgba(2, 6, 23, 0.7)`. No colorful drop shadows are permitted.
- **AI Recommendation Highlights:** A clean 1px border colored with `#6366F1` at 60% opacity paired with a directional interior tint of `#6366F1` at 8% opacity to immediately identify intelligent algorithm suggestions without cluttering the screen.

## Shapes

The interface embraces a precise, clean architectural radius scale. Soft, restrained corners maintain an executive, tool-like demeanor rather than consumer-playful contours.

- **Default Elements (`rounded`):** `0.25rem` (4dp) for buttons, text fields, chips, small tags, and status dots.
- **Containers & Cards (`rounded-lg`):** `0.5rem` (8dp) for pricing panels, data cards, KPI groups, and table modules.
- **Sheets & Large Overlays (`rounded-xl`):** `0.75rem` (12dp) for top edges of persistent bottom sheets and central diagnostic dialogues.
- Full pill rounding (`rounded-full`) is strictly restricted to circular icon buttons, status indicator dots, and micro-avatars.

## Components

### Action Buttons
- **Primary CTA:** Background `#6366F1`, text `#F8FAFC` (`label-lg`), height 48dp, padding 0 20dp, radius 4dp. Pressed state shifts to `#818CF8`.
- **Secondary Action:** Transparent background with a 1px `#334155` border, text `#E2E8F0`. Pressed state shifts background to `#151E32`.
- **Destructive/Debt Action:** Background `#EF4444` at 12% opacity, 1px `#EF4444` border, text `#EF4444`.

### Metrics & Pricing Cards
- Enclosed within `#151E32` surface with 1px `#27354F` border and 8dp radius.
- Must display KPI category in `label-md` (`#94A3B8`, uppercase), current value in `display-lg` or `headline-md` (`#F8FAFC`), followed by an aligned pill indicating delta trend.
- Delta trends must use semantic fills at 12% opacity with solid text: Emerald for revenue growth, Rose for decline, Amber for stock volatility.

### Data Chips & Filter Pills
- Inactive: Background `#0F172A`, 1px border `#27354F`, text `#94A3B8`.
- Active: Background `#6366F1` at 15% opacity, 1px border `#6366F1`, text `#F8FAFC`.
- Minimum tap target envelope: 48dp height via invisible padding; visible height: 32dp.

### Input Fields & Selectors
- Background `#0F172A`, 1px border `#27354F`, text `#F8FAFC`, placeholder `#64748B`.
- Focused state: 1px border `#818CF8` with zero outer glowing rings. Height 48dp.
- Accompanying label placed above in `label-sm` (`#94A3B8`).

### Checkboxes & Segment Toggles
- Checkbox container: 20dp × 20dp with 3dp radius, 1.5px `#334155` stroke. When active: solid fill `#6366F1` with white checkmark. Enclosed in a 48dp touch region.
- Segmented control: Embedded in `#0A0F1D` trough, 1px border `#27354F`. Active segment transitions to `#1E293B` with `#F8FAFC` typography.

### AI Pricing Insight Tile (Platform-Specific)
- Background: Surface `#151E32` with an ambient 1px border `#6366F1` (40% opacity).
- Header row includes an algorithmic identifier tag labeled "AI RECOMMENDATION" in `label-sm` (`#818CF8`).
- Direct action trigger allows instantaneous margin application or price adjustment with single-tap execution.
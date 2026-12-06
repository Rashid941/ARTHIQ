# ARTHIQ authentication design references

The ten supplied Stitch HTML exports are preserved verbatim in [`design-reference/arthiq/authentication`](../design-reference/arthiq/authentication/). They cover Welcome, Mobile Login, Email Login, Create Account, and OTP Verification in light and dark variants.

## Route mapping

The product keeps the requested three authentication screens:

1. Welcome and method selection.
2. Credentials, which switches between email login, mobile login, and account creation.
3. OTP verification.

The additional HTML pages are visual states for screen 2, not extra navigation steps. The old registration route redirects to the shared credentials screen.

## Visual implementation

- Desktop uses the Stitch split composition: a dark ARTHIQ brand panel beside the authentication form. All auth routes share one centered, transparent stacked brand header above the page title; its dimensions and heading gap come from `frontend/components/auth/BrandHeader.tsx`.
- The local Stitch HTML exports use a horizontal logo in the compact header and in the desktop panel. No auth screenshot exports are present in the reference folder. The stacked header is assembled from the original transparent `brand-wordmark.png` artwork without redrawing or recoloring it; the desktop brand panel keeps the original horizontal artwork.
- Inter is used for body text and Space Grotesk for headings. The same theme control is available from each authentication screen.
- Password visibility controls sit inside their fields. Provider and API failures remain visible; a successful health check is not shown as a permanent banner.
- The sample HTML mentions an AI pricing engine and margin optimization. The active checkout has no validated causal pricing engine, and research remains deferred, so the live product panel describes existing sales, inventory, GST, and workspace behavior instead of implying those research capabilities are available.
- Design preview controls and sample credentials from the exports are not carried into production screens.

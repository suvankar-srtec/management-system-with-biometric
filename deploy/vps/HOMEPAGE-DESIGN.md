# Public homepage design

The homepage uses four font roles, scoped to PublicHomepage.module.css:

- Montserrat: page headings and branding.
- Noto Sans: body copy.
- Arial: controls, captions and small labels.
- Oswald: process numbers.

Montserrat, Noto Sans and Oswald are served locally from public/fonts/enacsys,
with their license files. No third-party font service is contacted. Generic
sans-serif fallbacks remain available while fonts load.

Page layout uses an 8 px scale: 8, 16, 24, 32, 40, 48, 64, 80 and 96 px.
Desktop feature cards use 32 px padding and 24 px gaps; mobile cards use 24 px
padding. Small dashboard and phone illustrations keep proportional internal
geometry. Their miniature spacing is not the page layout grid.

Headings have a consistent hierarchy: a larger hero, section headings, then card
titles. Body text and labels use their own sizes and line heights for readability.
The dashboard, login and member forms are outside this scoped design change.

Deploy normally, including the standalone public asset copy so fonts are present.
No database migration, credentials change or biometric receiver restart is needed.

The nine setup steps form an ordered timeline: alternating cards on desktop,
one column on smaller screens. A small client component updates the decorative
progress line on scroll and reveals each card once with IntersectionObserver.
All content is rendered on the server and stays visible without JavaScript.
Reduced-motion mode shows the complete timeline without transitions.

Homepage copy is intentionally concise: each feature and timeline step has one
short description, without repeated setup checklists. The hero names membership
and attendance management software; the marketing tagline stays above it. Page
metadata provides the product-focused title, description, canonical URL and
matching social previews. Keywords are used in relevant headings and copy, not
as a repeated list. No search-volume or ranking claims are made.

All homepage surfaces use a light blue, mint and neutral palette, including the
team panel, contact form, product illustrations and footer. Dark ink is reserved
for readable text. Footer rows use matching decorative SVG icons with the text
remaining the accessible label. The Back to top link has been removed.

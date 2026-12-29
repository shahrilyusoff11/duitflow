# DuitFlow web interface

## Reading the dashboard

DuitFlow uses a cream background and orange actions. Yellow marks recorded
net income, mint marks income and lavender marks expenses. Each summary
shows the amount in MYR and a label. The lines trace the available months
for that measure, each with its own range. Compare income and expenses on
the shared scale in **Trend enam bulan**. **Lihat angka bulanan** shows
the exact numbers. The two flow cards open the corresponding ledger when
signed in.

On wider screens the sidebar groups seven destinations under **Menu utama**
and **Pengurusan**. Enabling Multi-Wallet adds Wallet as the eighth.
The eye, language and theme buttons share a row above the profile. The
monthly figures share a single panel with a wider first column. Recent
transactions and spending by category appear side by side. Two or more
monthly limits share a grid below the activity columns.

At 1024 CSS pixels and below the bottom bar
shows Home, Transactions, **+**, Budgets and More. The central orange
button opens transaction entry. The current destination uses a soft
lavender highlight. More groups recurring bills and the optional wallet
with debt and split tools, followed by planning, reports and settings.
On mobile the top bar keeps the amount visibility switch beside the
profile. The profile menu contains language, theme and sign-out. Phones
show the month picker beside the dashboard title and group net, income
and expenses in one card. A saved salary plan adds the current daily
estimate and payday. On phones, tap **Baki hari ini** to expand the
individual wallets. This keeps the total visible without horizontal
scrolling. Wider screens show up to two wallets next to the allowance.
With three or more wallets, open **Baki hari ini** to see all of them.

Highlight overdue debts, bills overdue or due within two days and budget
warnings above recent transactions. The mobile bill shortcut opens the
list directly. Budget warnings jump to the monthly limits. Debt warnings
open **Hutang & piutang**. On the current month, up to two active goals
and the outstanding amounts in both directions follow recent activity.
Each card heading opens the corresponding planning tool. Comparisons
with last month sit with the trend chart.

The ledger keeps its filters while the entry dialog is open. The mobile
dialog puts the amount beside sentence entry. Three frequent categories
and the full list share two rows. The selected category suggests a
description until the user edits it. Optional tags expand below the
date and wallet. Save stays within reach as the form scrolls.
Transaction details open in a
dialog that sits at the bottom on phones. Each row retains its direct URL.
Both detail views show tags and respect the wallet visibility setting.
The annual report uses the same yellow for net as the dashboard. The
chart staggers month labels when space is tight and keeps all 12 visible.
The skip link goes directly to the main content. The month picker supports
the keyboard and Escape. The landing page links the safe-to-spend estimate,
category budget, wallet balance and annual report to the demo. Expand
the integrated budget groups, daily calculation, past surplus, split bill,
annual report and project details without signing in or changing data.
All examples use a fixed set of synthetic records.

The install panel uses the existing wallet mark on yellow. It appears on
the landing page and in Settings when outside the installed app. The
[iPhone guide](screenshots/pwa-iphone.png) follows the selected web language.
Launch screens use the same cream paper and display face as the website.
The navigation and quick-entry sheet account for mobile safe areas.

## Appearance and motion

The initial palette follows the device. The moon switches to **Mod gelap**
and the sun to **Mod terang**. This preference is saved in browser
storage under `duitflow-theme`. If storage is blocked the switch still works
until the page reloads. Dark mode keeps the orange actions and uses gold,
mint and lavender text on darker summary cards.

The eye button toggles currency visibility across signed-in pages and
dialogs. A separate `duitflow-private` cookie lets the server apply the
preference on first paint. Chart proportions and user text remain visible.

The [small wallet illustrations](../src/components/finance/wallet-mascot.tsx)
are inline SVGs. A coin introduces the first transaction, a pencil marks an
empty budget and a sleeping wallet marks an empty bill schedule. A magnifier
appears when filters find no records. After a confirmed transaction save,
the wallet winks beside the text confirmation. It waves by an empty list,
looks worried or surprised beside budget alerts and celebrates reaching a
recorded savings goal. Loading shows the wallet with a coin, miniature
cards and a moving stripe. Each illustration is decorative
and the text remains available to screen readers.

The device's reduced motion setting disables the animations, including
button presses and month transitions. The confirmation keeps a static wink.

## Type and artwork

The Latin variable font files in [src/app/fonts](../src/app/fonts) come from
Google Fonts. [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque)
sets the headings and [DM Sans](https://fonts.google.com/specimen/DM+Sans)
sets labels, values and body text. Both are served locally through Next Font.
The directory includes their SIL Open Font License files.

The [wallet illustration](../public/wallet.png) is a transparent PNG created
with the built-in image generator. Next Image serves responsive sizes. The
[brand mark](../src/components/brand.tsx) is a separate small SVG designed
for navigation and the favicon.

<details>
<summary>Illustration prompt</summary>

```text
A polished, beautiful vintage mascot illustration for the hero of a contemporary Malaysian personal finance product. Isolated artwork, TRANSPARENT background, landscape composition about 1.34:1. Entire, generous but tightly composed group within canvas. The star is an ORIGINAL joyous anthropomorphic tangerine orange leather bifold WALLET character with a snap-tab and button on its right edge, little dashed stitching, a couple of pale mint green banknotes peeking out of the opening on top. A cute, friendly happy expressive 1930s retro cartoon face (pair of tall black oval pie-cut eyes, curved brows, open wide smile with a little tongue) printed directly on the orange wallet. Thin black rubber hose arms and legs, classic ivory cartoon gloves, chunky off-white retro lace-up sneakers with orange accents and black soles. It's mid-stride in a dynamic jaunty walk to the LEFT, big foreshortened leading shoe. Its raised gloved hand on the viewer's LEFT is flipping a shiny golden yellow coin high in the air with a flick of the thumb. Its other glove swings back to the right. A second spinning golden coin, a loose small curling paper receipt with ink lines, a few hand drawn black four-point sparkles and gestural speed lines surround the character. Short swooping dashed flight path by the coins. Simple flat black oval contact shadow on the ground. Beautifully balanced negative space. Super strong silhouette. The character dominates the illustration. Crisp confident hand-inked black contours, variable thick and thin strokes, very limited spot color palette of vivid saturated tangerine orange #FF6326, cool mint paper, warm yellow gold, black ink and ivory. Subtle vintage halftone dots only in shaded areas. High-end quirky indie brand art, screen-printed graphic illustration, flat vector-like. NO words, NO letters, NO numbers or currency symbols, NO logos, NO watermark, NO scenery, NO background shapes, NO border or enclosing shape, no gradients, not 3D. All artwork must fit the canvas, no cut off parts.
```

</details>
